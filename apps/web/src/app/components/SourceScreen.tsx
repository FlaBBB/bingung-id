import { Show, createSignal, onMount } from "solid-js";
import MaterialList from "@/components/MaterialList";
import SourceInputs from "@/components/SourceInputs";
import TopicGate from "@/components/TopicGate";
import { bigO } from "@/fixtures/big-o";
import { demo } from "@/fixtures/demo";
import type { DemoFixture } from "@/fixtures/types";
import { isExtractResponse } from "@/lib/api";
import { apiUrl } from "@/lib/api-base";
import { isRecord } from "@/lib/guards";
import { isTestItem } from "@/lib/items";
import {
	analyseTopics,
	FALLBACK_LIMITS,
	formatBytes,
	fetchIngestLimits,
	type IngestLimits,
	type MaterialEntry,
	type TopicAnalysisReply,
	type TopicChoice,
	toWireSources,
} from "@/lib/ingest";
import { store } from "@/lib/store";
import { beginRun, finishRun, graphHash, newRunId, recordBuild, recordTrace, step } from "@/lib/trajectory";

/**
 * Screen 01 — Source.
 *
 * One action: give the system material. The goal map and the kit are produced automatically; the
 * learner never builds the reference map. On success we move straight to the board.
 *
 * Material is a LIST, because a learner has a recording, two slide decks and some notes. Every
 * attachment keeps its provenance, and the request is built from all of them at once.
 *
 * The flow before a build:
 *   1. attach sources (paste, .txt/.md, PDFs, recordings — several of each kind);
 *   2. the topic gate asks the model whether this is one subject;
 *   3. if it is not, the learner chooses which topics to map (AI recommendation pre-selected);
 *   4. the build runs on that focus.
 * A coherent request skips step 3 entirely, so the normal case is not slowed down.
 */

const SAMPLE = `Oke, hari ini kita bahas inheritance di pemrograman berorientasi objek. Konsep
inheritance itu subclass mewarisi atribut dan method dari superclass. Contohnya class
Mahasiswa itu subclass dari class Person, jadi Mahasiswa otomatis punya atribut nama dan
umur dari Person tanpa nulis ulang. Tujuan inheritance sebenarnya untuk reuse kode. Tapi
ingat, kalau overloading itu beda ya, overloading itu nama method sama tapi parameter beda
dalam satu class. Sedangkan overriding itu subclass nulis ulang implementasi method yang
sama dari superclass. Nah banyak yang ketuker. Polimorfisme itu kemampuan objek merespon
method yang sama dengan cara beda, jadi ini konsekuensi dari overriding. Kalau encapsulation
itu soal menyembunyikan data dengan private, jadi aksesnya lewat getter setter.`;

/** The minimum the server asks for; below this a map cannot be built from the text. */
const MIN_CHARS = 40;

let localId = 0;
const nextId = () => `m${++localId}`;

