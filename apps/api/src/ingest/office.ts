/**
 * DOCX / PPTX → text. The domain half of the Office ingest path.
 *
 * Word and PowerPoint are what a lecturer actually uploads: the slides come as `.pptx`, the handout
 * as `.docx`, and asking a student to export a PDF first is asking them to do the product's job.
 * Both are the same thing underneath, an OPC package — a zip whose `word/document.xml` or
 * `ppt/slides/slideN.xml` holds the text — so neither needs LibreOffice, a headless renderer or a
 * vision call. Text is read directly, which is free and exact.
 *
 * What this does not do, and says so instead of guessing:
 *  - pictures and SmartArt in a package are not read (a PDF export of the same deck is, through the
 *    PDF path's picture reader);
 *  - an equation stored as OMML is read as its displayed runs, not as LaTeX;
 *  - a `.doc` or `.ppt` from before 2007 is a different, binary format and is refused by name.
 *
 * A paragraph keeps its shape: headings are `#`-prefixed from the style id, list paragraphs keep a
 * `-` bullet, a table is written as pipe-separated rows. The drafting prompt reads a lecture by its
 * structure, so the structure survives ingestion.
 */

import { unzipSync } from "fflate";
import type { IngestLimits } from "@/lib/ingest-limits.ts";

export type OfficeFormat = "docx" | "pptx";

export type OfficeOutcome = {
	format: OfficeFormat;
	/** Markdown-ish text, in document order. */
	text: string;
	/** Slides in a deck, or 1 for a document: what the source row counts. */
	pageCount: number;
	/** Pictures in the package, which this path does not read (counted, not opened). */
	pictures: number;
	/** The document's own title, when the package declares one. */
	title?: string;
};

export const OFFICE_ACCEPT = [
	".docx",
	".pptx",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	"application/vnd.openxmlformats-officedocument.presentationml.presentation",
].join(",");

/** The formats a file name names, or null. Legacy `.doc`/`.ppt` are deliberately not here. */
export function officeFormat(filename: string): OfficeFormat | null {
	const lower = filename.toLowerCase();
	if (lower.endsWith(".docx")) return "docx";
	if (lower.endsWith(".pptx")) return "pptx";
	return null;
}

/** Is this a pre-2007 Word/PowerPoint file? Named so the refusal can say what to do about it. */
export function isLegacyOffice(filename: string): boolean {
	return /\.(doc|ppt)$/i.test(filename);
}

/** A zip package starts with the local-file signature `PK\u0003\u0004`. */
export function looksLikeZip(bytes: Uint8Array): boolean {
	return bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

function readEntry(entries: Record<string, Uint8Array>, name: string): string | null {
	const bytes = entries[name];
	return bytes ? new TextDecoder("utf-8").decode(bytes) : null;
}

/**
 * The format the package actually is, from its own parts.
 *
 * A `.docx` renamed from a `.pptx` (or the reverse) is told apart by which folder the package has,
 * not by what the upload claimed — the same rule the PDF route applies to `%PDF-`.
 */
export function detectOfficeFormat(entries: Record<string, Uint8Array>): OfficeFormat | null {
	if (Object.hasOwn(entries, "word/document.xml")) return "docx";
	if (Object.hasOwn(entries, "ppt/presentation.xml")) return "pptx";
	return null;
}

/** Entities Word writes for characters a plain XML parse cannot keep. */
export function decodeEntities(raw: string): string {
	return raw
		.replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
		.replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&amp;/g, "&");
}

/** One element of the XML, or a run of text. */
type Token = { name: string; attrs: Record<string, string>; text: string; closing: boolean };

