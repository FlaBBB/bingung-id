import { For, Match, Show, Switch, createSignal, onCleanup } from "solid-js";
import FileText from "lucide-solid/icons/file-text";
import Upload from "lucide-solid/icons/upload";
import {
	FALLBACK_LIMITS,
	formatBytes,
	formatDuration,
	IngestError,
	type IngestLimits,
	type IngestNote,
	recordingSupported,
	type Recorder,
	startRecording,
	uploadAudio,
	uploadPdf,
} from "@/lib/ingest";

/**
 * Audio and PDF intake for Screen 01.
 *
 * Both paths end in text, which the parent places in the transcript box: the learner sees exactly
 * what the system read and can correct a mis-heard term before a map is built from it. Nothing here
 * calls `/extract`; that stays a deliberate second click.
 *
 * Honesty rules (STACK 2026): every note names what produced the text — the recording, the PDF's
 * text layer, or a model reading a scanned page — so a model-read page is never passed off as the
 * lecturer's own text.
 */

type Props = {
	limits: IngestLimits;
	busy: boolean;
	/** One result is one attachment: the parent appends it to the request's material. */
	onAdded: (entry: { kind: "audio" | "pdf"; label: string; text: string; note: IngestNote }) => void;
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

export default function SourceInputs(props: Props) {
	const [pdfBusy, setPdfBusy] = createSignal(false);
	const [audioBusy, setAudioBusy] = createSignal(false);
	const [recorder, setRecorder] = createSignal<Recorder | null>(null);
	const [elapsed, setElapsed] = createSignal(0);
	const [language, setLanguage] = createSignal<string>("auto");
	const [note, setNote] = createSignal<IngestNote | null>(null);
	const [error, setError] = createSignal<{ message: string; hint?: string } | null>(null);
	let pdfInput: HTMLInputElement | undefined;
	let audioInput: HTMLInputElement | undefined;
	let ticker: ReturnType<typeof setInterval> | undefined;

	const limits = () => props.limits ?? FALLBACK_LIMITS;
	const recording = () => recorder() !== null;
	const working = () => props.busy || pdfBusy() || audioBusy();

	function fail(e: unknown) {
		if (e instanceof IngestError) setError({ message: e.message, hint: e.hint });
		else setError({ message: e instanceof Error ? e.message : "something went wrong" });
	}

	/* ---------------------------------- PDF ---------------------------------- */

	/**
	 * Several PDFs at once are read one after another, not in parallel: each one may spend a model
	 * call per scanned page, and a learner attaching six decks should not fire six at the provider.
	 */
	async function onPdfs(files: File[]) {
		setError(null);
		if (props.count() + files.length > props.maxSources) {
			setError({
				message: `This request already has ${props.count()} attachments; it accepts ${props.maxSources}.`,
				hint: "Remove one first, or build the map for one lecture at a time.",
			});
			if (pdfInput) pdfInput.value = "";
			return;
		}
		setPdfBusy(true);
		const failures: string[] = [];
		try {
			for (const file of files) {
				if (file.size > limits().maxPdfBytes) {
					failures.push(`"${file.name}" is ${formatBytes(file.size)}; PDFs are read up to ${formatBytes(limits().maxPdfBytes)}.`);
					continue;
				}
				try {
					const result = await uploadPdf(file);
					setNote(result.note);
					props.onAdded({ kind: "pdf", label: file.name, text: result.text, note: result.note });
				} catch (e) {
					failures.push(`"${file.name}": ${e instanceof Error ? e.message : "could not be read"}`);
				}
			}
			if (failures.length > 0) setError({ message: failures.join(" "), hint: failures.length < files.length ? "The other file(s) were added." : undefined });
		} finally {
			setPdfBusy(false);
			if (pdfInput) pdfInput.value = "";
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
		if (props.count() + 1 > props.maxSources) {
			setError({
				message: `This request already has ${props.count()} attachments; it accepts ${props.maxSources}.`,
				hint: "Remove one first.",
			});
			setAudioBusy(false);
			return;
		}
		try {
			const result = await uploadAudio(blob, filename, language());
			setNote(result.note);
			props.onAdded({ kind: "audio", label: filename, text: result.text, note: result.note });
		} catch (e) {
			fail(e);
		} finally {
			setAudioBusy(false);
			if (audioInput) audioInput.value = "";
		}
	}

	async function onAudioFiles(files: File[]) {
		setError(null);
		if (props.count() + files.length > props.maxSources) {
			setError({
				message: `This request already has ${props.count()} attachments; it accepts ${props.maxSources}.`,
				hint: "Remove one first.",
			});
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
			<div class="grid divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
				{/* Audio */}
				<div class="p-4">
					<div class="mb-3 flex items-baseline justify-between">
						<h2 class="font-heading text-sm font-semibold">Audio lecture</h2>
						<span class="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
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
									Upload audio
								</button>
								<input
									ref={audioInput}
									type="file"
									hidden
									multiple
									accept="audio/*,.m4a,.mp3,.wav,.webm,.ogg,.flac"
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

					<div class="mt-3 flex items-center gap-2">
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
						<span class="ml-auto text-[10px] text-muted-foreground">
							max {formatDuration(limits().maxAudioSeconds)}
						</span>
					</div>
				</div>

				{/* PDF */}
				<div class="p-4">
					<div class="mb-3 flex items-baseline justify-between">
						<h2 class="font-heading text-sm font-semibold">Slide deck</h2>
						<span class="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">PDF</span>
					</div>

					<div class="flex flex-wrap items-center gap-2">
						<button
							type="button"
							onClick={() => pdfInput?.click()}
							disabled={working()}
							class="flex h-9 items-center gap-2 bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
						>
							<Upload size={14} stroke-width={2} />
							{pdfBusy() ? "Reading pages…" : "Upload PDF"}
						</button>
						<input
							ref={pdfInput}
							type="file"
							hidden
							multiple
							accept="application/pdf,.pdf"
							onChange={(e) => {
								const files = [...(e.target.files ?? [])];
								if (files.length > 0) void onPdfs(files);
							}}
						/>
						<span class="text-[10px] text-muted-foreground">
							up to {limits().maxPdfPages} pages · {formatBytes(limits().maxPdfBytes)}
						</span>
					</div>

					<p class="mt-3 text-[11px] leading-relaxed text-muted-foreground">
						Pages with a text layer are read exactly. A scanned page is read by the model, and that is
						labelled below — it is not the lecturer's own text.
					</p>
					<p class="mt-2 text-[10px] text-muted-foreground">A text-layer deck costs no model call.</p>
				</div>
			</div>

			{/* Provenance of the text currently in the box */}
			<Show when={note()}>
				{(current) => (
					<div class="border-t border-border bg-muted/40 px-4 py-3">
						<div class="flex items-start gap-2">
							<FileText size={14} stroke-width={2} class="mt-0.5 shrink-0 text-muted-foreground" />
							<div class="min-w-0 flex-1 text-[11px] leading-relaxed">
								<Switch>
									<Match when={current().source === "pdf"}>
										<span class="font-medium text-foreground">Read from {current().detail}</span>
										<span class="text-muted-foreground">
											{" "}
											· {(current().pages?.length ?? 0)} pages
											{(current().scannedPages ?? 0) > 0
												? `, ${current().scannedPages} read by the model (no text layer)`
												: ", all from the text layer"}
											{(current().emptyPages ?? 0) > 0 ? `, ${current().emptyPages} empty` : ""}
										</span>
									</Match>
									<Match when={current().source === "audio"}>
										<span class="font-medium text-foreground">Transcribed from {current().detail}</span>
										<span class="text-muted-foreground">
											{" "}
											· {current().durationSec ? formatDuration(current().durationSec!) : "?"} audio
											{current().language ? ` · language ${current().language}` : ""}
											{current().model ? ` · ${current().model}` : ""}
										</span>
									</Match>
									<Match when={true}>
										<span class="font-medium text-foreground">{current().detail}</span>
									</Match>
								</Switch>

								<Show when={(current().notation?.length ?? 0) > 0}>
									<p class="mt-2 text-muted-foreground">
										Notation found — check these were heard correctly before building:
									</p>
									<div class="mt-1 flex flex-wrap gap-1">
										<For each={current().notation}>
											{(term) => (
												<code class="border border-border bg-background px-1 py-0.5 font-mono text-[10px]">
													{term}
												</code>
											)}
										</For>
									</div>
								</Show>

								<p class="mt-2 text-muted-foreground">
									This text is in the box below. Fix a mis-heard term there, then build the map.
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
