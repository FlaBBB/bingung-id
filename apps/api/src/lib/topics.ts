/**
 * Topic gate: decide, before the expensive build, whether a request is about one subject.
 *
 * A learner may attach a recording, the slides and their notes to one request. Sometimes those
 * describe one lecture; sometimes the recording opens with last week's recap, the deck has a
 * closing "next time" slide, and a pasted note is from a different course entirely. Building a
 * 15-node map out of that mixes topics and teaches nothing sharp, so the gate runs first:
 *
 *   1. one cheap model call splits the material into topics and judges how far apart they are;
 *   2. when some topics are far apart, the UI asks the learner which ones to keep, pre-selecting a
 *      recommendation so "continue" is one click for someone who does not know what to pick;
 *   3. the chosen topics travel into the build as an explicit focus, and only they are mapped.
 *
 * The gate never blocks a coherent request: `mixed: false` skips the question entirely.
 */

import type { Source } from "@/lib/sources.ts";

/** How two topics relate, as the model judges it. */
export type TopicRelation = "related" | "distant" | "unrelated";

export type Topic = {
	id: string;
	/** The topic as a learner would name it, in the material's language. */
	title: string;
	/** One sentence: what the material says about it. */
	summary: string;
	/** Sources this topic appears in, by id. */
	sources: string[];
	/** Share of the working material, 0–1. */
	weight: number;
	/** True when the recommendation keeps it. */
	recommended: boolean;
	/** One short line saying why the model recommends this (kept or dropped). */
	reason: string;
};

export type TopicAnalysis = {
	topics: Topic[];
	/** True when at least one pair is distant or unrelated: the UI must ask. */
	mixed: boolean;
	/** The pair that is furthest apart, for the question the UI asks. */
	separation: { a: string; b: string; relation: TopicRelation; why: string } | null;
	/** What to pre-select: the largest coherent group, in the model's words. */
	recommendation: { topicIds: string[]; label: string; reason: string };
	model: string;
	provider: string;
};

/** What the model replies, before the harness decides what to keep. */
export type TopicReply = {
	topics: {
		title: string;
		summary: string;
		sources: string[];
		weight: number;
	}[];
	/** Pairs the model judged, with a one-line reason. */
	relations: { a: number; b: number; relation: TopicRelation; why: string }[];
	/** Which topics belong together as the main subject, by 1-based index. */
	main: number[];
	label: string;
	reason: string;
};

/**
 * Reads the model's topic reply. Throws on a reply the gate cannot use, so the caller can fall back
 * to "not mixed": a broken topic call must never block a learner from building a map.
 */
export function parseTopicReply(value: unknown, sources: Source[]): TopicReply {
	const v = value as { topics?: unknown; relations?: unknown; main?: unknown; label?: unknown; reason?: unknown };
	if (!Array.isArray(v.topics) || v.topics.length === 0) throw new Error("JSON is missing topics[]");

	const ids = new Set(sources.map((source) => source.id));
	const topics = v.topics.map((raw, index) => {
		const topic = raw as { title?: unknown; summary?: unknown; sources?: unknown; weight?: unknown };
		const title = typeof topic.title === "string" ? topic.title.trim() : "";
		if (title === "") throw new Error(`topic ${index + 1} has no title`);
		// A source id the request does not have is dropped rather than trusted.
		const claimed = Array.isArray(topic.sources)
			? topic.sources.filter((id): id is string => typeof id === "string" && ids.has(id))
			: [];
		const weight = typeof topic.weight === "number" && Number.isFinite(topic.weight) ? Math.min(1, Math.max(0, topic.weight)) : 0;
		return {
			title,
			summary: typeof topic.summary === "string" ? topic.summary.trim() : "",
			sources: claimed,
			weight,
		};
	});

	const count = topics.length;
	const relations = (Array.isArray(v.relations) ? v.relations : []).flatMap((raw) => {
		const relation = raw as { a?: unknown; b?: unknown; relation?: unknown; why?: unknown };
		const a = typeof relation.a === "number" ? relation.a : NaN;
		const b = typeof relation.b === "number" ? relation.b : NaN;
		const kind = relation.relation;
		if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < 1 || a > count || b > count || a === b) return [];
		if (kind !== "related" && kind !== "distant" && kind !== "unrelated") return [];
		return [{ a, b, relation: kind as TopicRelation, why: typeof relation.why === "string" ? relation.why.trim() : "" }];
	});

	const main = Array.isArray(v.main)
		? [...new Set(v.main.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= count))]
		: [];
	return {
		topics,
		relations,
		main,
		label: typeof v.label === "string" ? v.label.trim() : "",
		reason: typeof v.reason === "string" ? v.reason.trim() : "",
	};
}