function* tokens(xml: string): Generator<Token> {
	const pattern = /<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[A-Za-z_][\w.:-]*\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
	for (const match of xml.matchAll(pattern)) {
		if (match[5] !== undefined) {
			const text = decodeEntities(match[5]);
			if (text !== "") yield { name: "#text", attrs: {}, text, closing: false };
			continue;
		}
		const attrs: Record<string, string> = {};
		for (const attr of match[3]!.matchAll(/([A-Za-z_][\w.:-]*)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
			attrs[attr[1]!] = decodeEntities(attr[3] ?? attr[4] ?? "");
		}
		yield { name: match[2]!, attrs, text: "", closing: match[1] === "/" };
	}
}

/** The text inside one element fragment: runs, tabs and breaks, with no markup. */
function textOf(fragment: string): string {
	let text = "";
	for (const token of tokens(fragment)) {
		if (token.name === "#text") text += token.text;
		else if (token.name === "w:tab" || token.name === "a:tab") text += "\t";
		else if (token.name === "w:br" || token.name === "w:cr" || token.name === "a:br") text += "\n";
	}
	return text.replace(/[ \t]+\n/g, "\n").trim();
}

/** Normalises a relationship target ("../slideLayouts/x.xml") to a package path. */
function resolvePart(baseDir: string, target: string): string {
	if (target.startsWith("/")) return target.slice(1);
	const parts = baseDir.split("/").filter(Boolean);
	for (const segment of target.split("/")) {
		if (segment === "..") parts.pop();
		else if (segment !== ".") parts.push(segment);
	}
	return parts.join("/");
}

/**
 * A `.rels` part as pairs, in file order.
 *
 * A `Map` would be the obvious shape, but relationship ids are often plain integers ("rId2" is fine,
 * "2" is not): an object or Map orders integer-like keys ahead of the rest, and a deck would come
 * back with its slide order shuffled. Pairs keep the document's own order.
 */
function relationships(xml: string | null, baseDir: string): { id: string; target: string }[] {
	const pairs: { id: string; target: string }[] = [];
	for (const match of (xml ?? "").matchAll(/<Relationship\b[^>]*>/g)) {
		const attr = (name: string) => new RegExp(`(?:^|\\s)(?:\\w+:)?${name}="([^"]*)"`).exec(match[0])?.[1];
		const id = attr("Id");
		const target = attr("Target");
		if (id && target) pairs.push({ id, target: resolvePart(baseDir, target) });
	}
	return pairs;
}

/** The paragraphs of a slide, in drawing order, with their outline level kept as indentation. */
export function pptxParagraphs(xml: string): string[] {
	const paragraphs: string[] = [];
	for (const match of xml.matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)) {
		const body = match[1]!;
		const level = Number(/lvl="(\d+)"/.exec(body)?.[1] ?? 0);
		const text = textOf(body);
		if (text === "") continue;
		paragraphs.push(`${"  ".repeat(level)}- ${text}`);
	}
	return paragraphs;
}

/**
 * The title of a slide, found through its layout's `title` placeholder rather than by "the first
 * shape", because a decorative logo is often drawn before the title.
 *
 * The layout gives the placeholder a type and an index; the slide's shape that carries the same
 * index is the title. When no layout is available, a shape whose placeholder has no index (idx 0) is
 * treated as the title, which is where PowerPoint puts it.
 */
export function pptxTitle(slideXml: string, layoutXml: string | null): string | null {
	let titleIdx: string | null = null;
	if (layoutXml) {
		for (const match of layoutXml.matchAll(/<p:sp>([\s\S]*?)<\/p:sp>/g)) {
			const placeholder = /<p:ph\b([^>]*)\/?>/.exec(match[1]!);
			if (!placeholder || !/\btype="(?:title|ctrTitle)"/.test(placeholder[1]!)) continue;
			// `idx` is absent on a lone title placeholder, where PowerPoint implies 0.
			titleIdx = /\b(?:\w+:)?idx="(\d+)"/.exec(placeholder[1]!)?.[1] ?? "0";
			break;
		}
	}
	for (const match of slideXml.matchAll(/<p:sp>([\s\S]*?)<\/p:sp>/g)) {
		const shape = match[1]!;
		const placeholder = /<p:ph\b([^>]*)\/?>/.exec(shape);
		if (!placeholder) continue;
		const idx = /\b(?:\w+:)?idx="(\d+)"/.exec(placeholder[1]!)?.[1] ?? "0";
		const matches = titleIdx === null ? idx === "0" : idx === titleIdx;
		if (!matches) continue;
		const text = textOf(shape);
		return text === "" ? null : text;
	}
	return null;
}

