import { sql } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import { llmUsage } from "@/lib/db/schema.ts";
import { consumeLlmQuota, dailyLlmLimit, quotaMessage, utcDay } from "@/lib/quota.ts";

/**
 * Everything that stands between a request and the paid model.
 *
 * `quota.ts` caps one account per day, but accounts are free to create, so on its own it
 * does not cap the bill. This gate adds, in the order they are checked:
 *
 *  1. in-flight requests, per account and for the whole server (a build takes up to 300 s);
 *  2. a short sliding window per account, against double clicks and scripts;
 *  3. a daily cap per client address, so one person with many accounts cannot spend it all;
 *  4. a daily cap for the whole server: the hard ceiling on spending;
 *  5. the account's own daily budget (`quota.ts`).
 *
 * A request refused by 1-4 costs the account nothing. State for 1-3 is in memory, which is
 * enough because one process serves the app (docs/data-model.md); 4 is seeded from
 * `llm_usage` so a restart does not hand out a fresh server budget.
 */

/** Read at call time, so an operator can change a cap without a rebuild. */
function limitFromEnv(name: string, fallback: number): number {
	const raw = process.env[name];
	if (raw === undefined || raw.trim() === "") return fallback;
	const parsed = Number(raw);
	return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

export const llmLimits = () => ({
	globalDaily: limitFromEnv("LLM_GLOBAL_DAILY_LIMIT", 100),
	ipDaily: limitFromEnv("LLM_IP_DAILY_LIMIT", 40),
	perMinute: limitFromEnv("LLM_PER_MINUTE_LIMIT", 4),
	userConcurrency: limitFromEnv("LLM_USER_CONCURRENCY", 2),
	globalConcurrency: limitFromEnv("LLM_GLOBAL_CONCURRENCY", 4),
});

const WINDOW_MS = 60_000;

let inFlight = 0;
const inFlightByUser = new Map<string, number>();
const recentByUser = new Map<string, number[]>();
let ipDay = "";
const usedByIp = new Map<string, number>();
let globalDay = "";
let globalUsed = 0;

/** For tests: forget everything held in memory. */
export function resetLlmGate(): void {
	inFlight = 0;
	inFlightByUser.clear();
	recentByUser.clear();
	ipDay = "";
	usedByIp.clear();
	globalDay = "";
	globalUsed = 0;
}

/**
 * The address our own proxy saw. Caddy appends the peer it accepted the connection from,
 * so the last entry is the one a client cannot write. Null without a proxy: no IP cap then.
 */
export function clientIp(headers: Headers): string | null {
	const last = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
	return last ? last : null;
}

/** Refused attempts also increment `llm_usage`, so each row counts up to its cap only. */
async function usedToday(day: string): Promise<number> {
	const [row] = await db
		.select({ total: sql<number>`coalesce(sum(min(${llmUsage.count}, ${dailyLlmLimit()})), 0)` })
		.from(llmUsage)
		.where(sql`${llmUsage.day} = ${day}`);
	return Number(row?.total ?? 0);
}

export type LlmGate =
	| { ok: true; release: () => void }
	| { ok: false; error: string; retryAfter: number };

const refuse = (error: string, retryAfter: number): LlmGate => ({ ok: false, error, retryAfter });

/** What a refused request answers: 429, the reason, and when to try again (`Retry-After`, seconds). */
export function refusedReply(
	set: { status?: number | string; headers: Record<string, string | number> },
	gate: { error: string; retryAfter: number },
): { error: string } {
	set.status = 429;
	set.headers["retry-after"] = String(gate.retryAfter);
	return { error: gate.error };
}

/**
 * Admit one drafting request, or say why not. Call `release()` when it ends, in `finally`.
 *
 * Every check and increment below runs without an `await` in between, so concurrent
 * requests cannot both take the last slot. The one read happens before, the one write
 * after, and the write's refusal hands the slots back.
 */
export async function enterLlmGate(userId: string, ip: string | null, now: number = Date.now()): Promise<LlmGate> {
	const limits = llmLimits();
	const day = utcDay(now);
	const untilReset = Math.max(1, Math.ceil((Date.parse(`${day}T00:00:00Z`) + 86_400_000 - now) / 1000));

	if (globalDay !== day) {
		const seeded = await usedToday(day);
		if (globalDay !== day) {
			globalDay = day;
			globalUsed = seeded;
		}
	}

	const mine = inFlightByUser.get(userId) ?? 0;
	if (mine >= limits.userConcurrency) {
		return refuse("An AI draft for this account is still running. Wait for it to finish, then try again.", 15);
	}
	if (inFlight >= limits.globalConcurrency) {
		return refuse("The server is busy with other AI drafts. Try again in a moment, or use the offline demo.", 30);
	}

	const recent = (recentByUser.get(userId) ?? []).filter((at) => now - at < WINDOW_MS);
	if (recent.length >= limits.perMinute) {
		const wait = recent.length > 0 ? Math.max(1, Math.ceil((recent[0]! + WINDOW_MS - now) / 1000)) : 60;
		return refuse(`Too many AI drafts in a short time. Try again in ${wait} seconds.`, wait);
	}

	if (ipDay !== day) {
		ipDay = day;
		usedByIp.clear();
		recentByUser.clear();
	}
	const ipUsed = ip ? (usedByIp.get(ip) ?? 0) : 0;
	if (ip && ipUsed >= limits.ipDaily) {
		return refuse("This network has used all its AI drafts for today (UTC). The offline demo still works.", untilReset);
	}
	if (globalUsed >= limits.globalDaily) {
		return refuse("All AI drafts for today (UTC) are used up on this server. The offline demo still works.", untilReset);
	}

	inFlight += 1;
	inFlightByUser.set(userId, mine + 1);
	recentByUser.set(userId, [...recent, now]);
	globalUsed += 1;
	if (ip) usedByIp.set(ip, ipUsed + 1);

	let released = false;
	const release = () => {
		if (released) return;
		released = true;
		inFlight = Math.max(0, inFlight - 1);
		const left = (inFlightByUser.get(userId) ?? 1) - 1;
		if (left > 0) inFlightByUser.set(userId, left);
		else inFlightByUser.delete(userId);
	};
	/** No model call will happen after all: give the shared budgets back too. */
	const refund = () => {
		release();
		if (globalDay === day) globalUsed = Math.max(0, globalUsed - 1);
		if (ip && ipDay === day) usedByIp.set(ip, Math.max(0, (usedByIp.get(ip) ?? 1) - 1));
	};

	try {
		const quota = await consumeLlmQuota(userId, now);
		if (quota.ok) return { ok: true, release };
		refund();
		return refuse(quotaMessage(quota), untilReset);
	} catch (error) {
		refund();
		throw error;
	}
}
