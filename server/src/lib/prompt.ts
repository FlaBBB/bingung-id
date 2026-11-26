/**
 * Extraction prompt. Versioned: bump PROMPT_VERSION whenever the text changes.
 * Stored alongside every generated map so a map traces to the prompt that made it.
 */

export const PROMPT_VERSION = "extract-1";

export function buildExtractPrompt(transcript: string): string {
	return `You extract a concept map from a lecturer's transcript for a Kit-Build learning system.

Return STRICT JSON only, no markdown fence, no commentary, matching exactly:
{
  "concepts": [{"key": "c1", "label": "..."}],
  "propositions": [{"concept": "c1", "link": "...", "to": "c2"}]
}

Rules:
- 6 to 10 concepts. After the array, stop. Do not add prose.
- Each label is a short noun phrase using the lecturer's own wording. Keep the transcript's language (Indonesian stays Indonesian).
- "link" is a short verb phrase, e.g. "mewarisi", "adalah", "dibutuhkan untuk", "menghasilkan".
- Every proposition is concept -> link -> concept. Both ends must be a key that exists in "concepts".
- If a relation's object is not a concept, split it into its own concept rather than stuffing it into the link.
- Prefer relations the lecturer actually states. Do not invent concepts absent from the transcript.
- Minimum 6 propositions.

TRANSCRIPT:
"""
${transcript}
"""`;
}