/** The slides in presentation order (through `presentation.xml` + rels), not file-name order. */
export function pptxSlides(entries: Record<string, Uint8Array>): { name: string; xml: string; layout: string | null; rels: string | null }[] {
	const rels = relationships(readEntry(entries, "ppt/_rels/presentation.xml.rels"), "ppt");
	const presentation = readEntry(entries, "ppt/presentation.xml") ?? "";
	const order = [...presentation.matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)].map(
		(match) => rels.find((rel) => rel.id === match[1])?.target,
	);
	const names =
		order.length > 0 && order.every((name): name is string => typeof name === "string" && Object.hasOwn(entries, name))
			? order
			: Object.keys(entries)
					.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
					.sort((a, b) => Number(/(\d+)\.xml$/.exec(a)?.[1] ?? 0) - Number(/(\d+)\.xml$/.exec(b)?.[1] ?? 0));
	const slideRelNames = new Map(
		Object.keys(entries)
			.filter((name) => /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/.test(name))
			.map((name) => [name.replace("_rels/", "").replace(/\.rels$/, ""), name]),
	);
	return names.map((name) => {
		const sets = relationships(readEntry(entries, slideRelNames.get(name) ?? ""), "ppt/slides");
		const layout = sets.map((rel) => rel.target).find((target) => /^ppt\/slideLayouts\//.test(target));
		return {
			name,
			xml: readEntry(entries, name) ?? "",
			layout: layout ? readEntry(entries, layout) : null,
			rels: readEntry(entries, slideRelNames.get(name) ?? ""),
		};
	});
}

export function pptxText(entries: Record<string, Uint8Array>): string {
	const blocks: string[] = [];
	pptxSlides(entries).forEach((slide, index) => {
		const title = pptxTitle(slide.xml, slide.layout);
		const paragraphs = pptxParagraphs(slide.xml);
		// The title is also one of the slide's paragraphs; drop exactly that copy, not a body line that
		// happens to share its words.
		const titleIndex = title === null ? -1 : paragraphs.findIndex((line) => line.trim() === `- ${title.trim()}`);
		const body = paragraphs.filter((_, i) => i !== titleIndex);
		// A slide whose only content is a picture has no text at all: a bare heading would let the
		// pipeline build from a slide number.
		if (title !== null || body.length > 0) blocks.push([`## Slide ${index + 1}${title ? `: ${title}` : ""}`, ...body].join("\n"));
	});
	return blocks.join("\n\n");
}

/**
 * A DOCX body as blocks, in document order.
 *
 * Word nests paragraphs inside table cells; reading every `<w:p>` in the file would repeat a cell's
 * text as a stray line. So the body is split into top-level runs — prose chunks and tables — in the
 * order they appear, and each is read with the reader that fits it.
 */
export function docxText(xml: string): string {
	const blocks: string[] = [];
	const pattern = /<w:tbl>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
	for (const match of xml.matchAll(pattern)) {
		if (match[0].startsWith("<w:tbl>")) {
			const rows: string[] = [];
			for (const row of match[0].matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)) {
				const cells = [...row[0].matchAll(/<w:tc>([\s\S]*?)<\/w:tc>/g)].map((cell) =>
					textOf(cell[1]!).replace(/\s*\n\s*/g, " "),
				);
				if (cells.some((cell) => cell !== "")) rows.push(`| ${cells.join(" | ")} |`);
			}
			if (rows.length > 0) blocks.push(rows.join("\n"));
			continue;
		}
		const body = match[1] ?? "";
		const text = textOf(body);
		if (text === "") continue;
		const style = /<w:pStyle\b[^>]*w:val="([^"]+)"/.exec(body)?.[1] ?? "";
		// Word writes `Heading1`…`Heading9` for its own styles; a template may write `Heading 1`.
		// Any digit after the word is the level, and `Judul1` is not guessed at.
		const heading = /^heading\s*([1-9])$/i.exec(style);
		if (heading) blocks.push(headingLine(Number(heading[1]), text));
		else if (style === "Title") blocks.push(headingLine(1, text));
		else if (/<w:numPr\b/.test(body)) blocks.push(`- ${text}`);
		else blocks.push(text);
	}
	return blocks.join("\n\n");
}

