import { For, Show, createSignal, onCleanup } from "solid-js";
import Camera from "lucide-solid/icons/camera";
import FileText from "lucide-solid/icons/file-text";
import Upload from "lucide-solid/icons/upload";
import {
	FALLBACK_LIMITS,
	formatBytes,
	formatDuration,
	IngestError,
	type IngestLimits,
	type IngestNote,
	type MaterialEntry,
	recordingSupported,
	type Recorder,
	startRecording,
	type UploadedFile,
	uploadFile,
} from "@/lib/ingest";

/**
 * Intake for Screen 01: a recording, the slides, a photo of the board.
 *
 * Every path ends at the same place — text plus a note saying what produced it — so the drafting
 * flow downstream never learns which door it came through. Nothing here calls `/extract`; that stays
 * a deliberate second click.
 *
 * Honesty rules (STACK 2026): every note names what produced the text — the recording, the PDF's
 * text layer, a model reading a scanned page, a model reading a photo, or the Office package's own
 * XML — so a model-read page is never passed off as the lecturer's own text. The three doors are
 * separate because their costs are: a `.pptx` and a text-layer PDF cost no model call, a scanned
 * page and a photo each cost one.
 */

type Props = {
	limits: IngestLimits;
	busy: boolean;
	/** One result is one attachment: the parent appends it to the request's material. */
	onAdded: (entry: Omit<MaterialEntry, "id">) => void;
	/** How many attachments are already queued, so the cap is honest before an upload starts. */
	count: () => number;
	maxSources: number;
};

/** BCP-47 choices the transcription model handles well for this product; "auto" is the default. */
const LANGUAGES = [
	{ value: "auto", label: "Auto-detect" },
	{ value: "id", label: "Indonesian" },
	{ value: "en", label: "English" },
	{ value: "ms", label: "Malay" },
] as const;

/**
 * What a phone actually hands the browser. An Android recorder writes `.amr`/`.3gp`, a phone voice
 * memo `.m4a`/`.aac`, and the browser often reports no MIME type at all for the first two — so the
 * extension is part of the picker, not just a fallback on the server.
 */
const AUDIO_ACCEPT = "audio/*,.m4a,.mp3,.wav,.webm,.ogg,.opus,.flac,.amr,.3gp,.3ga,.aac";
const DOCUMENT_ACCEPT = "application/pdf,.pdf,.docx,.pptx";
const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif";

