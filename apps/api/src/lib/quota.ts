import { sql } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import { llmUsage } from "@/lib/db/schema.ts";

/**
 * Daily drafting budget per account.
 *
 * `/api/extract` and `/api/items` each call a paid model, so an account gets a fixed
 * number of *attempts* per UTC day. Attempts, not successes: a call that times out has
 * already been billed, and refunding it would let a broken prompt burn the key for free.
 *
 * The window is UTC rather than the caller's local midnight — one account must not be able
 * to straddle two windows by claiming an offset, and the reset time is a single fact the
 * 429 can name.
 */

export const DEFAULT_DAILY_LLM_LIMIT = 20;

/** Read at call time, so a test or an operator can change it without a rebuild. */
export function dailyLlmLimit(): number {
	const raw = process.env.LLM_DAILY_LIMIT;
	if (raw === undefined || raw.trim() === "") return DEFAULT_DAILY_LLM_LIMIT;
	const parsed = Number(raw);
	return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : DEFAULT_DAILY_LLM_LIMIT;
}

/** `2026-11-30` in UTC. */
export function utcDay(now: number = Date.now()): string {
	return new Date(now).toISOString().slice(0, 10);
}

export type Quota = { ok: boolean; used: number; limit: number };

/**
 * Count one attempt and say whether it may proceed. The increment happens first so two
 * concurrent requests cannot both read "19 used" and both spend a call.
 */
export async function consumeLlmQuota(userId: string, now: number = Date.now()): Promise<Quota> {
	const limit = dailyLlmLimit();
	const [row] = await db
		.insert(llmUsage)
		.values({ userId, day: utcDay(now), count: 1 })
		.onConflictDoUpdate({
			target: [llmUsage.userId, llmUsage.day],
			set: { count: sql`${llmUsage.count} + 1` },
		})
		.returning({ count: llmUsage.count });

	const used = row?.count ?? 1;
	return { ok: used <= limit, used, limit };
}

/** What the learner sees when the budget is gone. Names the limit and when it resets. */
export function quotaMessage(quota: Quota): string {
	return `This account has used all ${quota.limit} AI drafts for today (UTC). The offline demo still works, and the budget resets at 00:00 UTC.`;
}