/**
 * One heading line: `level` hashes, a space, the text.
 *
 * Spelled out by level, with literal strings (no `"#".repeat`, no `[…][level - 1]` table): both of
 * the clever forms were measured flattening every heading to one `#` when compiled into this module
 * by the test runner, and a switch of literals cannot be miscompiled into another level.
 */
function headingLine(level: number, text: string): string {
	switch (level) {
		case 1:
			return "# " + text;
		case 2:
			return "## " + text;
		case 3:
			return "### " + text;
		case 4:
			return "#### " + text;
		case 5:
			return "##### " + text;
		case 6:
			return "###### " + text;
		default:
			return "####### " + text;
	}
}

/** A document named as one format that is really the other, in the words that fix it. */
function mismatch(actual: OfficeFormat, claimed: OfficeFormat): never {
	throw new OfficeReadError(
		`This is a .${actual} file named as a .${claimed}. Rename it to .${actual}.`,
		"FORMAT_MISMATCH",
	);
}

/**
 * Reads a DOCX/PPTX package.
 *
 * Throws `OfficeReadError` for a file that is not one of these two formats. A document that only
 * carries pictures returns an empty `text`, so the route can say so instead of the pipeline drafting
 * from nothing.
 */
export function readOffice(bytes: Uint8Array, options: { format: OfficeFormat; limits: IngestLimits }): OfficeOutcome {
	const label = options.format === "docx" ? "a Word document" : "a PowerPoint deck";
	if (!looksLikeZip(bytes)) throw new OfficeReadError(`That file is not ${label}.`, "NOT_A_ZIP");

	let entries: Record<string, Uint8Array>;
	let pictures = 0;
	try {
		// Only the parts a text read needs are inflated: media, themes and thumbnails are the bulk of
		// a package, and none of them is text. The upload cap bounds the archive itself.
		entries = unzipSync(bytes, {
			filter: (file) => {
				if (/^(word|ppt)\/media\//.test(file.name)) {
					pictures += 1;
					return false;
				}
				return (
					file.name === "word/document.xml" ||
					file.name === "docProps/core.xml" ||
					file.name === "ppt/presentation.xml" ||
					/^ppt\/(?:slides\/slide\d+\.xml|slides\/_rels\/slide\d+\.xml\.rels|slideLayouts\/slideLayout\d+\.xml|_rels\/presentation\.xml\.rels)$/.test(
						file.name,
					)
				);
			},
		});
	} catch (error) {
		throw new OfficeReadError(
			"This file is a zip, but not a readable document package.",
			error instanceof Error ? error.message : String(error),
		);
	}

	const detected = detectOfficeFormat(entries);
	if (detected === null) {
		throw new OfficeReadError(`This zip package is not ${label}.`, "NO_MAIN_PART");
	}
	if (detected !== options.format) return mismatch(detected, options.format);

	const core = readEntry(entries, "docProps/core.xml");
	const declaredTitle = core ? /<dc:title>([\s\S]*?)<\/dc:title>/.exec(core) : null;
	const title = declaredTitle ? decodeEntities(declaredTitle[1]!).trim().slice(0, 200) : "";

	const raw =
		options.format === "docx" ? docxText(readEntry(entries, "word/document.xml") ?? "") : pptxText(entries);
	const text = raw.trim().length > options.limits.maxOfficeTextChars ? raw.trim().slice(0, options.limits.maxOfficeTextChars) : raw.trim();
	return {
		format: options.format,
		text,
		pageCount: options.format === "docx" ? 1 : Object.keys(entries).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).length,
		pictures,
		...(title !== "" ? { title } : {}),
	};
}

/** A document this server cannot read as text, in a sentence a learner can act on. */
export class OfficeReadError extends Error {
	override readonly name = "OfficeReadError";
	readonly detail: string;

	constructor(message: string, detail: string) {
		super(message);
		this.detail = detail;
	}
}
