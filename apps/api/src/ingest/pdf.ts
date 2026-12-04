/**
 * PDF → text. The domain half of the document ingest path.
 *
 * Layout: `pdfjs-dist` owns the PDF format (parsing, the text layer, rendering a page to pixels);
 * `@napi-rs/canvas` supplies the canvas pdf.js renders into. Neither is a provider — they run in this
 * process. The *provider* is whatever reads the pixels of a page that has no text layer, which is a
 * vision model today and could be an OCR service tomorrow.
 *
 * The page rule (agent-prd §5): a page with a text layer is read from the layer, never re-read by a
 * model — that keeps a digital slide deck free of model cost and model error. A page without one
 * (a scan, a photo of a whiteboard, a slide exported as an image) is sent to the vision capability.
 * If neither yields text, the page is reported as empty rather than guessed at.
 */

// Loaded lazily, on the first PDF: pdf.js wants to load @napi-rs/canvas and its worker by module
// resolution, so the heavy native dependency must never be bundled into the server artifact (the
// build keeps pdfjs-dist and @napi-rs/canvas external). Nothing else in the API pays for them.
type PdfJsModule = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
type CanvasModule = typeof import("@napi-rs/canvas");

let pdfjs: Promise<PdfJsModule> | null = null;
const loadPdfJs = (): Promise<PdfJsModule> => (pdfjs ??= import("pdfjs-dist/legacy/build/pdf.mjs"));
const loadCanvas = (): Promise<CanvasModule> => import("@napi-rs/canvas");
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Tracer } from "@/lib/trace.ts";
import type { IngestLimits } from "@/lib/ingest-limits.ts";
import type { DocumentProvider, PageImage, ProviderCredentials } from "@/providers/contract.ts";

/** The reader is a capability plus its credentials; the PDF reader does not know the vendor. */
export type PageReader = { readPage: DocumentProvider["readPage"]; config: ProviderCredentials; provider: string };

export type PdfPage = {
	number: number;
	/** How the text was obtained, so the UI can say it. */
	source: "text-layer" | "vision" | "empty";
	markdown: string;
	/** Pictures embedded in a slide whose text layer was already read, seen as text (a diagram). */
	imagePages: number;
};

export type PdfOutcome = {
	pages: PdfPage[];
	/** Pages whose text came from the vision capability rather than the text layer. */
	scannedPages: number;
	/** Pages with no text at all, by any route. */
	emptyPages: number;
	/** Pages left unread because the vision budget ran out, rather than because they were blank. */
	skippedVision: number;
	/** Pictures embedded in a text page that were read as text (`imagePages` summed). */
	imagesRead: number;
	/** Embedded pictures found but left unread because the image budget ran out. */
	imagesSkipped: number;
	/** Pages in the whole document. */
	pageCount: number;
	/** Pages actually read in this call. */
	pagesRead: number;
	/** First and last page of the window that was read (1-based, inclusive). */
	from: number;
	to: number;
	/** True when the window did not cover the whole document. */
	truncated: boolean;
	/** The document's own title, when the file declares one. */
	title?: string;
};

/** Below this either side, an embedded picture is a logo, an icon or a rule, not something to read. */
const DEFAULT_MIN_IMAGE_PX = 96;

/**
 * PNG bytes per pixel below which a picture is a fill, not content.
 *
 * A slide's background box is a solid colour: it compresses to about 0.01 bytes per pixel, while a
 * table screenshot lands at 0.18 and a diagram at 0.6. Size alone misleads — on the measured SQL
 * deck the largest pictures were grey rectangles, and the vision model answered "no text" for them
 * after spending a call. Measured across that deck's 35 candidates: fills 0.01, content ≥ 0.14.
 */
const MIN_PICTURE_DENSITY = 0.03;

/** How long the picture stage may spend decoding before it reads what it already has. */
const IMAGE_STAGE_MS = 60_000;

/** A rendering cap: one page is sent at a time, at a resolution that keeps 9pt body text legible. */
const LONGEST_EDGE_PX = 1600;

/** Longest edge a vision model reads reliably; above this the page is downscaled before upload. */
const MAX_EDGE_PX = 2000;

