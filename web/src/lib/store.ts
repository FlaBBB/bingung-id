import { createSignal } from "solid-js";
import type { ConceptMap, DraftMap } from "@/lib/types";

/**
 * App state. Solid signals keep this cheap: no VDOM, no re-render of the tree,
 * only the specific DOM nodes that read a changed signal update.
 */

export type Extraction = {
	transcript: string;
	draft: DraftMap;
	map: ConceptMap;
	model: string;
	promptVersion: string;
	durationMs: number;
};

const [extraction, setExtraction] = createSignal<Extraction | null>(null);
const [learnerMap, setLearnerMap] = createSignal<ConceptMap | null>(null);
const [step, setStep] = createSignal<0 | 1 | 2>(0);
const [startedAt, setStartedAt] = createSignal<number | null>(null);

export const store = {
	extraction,
	setExtraction,
	learnerMap,
	setLearnerMap,
	step,
	setStep,
	startedAt,
	setStartedAt,
	reset() {
		setExtraction(null);
		setLearnerMap(null);
		setStep(0);
		setStartedAt(null);
	},
};
