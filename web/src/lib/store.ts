import { createSignal } from "solid-js";
import { EMPTY_BOARD, type BoardState } from "@/lib/board";
import type { ConceptMap, DraftMap, Kit } from "@/lib/types";

/**
 * App state. Solid signals keep this cheap: no VDOM, only the DOM nodes that
 * read a changed signal update.
 *
 * Flow: source -> extraction (goal map + kit) -> board (learner draws) -> diagnosis.
 * The goal map is produced by the system and is NOT shown while drawing; it is
 * only revealed in the diagnosis step so the learner cannot copy it.
 */

export type Extraction = {
	transcript: string;
	draft: DraftMap;
	map: ConceptMap;
	kit: Kit;
	model: string;
	promptVersion: string;
	durationMs: number;
};

const [extraction, setExtraction] = createSignal<Extraction | null>(null);
const [board, setBoard] = createSignal<BoardState>(EMPTY_BOARD);
const [step, setStep] = createSignal<0 | 1>(0);
const [startedAt, setStartedAt] = createSignal<number | null>(null);

export const store = {
	extraction,
	setExtraction,
	board,
	setBoard,
	step,
	setStep,
	startedAt,
	setStartedAt,
	reset() {
		setExtraction(null);
		setBoard(EMPTY_BOARD);
		setStep(0);
		setStartedAt(null);
	},
};
