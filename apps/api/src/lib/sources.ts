/**
 * Material a request is built from: one or more sources, kept apart.
 *
 * The pipeline has always taken one transcript. A learner, though, records the lecture, downloads
 * the slides and pastes notes — one request, several materials, one map. The mistake to avoid is
 * concatenating them into one blob before the pipeline sees them: then an evidence span "proven"
 * by `transcript.includes(...)` can be proven by a *different* source that happens to contain the
 * same words, and a 24k-character slice keeps whatever source sorted first.
 *
 * So a source stays a source all the way down. What the prompt gets is the sources rendered as
 * labelled blocks, and grounding is checked against the block an evidence span claims to come from.
 */

/**
 * What a source was read from.
 *
 * The first three are the original ingest paths; `image`, `docx` and `pptx` were added when the
 * source screen grew a photo and an Office drop. They are separate kinds rather than "pdf" or "text"
 * because the provenance a learner sees has to be true: a slide read out of a .pptx costs no model
 * call, and a photo costs one, so the two cannot share a label. The kind is stored inside the
 * material JSON, so adding one is not a table migration; a stored row from before this list still
 * parses, and an unknown kind is refused with the list spelled out.
 */
export const SOURCE_KINDS = ["audio", "pdf", "text", "image", "docx", "pptx"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

/** One piece of material a learner attached to the request. */
export type Source = {
	/** Stable within one request: "s1", "s2"… Used in prompts and in the reply. */
	id: string;
	kind: SourceKind;
	/** What the learner recognises: a file name, or "Pasted text". Shown, never parsed. */
	label: string;
	text: string;
};

/** Bounds for one request, split so that "how much may be attached" and "how much is mapped" differ. */
export type SourceLimits = {
	/** Total characters across every source: what a learner may attach at once. */
	maxInputChars: number;
	/** Characters that reach one build: the material actually focused on. */
	maxWorkingChars: number;
	/** Sources per request; a request is a lecture, not a course. */
	maxSources: number;
	/** Characters in one source. */
	maxSourceChars: number;
};

/** Where a source text came from, for the honesty notes the UI shows. */
export type SourceOrigin = {
	kind: SourceKind;
	label: string;
};

const KIND_LABEL: Record<SourceKind, string> = {
	audio: "audio",
	pdf: "pdf",
	text: "text",
	image: "image",
	docx: "docx",
	pptx: "pptx",
};

/** A sentence a learner can act on, or null when the sources are usable. */
export type SourceProblem = { status: number; error: string; hint?: string };

export function isSourceKind(value: unknown): value is SourceKind {
	return typeof value === "string" && (SOURCE_KINDS as readonly string[]).includes(value);
}

/** Normalises a client payload: trims text, renumbers ids, drops empty sources. */
export type ParsedSources = { sources: Source[]; totalChars: number };

/**
 * Reads the sources out of a request body. Bad shapes are a 400 with a sentence, never a crash:
 * a client that sends `{ sources: [] }` typed nothing, and a client that sends `{ transcript }`
 * from the old multi-request UI is told what the new shape is.
 */
export function parseSources(input: unknown, limits: SourceLimits): ParsedSources | SourceProblem {
	if (Array.isArray(input)) {
		return { status: 400, error: "The request has no source list.", hint: 'Send { "sources": [{ kind, label, text }] }.' };
	}
	const record = input as { sources?: unknown; transcript?: unknown };
	if (record.sources === undefined && typeof record.transcript === "string") {
		return {
			status: 400,
			error: "This server now expects a source list, not a single transcript.",
			hint: 'Send { "sources": [{ "kind": "text", "label": "…", "text": "…" }] }.',
		};
	}
	if (!Array.isArray(record.sources)) {
		return { status: 400, error: "The request is missing its source list.", hint: 'Send { "sources": [{ kind, label, text }] }.' };
	}
	if (record.sources.length === 0) {
		return { status: 400, error: "No material was attached.", hint: "Add a recording, slides, a photo or some text first." };
	}
	if (record.sources.length > limits.maxSources) {
		return { status: 400, error: `At most ${limits.maxSources} sources can be attached to one request.` };
	}

	// The request cap is checked first: it is the limit a learner can act on ("remove a source"),
	// while a single oversized source is the operator's setting to raise.
	const rawLengths = record.sources.map((raw) => {
		const item = raw as { text?: unknown };
		return typeof item.text === "string" ? item.text.trim().length : 0;
	});
	const rawTotal = rawLengths.reduce((sum, n) => sum + n, 0);
	if (rawTotal > limits.maxInputChars) {
		return {
			status: 413,
			error: `The material is ${rawTotal.toLocaleString("en")} characters; one request accepts up to ${limits.maxInputChars.toLocaleString("en")}.`,
			hint: "Remove a source, or raise MAX_INPUT_CHARS on the server.",
		};
	}

	const sources: Source[] = [];
	const problems: string[] = [];
	record.sources.forEach((raw, index) => {
		const item = raw as { kind?: unknown; label?: unknown; text?: unknown };
		const text = typeof item.text === "string" ? item.text.trim() : "";
		if (text === "") {
			problems.push(`source ${index + 1} is empty`);
			return;
		}
		if (!isSourceKind(item.kind)) {
			problems.push(`source ${index + 1} has kind "${String(item.kind)}"; use one of: ${SOURCE_KINDS.join(", ")}`);
			return;
		}
		if (text.length > limits.maxSourceChars) {
			problems.push(`source ${index + 1} is ${text.length} characters; one source may hold ${limits.maxSourceChars}`);
			return;
		}
		const label = typeof item.label === "string" && item.label.trim() !== "" ? item.label.trim().slice(0, 120) : `Source ${index + 1}`;
		sources.push({ id: `s${sources.length + 1}`, kind: item.kind, label, text });
	});

	if (problems.length > 0) return { status: 400, error: problems.join("; ") };
	if (sources.length === 0) return { status: 400, error: "No material was attached.", hint: "Add a recording, a PDF, or some text first." };

	const totalChars = sources.reduce((sum, source) => sum + source.text.length, 0);
	if (totalChars > limits.maxInputChars) {
		return {
			status: 413,
			error: `The material is ${totalChars.toLocaleString("en")} characters; one request accepts up to ${limits.maxInputChars.toLocaleString("en")}.`,
			hint: "Remove a source, or raise MAX_INPUT_CHARS on the server.",
		};
	}
	return { sources, totalChars };
}

/** Stand-in for the transcript when only a count is needed (word counts, sizing). */
export function totalWords(sources: Source[]): number {
	return sources.reduce((sum, source) => sum + source.text.trim().split(/\s+/).length, 0);
}

/**
 * The material one build works on: every source, or only the parts the learner focused.
 *
 * With no focus this is the whole request. With a focus it is the same sources, restricted —
 * which is why `focus` cannot be a string search: a topic is matched by the model, not by the
 * client, and arrives here already as the characters that belong to it.
 */
export type WorkingSet = {
	/** Characters that reach the prompt and the rubric. */
	sources: Source[];
	chars: number;
	/** Set when the material was cut to the working limit, so the reply can say so honestly. */
	truncated: boolean;
};

/**
 * Builds the working set.
 *
 * A request may carry 256k characters of material, but a concept map of 10–20 nodes cannot
 * represent a whole semester: mapping all of it would silently drop most of the lecture. The
 * working set is therefore capped, and the cut is reported rather than hidden (`truncated`), so
 * the UI can tell the learner the map covers part of what they attached.
 */
export function workingSet(sources: Source[], limits: SourceLimits): WorkingSet {
	const total = sources.reduce((sum, source) => sum + source.text.length, 0);
	if (total <= limits.maxWorkingChars) return { sources, chars: total, truncated: false };

	// Every source keeps at least `minimum`, so a deck that explains the recording is never
	// squeezed out entirely; the rest of the budget is shared in proportion to size.
	const minimum = Math.min(1_000, Math.floor(limits.maxWorkingChars / sources.length));
	const shareable = limits.maxWorkingChars - minimum * sources.length;
	const allowances = new Map<string, number>();
	for (const source of sources) {
		const fair = Math.floor(shareable * (source.text.length / total));
		allowances.set(source.id, Math.min(source.text.length, minimum + fair));
	}

	// Rounding leaves a few characters unspent; give them to the largest sources that can use them.
	let spent = [...allowances.values()].reduce((sum, n) => sum + n, 0);
	let slack = limits.maxWorkingChars - spent;
	const byHeadroom = [...sources].sort((a, b) => b.text.length - a.text.length);
	while (slack > 0) {
		let grown = false;
		for (const source of byHeadroom) {
			const current = allowances.get(source.id)!;
			if (current >= source.text.length) continue;
			const step = Math.min(slack, source.text.length - current);
			allowances.set(source.id, current + step);
			slack -= step;
			grown = true;
			if (slack <= 0) break;
		}
		if (!grown) break;
	}

	const kept = sources.map((source) => {
		const allowance = allowances.get(source.id)!;
		return { ...source, text: allowance >= source.text.length ? source.text : source.text.slice(0, allowance).trimEnd() };
	});
	spent = kept.reduce((sum, source) => sum + source.text.length, 0);
	return { sources: kept, chars: spent, truncated: spent < total };
}

/** One source as a prompt block: labelled, fenced, and in the learner's order. */
export function renderSourceBlock(source: Source): string {
	return `SOURCE ${source.id} (${KIND_LABEL[source.kind]}: ${source.label}):\n"""\n${source.text}\n"""`;
}

/** All sources as prompt material. The separation is the point: grounding is checked per block. */
export function renderSources(sources: Source[]): string {
	return sources.map(renderSourceBlock).join("\n\n");
}

/**
 * The exact material for one source, normalised the way grounding compares it.
 *
 * `pruneUngrounded` lowercases and strips punctuation before `includes`, so the same normalisation
 * is applied here: an evidence span must be found *in its own source*, not merely somewhere in the
 * request.
 */
export function normalisedSourceText(source: Source): string {
	return source.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Normalised text of every source, for a check that only needs "does any source contain this". */
export function normalisedAllText(sources: Source[]): string {
	return normalisedSourceText({ id: "", kind: "text", label: "", text: sources.map((s) => s.text).join("\n") });
}

/**
 * The text a single-source pipeline function expects (sizing, rubric). Sources are joined with a
 * blank line so a word count stays honest; nothing downstream relies on the boundary.
 */
export function joinedText(sources: Source[]): string {
	return sources.map((source) => source.text).join("\n\n");
}

/** Human summary for replies and logs: "2 sources (audio, pdf), 41 200 characters". */
export function describeSources(sources: Source[]): string {
	const kinds = [...new Set(sources.map((source) => KIND_LABEL[source.kind]))].join(", ");
	const chars = sources.reduce((sum, source) => sum + source.text.length, 0);
	return `${sources.length} source${sources.length === 1 ? "" : "s"} (${kinds}), ${chars.toLocaleString("en")} characters`;
}

/**
 * Bounds from the environment.
 *
 * `MAX_INPUT_CHARS` is what a learner may attach; `MAX_WORKING_CHARS` is what one map is
 * asked to represent. They are different limits on purpose: attaching 256k is reasonable,
 * mapping 256k into 10–20 nodes is not.
 */
export function sourceLimitsFromEnv(env: NodeJS.ProcessEnv = process.env): SourceLimits {
	const read = (name: string, fallback: number) => {
		const raw = env[name];
		const parsed = raw === undefined ? Number.NaN : Number.parseInt(raw, 10);
		return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
	};
	return {
		maxInputChars: read("MAX_INPUT_CHARS", 256_000),
		maxWorkingChars: read("MAX_WORKING_CHARS", 60_000),
		maxSources: read("MAX_SOURCES", 8),
		maxSourceChars: read("MAX_SOURCE_CHARS", 120_000),
	};
}

/**
 * The old `{ transcript }` body as one text source.
 *
 * `/app` and the existing tests post a single transcript; they keep working, and the request
 * reports `material.sources: 1` so the reply is still honest about what was mapped.
 */
export function legacySource(transcript: string, limits: SourceLimits): SourceProblem | Source[] {
	const text = transcript.trim();
	if (text.length < 40) {
		return { status: 400, error: `That is ${text.length} characters; at least 40 are needed to draft a map.` };
	}
	if (text.length > limits.maxInputChars) {
		return {
			status: 413,
			error: `The material is ${text.length.toLocaleString("en")} characters; one request accepts up to ${limits.maxInputChars.toLocaleString("en")}.`,
			hint: "Attach less material, or raise MAX_INPUT_CHARS on the server.",
		};
	}
	return [{ id: "s1", kind: "text", label: "Transcript", text }];
}
