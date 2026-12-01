/**
 * Core concept-map types.
 *
 * A concept map is a bipartite graph: concept nodes are joined through link
 * (connector) nodes. A "proposition" is one unit of meaning:
 *   concept --link--> concept
 * which is the unit Kit-Build diagnosis compares.
 *
 * Method reference: Hirashima, T. et al. (2015), Kit-Build concept map.
 */

export type ConceptNode = { id: string; type: "concept"; label: string };
export type LinkNode = { id: string; type: "link"; label: string };
export type MapNode = ConceptNode | LinkNode;

export type MapEdge = { id: string; source: string; target: string };

export type ConceptMap = { nodes: MapNode[]; edges: MapEdge[] };

export type Proposition = {
	sourceId: string;
	linkId: string;
	targetId: string;
	text: string;
};

/**
 * How a concept label got onto the board. `corrected` means a model proposed a canonical form
 * (a name fixed against outside sources) and the guard accepted it with high confidence; the
 * original spelling is kept beside it so the UI never presents a rewrite as a quote.
 */
export type Provenance = "source" | "corrected" | "unresolved";

export type DraftConcept = {
	key: string;
	label: string;
	provenance?: Provenance;
	/** The label as it was stated, kept when `provenance` is `corrected`. */
	asWritten?: string;
	/** Why the label was kept or rewritten, in one line the UI can show. */
	note?: string;
};
export type DraftProposition = {
	concept: string;
	link: string;
	to: string;
	/** Verbatim span from the transcript that states this relation. */
	evidence?: string;
};
export type DraftMap = {
	concepts: DraftConcept[];
	propositions: DraftProposition[];
	/** Key of the most general concept; hierarchy is measured from it. */
	root?: string;
	/** The question the map answers ("Bagaimana …?"), per Novak & Cañas. */
	focusQuestion?: string;
};

export type PropositionVerdict = "correct" | "missing" | "excessive";

export type DiagnosisItem = { proposition: Proposition; verdict: PropositionVerdict };

export type Diagnosis = {
	items: DiagnosisItem[];
	correct: number;
	missing: number;
	excessive: number;
	score: number;
	totalGoalPropositions: number;
	totalLearnerPropositions: number;
};

/**
 * Test items. Every wrong option carries the misconception it represents, so a
 * wrong answer is never just "wrong" — it names the idea the learner holds.
 *
 * Two parallel forms per item measure the same misconceptions before and after
 * the map step, with different wording. Parallel forms are what make a
 * pre/post comparison meaningful; reusing one form would inflate the gain.
 */

export type TestOption = {
	id: string;
	text: string;
	correct: boolean;
	/** Label of the misconception this distractor represents. Required when !correct. */
	misconception?: string;
	/** One or two sentences telling the learner what is actually true. Required when !correct. */
	explanation?: string;
};

export type TestForm = { stem: string; options: TestOption[] };

export type TestItem = { id: string; topic: string; pre: TestForm; post: TestForm };

export type DraftItems = { items: TestItem[] };

export type Confidence = "confident" | "unsure";

export type TestAnswer = { itemId: string; optionId: string; confidence: Confidence };

/** The four cells. Only confident+wrong counts as a misconception. */
export type AnswerCell = "mastery" | "lucky" | "misconception" | "unknown";

export type TestItemResult = {
	itemId: string;
	topic: string;
	cell: AnswerCell;
	correct: boolean;
	chosen: TestOption;
	correctOption: TestOption;
	/** Targeted feedback for a wrong answer: the misconception plus what is true. */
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
};
