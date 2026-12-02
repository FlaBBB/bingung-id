/**
 * Reading JSON out of a model reply.
 *
 * Vendors wrap JSON in fences and prose ("Here is the JSON:") often enough that every caller used to
 * carry its own strip. One copy, so a fix to the stripping fixes every stage.
 */
export function coerceJson(raw: string): unknown {
	let text = raw.trim();
	const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
	if (fence) text = fence[1]!.trim();

	const first = text.indexOf("{");
	const last = text.lastIndexOf("}");
	if (first === -1 || last === -1 || last < first) throw new Error("response contained no JSON object");
	return JSON.parse(text.slice(first, last + 1));
}