/**
 * Where the standard-14 font data lives, for PDFs that reference fonts without embedding them.
 *
 * Resolved lazily: from source the module sits at `src/playground/ingest/`, from the bundled server
 * at `dist/`, so the relative depth differs. pdfjs-dist is a workspace dependency, so the first of
 * these that exists on disk is the right one.
 */
function standardFontsUrl(): string {
	const candidates = [
		new URL("../../../../../node_modules/pdfjs-dist/standard_fonts/", import.meta.url),
		new URL("../../../../node_modules/pdfjs-dist/standard_fonts/", import.meta.url),
		new URL("../../../node_modules/pdfjs-dist/standard_fonts/", import.meta.url),
	];
	for (const url of candidates) {
		if (existsSync(fileURLToPath(url))) return url.pathname;
	}
	return candidates[0]!.pathname;
}

/** Pages the vision capability reads at once. One Mistral key, a few pages; do not hammer it. */
const VISION_CONCURRENCY = 3;

export type PdfReadOptions = {
	/** The vision capability. Omitted for a source read for evidence: text layer only, no model. */
	reader?: PageReader;
	limits: IngestLimits;
	/** A page whose text layer has fewer characters than this is treated as having none. */
	textLayerMinChars?: number;
	/** How many pages without a text layer may be sent to vision. Default: no limit. */
	maxVisionPages?: number;
	/**
	 * How many pictures embedded in a *text* page may be read as well. Default: none.
	 *
	 * A slide usually has a text layer for its bullets and a picture for its diagram or mind map.
	 * Reading the page as pixels then would re-read the bullets and bill a second call for text
	 * that is already there, so only the picture itself is sent — and only when a caller asked for it.
	 */
	maxImageReads?: number;
	/** A picture smaller than this (in pixels, either side) is decoration: the logo or the divider. */
	minImagePx?: number;
	/** A window of pages to read (1-based, inclusive). Absent reads from the start. */
	pages?: { from: number; to: number };
	/**
	 * Read as much as the page limit allows instead of refusing the document. The web reader
	 * uses this: a 36-page deck is evidence, and taking the first 20 is better than an error.
	 */
	truncate?: boolean;
	signal?: AbortSignal;
	onPage?: (page: PdfPage, total: number) => void;
	tracer?: Tracer;
};

/** Runs at most `limit` promises at once, preserving order. */
async function mapPool<T, R>(items: T[], limit: number, run: (item: T, index: number) => Promise<R>): Promise<R[]> {
	const results = new Array<R>(items.length);
	let next = 0;
	const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
		for (;;) {
			const index = next++;
			if (index >= items.length) return;
			results[index] = await run(items[index]!, index);
		}
	});
	await Promise.all(workers);
	return results;
}

/**
 * Reads a whole PDF. Throws `PdfReadError` for a file pdf.js cannot open (it is not a PDF, or it is
 * encrypted) and for a document over the page limit — both are user-facing conditions.
 */
