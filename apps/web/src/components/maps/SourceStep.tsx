import AudioLines from "lucide-solid/icons/audio-lines";
import TopicGate, { type GateAnalysis } from "./TopicGate";
import FileText from "lucide-solid/icons/file-text";
import Upload from "lucide-solid/icons/upload";
import X from "lucide-solid/icons/x";
import { createResource, createSignal, For, Show, untrack } from "solid-js";
import { isExtractResponse } from "@/lib/api";
import { isRecord } from "@/lib/guards";
import { isTestItem } from "@/lib/items";
import type { Kit, TestItem } from "@/lib/types";
import { Button } from "~/components/ui/button";
import { FOCUS_RING } from "~/components/landing/SectionIntro";
import { cn } from "~/lib/cn";
import { createMap, getMaterial, listMaterials, saveMaterial, type MaterialSummary } from "~/lib/maps";
import type { Flow } from "~/lib/flow";

/**
 * Step 01 — the material.
 *
 * A recording and a slide deck are what a student actually has; pasted text is what a developer
 * has. So the screen leads with a drop zone and keeps text behind a disclosure, and every
 * attachment keeps its own provenance: a transcript says which model heard it, a PDF says how
 * many pages came from a text layer and how many a model had to read.
 *
 * Attachments are read one at a time and their text is concatenated in the order added, because
 * that is what the drafting route takes today. `docs/plan-map-flow.md` §3 upgrades this to stored
 * material with a topic gate; until then this screen is honest about being one transcript.
 */

type Source = {
	id: string;
	kind: "audio" | "pdf" | "text" | "image" | "docx" | "pptx";
	label: string;
	text: string;
	/** What read it, so no page or recording is passed off as something it is not. */
	note: string;
};

let seq = 0;
const nextId = () => `s${++seq}`;

const ACCEPT = [
	".pdf",
	".docx",
	".pptx",
	".png",
	".jpg",
	".jpeg",
	".webp",
	".gif",
	"audio/*",
	".amr",
	".3gp",
	".m4a",
	".aac",
	".opus",
	".wav",
	".mp3",
	".ogg",
	".webm",
	".flac",
	".txt",
	".md",
	"text/plain",
	"text/markdown",
].join(",");

/** A phone recorder often reports no type at all for `.amr`/`.3gp`, so the name decides too. */
const AUDIO_NAME = /\.(wav|mp3|m4a|mp4|aac|amr|3gp|3ga|webm|ogg|oga|opus|flac)$/i;