export default function SourceInputs(props: Props) {
	const [documentBusy, setDocumentBusy] = createSignal(false);
	const [imageBusy, setImageBusy] = createSignal(false);
	const [audioBusy, setAudioBusy] = createSignal(false);
	const [recorder, setRecorder] = createSignal<Recorder | null>(null);
	const [elapsed, setElapsed] = createSignal(0);
	const [language, setLanguage] = createSignal<string>("auto");
	const [note, setNote] = createSignal<IngestNote | null>(null);
	const [error, setError] = createSignal<{ message: string; hint?: string } | null>(null);
	let documentInput: HTMLInputElement | undefined;
	let imageInput: HTMLInputElement | undefined;
	let audioInput: HTMLInputElement | undefined;
	let ticker: ReturnType<typeof setInterval> | undefined;

	const limits = () => props.limits ?? FALLBACK_LIMITS;
	const recording = () => recorder() !== null;
	const readingDocuments = () => documentBusy();
	const readingImages = () => imageBusy();
	const working = () => props.busy || documentBusy() || imageBusy() || audioBusy();

	function fail(e: unknown) {
		if (e instanceof IngestError) setError({ message: e.message, hint: e.hint });
		else setError({ message: e instanceof Error ? e.message : "something went wrong" });
	}

	function atCapacity(wanted: number): boolean {
		if (props.count() + wanted <= props.maxSources) return false;
		setError({
			message: `This request already has ${props.count()} attachments; it accepts ${props.maxSources}.`,
			hint: "Remove one first, or build the map for one lecture at a time.",
		});
		return true;
	}

	/**
	 * One stored file is one attachment.
	 *
	 * Nothing was read on the way in, so the entry carries the id the run will resolve and the size
	 * the list shows beside "read when you build".
	 */
	function add(file: UploadedFile) {
		const note: IngestNote = { source: file.kind, detail: file.label };
		setNote(note);
		props.onAdded({ kind: file.kind, label: file.label, text: "", note, uploadId: file.uploadId, bytes: file.bytes });
	}

	/* ------------------------------- Documents ------------------------------- */

	/**
	 * Several documents at once are stored one after another, not read: the upload is bytes plus
	 * metadata, so the list fills at network speed and the reading happens when the build starts.
	 */
	async function onDocuments(files: File[]) {
		setError(null);
		if (atCapacity(files.length)) {
			if (documentInput) documentInput.value = "";
			return;
		}
		setDocumentBusy(true);
		const failures: string[] = [];
		try {
			for (const file of files) {
				const lower = file.name.toLowerCase();
				const isPdf = lower.endsWith(".pdf") || file.type === "application/pdf";
				const isOffice = lower.endsWith(".docx") || lower.endsWith(".pptx");
				if (!isPdf && !isOffice) {
					failures.push(`"${file.name}": that is not a PDF, .docx or .pptx.`);
					continue;
				}
				const cap = isPdf ? limits().maxPdfBytes : limits().maxOfficeBytes;
				if (file.size > cap) {
					failures.push(`"${file.name}" is ${formatBytes(file.size)}; this kind is read up to ${formatBytes(cap)}.`);
					continue;
				}
				try {
					add(await uploadFile(file));
				} catch (e) {
					const hint = e instanceof IngestError && e.hint ? ` ${e.hint}` : "";
					failures.push(`"${file.name}": ${e instanceof Error ? e.message : "could not be read"}${hint}`);
				}
			}
			if (failures.length > 0) {
				setError({
					message: failures.join(" "),
					hint: failures.length < files.length ? "The other file(s) were added." : undefined,
				});
			}
		} finally {
			setDocumentBusy(false);
			if (documentInput) documentInput.value = "";
		}
	}

	/* --------------------------------- Images -------------------------------- */

	/** One picture is one model call: a whiteboard photo, a screenshot of a slide. */
	async function onImages(files: File[]) {
		setError(null);
		if (atCapacity(files.length)) {
			if (imageInput) imageInput.value = "";
			return;
		}
		setImageBusy(true);
		const failures: string[] = [];
		try {
			for (const file of files) {
				if (file.size > limits().maxImageBytes) {
					failures.push(`"${file.name}" is ${formatBytes(file.size)}; a picture is read up to ${formatBytes(limits().maxImageBytes)}.`);
					continue;
				}
				try {
					add(await uploadFile(file));
				} catch (e) {
					// The server names an iPhone HEIC and suggests JPEG; keep that sentence whole.
					const hint = e instanceof IngestError && e.hint ? ` ${e.hint}` : "";
					failures.push(`"${file.name}": ${e instanceof Error ? e.message : "could not be read"}${hint}`);
				}
			}
			if (failures.length > 0) {
				setError({
					message: failures.join(" "),
					hint: failures.length < files.length ? "The other picture(s) were added." : undefined,
				});
			}
		} finally {
			setImageBusy(false);
			if (imageInput) imageInput.value = "";
		}
	}

	/* --------------------------------- Audio --------------------------------- */

	function stopTicker() {
		if (ticker !== undefined) clearInterval(ticker);
		ticker = undefined;
	}

	async function onRecordStart() {
		setError(null);
		try {
			const active = await startRecording();
			setRecorder(active);
			setElapsed(0);
			stopTicker();
			ticker = setInterval(() => setElapsed(active.elapsed()), 250);
		} catch (e) {
			fail(e);
		}
	}

	async function onRecordStop() {
		const active = recorder();
		if (!active) return;
		stopTicker();
		setRecorder(null);
		let taken: { blob: Blob; filename: string; durationSec: number };
		try {
			taken = await active.stop();
		} catch (e) {
			fail(e);
			return;
		}
		if (taken.durationSec > limits().maxAudioSeconds) {
			setError({
				message: `That recording is ${formatDuration(taken.durationSec)}; this server transcribes up to ${formatDuration(limits().maxAudioSeconds)}.`,
				hint: "Record one lecture per map, or raise MAX_AUDIO_SECONDS on the server.",
			});
			return;
		}
		await transcribe(taken.blob, taken.filename);
	}

	async function transcribe(blob: Blob, filename: string) {
		setAudioBusy(true);
		setError(null);
		if (atCapacity(1)) {
			setAudioBusy(false);
			if (audioInput) audioInput.value = "";
			return;
		}
		try {
			add(
				await uploadFile(new File([blob], filename, { type: blob.type || "application/octet-stream" }), {
					language: language(),
				}),
			);
		} catch (e) {
			fail(e);
		} finally {
			setAudioBusy(false);
			if (audioInput) audioInput.value = "";
		}
	}

	async function onAudioFiles(files: File[]) {
		setError(null);
		if (atCapacity(files.length)) {
			if (audioInput) audioInput.value = "";
			return;
		}
		const failures: string[] = [];
		for (const file of files) {
			if (file.size > limits().maxAudioBytes) {
				failures.push(`"${file.name}" is ${formatBytes(file.size)}; audio is transcribed up to ${formatBytes(limits().maxAudioBytes)}.`);
				continue;
			}
			try {
				await transcribe(file, file.name);
			} catch (e) {
				failures.push(`"${file.name}": ${e instanceof Error ? e.message : "could not be transcribed"}`);
			}
		}
		if (failures.length > 0) setError({ message: failures.join(" ") });
	}

	onCleanup(() => {
		stopTicker();
		recorder()?.cancel();
	});

	return (
		<div class="border border-border bg-card">
			<div class="grid divide-y divide-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
				{/* Audio */}
				<div class="p-4">
					<div class="mb-3 flex items-baseline justify-between gap-2">
						<h2 class="font-heading text-sm font-semibold">Audio lecture</h2>
						<span class="shrink-0 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
							voices into text
						</span>
					</div>

					<Show
						when={recording()}
						fallback={
							<div class="flex flex-wrap items-center gap-2">
								<Show
									when={recordingSupported()}
									fallback={
										<span class="text-[11px] text-muted-foreground">This browser cannot record.</span>
									}
								>
									<button
										type="button"
										onClick={() => void onRecordStart()}
										disabled={working()}
										class="h-9 bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
									>
										Record
									</button>
								</Show>
								<button
									type="button"
									onClick={() => audioInput?.click()}
									disabled={working()}
									class="h-9 border border-border px-3 text-sm hover:bg-accent disabled:opacity-50"
								>
									{audioBusy() ? "Uploading…" : "Upload audio"}
								</button>
								<input
									ref={audioInput}
									type="file"
									hidden
									multiple
									accept={AUDIO_ACCEPT}
									onChange={(e) => {
										const files = [...(e.target.files ?? [])];
										if (files.length > 0) void onAudioFiles(files);
									}}
								/>
							</div>
						}
					>
						<div class="flex flex-wrap items-center gap-2">
							<span class="flex items-center gap-2 border border-primary/40 bg-primary/5 px-2 py-1 font-mono text-[11px] tabular-nums text-primary">
								<span class="size-2 animate-pulse bg-primary" />
								{formatDuration(elapsed())}
							</span>
							<button
								type="button"
								onClick={() => void onRecordStop()}
								class="h-9 bg-primary px-3 text-sm font-medium text-primary-foreground"
							>
								Stop & transcribe
							</button>
							<button
								type="button"
								onClick={() => {
									recorder()?.cancel();
									stopTicker();
									setRecorder(null);
								}}
								class="h-9 border border-border px-3 text-sm hover:bg-accent"
							>
								Discard
							</button>
						</div>
					</Show>

					<div class="mt-3 flex flex-wrap items-center gap-2">
						<label class="text-[11px] text-muted-foreground" for="audio-language">
							Language
						</label>
						<select
							id="audio-language"
							value={language()}
							onChange={(e) => setLanguage(e.currentTarget.value)}
							class="h-7 border border-input bg-background px-1 font-mono text-[11px]"
						>
							<For each={LANGUAGES}>{(lang) => <option value={lang.value}>{lang.label}</option>}</For>
						</select>
						<span class="ml-auto text-[10px] text-muted-foreground">max {formatDuration(limits().maxAudioSeconds)}</span>
					</div>

					<p class="mt-3 text-[11px] leading-relaxed text-muted-foreground">
						A phone recording is fine: M4A, AMR, 3GP, MP3, WAV. It is uploaded now and transcribed when you build.
					</p>
				</div>

				{/* PDF, Word, PowerPoint */}
				<div class="p-4">
					<div class="mb-3 flex items-baseline justify-between gap-2">
						<h2 class="font-heading text-sm font-semibold">Slides &amp; documents</h2>
						<span class="shrink-0 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
							pdf · docx · pptx
						</span>
					</div>

					<div class="flex flex-wrap items-center gap-2">
						<button
							type="button"
							onClick={() => documentInput?.click()}
							disabled={working()}
							class="flex h-9 items-center gap-2 bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
						>
							<Upload size={14} stroke-width={2} />
							{readingDocuments() ? "Uploading…" : "Upload files"}
						</button>
						<input
							ref={documentInput}
							type="file"
							hidden
							multiple
							accept={DOCUMENT_ACCEPT}
							onChange={(e) => {
								const files = [...(e.target.files ?? [])];
								if (files.length > 0) void onDocuments(files);
							}}
						/>
					</div>

					<p class="mt-3 text-[11px] leading-relaxed text-muted-foreground">
						PDF up to {limits().maxPdfPages} pages · {formatBytes(limits().maxPdfBytes)}. Word and PowerPoint up
						to {formatBytes(limits().maxOfficeBytes)}.
					</p>
					<p class="mt-2 text-[11px] leading-relaxed text-muted-foreground">
						Stored now, read when you build: a text layer costs nothing, a scanned page or a picture inside a
						slide is read by the model (up to {limits().maxPdfImages} pictures per file), and a .docx/.pptx is
						read from its own XML. The run reports which was which.
					</p>
				</div>

				{/* Photo / screenshot */}
				<div class="p-4">
					<div class="mb-3 flex items-baseline justify-between gap-2">
						<h2 class="font-heading text-sm font-semibold">Photo of the board</h2>
						<span class="shrink-0 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
							png · jpeg · webp
						</span>
					</div>

					<div class="flex flex-wrap items-center gap-2">
						<button
							type="button"
							onClick={() => imageInput?.click()}
							disabled={working()}
							class="flex h-9 items-center gap-2 border border-border px-3 text-sm hover:bg-accent disabled:opacity-50"
						>
							<Camera size={14} stroke-width={2} />
							{readingImages() ? "Uploading…" : "Upload photo"}
						</button>
						<input
							ref={imageInput}
							type="file"
							hidden
							multiple
							accept={IMAGE_ACCEPT}
							onChange={(e) => {
								const files = [...(e.target.files ?? [])];
								if (files.length > 0) void onImages(files);
							}}
						/>
					</div>

					<p class="mt-3 text-[11px] leading-relaxed text-muted-foreground">
						A whiteboard photo, a handwritten note, or a screenshot of a slide. Stored now and read when you build,
						up to {formatBytes(limits().maxImageBytes)}; an iPhone HEIC photo cannot be read — share it as JPEG.
					</p>
				</div>
			</div>

			{/* Provenance of the text currently in the box */}
			<Show when={note()}>
				{(current) => (
					<div class="border-t border-border bg-muted/40 px-4 py-3">
						<div class="flex items-start gap-2">
							<FileText size={14} stroke-width={2} class="mt-0.5 shrink-0 text-muted-foreground" />
							<div class="min-w-0 flex-1 text-[11px] leading-relaxed">
								<span class="font-medium text-foreground">{current().detail}</span>
								<span class="text-muted-foreground">
									{" "}
									· uploaded — read when you build, so the wait lands where the run can show it
								</span>
								<p class="mt-1 text-muted-foreground">
									The run's process panel says what was read: the text layer, a model reading a page or a picture,
									or the file's own XML.
								</p>
							</div>
						</div>
					</div>
				)}
			</Show>

			<Show when={error()}>
				{(e) => (
					<div class="border-t border-destructive/40 bg-destructive/5 px-4 py-3 text-[11px] text-destructive">
						<p>{e().message}</p>
						<Show when={e().hint}>
							<p class="mt-1 text-destructive/80">{e().hint}</p>
						</Show>
					</div>
				)}
			</Show>
		</div>
	);
}
