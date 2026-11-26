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

export type DraftConcept = { key: string; label: string };
export type DraftProposition = { concept: string; link: string; to: string };
export type DraftMap = { concepts: DraftConcept[]; propositions: DraftProposition[] };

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
