import { isRecord } from "@/lib/guards";
import type { DiagnosisResponse, ExtractResponse } from "@/lib/types";

/** Guards for API replies that carry a score, so a bad shape never reaches the UI. */
export function isDiagnosisResponse(value: unknown): value is DiagnosisResponse {
	return (
		isRecord(value) &&
		typeof value.score === "number" &&
		typeof value.correct === "number" &&
		typeof value.missing === "number" &&
		typeof value.excessive === "number" &&
		Array.isArray(value.items) &&
		typeof value.disclaimer === "string" &&
		typeof value.totalGoalPropositions === "number"
	);
}

/** A reply is readable when it carries a draft field; map/kit are null exactly when it was rejected. */
export function isExtractResponse(value: unknown): value is ExtractResponse {
	return (
		isRecord(value) &&
		(value.draft === null || isRecord(value.draft)) &&
		(value.map === null || isRecord(value.map)) &&
		(value.kit === null || isRecord(value.kit)) &&
		typeof value.model === "string" &&
		typeof value.promptVersion === "string" &&
		Array.isArray(value.problems)
	);
}
