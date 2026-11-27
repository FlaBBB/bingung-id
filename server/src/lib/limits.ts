/** Transcript bounds shared by both drafting routes. */
export const MIN_TRANSCRIPT = 40;

/**
 * One message for both routes, so a client can rely on the wording.
 * The upper bound is a policy limit (LLM cost and context), not a parser limit.
 */
export function transcriptProblem(text: string, max: number): string | null {
	if (text.length < MIN_TRANSCRIPT) {
		return `transcript too short — at least ${MIN_TRANSCRIPT} characters are needed`;
	}
	if (text.length > max) {
		return `transcript too long — the limit is ${max} characters (set MAX_TRANSCRIPT_CHARS to raise it)`;
	}
	return null;
}