export async function readPdf(bytes: Uint8Array, options: PdfReadOptions): Promise<PdfOutcome> {
	const minChars = options.textLayerMinChars ?? 24;
	const { getDocument } = await loadPdfJs();
	const task = getDocument({
		data: bytes,
		standardFontDataUrl: standardFontsUrl(),
		// A slide deck embeds its own fonts; the standard-14 table only matters for older PDFs.
		useSystemFonts: false,
	});
	let pdf: Awaited<typeof task.promise>;
	let title: string | undefined;
	try {
		pdf = await task.promise;
	} catch (error) {
		await task.destroy().catch(() => {});
		const detail = error instanceof Error ? error.message : String(error);
		throw new PdfReadError(
			/password/i.test(detail) ? "This PDF is password-protected." : "This file could not be read as a PDF.",
			detail,
		);
	}

	try {
		const total = pdf.numPages;
		const maxPerRead = Math.floor(options.limits.maxPdfPages);
		if (!Number.isFinite(maxPerRead) || maxPerRead < 1) {
			throw new PdfReadError("This server cannot read a PDF right now.", `MAX_PDF_PAGES=${options.limits.maxPdfPages}`);
		}
		// An upload is refused when it is too long (the person can split it); a source found on the
		// web is read up to the limit instead, because losing a 36-page deck over 16 pages is worse
		// than quoting 20 of them.
		if (options.pages === undefined && options.truncate !== true && total > maxPerRead) {
			throw new PdfReadError(
				`This PDF has ${total} pages; this server reads up to ${maxPerRead}.`,
				`MAX_PDF_PAGES=${maxPerRead}`,
			);
		}

		const from = options.pages?.from ?? 1;
		let to = options.pages?.to ?? (options.truncate === true ? Math.min(total, from + maxPerRead - 1) : total);
		if (options.pages !== undefined) {
			if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) {
				throw new PdfReadError(`The page range ${from}-${to} is not valid.`, "PAGE_RANGE");
			}
			if (from > total) {
				throw new PdfReadError(`This PDF has ${total} pages; page ${from} does not exist.`, "PAGE_RANGE");
			}
			to = Math.min(to, total);
			// One call cannot be longer than the per-call limit; the next call can ask for more.
			if (to - from + 1 > maxPerRead) to = from + maxPerRead - 1;
		}
		to = Math.min(to, total);
		if (from > to) {
			throw new PdfReadError(`This PDF has ${total} pages; page ${from} does not exist.`, "PAGE_RANGE");
		}

		// Some files carry a title; when they do, a web page has a name that is not its URL.
		title = await pdf
			.getMetadata()
			.then((meta) => {
				const raw = (meta.info as { Title?: unknown } | undefined)?.Title;
				return typeof raw === "string" && raw.trim() !== "" ? raw.trim().slice(0, 200) : undefined;
			})
			.catch(() => undefined);

		const numbers = Array.from({ length: to - from + 1 }, (_, index) => from + index);
		const visionBudget = options.maxVisionPages ?? Number.POSITIVE_INFINITY;
		let usedVision = 0;
		let skippedVision = 0;
		const imageBudget = options.maxImageReads ?? 0;
		const minImagePx = options.minImagePx ?? DEFAULT_MIN_IMAGE_PX;
		/** Pictures a text page draws, kept per page so the read can choose across the whole window. */
		const candidates = new Map<number, EmbeddedImage[]>();
		/**
		 * Pages with pictures stay open until phase two reads them: `cleanup()` drops the page's
		 * objects, and a re-fetched page never resolves an image the way its first read did.
		 */
		const livePages = new Map<number, PdfPageProxy>();
		let skippedImages = 0;

		const pages = await mapPool(numbers, VISION_CONCURRENCY, async (number) => {
			options.signal?.throwIfAborted();
			const page = await pdf.getPage(number);
			const textLayer = await readTextLayer(page);
			const result: PdfPage =
				textLayer.length >= minChars
					? { number, source: "text-layer", markdown: textLayer, imagePages: 0 }
					: { number, source: "empty", markdown: "", imagePages: 0 };

			// Phase one only lists a text page's pictures. Reading them here would spend the budget in
			// page order, which on a real deck paid for a header on page 1 while the 654x542 diagram
			// on page 15 went unread.
			let keepPage = false;
			if (result.source === "text-layer" && options.reader && imageBudget > 0) {
				const list = await page.getOperatorList().catch(() => null);
				const pictures = list ? await embeddedImages(list.fnArray, list.argsArray) : [];
				// A logo or a bullet rule is decoration; reading it would only spend a call.
				const readable = pictures.filter((picture) => Math.max(picture.width, picture.height) >= minImagePx);
				if (readable.length > 0) {
					candidates.set(number, readable);
					keepPage = true;
					livePages.set(number, page);
				}
			}

			if (result.source === "empty" && options.reader) {
				if (usedVision < visionBudget) {
					usedVision += 1;
					const image = await renderPage(page, number);
					const markdown = image ? (await options.reader.readPage(image, options.reader.config, {
						signal: options.signal,
						label: `page:${number}`,
					})).trim() : "";
					result.source = markdown === "" ? "empty" : "vision";
					result.markdown = markdown;
				} else {
					// The budget ran out, not the page: say so instead of calling it blank.
					skippedVision += 1;
				}
			}
			if (!keepPage) page.cleanup();
			options.onPage?.(result, numbers.length);
			return result;
		});

		// Phase two: the largest pictures in the whole window, then page order for the labels. Size is
		// not a perfect proxy for importance, but it is the only signal the file gives for free, and
		// it beats "whichever page came first" on every deck measured. A picture pdf.js never resolves
		// does not consume the budget: the next-largest takes its place, within a bounded number of
		// attempts so a deck of dead objects cannot spend the request's deadline.
		if (options.reader && imageBudget > 0 && candidates.size > 0) {
			const ordered = [...candidates.entries()]
				.flatMap(([number, pictures]) => pictures.map((picture) => ({ number, picture })))
				.sort((a, b) => b.picture.width * b.picture.height - a.picture.width * a.picture.height);
			const maxAttempts = imageBudget * 5;
			const stageStarted = Date.now();
			let read = 0;
			let attempts = 0;
			const byPage = new Map(pages.map((page) => [page.number, page]));
			for (const { number, picture: candidate } of ordered) {
				if (read >= imageBudget || attempts >= maxAttempts || Date.now() - stageStarted > IMAGE_STAGE_MS) break;
				attempts += 1;
				const pageResult = byPage.get(number);
				const page = livePages.get(number);
				if (!pageResult || !page) continue;
				try {
					const picture = await renderXObject(page, candidate.ref, options.signal);
					if (!picture) continue;
					// A solid background or a divider decodes to a few hundred bytes; asking the model
					// about it spends a call to be told there is no text. Skip it and keep looking.
					if (isPictureFill(picture)) continue;
					const markdown = (
						await options.reader.readPage(
							{ png: picture.png, width: picture.width, height: picture.height, number },
							options.reader.config,
							{ signal: options.signal, label: `image:${number}.${pageResult.imagePages + 1}` },
						)
					).trim();
					if (markdown === "") continue;
					pageResult.markdown += `\n\n[picture ${pageResult.imagePages + 1} on page ${number}]\n${markdown}`;
					pageResult.imagePages += 1;
					read += 1;
				} catch {
					// One unreadable picture does not lose the page's text; the count stays honest.
				}
			}
			// Everything the read did not reach — over the budget, past the attempt cap, or an object
			// pdf.js never resolved — is reported rather than silently missing.
			skippedImages = [...candidates.values()].reduce((sum, pictures) => sum + pictures.length, 0) - read;
			// Pages with pictures the budget did not reach are still open; close them here.
			for (const page of livePages.values()) page.cleanup();
			livePages.clear();
		}

		return {
			pages,
			scannedPages: pages.filter((page) => page.source === "vision").length,
			emptyPages: pages.filter((page) => page.source === "empty").length,
			skippedVision,
			imagesRead: pages.reduce((sum, page) => sum + page.imagePages, 0),
			imagesSkipped: skippedImages,
			pageCount: total,
			pagesRead: pages.length,
			from,
			to,
			truncated: pages.length < total,
			...(title ? { title } : {}),
		};
	} finally {
		// destroy() lives on the loading task: it releases the pdf.js worker and its parsed objects,
		// which matters under the 256 MB container limit.
		await task.destroy().catch(() => {});
	}
}

