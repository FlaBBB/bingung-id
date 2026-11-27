/**
 * Extraction prompts. Versioned: bump PROMPT_VERSION whenever the text changes.
 *
 * Two stages, not one: the literature on automated concept-map extraction finds
 * that decomposing the task (concepts first, relations restricted to those
 * concepts) beats a single end-to-end prompt, and that relation extraction is
 * the weakest link (Galletti, Blin & Ilkou, LDK 2025).
 *
 * Every relation must carry a verbatim evidence span. A relation the transcript
 * does not contain is a hallucination, and the server drops it before the map
 * is built.
 */

export const PROMPT_VERSION = "extract-3";

export function buildConceptPrompt(transcript: string, problems: string[] = []): string {
	const repair =
		problems.length > 0
			? `\n\nREPAIR: your previous concept list was rejected for:\n- ${problems.join("\n- ")}\nReturn a corrected list that fixes exactly these problems.`
			: "";

	return `You extract the CONCEPTS a lecturer actually explains in the transcript below.

Return STRICT JSON only, no markdown fence, no commentary:
{ "concepts": [ { "key": "c1", "label": "..." } ] }

Rules:
- 6 to 10 concepts. Stop after the array.
- A concept is a short noun phrase of 1-3 words, using the lecturer's own wording (Indonesian stays Indonesian).
- No full sentences, no trailing punctuation. Labels must be unique, and one idea may appear only once: never return both "Big O" and "Big O notation".
- Keep technical notation exactly as spoken: O(1), O(log N), O(N²), n. Never rewrite a symbol into words.
- Only concepts the transcript names. Do not invent a concept to fill the count.${repair}

TRANSCRIPT:
"""
${transcript}
"""`;
}

export function buildRelationPrompt(
	transcript: string,
	concepts: { key: string; label: string }[],
	problems: string[] = [],
): string {
	const list = concepts.map((concept) => `- ${concept.key}: ${concept.label}`).join("\n");
	const repair =
		problems.length > 0
			? `\n- REPAIR: your previous relation list was rejected for:\n  - ${problems.join("\n  - ")}\n  Fix exactly these problems.`
			: "";

	return `You connect CONCEPTS from one lecturer's transcript into propositions.

Return STRICT JSON only, no markdown fence, no commentary:
{ "propositions": [ { "concept": "c1", "link": "...", "to": "c2", "evidence": "..." } ] }

Rules:
- Use ONLY these keys: 
${list}
- 8 to 12 propositions. Every key above must appear in at least one proposition.
- "link" is a 1-3 word verb phrase in the transcript's language ("mewarisi", "adalah", "dibutuhkan untuk"). Never a sentence.
- "evidence" MUST be copied verbatim from the transcript: the sentence or clause (8-25 words) that states this relation. Do not paraphrase, do not merge sentences.
- The evidence must name BOTH concept labels and contain the link verb itself. If the sentence does not mention both concepts, it is not evidence for this proposition.
- At most 2 propositions may share the same link verb; vary the verbs the lecture actually uses.
- Do not point more than half of the propositions at one concept. A map where everything flows into one hub says very little.
- Never use introductions, greetings, "di video ini", channel/meta talk, or summaries of the video as evidence. Extract teaching content only.
- Never repeat the same triple. Prefer relations the lecturer states explicitly; if the transcript does not state it, leave it out.
- Keep one connected map: relate concepts through the lecture's central idea.${repair}

TRANSCRIPT:
"""
${transcript}
"""`;
}
