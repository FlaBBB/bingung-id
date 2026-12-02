import { Show, createSignal, onMount } from "solid-js";
import MaterialList from "@/components/MaterialList";
import SourceInputs from "@/components/SourceInputs";
import TopicGate from "@/components/TopicGate";
import { apiUrl } from "@/lib/api-base";
import { isRecord } from "@/lib/guards";
import {
	analyseTopics,
	FALLBACK_LIMITS,
	formatBytes,
	fetchIngestLimits,
	type IngestLimits,
	type MaterialEntry,
	type TopicChoice,
	toWireSources,
} from "@/lib/ingest";
import { beginRun, finishRun, graphHash, recordBuild, recordTrace, step } from "@/lib/trajectory";
import { createRun, type RunDetail } from "@/components/workbench/api";

/**
 * New run: material in, a stored build out.
 *
 * This is the only input the workbench has. Everything after it is inspection: the run screen shows
 * the map, the pre-test and post-test forms, and the process that produced them. The topic gate is
 * kept because it is part of the harness and changes what gets mapped, not because a learner has to
 * answer it here — the recommended group is pre-selected and one click continues.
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

/** The server refuses less than this, so the button does too. */
const MIN_CHARS = 40;

let localId = 0;
const nextId = () => `m${++localId}`;

export default function NewRun(props: { onCreated: (run: RunDetail) => void }) {
	const [entries, setEntries] = createSignal<MaterialEntry[]>([]);
	const [editingId, setEditingId] = createSignal<string | null>(null);
	const [draftText, setDraftText] = createSignal("");
	const [busy, setBusy] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const [limits, setLimits] = createSignal<IngestLimits>(FALLBACK_LIMITS);
	const [maxInput, setMaxInput] = createSignal(256_000);
	const [maxSources, setMaxSources] = createSignal(12);
	const [gate, setGate] = createSignal<Awaited<ReturnType<typeof analyseTopics>>>(null);

	let fileInput: HTMLInputElement | undefined;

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
	const editing = () => entries().find((entry) => entry.id === editingId()) ?? null;

	function addEntry(entry: Omit<MaterialEntry, "id">): string {
		const id = nextId();
		setEntries((current) => [...current, { ...entry, id }]);
		setGate(null);
		setError(null);
		return id;
	}

	function removeEntry(id: string) {
		setEntries((current) => current.filter((entry) => entry.id !== id));
		if (editingId() === id) setEditingId(null);
	}

	function commitEdit() {
		const id = editingId();
		if (!id) return;
		setEntries((current) =>
			current.map((entry) =>
				entry.id === id ? { ...entry, text: draftText(), note: { ...entry.note, edited: true } } : entry,
			),
		);
		setEditingId(null);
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
		addEntry({ kind: "text", label: file.name, text: await file.text(), note: { source: "text-file", detail: file.name } });
	}

	/** The build button: ask the gate first when the material may cover several subjects. */
	async function onBuild() {
		setError(null);
		if (entries().length === 0) return;
		beginRun(entries());
		setBusy(true);
		const gateStarted = Date.now();
		step({ phase: "gate", kind: "note", name: "check the subject", detail: `${entries().length} source(s) · ${total()} chars` });
		try {
			const analysis = await analyseTopics(entries(), (trace, at) => recordTrace(trace, "gate", at));
			step({
				phase: "gate",
				kind: "note",
				name: analysis ? (analysis.mixed ? "several subjects" : "one subject") : "no answer",
				detail: analysis ? `${analysis.topics.length} topic(s)` : "the gate could not be read · building anyway",
				ms: Date.now() - gateStarted,
			});
			if (!analysis || !analysis.mixed || analysis.topics.length <= 1) {
				await build(null);
				return;
			}
			setGate(analysis);
		} catch (e) {
			console.warn("topic gate unavailable", e);
			await build(null);
		} finally {
			setBusy(false);
		}
	}

	async function build(choice: TopicChoice | null) {
		setBusy(true);
		setError(null);
		setGate(null);
		const startedAt = Date.now();
		step({
			phase: "build",
			kind: "note",
			name: "build the run",
			detail: `${entries().length} source(s) · ${total()} chars${choice ? ` · focus ${choice.topicTitles.join(", ")}` : ""}`,
		});
		try {
			const run = await createRun({ sources: toWireSources(entries()), topicTitles: choice?.topicTitles });
			// The stored trace is the run's process: replay it into the live panel as well, so the
			// drawer and the run screen agree.
			recordTrace(run.trace, "build", startedAt);
			const map = run.outputs?.map ?? null;
			recordBuild({
				buildId: run.id.slice(0, 8),
				graphHash: map ? graphHash(map) : "—",
				model: run.model,
				promptVersion: run.promptVersion,
				concepts: run.concepts,
				propositions: run.propositions,
				items: run.items,
				durationMs: run.durationMs,
				totalDurationMs: run.totalDurationMs,
				attempts: run.attempts,
				truncated: run.material.truncated,
				focusedOn: choice?.topicTitles ?? [],
			});
			finishRun(run.status === "ok" ? "ok" : "error", run.error ?? undefined);
			props.onCreated(run);
		} catch (e) {
			const message = e instanceof Error ? e.message : "the build failed";
			setError(message);
			step({ phase: "build", kind: "error", name: "build failed", detail: message, ms: Date.now() - startedAt });
			finishRun("error", message);
		} finally {
			setBusy(false);
		}
	}

	return (
		<div class="mx-auto max-w-3xl px-4 py-10">
			<header class="mb-6">
				<p class="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">new run</p>
				<h1 class="mt-1 text-2xl font-semibold tracking-tight">Give the harness material</h1>
				<p class="mt-1 text-sm text-muted-foreground">
					One action: the system reads it, builds the reference map, writes the five question pairs and stores
					the whole process. The next screen shows what came out, not a learner walkthrough.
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
					onEdit={(entry) => {
						setEditingId(entry.id);
						setDraftText(entry.text);
					}}
				/>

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
								<button type="button" onClick={commitEdit} class="h-8 bg-primary px-3 text-xs font-medium text-primary-foreground">
									Save correction
								</button>
							</div>
						</div>
					)}
				</Show>

				<div class="border border-border bg-card p-4">
					<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
						<h2 class="font-heading text-sm font-semibold">Notes or transcript</h2>
						<div class="flex flex-wrap items-center gap-2">
							<button
								type="button"
								onClick={() => {
									const noteCount = entries().filter((entry) => entry.kind === "text").length + 1;
									const id = addEntry({ kind: "text", label: `Note ${noteCount}`, text: "", note: { source: "pasted", detail: "Pasted text" } });
									setDraftText("");
									setEditingId(id);
								}}
								class="h-7 border border-border px-2 text-[11px] hover:bg-accent"
							>
								Add note
							</button>
							<button
								type="button"
								onClick={() => addEntry({ kind: "text", label: "Sample lecture", text: SAMPLE, note: { source: "pasted", detail: "Sample lecture" } })}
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
					<p class="text-[11px] text-muted-foreground">Add a note, then click it above to type or paste into it.</p>
				</div>

				<Show when={gate()}>
					{(analysis) => (
						<TopicGate
							analysis={analysis()!}
							busy={busy()}
							onCancel={() => setGate(null)}
							onConfirm={(picked) => {
								setGate(null);
								void build(picked);
							}}
						/>
					)}
				</Show>

				<div class="border border-border bg-card">
					<div class="flex flex-wrap items-center gap-2 p-4">
						<button
							type="button"
							onClick={() => void onBuild()}
							disabled={busy() || !ready()}
							class="h-9 bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
						>
							{busy() ? "Building and storing…" : "Build run"}
						</button>
						<span class="ml-auto font-mono text-[11px] text-muted-foreground">
							{entries().length} attachment{entries().length === 1 ? "" : "s"} · {formatBytes(total())}
						</span>
					</div>
					<Show when={total() > 0 && total() < MIN_CHARS}>
						<div class="border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
							A little more text is needed — at least {MIN_CHARS} characters.
						</div>
					</Show>
					<Show when={total() > maxInput()}>
						<div class="border-t border-destructive/40 bg-destructive/5 px-4 py-2 text-[11px] text-destructive">
							That is {(total() - maxInput()).toLocaleString("en")} characters over the {maxInput().toLocaleString("en")} limit.
						</div>
					</Show>
					<Show when={error()}>
						<div class="border-t border-destructive/40 bg-destructive/5 px-4 py-2 text-[11px] text-destructive">{error()}</div>
					</Show>
				</div>
			</div>
		</div>
	);
}
