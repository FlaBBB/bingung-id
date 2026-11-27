/**
 * Canonical runtime guards for values that cross a boundary this app does not
 * control: localStorage blobs and JSON replies. One definition, imported
 * everywhere, so a shape change is a one-file edit.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}