/** The pairs bad enough to justify asking the learner. */
const SEPARATING: TopicRelation[] = ["distant", "unrelated"];

/**
 * Turns the model's reading into what the UI shows.
 *
 * The recommendation is deliberately conservative: a learner who does not know what to pick must be
 * able to press "use the recommendation" and get a coherent map. So it keeps the model's `main`
 * topics when the model gave any, otherwise everything that is not the outlier of a separating pair.
 */
/**
 * "Topik utama: Big O notation" is a label for the group, not a title. Keep the name after the
 * colon; a label without one is already a name and is left alone.
 */
const LABEL_PREFIX = /^(?:topik utama|topik|main topic|main subject|topic|pokok)\s*:\s*/i;

function titleFromLabel(label: string): string | undefined {
	const title = label.replace(LABEL_PREFIX, "").trim();
	return title === "" ? undefined : title;
}

/**
 * One subject, reported as one topic.
 *
 * `mixed` only ever came from a separating pair, so a reply with no distant/unrelated pair is a
 * coherent request whatever it listed: a lecture split into "theory" and "practice" sections is one
 * topic, not three. Keeping the sections would hand the UI (and the trajectory) a list that looks
 * like a choice, and would let a later threshold turn an outline into a question.
 */
function collapseToOne(topics: Topic[], reply: TopicReply): Topic[] {
	const heaviest = [...topics].sort((a, b) => b.weight - a.weight)[0]!;
	const summary = topics.map((topic) => topic.summary).filter((text) => text !== "").join(" ");
	return [
		{
			id: topics[0]!.id,
			title: titleFromLabel(reply.label) ?? heaviest.title,
			summary: summary.length > 400 ? `${summary.slice(0, 399)}…` : summary,
			sources: [...new Set(topics.flatMap((topic) => topic.sources))],
			weight: 1,
			recommended: true,
			reason: "One subject.",
		},
	];
}

