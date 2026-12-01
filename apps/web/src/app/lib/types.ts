export type ConceptNode = { id: string; type: "concept"; label: string };
export type LinkNode = { id: string; type: "link"; label: string };
export type MapNode = ConceptNode | LinkNode;
export type MapEdge = { id: string; source: string; target: string };
export type ConceptMap = { nodes: MapNode[]; edges: MapEdge[] };

export type DraftConcept = { key: string; label: string };
export type DraftProposition = { concept: string; link: string; to: string };
export type DraftMap = {
	concepts: DraftConcept[];
	propositions: DraftProposition[];
	/** Key of the most general concept (extract-4+). */
	root?: string;
	/** The question the lecture answers (extract-4+). */
	focusQuestion?: string;
};

export type Kit = {
	concepts: { id: string; label: string }[];
	links: { id: string; label: string }[];
};

export type ExtractResponse = {
	/** Null when no pass produced a buildable map; the UI then reports a model failure. */
	draft: DraftMap | null;
	/** Relations the server dropped because the transcript does not support them. */
	dropped?: number;
	/** How many model passes the repair loop used before the draft was accepted. */
	attempts?: number;
	map: ConceptMap | null;
	kit: Kit | null;
	problems: string[];
	model: string;
	promptVersion: string;
	durationMs: number;
	/** Extra fields the combined `/pipeline` route adds; absent on `/extract`. */
	items?: TestItem[] | null;
	itemsProblems?: string[];
	/** Identity of this build on the server, and the process trace it ran. */
	buildId?: string;
	trace?: unknown;
	/** How the material was concentrated for this build. */
	material?: {
		sources: number;
		attachedChars: number;
		workingChars: number;
		truncated: boolean;
		focusedOn: string[];
		ignored: string[];
	};
};

export type Proposition = { sourceId: string; linkId: string; targetId: string; text: string };
export type Verdict = "correct" | "missing" | "excessive";

export type DiagnosisItem = { proposition: Proposition; verdict: Verdict };

export type DiagnosisResponse = {
	items: DiagnosisItem[];
	correct: number;
	missing: number;
	excessive: number;
	score: number;
	totalGoalPropositions: number;
	totalLearnerPropositions: number;
	basis: string;
	disclaimer: string;
};

/**
 * Test items. Mirrors server/src/lib/types.ts — the server stays the authority
 * for parsing and scoring; these types only describe the wire shape.
 */
export type TestOption = {
	id: string;
	text: string;
	correct: boolean;
	misconception?: string;
	explanation?: string;
};

export type TestForm = { stem: string; options: TestOption[] };
export type TestItem = { id: string; topic: string; pre: TestForm; post: TestForm };

export type ItemsResponse = {
	items: TestItem[] | null;
	problems: string[];
	model: string;
	promptVersion: string;
	durationMs: number;
	disclaimer: string;
};

export type Confidence = "confident" | "unsure";
export type AnswerCell = "mastery" | "lucky" | "misconception" | "unknown";

export type TestItemResult = {
	itemId: string;
	topic: string;
	cell: AnswerCell;
	correct: boolean;
	chosen: TestOption;
	correctOption: TestOption;
	feedback: string | null;
};

export type TestScore = {
	form: "pre" | "post";
	items: TestItemResult[];
	correct: number;
	total: number;
	mastery: number;
	lucky: number;
	misconception: number;
	unknown: number;
	disclaimer: string;
	basis: string;
};

export type CandidateAnswer = { itemId: string; optionId: string; confidence: Confidence };