type PdfDocumentProxy = Awaited<ReturnType<PdfJsModule["getDocument"]>["promise"]>;
type PdfPageProxy = Awaited<ReturnType<PdfDocumentProxy["getPage"]>>;

/**
 * The text layer, in reading order.
 *
 * pdf.js reports a line break as a separate, often empty, item carrying `hasEOL`, so the break must
 * be honoured before the empty string is skipped — otherwise every line of a slide runs together.
 */
async function readTextLayer(page: PdfPageProxy): Promise<string> {
	const content = await page.getTextContent();
	const lines: string[] = [];
	let current = "";
	for (const item of content.items) {
		if (!("str" in item)) continue;
		current += item.str;
		if (item.hasEOL) {
			lines.push(current);
			current = "";
		}
	}
	if (current !== "") lines.push(current);
	return lines
		.map((line) => line.trimEnd())
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

/** Renders a page to PNG at a legible size. Returns null when the page cannot be rendered. */
async function renderPage(page: PdfPageProxy, number: number): Promise<PageImage | null> {
	try {
		const base = page.getViewport({ scale: 1 });
		const longest = Math.max(base.width, base.height);
		if (longest <= 0) return null;
		const scale = Math.min(MAX_EDGE_PX / longest, LONGEST_EDGE_PX / longest, 4);
		const viewport = page.getViewport({ scale: Math.max(scale, 1) });
		const { createCanvas } = await loadCanvas();
		const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
		await page.render({
			// pdf.js only calls getContext('2d') and a few canvas methods on this object, which
			// @napi-rs/canvas implements; the cast bridges the DOM type pdf.js declares.
			canvas: canvas as unknown as Parameters<typeof page.render>[0]["canvas"],
			viewport,
		}).promise;
		return { png: new Uint8Array(canvas.toBuffer("image/png")), width: canvas.width, height: canvas.height, number };
	} catch {
		return null;
	}
}

/**
 * True when a decoded picture is a fill rather than content.
 *
 * The proxy is PNG bytes per pixel: a solid background compresses to almost nothing, while a table
 * screenshot or a diagram keeps its detail. See `MIN_PICTURE_DENSITY` for the measurements.
 */
export function isPictureFill(picture: { png: Uint8Array; width: number; height: number }): boolean {
	if (picture.width <= 0 || picture.height <= 0) return true;
	return picture.png.byteLength / (picture.width * picture.height) < MIN_PICTURE_DENSITY;
}

/** One picture a page draws: its name, its size from the operator list, and where it sits. */
type EmbeddedImage = { ref: string; width: number; height: number; index: number };

/**
 * The pictures a page draws, in page order, with the size pdf.js already reports.
 *
 * `paintImageXObject` carries `[name, width, height]` — measured on a real deck, all of them do —
 * so ranking pictures by size costs nothing and never decodes one. Mask and inline-image operators
 * are left out on purpose: a mask is a stencil, and an inline image is usually a rule or a bullet
 * drawn inside the text.
 */
async function embeddedImages(fnArray: number[], argsArray: unknown[][]): Promise<EmbeddedImage[]> {
	const { OPS } = await loadPdfJs();
	const seen = new Set<string>();
	const found: EmbeddedImage[] = [];
	fnArray.forEach((fn, index) => {
		if (fn !== OPS.paintImageXObject) return;
		const args = argsArray[index] ?? [];
		const ref = typeof args[0] === "string" ? args[0] : "";
		if (ref === "" || seen.has(ref)) return;
		seen.add(ref);
		found.push({
			ref,
			width: Number.isFinite(Number(args[1])) ? Number(args[1]) : 0,
			height: Number.isFinite(Number(args[2])) ? Number(args[2]) : 0,
			index,
		});
	});
	return found;
}

/**
 * An image object resolved from `page.objs`, narrowed to the fields a renderer needs.
 *
 * `data` is a `Uint8ClampedArray` for the decoded pixel path (pdf.js uses it for RGBA), not a
 * `Uint8Array` — reading it with `instanceof Uint8Array` silently discarded every picture.
 */
type RawImage = { width?: unknown; height?: unknown; kind?: unknown; data?: Uint8Array | Uint8ClampedArray };

/**
 * How long one image object may take to arrive before it is written off.
 *
 * pdf.js decodes image XObjects in the worker and resolves them into `page.objs` asynchronously;
 * an object the document never draws in a way the worker resolves simply never arrives. Waiting for
 * it without a bound is not a slow request, it is a request that never finishes — measured on a real
 * 38-page deck (`Downloads/03 - Query Lanjut…pdf`), where 15 of 62 objects never arrived.
 *
 * The cap is 1.5 s because resolution is otherwise immediate: on that deck 47 of the 62 arrived
 * with a p99 of 37 ms. The waits run in parallel per page, so a page of dead objects costs one
 * deadline, not one per picture.
 */
const XOBJECT_WAIT_MS = 1_500;

/** The object store a page exposes; narrowed so the wait below is testable without pdf.js. */
export type XObjectStore = { get: (ref: string, callback: (data: unknown) => void) => unknown };

/**
 * Waits for one image object, or gives up.
 *
 * Three ways out, and none of them is "forever": the object arrives (returns it), the deadline
 * passes (returns null, counted as skipped), or the caller aborts (rethrows the abort reason so the
 * route can answer 504 instead of hanging).
 */
export async function awaitXObject(
	store: XObjectStore,
	ref: string,
	options: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<RawImage | null> {
	const timeoutMs = options.timeoutMs ?? XOBJECT_WAIT_MS;
	const signal = options.signal;
	signal?.throwIfAborted();
	return new Promise<RawImage | null>((resolve, reject) => {
		let settled = false;
		const finish = (value: RawImage | null) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			signal?.removeEventListener("abort", onAbort);
			resolve(value);
		};
		const timer = setTimeout(() => finish(null), timeoutMs);
		const onAbort = () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			reject(signal?.reason ?? new Error("aborted"));
		};
		signal?.addEventListener("abort", onAbort, { once: true });
		try {
			store.get(ref, (data) => finish(asRawImage(data)));
		} catch {
			// `objs.get` without a callback throws for an unresolved object; with one it registers,
			// so a throw here means the store rejected the request and the deadline still applies.
		}
	});
}

