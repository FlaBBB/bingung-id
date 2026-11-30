import { isRecord } from "@/lib/guards.ts";
import type {
	AnswerCell,
	Confidence,
	DraftItems,
	TestAnswer,
	TestForm,
	TestItem,
	TestItemResult,
	TestScore,
} from "@/lib/types.ts";

/**
 * Pre/post test items.
 *
 * The LLM drafts items; it never decides whether an answer is correct. Scoring
 * lives in `scoreTest` below and reads only the stored item set, so the same
 * answers always produce the same numbers.
 *
 * Item shape, one item per concept-level idea:
 *   { topic, pre: { stem, options[4] }, post: { stem, options[4] } }
 * Exactly one option per form is correct; every distractor names the
 * misconception it represents and explains what is actually true.
 */

export const ITEMS_PROMPT_VERSION = "items-2";

/** Five items, drafted in small batches: one 5-item reply overflows into invalid JSON. */
export const ITEM_COUNT = 5;
export const ITEM_BATCH = 3;

export const ITEMS_DISCLAIMER =
	"Items drafted by AI, not verified by a lecturer.";

export function buildItemPrompt(
	transcript: string,
	concepts: string[],
	from: number,
	count: number,
	retry = false,
	exclude: string[] = [],
): string {
	const list = concepts.length > 0 ? concepts.map((c) => `- ${c}`).join("\n") : "- (none extracted)";
	const retryNote = retry
		? "\nThe previous reply was not valid JSON and was rejected. Emit one balanced object: every { has its }, every [ its ]. No trailing commas, no comments, double quotes only."
		: "";
	const excludeNote =
		exclude.length > 0
			? `\n- These topics are already covered by earlier items. Do NOT use them again: ${exclude.join("; ")}.`
			: "";

	return `You write part of a short diagnostic quiz from a lecturer's transcript, for a Kit-Build learning system.

Wanted: exactly ${count} item(s), numbered ${from + 1} to ${from + count} of ${ITEM_COUNT}.
Return STRICT JSON only, no markdown fence, no commentary, matching exactly:
{
  "items": [
    {
      "topic": "short topic label",
      "pre":  { "stem": "question", "options": [ { "text": "...", "correct": true }, { "text": "...", "correct": false, "misconception": "...", "explanation": "..." } ] },
      "post": { "stem": "a parallel question about the same idea", "options": [ ... ] }
    }
  ]
}

Rules:
- Exactly ${count} item(s) in the array. Cover ideas the transcript actually explains; use the concept list below as the topic menu.
- Each item has 4 options per form. Exactly one option per form has "correct": true.
- Every option with "correct": false MUST have "misconception" (a short name of the wrong idea, e.g. "overloading = overriding") and "explanation" (1-2 sentences stating what is actually true).
- "post" is a PARALLEL form of the same idea: different wording or example, same correct idea, same misconception set. Never copy the pre stem verbatim.
- Keep the transcript's language (Indonesian stays Indonesian). Keep stems under 30 words.
- Only use ideas the transcript states. Do not invent material.${excludeNote}${retryNote}

EXTRACTED CONCEPTS:
${list}

TRANSCRIPT:
"""
${transcript}
"""`;
}

function asForm(value: unknown, itemNo: number, which: "pre" | "post"): TestForm {
	if (!value || typeof value !== "object") throw new Error(`item ${itemNo}: ${which} is missing`);
	const v = value as { stem?: unknown; options?: unknown };
	if (typeof v.stem !== "string" || v.stem.trim() === "") {
		throw new Error(`item ${itemNo}: ${which}.stem is empty`);
	}
	if (!Array.isArray(v.options)) throw new Error(`item ${itemNo}: ${which}.options is missing`);

	const options = v.options.map((raw, i) => {
		const o = raw as { text?: unknown; correct?: unknown; misconception?: unknown; explanation?: unknown };
		const text = typeof o.text === "string" ? o.text.trim() : "";
		if (!text) throw new Error(`item ${itemNo}: ${which} option ${i + 1} has no text`);
		return {
			id: `i${itemNo}o${i + 1}`,
			text,
			correct: o.correct === true,
			misconception: typeof o.misconception === "string" ? o.misconception.trim() : undefined,
			explanation: typeof o.explanation === "string" ? o.explanation.trim() : undefined,
		};
	});

	return { stem: v.stem.trim(), options };
}

/**
 * Parse and normalise the model's reply into stable ids.
 * `offset` keeps ids unique when items arrive in batches.
 */
export function parseItems(value: unknown, offset = 0): DraftItems {
	const v = value as { items?: unknown };
	if (!Array.isArray(v.items)) throw new Error("JSON is missing items[]");

	const items: TestItem[] = v.items.map((raw, i) => {
		const itemNo = offset + i + 1;
		const o = raw as { topic?: unknown; pre?: unknown; post?: unknown };
		const topic = typeof o.topic === "string" ? o.topic.trim() : "";
		if (!topic) throw new Error(`item ${itemNo}: topic is empty`);
		return {
			id: `i${itemNo}`,
			topic,
			pre: asForm(o.pre, itemNo, "pre"),
			post: asForm(o.post, itemNo, "post"),
		};
	});

	return { items };
}

