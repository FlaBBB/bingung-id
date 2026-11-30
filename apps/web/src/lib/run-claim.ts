/**
 * The record of who took charge of the finished run currently in this browser.
 *
 * The run itself lives in localStorage (`bingung.v2.*`), not in the account, so without
 * this record a second person signing in on the same machine would have the first
 * person's finished session posted into *their* account. The dashboard therefore asks
 * before it posts anything, and the answer is stored here:
 *
 * - `{ clientRunId, userId }`  — that account added the run (or the legacy shape written
 *   by the old silent auto-claim, which is read back as the same thing);
 * - `{ clientRunId, declined: true }` — someone said this run is not theirs, so no account
 *   claims it from this browser.
 *
 * The record is scoped to one `clientRunId`: a new run has a new id and is asked about
 * again. The key string is unchanged from the auto-claim days on purpose — the old value
 * still means "this account owns it".
 */
export type RunOwner =
	| { clientRunId: string; userId: string }
	| { clientRunId: string; declined: true };

/** What this browser already decided about one run, from the point of view of one account. */
export type RunClaimState = "unclaimed" | "mine" | "someone-else" | "declined";

const OWNER_KEY = "bingung.v2.runOwner";

export function readRunOwner(): RunOwner | null {
	try {
		const raw = localStorage.getItem(OWNER_KEY);
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") return null;
		const record = parsed as { clientRunId?: unknown; userId?: unknown; declined?: unknown };
		if (typeof record.clientRunId !== "string") return null;
		if (record.declined === true) return { clientRunId: record.clientRunId, declined: true };
		if (typeof record.userId === "string") return { clientRunId: record.clientRunId, userId: record.userId };
		return null;
	} catch {
		return null;
	}
}

/**
 * Call only after the server accepted the run: a failed post leaves the record unwritten,
 * so the question is asked again instead of losing the run.
 */
export function writeRunClaim(clientRunId: string, userId: string): void {
	try {
		localStorage.setItem(OWNER_KEY, JSON.stringify({ clientRunId, userId } satisfies RunOwner));
	} catch {
		// Storage full or blocked: the server still dedupes by (user, clientRunId).
	}
}

/** "Not mine" — remembered so the same run is not offered again. */
export function writeRunDeclined(clientRunId: string): void {
	try {
		localStorage.setItem(OWNER_KEY, JSON.stringify({ clientRunId, declined: true } satisfies RunOwner));
	} catch {
		// Storage blocked: the worst case is being asked again next visit.
	}
}

export function runClaimState(owner: RunOwner | null, clientRunId: string, userId: string): RunClaimState {
	if (!owner || owner.clientRunId !== clientRunId) return "unclaimed";
	if ("declined" in owner) return "declined";
	return owner.userId === userId ? "mine" : "someone-else";
}