export function analyseTopics(reply: TopicReply, sources: Source[], model: string, provider: string): TopicAnalysis {
	const listed: Topic[] = reply.topics.map((topic, index) => ({
		id: `t${index + 1}`,
		title: topic.title,
		summary: topic.summary,
		sources: topic.sources,
		weight: topic.weight,
		recommended: false,
		reason: "",
	}));

	// The worst separating pair decides `mixed`; with no pairs the model saw nothing to separate.
	// "unrelated" outranks "distant": it is the stronger reason to ask. Ties keep model order.
	const severity: Record<string, number> = { unrelated: 2, distant: 1 };
	const separation = reply.relations
		.filter((relation) => SEPARATING.includes(relation.relation))
		.reduce<typeof reply.relations[number] | undefined>(
			(worst, relation) => (worst === undefined || severity[relation.relation]! > severity[worst.relation]! ? relation : worst),
			undefined,
		);

	// Nothing was judged far apart: one subject, however many sections the model listed.
	if (separation === undefined) {
		const only = collapseToOne(listed, reply)[0]!;
		return {
			topics: [only],
			mixed: false,
			separation: null,
			recommendation: {
				topicIds: [only.id],
				label: only.title,
				reason: reply.reason || "The material is one subject.",
			},
			model,
			provider,
		};
	}

	const topics = listed;
	const mixed = topics.length > 1;

	// What to keep: the model's main set when it named one, else everything except the far side of
	// the separating pair. Never empty: a gate that recommends nothing is worse than no gate.
	const outlier = topics[separation.b - 1]!.weight <= topics[separation.a - 1]!.weight ? separation.b : separation.a;
	const modelKeep =
		reply.main.length > 0
			? reply.main.map((index) => `t${index}`)
			: topics.filter((_, index) => index + 1 !== outlier).map((topic) => topic.id);
	// The model sometimes names both sides of a pair it just called unrelated as the "main" group.
	// Recommending both would ask the learner to map exactly what the gate says does not belong
	// together, so keep the heavier side and say why in the recommendation's own words.
	const bothSides = modelKeep.includes(`t${separation.a}`) && modelKeep.includes(`t${separation.b}`);
	const narrowed = mixed && bothSides && modelKeep.length > 1;
	const keepIds = mixed ? (narrowed ? modelKeep.filter((id) => id !== `t${outlier}`) : modelKeep) : topics.map((topic) => topic.id);

	const kept = keepIds.filter((id) => topics.some((topic) => topic.id === id));
	const recommended = kept.length > 0 ? kept : [topics[0]!.id];

	for (const topic of topics) {
		const index = Number(topic.id.slice(1));
		topic.recommended = recommended.includes(topic.id);
		const relation = reply.relations.find((r) => r.a === index || r.b === index);
		if (topic.recommended) {
			topic.reason = reply.label ? `Part of "${reply.label}".` : "Part of the main subject.";
		} else if (relation && SEPARATING.includes(relation.relation)) {
			// Say *why* it is dropped: a learner must see the reason, not guess at it.
			topic.reason = relation.why || (relation.relation === "unrelated" ? "Not related to the main subject." : "A different topic from the main subject.");
		} else {
			topic.reason = "Smaller part of the material.";
		}
	}

	return {
		topics,
		mixed,
		separation: { a: `t${separation.a}`, b: `t${separation.b}`, relation: separation.relation, why: separation.why },
		recommendation: {
			topicIds: recommended,
			label: narrowed
				? recommended.map((id) => topics.find((t) => t.id === id)?.title).filter(Boolean).join(" and ")
				: reply.label || (recommended.map((id) => topics.find((t) => t.id === id)?.title).filter(Boolean).join(" and ") || "the main subject"),
			reason: narrowed ? separation.why : reply.reason || "The largest coherent part of the material.",
		},
		model,
		provider,
	};
}

/**
 * The whole request is one topic: no question, no gate. Used when the model reply cannot be read,
 * because blocking a build over a broken gate call would be a harness bug.
 */
export function coherentFallback(sources: Source[], model: string, provider: string): TopicAnalysis {
	const title = sources.length === 1 ? sources[0]!.label : "Everything attached";
	return {
		topics: [
			{
				id: "t1",
				title,
				summary: "The material was treated as one subject.",
				sources: sources.map((source) => source.id),
				weight: 1,
				recommended: true,
				reason: "One subject.",
			},
		],
		mixed: false,
		separation: null,
		recommendation: { topicIds: ["t1"], label: title, reason: "One subject." },
		model,
		provider,
	};
}

/** Everything the build needs to know about the learner's choice. */
export type Focus = {
	/** Titles of the topics the learner kept, in the UI's order. */
	topics: string[];
	/** Titles the learner dropped, so the prompt can say what to ignore. */
	ignored: string[];
};

export function focusFromAnalysis(analysis: TopicAnalysis, selectedIds: string[]): Focus {
	const selected = analysis.topics.filter((topic) => selectedIds.includes(topic.id));
	const dropped = analysis.topics.filter((topic) => !selectedIds.includes(topic.id));
	return {
		topics: selected.map((topic) => topic.title),
		ignored: dropped.map((topic) => topic.title),
	};
}

/** The block a prompt uses to say what to map and what to leave out. */
export function renderFocus(focus: Focus | undefined): string {
	if (!focus || focus.topics.length === 0) return "";
	const keep = focus.topics.map((title) => `- ${title}`).join("\n");
	const ignore = focus.ignored.length > 0 ? `\nLeave out material about: ${focus.ignored.join("; ")}.` : "";
	return `FOCUS: this request was built from several source materials, and the learner chose what to map.\nBuild the map ONLY for:\n${keep}${ignore}\nA mention of ignored material in passing is not a concept; do not build relations from it.`;
}