/** Quality gate. Returns the reasons a draft cannot be used. */
export function validateItems(draft: DraftItems): string[] {
	const problems: string[] = [];

	if (draft.items.length !== 5) problems.push(`expected 5 items, got ${draft.items.length}`);

	for (const item of draft.items) {
		for (const which of ["pre", "post"] as const) {
			const form = item[which];
			if (form.options.length !== 4) {
				problems.push(`${item.id}.${which}: expected 4 options, got ${form.options.length}`);
			}
			const correct = form.options.filter((o) => o.correct);
			if (correct.length !== 1) {
				problems.push(`${item.id}.${which}: ${correct.length} correct options (need exactly 1)`);
			}
			for (const option of form.options) {
				if (option.correct) continue;
				if (!option.misconception) problems.push(`${item.id}.${which}.${option.id}: missing misconception`);
				if (!option.explanation) problems.push(`${item.id}.${which}.${option.id}: missing explanation`);
			}
			const texts = form.options.map((o) => o.text.toLowerCase());
			if (new Set(texts).size !== texts.length) {
				problems.push(`${item.id}.${which}: duplicate option text`);
			}
		}

		if (item.pre.stem.toLowerCase() === item.post.stem.toLowerCase()) {
			problems.push(`${item.id}: pre and post stems are identical — parallel forms needed`);
		}
	}

	return problems;
}

/** Cell for one answer. Only confident+wrong is a misconception. */
export function answerCell(correct: boolean, confidence: Confidence): AnswerCell {
	if (correct) return confidence === "confident" ? "mastery" : "lucky";
	return confidence === "confident" ? "misconception" : "unknown";
}

/**
 * Boundary guards. The items arrive back from the browser, so scoring must
 * reject a malformed payload before touching it rather than trusting a cast.
 */
export function isTestItem(value: unknown): value is TestItem {
	if (!isRecord(value)) return false;
	if (typeof value.id !== "string" || typeof value.topic !== "string") return false;
	return (["pre", "post"] as const).every((key) => {
		const form = value[key];
		if (!isRecord(form) || typeof form.stem !== "string" || !Array.isArray(form.options)) {
			return false;
		}
		return form.options.every(
			(option: unknown) =>
				isRecord(option) &&
				typeof option.id === "string" &&
				typeof option.text === "string" &&
				typeof option.correct === "boolean",
		);
	});
}

/**
 * The item set as the browser receives it: options carry `id` and `text` only, because the
 * correct one is the answer. Scoring resolves the full set from `lesson_session` by this
 * projection's fingerprint (`lib/sessions.ts`).
 */
export function isIssuedItem(value: unknown): boolean {
	if (!isRecord(value)) return false;
	if (typeof value.id !== "string" || typeof value.topic !== "string") return false;
	return (["pre", "post"] as const).every((key) => {
		const form = value[key];
		if (!isRecord(form) || typeof form.stem !== "string" || !Array.isArray(form.options)) return false;
		return form.options.every(
			(option: unknown) =>
				isRecord(option) && typeof option.id === "string" && typeof option.text === "string",
		);
	});
}

export function isTestAnswer(value: unknown): value is TestAnswer {
	if (!isRecord(value)) return false;
	if (typeof value.itemId !== "string" || typeof value.optionId !== "string") return false;
	return value.confidence === "confident" || value.confidence === "unsure";
}

/**
 * Score one form. `answers` must cover every item exactly once; anything else
 * is a caller bug, not a learner result, so it throws.
 */
export function scoreTest(
	items: TestItem[],
	form: "pre" | "post",
	answers: TestAnswer[],
): TestScore {
	if (items.length === 0) throw new Error("no items to score");

	const byItem = new Map<string, TestAnswer>();
	for (const answer of answers) {
		if (byItem.has(answer.itemId)) throw new Error(`duplicate answer for ${answer.itemId}`);
		byItem.set(answer.itemId, answer);
	}

	const results: TestItemResult[] = items.map((item) => {
		const answer = byItem.get(item.id);
		if (!answer) throw new Error(`missing answer for ${item.id}`);

		const options = (form === "pre" ? item.pre : item.post).options;
		const chosen = options.find((o) => o.id === answer.optionId);
		if (!chosen) throw new Error(`option ${answer.optionId} is not part of ${item.id}.${form}`);

		const correctOption = options.find((o) => o.correct);
		if (!correctOption) throw new Error(`${item.id}.${form} has no correct option`);

		const correct = chosen.correct;
		const cell = answerCell(correct, answer.confidence);
		const feedback =
			correct || !chosen.misconception
				? null
				: `${chosen.misconception}: ${chosen.explanation ?? ""}`.trim();

		return {
			itemId: item.id,
			topic: item.topic,
			cell,
			correct,
			chosen,
			correctOption,
			feedback,
		};
	});

	const count = (cell: AnswerCell) => results.filter((r) => r.cell === cell).length;
	const correct = results.filter((r) => r.correct).length;

	return {
		form,
		items: results,
		correct,
		total: results.length,
		mastery: count("mastery"),
		lucky: count("lucky"),
		misconception: count("misconception"),
		unknown: count("unknown"),
	};
}
