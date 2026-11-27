import { isRecord } from "@/lib/guards";
import type { TestItem, TestScore } from "@/lib/types";

/**
 * Guards for the two item payloads that cross the network. The server validates
 * again before scoring; this side only refuses to render a shape it cannot read.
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
			(option) =>
				isRecord(option) &&
				typeof option.id === "string" &&
				typeof option.text === "string" &&
				typeof option.correct === "boolean",
		);
	});
}

export function isTestScore(value: unknown): value is TestScore {
	return (
		isRecord(value) &&
		(value.form === "pre" || value.form === "post") &&
		Array.isArray(value.items) &&
		typeof value.correct === "number" &&
		typeof value.total === "number"
	);
}

export const ITEMS_DISCLAIMER = "Items drafted by AI, not verified by a lecturer.";