export default function SourceScreen() {
	const [entries, setEntries] = createSignal<MaterialEntry[]>([]);
	/** The entry loaded into the editor, so a mis-heard term can be corrected in place. */
	const [editingId, setEditingId] = createSignal<string | null>(null);
	const [draftText, setDraftText] = createSignal("");

	const [busy, setBusy] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const [limits, setLimits] = createSignal<IngestLimits>(FALLBACK_LIMITS);
	const [maxInput, setMaxInput] = createSignal(256_000);
	const [maxSources, setMaxSources] = createSignal(12);

	/** Set while the learner is answering the topic question; the build waits for it. */
	const [gate, setGate] = createSignal<TopicAnalysisReply | null>(null);
	/** The choice to build with, when the gate ran and the learner confirmed. */
	const [choice, setChoice] = createSignal<TopicChoice | null>(null);

	let fileInput: HTMLInputElement | undefined;

	// The server owns the ceilings: showing them here stops a 40 MB recording from failing after
	// the upload, and a 256k paste from failing after a round trip.
	onMount(async () => {
		try {
			const res = await fetch(apiUrl("/health"));
			const json: unknown = await res.json();
			if (isRecord(json) && isRecord(json.limits)) {
				const l = json.limits;
				if (typeof l.maxTranscriptChars === "number") setMaxInput(l.maxTranscriptChars);
				if (typeof l.maxSources === "number") setMaxSources(l.maxSources);
			}
		} catch {
			// keep the default; the server still validates
		}
		setLimits((await fetchIngestLimits()).limits);
	});

	const total = () => entries().reduce((sum, entry) => sum + entry.text.length, 0);
	const ready = () => total() >= MIN_CHARS && total() <= maxInput() && !busy();

	/** Appends one attachment and returns its id, so a caller can open it immediately. */
	function addEntry(entry: Omit<MaterialEntry, "id">): string {
		const id = nextId();
		setEntries((current) => [...current, { ...entry, id }]);
		setChoice(null);
		setGate(null);
		setError(null);
		return id;
	}

	function removeEntry(id: string) {
		setEntries((current) => current.filter((entry) => entry.id !== id));
		if (editingId() === id) setEditingId(null);
		setChoice(null);
		setError(null);
	}

	/** Editing keeps the entry's provenance, flagged: the learner fixed a term, the model read the rest. */
	function commitEdit() {
		const id = editingId();
		if (!id) return;
		setEntries((current) =>
			current.map((entry) =>
				entry.id === id ? { ...entry, text: draftText(), note: { ...entry.note, edited: true } } : entry,
			),
		);
		setEditingId(null);
		setChoice(null);
	}

	function openEditor(entry: MaterialEntry) {
		setEditingId(entry.id);
		setDraftText(entry.text);
	}

	async function onFile(file: File) {
		if (!/\.(txt|md)$/i.test(file.name)) {
			setError(`"${file.name}" is not supported here. PDFs go through "Upload PDF"; audio through "Upload audio".`);
			return;
		}
		if (entries().length + 1 > maxSources()) {
			setError(`This request already has ${entries().length} attachments; it accepts ${maxSources()}.`);
			return;
		}
		addEntry({
			kind: "text",
			label: file.name,
			text: await file.text(),
			note: { source: "text-file", detail: file.name },
		});
	}

	/**
	 * The build button. It asks the topic gate first when the material may cover several subjects;
	 * a coherent request builds straight away.
	 */
	async function onBuild() {
		setError(null);
		const material = entries();
		if (material.length === 0) return;

		// One run spans the whole action: the gate, the build and the questions. A learner who waited
		// should be able to see that the gate answered, not have it appear as a separate run.
		beginRun(material);

		// A gate answer that was already given is reused: pressing build again must not ask twice.
		const decided = choice();
		if (decided) {
			await build(decided);
			return;
		}

		setBusy(true);
		const gateStarted = Date.now();
		step({
			phase: "gate",
			kind: "note",
			name: "check the subject",
			detail: `${material.length} source(s) · ${material.reduce((sum, entry) => sum + entry.text.length, 0)} chars`,
		});
		try {
			const analysis = await analyseTopics(material, (trace, at) => recordTrace(trace, "gate", at));
			// No usable answer, or one subject: build now. The gate never blocks a learner.
			step({
				phase: "gate",
				kind: "note",
				name: analysis ? (analysis.mixed ? "several subjects" : "one subject") : "no answer",
				detail: analysis
					? `${analysis.topics.length} topic(s) · ${analysis.mixed ? "asking which to map" : "building straight away"}`
					: "the gate could not be read · building anyway",
				ms: Date.now() - gateStarted,
			});
			if (!analysis || !analysis.mixed || analysis.topics.length <= 1) {
				await build(null);
				return;
			}
			setGate(analysis);
		} catch (e) {
			// The gate is an optimisation of the question, not a requirement: if it fails, build.
			console.warn("topic gate unavailable", e);
			await build(null);
		} finally {
			setBusy(false);
		}
	}

	async function build(topicChoice: TopicChoice | null) {
		setBusy(true);
		setError(null);
		setGate(null);
		beginRun(entries());
		const sourceCount = entries().length;
		const chars = entries().reduce((sum, entry) => sum + entry.text.length, 0);
		const startedAt = Date.now();
		step({
			phase: "build",
			kind: "note",
			name: "build the map",
			detail: `${sourceCount} source(s) · ${chars} chars${topicChoice ? ` · focus ${topicChoice.topicTitles.join(", ")}` : ""}`,
		});
		try {
			// One request for the whole action: the map and the five questions come back together, so the
			// learner waits once instead of on two screens.
			const res = await fetch(apiUrl("/build"), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					sources: toWireSources(entries()),
					...(topicChoice ? { topics: topicChoice.topicIds, topicTitles: topicChoice.topicTitles } : {}),
				}),
			});
			const json: unknown = await res.json().catch(() => null);
			if (!res.ok) {
				const message = isRecord(json) && typeof json.error === "string" ? json.error : `request failed (${res.status})`;
				const hint = isRecord(json) && typeof json.hint === "string" ? ` ${json.hint}` : "";
				throw new Error(`${message}${hint}`);
			}
			if (!isExtractResponse(json)) throw new Error("the extraction reply was malformed");

			if (!json.draft || !json.map || !json.kit) {
				// Every attempt failed the same hard checks: pressing Build again asks the model the
				// same question again. Say it is the model's failure and what it kept getting wrong,
				// instead of blaming the material or promising a retry that rarely helps.
				const attempts = json.attempts ?? 1;
				const detail = json.problems.slice(0, 2).join("; ") || "unknown reason";
				throw new Error(
					`The model did not produce a map the harness accepts in ${attempts} attempts. This is a model failure, not a problem with your material. It kept failing: ${detail}.`,
				);
			}

			// Every stage the server ran, with what it asked and what came back. This is the curve the
			// panel draws: reading it must not require opening a trace file on the machine.
			recordTrace(json.trace, "build", startedAt);
			const deliveredAt = Date.now();
			recordBuild({
				buildId: typeof json.buildId === "string" ? json.buildId : newRunId(),
				graphHash: graphHash(json.map),
				model: json.model,
				promptVersion: json.promptVersion,
				concepts: json.map.nodes.filter((node) => node.type === "concept").length,
				propositions: json.kit.links.length,
				items: Array.isArray(json.items) ? json.items.length : 0,
				durationMs: json.durationMs,
				totalDurationMs: deliveredAt - startedAt,
				attempts: json.attempts,
				truncated: Boolean(json.material?.truncated),
				focusedOn: topicChoice?.topicTitles ?? [],
			});

			// The board shows one transcript; several sources are shown in the order attached, labelled.
			const transcript = entries()
				.map((entry, index) => `[s${index + 1} ${entry.kind}: ${entry.label}]\n${entry.text}`)
				.join("\n\n");

			store.beginSession({
				transcript,
				draft: json.draft,
				map: json.map,
				kit: json.kit,
				model: json.model,
				promptVersion: json.promptVersion,
				durationMs: json.durationMs,
			});

			// The map is usable without items (the pre-test can still generate them later), so a failed
			// item batch narrows the report instead of discarding a good map.
			const items = Array.isArray(json.items) ? json.items : [];
			const usable = items.filter(isTestItem);
			if (usable.length === 5) {
				store.setItems(usable);
				store.setItemsOrigin("ai");
			} else {
				setError("The map was built, but the five questions could not be drafted. You can generate them on the pre-test screen.");
			}
			setChoice(null);
			finishRun("ok");
		} catch (e) {
			const message = e instanceof Error ? e.message : "extraction failed";
			setError(message);
			step({ phase: "build", kind: "error", name: "build failed", detail: message, ms: Date.now() - startedAt });
			finishRun("error", message);
		} finally {
			setBusy(false);
		}
	}

	/** No API key, no network: the same flow with a stored extraction and sample items. */
	function loadFixture(fixture: DemoFixture) {
		store.beginSession({
			transcript: fixture.transcript,
			draft: fixture.draft,
			map: fixture.map,
			kit: fixture.kit,
			model: fixture.model,
			promptVersion: fixture.promptVersion,
			durationMs: fixture.durationMs,
		});
		store.setItems(fixture.items);
		store.setItemsOrigin("fixture");
	}

	const editing = () => entries().find((entry) => entry.id === editingId()) ?? null;
	const overLimit = () => total() > maxInput();

	return (
		<div class="mx-auto max-w-3xl px-4 py-10">
			<header class="mb-6">
				<h1 class="text-2xl font-semibold tracking-tight">Give it material</h1>
				<p class="mt-1 text-sm text-muted-foreground">
					Paste a transcript, record the lecture, or upload slides — several of each if that is what you
					have. The system builds one reference map, the kit, and five diagnostic questions from all of it.
				</p>
			</header>

			<div class="space-y-3">
				<SourceInputs
					limits={limits()}
					busy={busy()}
					count={() => entries().length}
					maxSources={maxSources()}
					onAdded={(entry) => addEntry(entry)}
				/>

				<MaterialList
					entries={entries()}
					total={total()}
					cap={maxInput()}
					busy={busy()}
					onRemove={removeEntry}
					onEdit={openEditor}
				/>

				{/* The editor: whichever attachment is open, for correcting a mis-heard term. */}
				<Show when={editing()}>
					{(entry) => (
						<div class="border border-border bg-card">
							<div class="flex items-baseline justify-between border-b border-border px-4 py-2">
								<h2 class="font-heading text-sm font-semibold">Edit {entry().label}</h2>
								<button type="button" onClick={() => setEditingId(null)} class="text-[11px] text-muted-foreground hover:text-foreground">
									Close
								</button>
							</div>
							<div class="space-y-2 p-4">
								<textarea
									value={draftText()}
									onInput={(e) => setDraftText(e.currentTarget.value)}
									class="min-h-48 w-full resize-y border border-input bg-background px-3 py-2 font-mono text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
								/>
								<div class="flex items-center gap-2">
									<button type="button" onClick={commitEdit} class="h-8 bg-primary px-3 text-xs font-medium text-primary-foreground">
										Save correction
									</button>
									<span class="text-[11px] text-muted-foreground">
										Correcting a term read by speech-to-text or a model keeps the rest of the text as it was.
									</span>
								</div>
							</div>
						</div>
					)}
				</Show>

				{/* Paste straight into the request, without a file. */}
				<div class="border border-border bg-card p-4">
					<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
						<h2 class="font-heading text-sm font-semibold">Notes or transcript</h2>
						<div class="flex flex-wrap items-center gap-2">
							<button
								type="button"
								onClick={() => {
									const noteCount = entries().filter((entry) => entry.kind === "text").length + 1;
									const id = addEntry({
										kind: "text",
										label: `Note ${noteCount}`,
										text: "",
										note: { source: "pasted", detail: "Pasted text" },
									});
									// A blank note is useless until it has text: open it for typing straight away.
									setDraftText("");
									setEditingId(id);
								}}
								class="h-7 border border-border px-2 text-[11px] hover:bg-accent"
							>
								Add note
							</button>
							<button
								type="button"
								onClick={() => {
									addEntry({
										kind: "text",
										label: "Sample lecture",
										text: SAMPLE,
										note: { source: "pasted", detail: "Sample lecture" },
									});
								}}
								class="h-7 border border-border px-2 text-[11px] hover:bg-accent"
							>
								Use sample
							</button>
							<button type="button" onClick={() => fileInput?.click()} class="h-7 border border-border px-2 text-[11px] hover:bg-accent">
								Upload .txt/.md
							</button>
							<input
								ref={fileInput}
								type="file"
								hidden
								multiple
								accept=".txt,.md"
								onChange={(e) => {
									const files = [...(e.target.files ?? [])];
									for (const file of files) void onFile(file);
									e.currentTarget.value = "";
								}}
							/>
						</div>
					</div>
					<p class="text-[11px] text-muted-foreground">
						Add a note, then click it in the list above to type or paste into it.
					</p>
				</div>

				{/* The topic question, when the material covers several subjects. */}
				<Show when={gate()}>
					{(analysis) => (
						<TopicGate
							analysis={analysis()}
							busy={busy()}
							onCancel={() => {
								setGate(null);
								finishRun("cancelled", "the learner closed the topic question");
							}}
							onConfirm={(picked) => {
								setChoice(picked);
								setGate(null);
								void build(picked);
							}}
						/>
					)}
				</Show>

				{/* Empty-state shortcuts and the build action. */}
				<div class="border border-border bg-card">
					<div class="flex flex-wrap items-center gap-2 p-4">
						<button
							type="button"
							onClick={() => void onBuild()}
							disabled={busy() || !ready()}
							class="h-9 bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
						>
							{busy() ? "Building map…" : "Build map & kit"}
						</button>
						<button type="button" onClick={() => loadFixture(demo)} class="h-9 border border-border px-3 text-sm hover:bg-accent">
							Load offline demo
						</button>
						<button
							type="button"
							onClick={() => loadFixture(bigO)}
							title={`${bigO.source?.title ?? "Big O course"} — ${bigO.source?.channel ?? "YouTube"}`}
							class="h-9 border border-border px-3 text-sm hover:bg-accent"
						>
							Load Big O course (YouTube)
						</button>

						<span class="ml-auto font-mono text-[11px] text-muted-foreground">
							{entries().length} attachment{entries().length === 1 ? "" : "s"} · {formatBytes(total())}
						</span>
					</div>

					<Show when={overLimit()}>
						<div class="border-t border-destructive/40 bg-destructive/5 px-4 py-2 text-[11px] text-destructive">
							That is {(total() - maxInput()).toLocaleString("en")} characters over the{" "}
							{maxInput().toLocaleString("en")} limit. Remove an attachment, or raise{" "}
							<span class="font-mono">MAX_INPUT_CHARS</span> on the server.
						</div>
					</Show>

					<Show when={!overLimit() && total() > 0 && total() < MIN_CHARS}>
						<div class="border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
							A little more text is needed — at least {MIN_CHARS} characters.
						</div>
					</Show>

					<Show when={error()}>
						<div class="border-t border-destructive/40 bg-destructive/5 px-4 py-2 text-[11px] text-destructive">
							{error()}
						</div>
					</Show>
				</div>
			</div>

			<Show when={store.extraction()}>
				{(ex) => (
					<div class="mt-3 flex items-center justify-between border border-border bg-card px-3 py-2 text-xs">
						<span class="text-muted-foreground">
							Last build · {ex().draft.concepts.length} concepts · {ex().kit.links.length} links ·{" "}
							{ex().model}
						</span>
						<button type="button" onClick={() => store.setStep(1)} class="h-7 border border-border px-2 hover:bg-accent">
							Go to pre-test →
						</button>
					</div>
				)}
			</Show>

			<Show when={bigO.source}>
				{(source) => (
					<p class="mt-3 text-[11px] text-muted-foreground">
						Big O course transcript adapted from{" "}
						<a href={source().url} target="_blank" rel="noreferrer" class="underline underline-offset-2 hover:text-foreground">
							{source().title} — {source().channel}
						</a>{" "}
						(YouTube). Test items written by the team for the offline demo.
					</p>
				)}
			</Show>
		</div>
	);
}
