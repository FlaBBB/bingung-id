import type { BoardState } from "@/lib/board";
import type { ConceptMap, DraftMap, Kit, TestItem, TestScore } from "@/lib/types";

/**
 * The account-facing concept-map client. Types mirror `apps/api/src/routes/maps.ts`
 * and the `concept_map` table in `apps/api/src/lib/db/schema.ts`.
 *
 * A map row is the working copy of one run: the map and kit the server issued, the item
 * set, and the numbers reached at each step. The list screen reads the denormalised
 * columns; the flow reads `payload`.
 */

export type MapStatus = "active" | "completed";

/** One row of `/maps`, without the payload. */
export type MapListItem = {
	id: string;
	title: string;
	status: MapStatus;
	preCorrect: number;
	preTotal: number;
	postCorrect: number;
	postTotal: number;
	mastery: number;
	lucky: number;
	misconception: number;
	unknown: number;
	mapAttempts: number;
	mapScore: number | null;
	/** ISO strings: the columns are integer milliseconds and Elysia serialises `Date`. */
	createdAt: string;
	updatedAt: string;
	completedAt: string | null;
};

/** One board attempt, as the server stores it. */
export type MapAttempt = {
	iteration: number;
	score: number;
	correct: number;
	missing: number;
	excessive: number;
	at: number;
	/** True when the reference map was open before this attempt: the score is then a copy. */
	referenceViewed?: boolean;
};

/** The diagnosis the board produced, kept so a reopened map still explains its score. */
export type MapDiagnosis = {
	items: {
		proposition: { sourceId: string; linkId: string; targetId: string; text: string };
		verdict: "correct" | "missing" | "excessive";
	}[];
	correct: number;
	missing: number;
	excessive: number;
	score: number;
	totalGoalPropositions: number;
	totalLearnerPropositions: number;
	basis: string;
	disclaimer: string;
};

/** The parts of a run the flow carries between steps. */
export type MapPayload = {
	map: ConceptMap;
	kit: Kit;
	items: TestItem[];
	draft: DraftMap | null;
	model: string;
	promptVersion: string;
	pre: TestScore | null;
	post: TestScore | null;
	attempts: MapAttempt[];
	diagnosis: MapDiagnosis | null;
	/** The learner's board, so a reopened run shows the connections they drew. */
	board?: BoardState;
};

export type SavedMap = MapListItem & { source: string; payload: MapPayload };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(path, {
		...init,
		headers: { accept: "application/json", ...init?.headers },
	});
	const body: unknown = await response.json().catch(() => null);
	if (!response.ok) {
		const message =
			body !== null && typeof body === "object" && "error" in body && typeof body.error === "string"
				? body.error
				: `request failed (${response.status})`;
		throw new Error(message);
	}
	return body as T;
}

/** One attached source, as the server stores it. */
export type MaterialSource = {
	kind: "audio" | "pdf" | "text" | "image" | "docx" | "pptx";
	label: string;
	text: string;
	note?: string;
};

export type MaterialSummary = {
	id: string;
	title: string;
	sourceCount: number;
	chars: number;
	createdAt: string;
	updatedAt: string;
};

/** Store what was read, so a build — or a later one — does not read the files again. */
export async function saveMaterial(sources: MaterialSource[]): Promise<{ id: string; chars: number }> {
	return request<{ id: string; chars: number }>("/api/materials", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ sources }),
	});
}

/** Earlier material this account can reuse instead of uploading again. */
export async function listMaterials(): Promise<MaterialSummary[]> {
	const body = await request<{ materials: MaterialSummary[] }>("/api/materials");
	return body.materials;
}

export async function getMaterial(id: string): Promise<MaterialSummary & { sources: MaterialSource[] }> {
	return request<MaterialSummary & { sources: MaterialSource[] }>(
		`/api/materials/${encodeURIComponent(id)}`,
	);
}

/** Newest first, this account only. */
export async function listMaps(): Promise<MapListItem[]> {
	const body = await request<{ maps: MapListItem[] }>("/api/maps");
	return body.maps;
}

export async function getMap(id: string): Promise<SavedMap> {
	return request<SavedMap>(`/api/maps/${encodeURIComponent(id)}`);
}

/** Store a map just built by `/api/extract` + `/api/items`. Returns the new row's id. */
export async function createMap(input: {
	transcript: string;
	title?: string;
	map: ConceptMap;
	kit: Kit;
	items: TestItem[];
	draft: DraftMap | null;
	model: string;
	promptVersion: string;
	/** The stored material behind this map, when it was built from attachments. */
	materialId?: string;
}): Promise<{ id: string; title: string }> {
	return request<{ id: string; title: string }>("/api/maps", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(input),
	});
}

/** Record one step of the flow. Every field is optional: this patches what changed. */
export async function patchMap(
	id: string,
	patch: {
		title?: string;
		pre?: TestScore;
		post?: TestScore;
		attempts?: MapAttempt[];
		diagnosis?: MapDiagnosis | null;
		board?: BoardState;
		status?: MapStatus;
	},
): Promise<void> {
	await request<{ ok: boolean }>(`/api/maps/${encodeURIComponent(id)}`, {
		method: "PATCH",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(patch),
	});
}

export async function deleteMap(id: string): Promise<number> {
	const body = await request<{ deleted: number }>(`/api/maps/${encodeURIComponent(id)}`, {
		method: "DELETE",
	});
	return body.deleted;
}

/** `5/5` → `100`; a missing total is 0 rather than NaN. */
export function percent(correct: number, total: number): number {
	if (total === 0) return 0;
	return Math.round((correct / total) * 100);
}
