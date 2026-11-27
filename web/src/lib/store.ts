import { createSignal } from "solid-js";
import { EMPTY_BOARD, seedBoard, type BoardState } from "@/lib/board";
import { isRecord } from "@/lib/guards";
import type { ConceptMap, DraftMap, Kit, TestItem, TestScore } from "@/lib/types";

/**
 * App state. Solid signals keep this cheap: no VDOM, only the DOM nodes that
 * read a changed signal update.
 *
 * Flow: source -> pre-test -> board (iterate) -> post-test -> result.
 * The goal map is produced by the system and is NOT shown while drawing; it is
 * only revealed in the diagnosis step so the learner cannot copy it.
 *
 * Everything is mirrored into localStorage. A reload during a 10-minute demo
 * must not cost the learner their board — and every number shown later has to
 * be traceable to something stored, not to a value that only existed in memory.
 */

export type Extraction = {
	transcript: string;
	draft: DraftMap;
	map: ConceptMap;
	kit: Kit;
	model: string;
	promptVersion: string;
	durationMs: number;
	/** True when the model failed and the map was built from transcript terms. */
	fallback?: boolean;
};

export type Attempt = {
	iteration: number;
	score: number;
	correct: number;
	missing: number;
	excessive: number;
	at: number;
	/** True when the reference map was opened before this attempt — the score is then a copy. */
	referenceViewed?: boolean;
};

/** Where the current item set came from: the LLM, or the hand-written demo. */
export type ItemsOrigin = "ai" | "fixture";

const PREFIX = "bingung.v2";
const keys: string[] = [];

/**
 * Signal backed by localStorage. `isValid` checks the stored shape against the
 * current version: a stale blob from an older build must not crash the app.
 */
function persisted<T>(key: string, fallback: T, isValid: (value: unknown) => value is T) {
	keys.push(key);
	let initial = fallback;
	try {
		const raw = localStorage.getItem(key);
		if (raw !== null) {
			const decoded: unknown = JSON.parse(raw);
			if (isValid(decoded)) initial = decoded;
		}
	} catch {
		// private mode, quota, or a corrupt value: start from the fallback.
	}

	const [value, setValue] = createSignal<T>(initial);
	function set(next: T) {
		setValue(() => next);
		try {
			localStorage.setItem(key, JSON.stringify(next));
		} catch {
			// storage is a convenience here, never a dependency
		}
	}
	return [value, set] as const;
}

function isExtraction(value: unknown): value is Extraction {
	return (
		isRecord(value) &&
		typeof value.transcript === "string" &&
		isRecord(value.map) &&
		Array.isArray(value.map.nodes) &&
		Array.isArray(value.map.edges) &&
		isRecord(value.kit) &&
		Array.isArray(value.kit.concepts) &&
		Array.isArray(value.kit.links)
	);
}

function isItems(value: unknown): value is TestItem[] | null {
	if (value === null) return true;
	return (
		Array.isArray(value) &&
		value.length > 0 &&
		value.every(
			(item) =>
				isRecord(item) &&
				typeof item.id === "string" &&
				isRecord(item.pre) &&
				Array.isArray(item.pre.options) &&
				isRecord(item.post) &&
				Array.isArray(item.post.options),
		)
	);
}

function isScore(value: unknown): value is TestScore | null {
	if (value === null) return true;
	return (
		isRecord(value) &&
		(value.form === "pre" || value.form === "post") &&
		Array.isArray(value.items) &&
		typeof value.total === "number" &&
		typeof value.correct === "number"
	);
}

function isBoard(value: unknown): value is BoardState {
	return isRecord(value) && Array.isArray(value.nodes) && Array.isArray(value.edges);
}

function isAttempts(value: unknown): value is Attempt[] {
	return (
		Array.isArray(value) &&
		value.every(
			(attempt) =>
				isRecord(attempt) &&
				typeof attempt.iteration === "number" &&
				typeof attempt.score === "number" &&
				typeof attempt.at === "number",
		)
	);
}

function isStep(value: unknown): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 4;
}

function isTimestamp(value: unknown): value is number | null {
	return value === null || typeof value === "number";
}

const [extraction, setExtraction] = persisted<Extraction | null>(
	`${PREFIX}.extraction`,
	null,
	(value): value is Extraction | null => value === null || isExtraction(value),
);
const [items, setItems] = persisted<TestItem[] | null>(`${PREFIX}.items`, null, isItems);
const [itemsOrigin, setItemsOrigin] = persisted<ItemsOrigin>(
	`${PREFIX}.itemsOrigin`,
	"ai",
	(value): value is ItemsOrigin => value === "ai" || value === "fixture",
);
const [preTest, setPreTest] = persisted<TestScore | null>(`${PREFIX}.pre`, null, isScore);
const [postTest, setPostTest] = persisted<TestScore | null>(`${PREFIX}.post`, null, isScore);
const [board, setBoard] = persisted<BoardState>(`${PREFIX}.board`, EMPTY_BOARD, isBoard);
const [attempts, setAttempts] = persisted<Attempt[]>(`${PREFIX}.attempts`, [], isAttempts);
const [referenceViewed, setReferenceViewed] = persisted<boolean>(
	`${PREFIX}.referenceViewed`,
	false,
	(value): value is boolean => typeof value === "boolean",
);
const [step, setStep] = persisted<number>(`${PREFIX}.step`, 0, isStep);
const [startedAt, setStartedAt] = persisted<number | null>(
	`${PREFIX}.startedAt`,
	null,
	isTimestamp,
);

export const store = {
	extraction,
	items,
	itemsOrigin,
	preTest,
	postTest,
	board,
	attempts,
	referenceViewed,
	step,
	startedAt,
	setBoard,
	setItems,
	setItemsOrigin,
	setPreTest,
	setPostTest,
	setReferenceViewed,
	setStep,
	setStartedAt,

	/** New material resets everything that described the old one. */
	beginSession(next: Extraction) {
		setExtraction(next);
		setItems(null);
		setItemsOrigin("ai");
		setPreTest(null);
		setPostTest(null);
		// All kit parts start on the canvas: the board is a workspace, not a tray.
		setBoard(seedBoard(next.kit));
		setAttempts([]);
		setReferenceViewed(false);
		setStartedAt(Date.now());
		setStep(1);
	},

	addAttempt(attempt: Attempt) {
		setAttempts([...attempts(), attempt]);
	},

	reset() {
		setExtraction(null);
		setItems(null);
		setItemsOrigin("ai");
		setPreTest(null);
		setPostTest(null);
		setBoard(EMPTY_BOARD);
		setAttempts([]);
		setReferenceViewed(false);
		setStartedAt(null);
		setStep(0);
		for (const key of keys) {
			try {
				localStorage.removeItem(key);
			} catch {
				// ignore
			}
		}
	},
};
