import { store } from "@/lib/store";
import type { TestScore } from "@/lib/types";

/**
 * Read-only bridge from the prototype's persisted run (localStorage, prefix `bingung.v2`)
 * to the dashboard's lesson row. The prototype never posts anything itself: it stays
 * offline-capable, and the dashboard asks for this snapshot once per mount.
 *
 * Nothing here is recomputed or invented — every field is copied from a stored signal.
 * When a run is incomplete (no pre-test, no post-test, no extraction) this returns null
 * and the dashboard stores nothing rather than a row of zeros.
 */
export type RunSnapshot = {
	/** Stable per run, so re-opening the dashboard cannot double count the same lesson. */
	clientRunId: string;
	topic: string;
	promptVersion: string;
	pre: { correct: number; total: number };
	post: {
		correct: number;
		total: number;
		mastery: number;
		lucky: number;
		misconception: number;
		unknown: number;
	};
	mapAttempts: number;
	/** Latest map-diagnosis score (0..1), or null when no map was submitted. */
	mapScore: number | null;
	startedAt: number | null;
};

/** Topics are per item; the run's label is the distinct list, in the order the items asked. */
function topicsOf(score: TestScore): string {
	const seen = new Set<string>();
	for (const item of score.items) {
		if (item.topic) seen.add(item.topic);
	}
	return [...seen].join(", ");
}

export function readRunSnapshot(): RunSnapshot | null {
	const extraction = store.extraction();
	const pre = store.preTest();
	const post = store.postTest();
	if (!extraction || !pre || !post) return null;

	const attempts = store.attempts();
	const startedAt = store.startedAt();
	const topic = topicsOf(post);
	if (!topic) return null;

	return {
		clientRunId: `${startedAt ?? "nostart"}-${extraction.promptVersion}-${post.total}`,
		topic,
		promptVersion: extraction.promptVersion,
		pre: { correct: pre.correct, total: pre.total },
		post: {
			correct: post.correct,
			total: post.total,
			mastery: post.mastery,
			lucky: post.lucky,
			misconception: post.misconception,
			unknown: post.unknown,
		},
		mapAttempts: attempts.length,
		mapScore: attempts.length > 0 ? attempts[attempts.length - 1]!.score : null,
		startedAt,
	};
}

/**
 * Which account already took charge of the run currently in the snapshot.
 *
 * The snapshot lives in the browser, not in the account, so without this record a second
 * person signing in on the same machine would have the first person's finished session
 * posted into their account. Once a run is bound to an account it is never posted to a
 * different one; a new run has a new `clientRunId` and is unbound again.
 */
export type RunOwner = { clientRunId: string; userId: string };

const OWNER_KEY = "bingung.v2.runOwner";

export function readRunOwner(): RunOwner | null {
	try {
		const raw = localStorage.getItem(OWNER_KEY);
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") return null;
		const { clientRunId, userId } = parsed as Partial<RunOwner>;
		return typeof clientRunId === "string" && typeof userId === "string" ? { clientRunId, userId } : null;
	} catch {
		return null;
	}
}

/** Call only after the server accepted the run, so a failed post can be retried. */
export function writeRunOwner(clientRunId: string, userId: string): void {
	try {
		localStorage.setItem(OWNER_KEY, JSON.stringify({ clientRunId, userId } satisfies RunOwner));
	} catch {
		// Storage full or blocked: the server still dedupes by (user, clientRunId).
	}
}

/** True when this run belongs to another account, so this one must not claim it. */
export function isForeignRun(owner: RunOwner | null, clientRunId: string, userId: string): boolean {
	return owner !== null && owner.clientRunId === clientRunId && owner.userId !== userId;
}
