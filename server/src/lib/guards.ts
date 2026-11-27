/** Canonical guard for values this process did not construct (JSON bodies, model replies). */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}