function asRawImage(value: unknown): RawImage | null {
	if (!value || typeof value !== "object") return null;
	const image = value as RawImage;
	return typeof image.width === "number" && typeof image.height === "number" ? image : null;
}

/**
 * Draws one image XObject to PNG.
 *
 * A `kind: 3` image is what pdf.js decodes from raw pixel data (already RGBA/RGB); anything else,
 * such as a JPEG the file stored as-is, is handed to the canvas decoder instead. Both routes end in
 * a PNG the vision capability accepts.
 */
async function renderXObject(
	page: PdfPageProxy,
	ref: string,
	signal?: AbortSignal,
): Promise<{ png: Uint8Array; width: number; height: number } | null> {
	const image = await awaitXObject(page.objs, ref, { signal });
	if (!image) return null;
	const width = Math.round(Number(image.width));
	const height = Math.round(Number(image.height));
	if (width < 1 || height < 1) return null;
	const { createCanvas, Image } = await loadCanvas();
	const bytes = image.data;
	if (!bytes || !(bytes instanceof Uint8Array || bytes instanceof Uint8ClampedArray)) return null;

	// The layout comes from the byte count, not from `kind`: pdf.js hands over RGB pictures as
	// `kind: 2` (three bytes per pixel) and RGBA as `kind: 3`, and treating an RGB buffer as an
	// encoded JPEG produced a blank white PNG that the vision model then reported as "no text".
	const channels = bytes.byteLength / (width * height);
	if (channels === 3 || channels === 4) {
		const canvas = createCanvas(width, height);
		const context = canvas.getContext("2d");
		const rgba = new Uint8ClampedArray(width * height * 4);
		if (channels === 4) {
			rgba.set(bytes.subarray(0, rgba.byteLength));
		} else {
			for (let i = 0, j = 0; i < width * height; i += 1, j += 3) {
				rgba[i * 4] = bytes[j]!;
				rgba[i * 4 + 1] = bytes[j + 1]!;
				rgba[i * 4 + 2] = bytes[j + 2]!;
				rgba[i * 4 + 3] = 255;
			}
		}
		const imageData = context.createImageData(width, height);
		imageData.data.set(rgba);
		context.putImageData(imageData, 0, 0);
		return { png: new Uint8Array(canvas.toBuffer("image/png")), width, height };
	}

	// Anything else is an encoded picture (a JPEG the file stored as-is); decode it and draw it.
	if (bytes.byteLength > 8) {
		const decoded = new Image();
		decoded.src = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		if (decoded.width > 0 && decoded.height > 0) {
			const canvas = createCanvas(decoded.width, decoded.height);
			canvas.getContext("2d").drawImage(decoded, 0, 0);
			return { png: new Uint8Array(canvas.toBuffer("image/png")), width: decoded.width, height: decoded.height };
		}
	}
	return null;
}

/** A PDF this server cannot turn into text, in a sentence a learner can act on. */
export class PdfReadError extends Error {
	override readonly name = "PdfReadError";
	readonly detail: string;

	constructor(message: string, detail: string) {
		super(message);
		this.detail = detail;
	}
}

/** Exposed for tests: the two steps of one page. */
export const __test = { readTextLayer, renderPage, renderXObject, isPictureFill };
