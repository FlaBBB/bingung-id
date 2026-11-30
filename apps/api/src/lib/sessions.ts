import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import { lessonSession } from "@/lib/db/schema.ts";
import type { ConceptMap } from "@/lib/types.ts";

/**
 * Server-held content: what the API issued, so it can score against its own copy.
 *
 * `/api/extract` stores the map and `/api/items` stores the item set, each under a
 * fingerprint of the *stripped* copy that went to the browser. `/api/diagnose` and
 * `/api/score/test` recompute that fingerprint from what the client sent and read the
 * payload: an edited item set no longer matches, and the correct option never leaves
 * the table for an AI-drafted set.
 *
 * The offline fixtures still score from the client's copy — their answers ship inside the
 * public bundle, so there is nothing to protect there. That path is labelled `client_*`
 * in the reply instead of being silently treated as verified.
 */

export type SessionKind = "map" | "items";

/** Sorted-key JSON: two equal values hash the same whatever order their keys arrived in. */
function canonical(value: unknown): string {
	if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
	if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
	const entries = Object.entries(value as Record<string, unknown>)
		.filter(([, entry]) => entry !== undefined)
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
	return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonical(entry)}`).join(",")}}`;
}

export function fingerprint(value: unknown): string {
	return createHash("sha256").update(canonical(value)).digest("hex");
}

/** The shape a browser is allowed to see: ids and text, no answers, no explanations. */
export type PublicTestOption = { id: string; text: string };
export type PublicTestForm = { stem: string; options: PublicTestOption[] };
export type PublicTestItem = { id: string; topic: string; pre: PublicTestForm; post: PublicTestForm };

/** Enough of an item to project it: a drafted item and a projected one both fit. */
type ItemLike = {
	id: string;
	topic: string;
	pre: { stem: string; options: readonly PublicTestOption[] };
	post: { stem: string; options: readonly PublicTestOption[] };
};

function publicForm(form: ItemLike["pre"]): PublicTestForm {
	return {
		stem: form.stem,
		options: form.options.map((option) => ({ id: option.id, text: option.text })),
	};
}

/**
 * Project an item set onto what the learner needs to answer it. Stripping
 * `misconception`/`explanation` matters as much as stripping `correct`: an explanation
 * states what is true, which is the answer in prose.
 */
export function publicItems(items: readonly ItemLike[]): PublicTestItem[] {
	return items.map((item) => ({
		id: item.id,
		topic: item.topic,
		pre: publicForm(item.pre),
		post: publicForm(item.post),
	}));
}

/** Fingerprint of the public projection, so both sides hash exactly the same value. */
export function itemsFingerprint(items: readonly ItemLike[]): string {
	return fingerprint(publicItems(items));
}

export function mapFingerprint(map: ConceptMap): string {
	return fingerprint({ nodes: map.nodes, edges: map.edges });
}

/**
 * Store one payload and return its id. Issuing the same content twice reuses the first
 * row: the fingerprint is the key, so a reload cannot fork two sessions of one item set.
 */
export async function issueSession(
	userId: string,
	kind: SessionKind,
	key: string,
	payload: unknown,
): Promise<string> {
	const [inserted] = await db
		.insert(lessonSession)
		.values({ id: randomUUID(), userId, kind, fingerprint: key, payload: JSON.stringify(payload), createdAt: new Date() })
		.onConflictDoNothing({ target: [lessonSession.userId, lessonSession.fingerprint] })
		.returning({ id: lessonSession.id });
	if (inserted) return inserted.id;

	const [existing] = await db
		.select({ id: lessonSession.id })
		.from(lessonSession)
		.where(and(eq(lessonSession.userId, userId), eq(lessonSession.fingerprint, key)))
		.limit(1);
	return existing?.id ?? "";
}

/** The stored payload for this exact fingerprint, or null when the client carried its own. */
export async function findSession<T>(userId: string, kind: SessionKind, key: string): Promise<T | null> {
	const [row] = await db
		.select({ payload: lessonSession.payload })
		.from(lessonSession)
		.where(
			and(
				eq(lessonSession.userId, userId),
				eq(lessonSession.kind, kind),
				eq(lessonSession.fingerprint, key),
			),
		)
		.limit(1);
	if (!row) return null;
	try {
		return JSON.parse(row.payload) as T;
	} catch {
		return null;
	}
}

/**
 * The reference map for a learner's board, when they edited the one we issued.
 *
 * The map's node ids survive label editing, so matching on the id set finds the issued
 * map behind an edited copy; the stored map is what gets scored, because a reference the
 * learner can rewrite is not a reference.
 */
export async function issuedMapFor(userId: string, nodeIds: string[]): Promise<ConceptMap | null> {
	const rows = await db
		.select({ payload: lessonSession.payload })
		.from(lessonSession)
		.where(and(eq(lessonSession.userId, userId), eq(lessonSession.kind, "map")))
		.orderBy(desc(lessonSession.createdAt))
		.limit(20);

	const wanted = [...nodeIds].sort().join("\u0000");
	for (const row of rows) {
		try {
			const parsed = JSON.parse(row.payload) as { map?: ConceptMap };
			const map = parsed.map;
			if (!map || !Array.isArray(map.nodes)) continue;
			const ids = map.nodes.map((node) => node.id).sort().join("\u0000");
			if (ids === wanted) return map;
		} catch {
			continue;
		}
	}
	return null;
}