export default function SourceStep(props: { flow: Flow }) {
	const [sources, setSources] = createSignal<Source[]>([]);
	const [pasted, setPasted] = createSignal(untrack(() => props.flow.transcript()));
	const [busy, setBusy] = createSignal(false);
	const [gate, setGate] = createSignal<GateAnalysis | null>(null);
	const [focus, setFocus] = createSignal<string[]>([]);
	const [skipGate, setSkipGate] = createSignal(false);
	const [stage, setStage] = createSignal("");
	const [problem, setProblem] = createSignal<string | null>(null);
	const [dragging, setDragging] = createSignal(false);
	/** Set when the learner reuses material this account already paid to read. */
	const [materialId, setMaterialId] = createSignal<string | null>(null);
	const [recent] = createResource(listMaterials);
	let fileInput: HTMLInputElement | undefined;

	/** Attached text first, then anything pasted: the learner sees the order it will be read in. */
	const material = () => {
		const attached = sources()
			.map((source) => source.text.trim())
			.filter(Boolean)
			.join("\n\n");
		const typed = pasted().trim();
		if (attached && typed) return `${attached}\n\n${typed}`;
		return attached || typed;
	};
	const length = () => material().length;
	const ready = () => length() >= 40 && !busy();

	async function readFile(file: File): Promise<Source> {
		const name = file.name;
		const lower = name.toLowerCase();

		if (lower.endsWith(".pdf")) {
			const form = new FormData();
			form.append("file", file);
			const response = await fetch("/api/ingest/pdf", { method: "POST", body: form });
			const body: unknown = await response.json().catch(() => null);
			if (!response.ok) {
				throw new Error(
					isRecord(body) && typeof body.error === "string" ? body.error : `could not read ${name}`,
				);
			}
			if (!isRecord(body) || typeof body.text !== "string") throw new Error(`${name} produced no text`);
			const pages = typeof body.pageCount === "number" ? body.pageCount : 0;
			const scanned = typeof body.scannedPages === "number" ? body.scannedPages : 0;
			const pictures = typeof body.imagesRead === "number" ? body.imagesRead : 0;
			const blank = typeof body.emptyPages === "number" ? body.emptyPages : 0;
			const skipped =
				(typeof body.skippedVision === "number" ? body.skippedVision : 0) +
				(typeof body.imagesSkipped === "number" ? body.imagesSkipped : 0);
			// Every way a page can lose its text is named: a slide that is a picture must not pass as
			// a slide we read.
			const note = [
				`${pages} page${pages === 1 ? "" : "s"}`,
				scanned > 0 ? `${scanned} read by a model` : "text layer, no model call",
				pictures > 0 ? `${pictures} picture${pictures === 1 ? "" : "s"} read` : null,
				blank > 0 ? `${blank} blank` : null,
				skipped > 0 ? `${skipped} not read (limit)` : null,
			]
				.filter(Boolean)
				.join(" · ");
			return { id: nextId(), kind: "pdf", label: name, text: body.text, note };
		}

		if (file.type.startsWith("audio/") || AUDIO_NAME.test(lower)) {
			// The server owns the accepted formats; this branch only decides what to send as audio.
			const form = new FormData();
			form.append("file", file);
			const response = await fetch("/api/ingest/transcribe", { method: "POST", body: form });
			const body: unknown = await response.json().catch(() => null);
			if (!response.ok) {
				throw new Error(
					isRecord(body) && typeof body.error === "string"
						? body.error
						: `could not transcribe ${name}`,
				);
			}
			if (!isRecord(body) || typeof body.text !== "string") throw new Error(`${name} produced no text`);
			const minutes = typeof body.durationSec === "number" ? Math.round(body.durationSec / 60) : null;
			const language = typeof body.language === "string" ? body.language : null;
			const model = typeof body.model === "string" ? body.model : "a speech model";
			return {
				id: nextId(),
				kind: "audio",
				label: name,
				text: body.text,
				note: [minutes !== null ? `${minutes} min` : null, language, `heard by ${model}`]
					.filter(Boolean)
					.join(" · "),
			};
		}

		if (lower.endsWith(".docx") || lower.endsWith(".pptx")) {
			// Text out of the package, no model call: the note says which format read it.
			const format = lower.endsWith(".docx") ? "docx" : "pptx";
			const form = new FormData();
			form.append("file", file);
			const response = await fetch("/api/ingest/office", { method: "POST", body: form });
			const body: unknown = await response.json().catch(() => null);
			if (!response.ok) {
				throw new Error(isRecord(body) && typeof body.error === "string" ? body.error : `could not read ${name}`);
			}
			if (!isRecord(body) || typeof body.text !== "string") throw new Error(`${name} produced no text`);
			const pages = typeof body.pageCount === "number" ? body.pageCount : 0;
			const pictures = typeof body.pictures === "number" ? body.pictures : 0;
			return {
				id: nextId(),
				kind: format,
				label: name,
				text: body.text,
				note:
					format === "pptx"
						? `${pages} slide${pages === 1 ? "" : "s"} · text from the file, no model call${pictures > 0 ? ` · ${pictures} picture${pictures === 1 ? "" : "s"} not read` : ""}`
						: `Word document · text from the file, no model call${pictures > 0 ? ` · ${pictures} picture${pictures === 1 ? "" : "s"} not read` : ""}`,
			};
		}

		if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|heic|avif)$/i.test(lower)) {
			// A whiteboard photo or a screenshot of a slide: one vision call.
			const form = new FormData();
			form.append("file", file);
			const response = await fetch("/api/ingest/image", { method: "POST", body: form });
			const body: unknown = await response.json().catch(() => null);
			if (!response.ok) {
				const hint = isRecord(body) && typeof body.hint === "string" ? ` ${body.hint}` : "";
				throw new Error(
					`${isRecord(body) && typeof body.error === "string" ? body.error : `could not read ${name}`}${hint}`,
				);
			}
			if (!isRecord(body) || typeof body.text !== "string") throw new Error(`${name} produced no text`);
			return { id: nextId(), kind: "image", label: name, text: body.text, note: "picture · read by a model" };
		}

		if (/\.(txt|md|markdown|text|csv)$/i.test(lower) || file.type.startsWith("text/")) {
			return { id: nextId(), kind: "text", label: name, text: await file.text(), note: "read as text" };
		}

		throw new Error(
			`"${name}" is not a recording, a PDF, a .docx/.pptx, a picture (.png/.jpg/.webp/.gif), or a .txt/.md file.`,
		);
	}

	async function addFiles(files: File[]) {
		if (files.length === 0) return;
		setBusy(true);
		setProblem(null);
		for (const file of files) {
			setStage(`Reading ${file.name}…`);
			try {
				const source = await readFile(file);
				setMaterialId(null);
				setSources((current) => [...current, source]);
			} catch (cause) {
				setProblem(cause instanceof Error ? cause.message : `could not read ${file.name}`);
			}
		}
		setBusy(false);
		setStage("");
	}

	function remove(id: string) {
		setMaterialId(null);
		setSources((current) => current.filter((source) => source.id !== id));
	}

	/** Reuse an earlier lecture: the transcription is already paid for. */
	async function reuse(entry: MaterialSummary) {
		setBusy(true);
		setProblem(null);
		try {
			const stored = await getMaterial(entry.id);
			setSources(
				stored.sources.map((source, index) => ({
					id: `r${index}-${stored.id.slice(0, 4)}`,
					kind: source.kind,
					label: source.label,
					text: source.text,
					note: source.note ?? "from earlier material",
				})),
			);
			setPasted("");
			setMaterialId(stored.id);
		} catch (cause) {
			setProblem(cause instanceof Error ? cause.message : "that material could not be opened");
		} finally {
			setBusy(false);
		}
	}

	/** Persist the built map under the account, then hand the run to the next step. */
	async function persist(input: {
		transcript: string;
		map: Parameters<typeof createMap>[0]["map"];
		kit: Kit;
		items: TestItem[];
		draft: Parameters<typeof createMap>[0]["draft"];
		model: string;
		promptVersion: string;
		materialId?: string;
	}) {
		const saved = await createMap(input);
		props.flow.begin({
			id: saved.id,
			title: saved.title,
			transcript: input.transcript,
			map: input.map,
			kit: input.kit,
			items: input.items,
			draft: input.draft,
			model: input.model,
			promptVersion: input.promptVersion,
		});
	}

	async function build(titles?: string[]) {
		const text = material();
		if (text.length < 40) return;
		setBusy(true);
		setProblem(null);
		props.flow.setError(null);
		const typed = pasted().trim();
		// One request, several materials: the server keeps them apart so an evidence span must
		// come from the source it claims — a sentence stitched from two files proves nothing.
		const attached = [
			...sources().map((source) => ({
				kind: source.kind,
				label: source.label,
				text: source.text,
				note: source.note,
			})),
			...(typed ? [{ kind: "text" as const, label: "Pasted notes", text: typed, note: "pasted" }] : []),
		];
		const requestBody = attached.length > 0 ? { sources: attached } : { transcript: text };

		const chosen = titles ?? focus();
		try {
			// Ask before spending a build: is this one subject, or several?
			if (!chosen.length && !skipGate() && !gate() && attached.length > 1) {
				setStage("Checking what this material covers…");
				const gateResponse = await fetch("/api/topics", {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ ...requestBody, ...(chosen.length > 0 ? { topicTitles: chosen } : {}) }),
				});
				const gateBody: unknown = await gateResponse.json().catch(() => null);
				setStage("");
				if (
					gateResponse.ok &&
					isRecord(gateBody) &&
					gateBody.mixed === true &&
					Array.isArray(gateBody.topics) &&
					isRecord(gateBody.recommendation)
				) {
					setGate(gateBody as unknown as GateAnalysis);
					setBusy(false);
					return;
				}
			}

			// Persist what was read before the build. Reading is the expensive half, so a failed or
			// abandoned build must not cost the upload again.
			let stored = materialId();
			if (!stored && attached.length > 0) {
				setStage("Saving what was read…");
				const saved = await saveMaterial(attached);
				stored = saved.id;
				setMaterialId(saved.id);
			}

			setStage("Reading the material, drafting the map and the questions…");
			const buildResponse = await fetch("/api/build", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ ...requestBody, ...(chosen.length > 0 ? { topicTitles: chosen } : {}) }),
			});
			const buildBody: unknown = await buildResponse.json().catch(() => null);
			if (!buildResponse.ok) {
				throw new Error(
					isRecord(buildBody) && typeof buildBody.error === "string"
						? buildBody.error
						: `the server answered ${buildResponse.status}`,
				);
			}
			if (!isExtractResponse(buildBody)) throw new Error("the build reply was malformed");
			if (!buildBody.map || !buildBody.kit) {
				const detail = buildBody.problems.slice(0, 2).join("; ") || "no reason given";
				throw new Error(`The model could not build a usable map. Try again. (${detail})`);
			}
			const builtItems = (buildBody as unknown as { items?: unknown }).items;
			if (!Array.isArray(builtItems) || !builtItems.every(isTestItem)) {
				throw new Error("The model could not write a usable question set. Try again.");
			}

			await persist({
				transcript: text,
				map: buildBody.map,
				kit: buildBody.kit,
				items: builtItems,
				draft: buildBody.draft ?? null,
				model: buildBody.model,
				promptVersion: buildBody.promptVersion,
				materialId: stored ?? undefined,
			});
		} catch (cause) {
			setProblem(cause instanceof Error ? cause.message : "the build failed");
		} finally {
			setBusy(false);
			setStage("");
		}
	}

	return (
		<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
			<section class="flex flex-col gap-4">
				<div class="rounded-xl border border-line bg-surface">
					<div class="border-b border-line px-5 py-4">
						<h2 class="font-display text-lg font-semibold text-ink">Add your lecture</h2>
						<p class="mt-1 text-sm leading-relaxed text-muted">
							A recording, the slides, or both. We read them, draft a concept map and write five
							questions — then you take the pre-test.
						</p>
					</div>

					<div class="p-5">
						{/* The drop zone is the primary affordance, because a file is what people have. */}
						<div
							onDragOver={(event) => {
								event.preventDefault();
								setDragging(true);
							}}
							onDragLeave={() => setDragging(false)}
							onDrop={(event) => {
								event.preventDefault();
								setDragging(false);
								void addFiles([...(event.dataTransfer?.files ?? [])]);
							}}
							class={cn(
								"flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
								dragging() ? "border-brand bg-brand-soft/50" : "border-line bg-bg",
							)}
						>
							<span class="flex size-12 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
								<Upload class="size-5" />
							</span>
							<div>
								<p class="text-sm font-medium text-ink">Drop a recording or a PDF here</p>
								<p class="mt-1 text-xs text-muted">
									A recording (M4A, AMR, 3GP, MP3, WAV…) · PDF · Word, PowerPoint · a photo · .txt, .md
								</p>
							</div>
							<div class="flex flex-wrap justify-center gap-2">
								<Button class="rounded-full" disabled={busy()} onClick={() => fileInput?.click()}>
									Choose a file
								</Button>
								<Button
									variant="outline"
									class="rounded-full"
									disabled={busy()}
									onClick={() => fileInput?.click()}
								>
									<AudioLines class="size-4" />
									Add a recording
								</Button>
							</div>
							<input
								ref={(element) => (fileInput = element)}
								type="file"
								multiple
								accept={ACCEPT}
								class="sr-only"
								onChange={(event) => {
									void addFiles([...(event.currentTarget.files ?? [])]);
									event.currentTarget.value = "";
								}}
							/>
						</div>

						{/* One row per source, with the provenance that read it. */}
						<Show when={sources().length > 0}>
							<ul class="mt-4 flex flex-col gap-2">
								<For each={sources()}>
									{(source) => (
										<li class="flex items-start gap-3 rounded-lg border border-line bg-bg px-3.5 py-2.5">
											<span class="mt-0.5 text-muted">
												<Show when={source.kind === "audio"} fallback={<FileText class="size-4" />}>
													<AudioLines class="size-4" />
												</Show>
											</span>
											<div class="min-w-0 flex-1">
												<p class="truncate text-sm font-medium text-ink">{source.label}</p>
												<p class="text-xs text-muted">
													{source.note} · {source.text.trim().length.toLocaleString()} characters
												</p>
											</div>
											<button
												type="button"
												aria-label={`Remove ${source.label}`}
												onClick={() => remove(source.id)}
												class={cn("rounded-lg p-1.5 text-muted hover:bg-miscon-soft hover:text-miscon", FOCUS_RING)}
											>
												<X class="size-4" />
											</button>
										</li>
									)}
								</For>
							</ul>
						</Show>

						{/* An earlier lecture the account already read: no upload, no transcription cost. */}
						<Show when={(recent()?.length ?? 0) > 0 && sources().length === 0}>
							<div class="mt-4 rounded-lg border border-line bg-bg px-3.5 py-3">
								<p class="text-xs font-medium uppercase tracking-wide text-muted">Use an earlier lecture</p>
								<div class="mt-2 flex flex-wrap gap-2">
									<For each={recent()!.slice(0, 3)}>
										{(entry) => (
											<button
												type="button"
												disabled={busy()}
												onClick={() => void reuse(entry)}
												class={cn(
													"rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-brand hover:text-brand-ink",
													FOCUS_RING,
												)}
											>
												{entry.title} · {entry.sourceCount} source{entry.sourceCount === 1 ? "" : "s"}
											</button>
										)}
									</For>
								</div>
								<p class="mt-2 text-[11px] text-muted">
									Already read once, so choosing it costs nothing to transcribe.
								</p>
							</div>
						</Show>

						{/* Text is a fallback, not the front door. */}
						<details class="mt-4 rounded-lg border border-line bg-bg px-3.5 py-2.5">
							<summary class="cursor-pointer text-sm font-medium text-muted hover:text-ink">
								Or paste text instead
							</summary>
							<label for="transcript" class="sr-only">
								Lecture transcript or notes
							</label>
							<textarea
								id="transcript"
								value={pasted()}
								onInput={(event) => setPasted(event.currentTarget.value)}
								disabled={busy()}
								rows={8}
								placeholder="Paste a transcript or your notes…"
								class="mt-2.5 w-full resize-y rounded-lg border border-line bg-surface px-3.5 py-3 text-sm leading-relaxed text-ink outline-none placeholder:text-muted/70 focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-brand/30"
							/>
						</details>

						<p class="mt-3 text-xs text-muted">
							{length().toLocaleString()} characters ready
							<Show when={length() > 0 && length() < 40}> · a little more is needed to build a map</Show>
						</p>

						<Show when={problem()}>
							{(message) => (
								<div
									role="alert"
									class="mt-3 rounded-lg border border-miscon/25 bg-miscon-soft px-3.5 py-2.5 text-sm leading-relaxed text-miscon"
								>
									{message()}
								</div>
							)}
						</Show>

						<Show when={gate()}>
							{(analysis) => (
								<div class="mt-4">
									<TopicGate
										analysis={analysis()}
										busy={busy()}
										onCancel={() => {
											setSkipGate(true);
											setGate(null);
											void build();
										}}
										onConfirm={(titles) => {
											setFocus(titles);
											setGate(null);
											void build(titles);
										}}
									/>
								</div>
							)}
						</Show>

						<div class="mt-4 flex flex-wrap items-center gap-2">
							<Button size="lg" class="rounded-full" disabled={!ready() || gate() !== null} onClick={() => void build()}>
								{busy() ? "Building…" : "Build map & questions"}
							</Button>
							<Show when={busy() && stage()}>
								<p class="text-sm text-muted" aria-live="polite">
									{stage()}
								</p>
							</Show>
						</div>
					</div>
				</div>
			</section>

			<aside class="flex flex-col gap-4">
				<section class="rounded-xl border border-line bg-bg p-5">
					<h3 class="text-sm font-semibold text-ink">What is read, and how</h3>
					<ul class="mt-2 flex flex-col gap-1.5 text-sm text-muted">
						<li class="flex gap-2">
							<span class="text-mastery">✓</span> A PDF page with a text layer, read from the layer
						</li>
						<li class="flex gap-2">
							<span class="text-mastery">✓</span> A scanned page, read by a vision model — and labelled
						</li>
						<li class="flex gap-2">
							<span class="text-mastery">✓</span> A recording, transcribed by a speech model
						</li>
					</ul>
					<p class="mt-3 text-xs leading-relaxed text-muted">
						The map and questions are drafted by AI and have not been checked by a lecturer.
					</p>
				</section>
			</aside>
		</div>
	);
}
