import { Show, createSignal, onMount } from "solid-js";
import { bigO } from "@/fixtures/big-o";
import { demo } from "@/fixtures/demo";
import type { DemoFixture } from "@/fixtures/types";
import { isExtractResponse } from "@/lib/api";
import { isRecord } from "@/lib/guards";
import { store } from "@/lib/store";

/**
 * Screen 01 — Source.
 *
 * One action: give the system material. The goal map and the kit are produced
 * automatically; the learner never builds the reference map. On success we move
 * straight to the board.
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

export default function SourceScreen() {
	const [transcript, setTranscript] = createSignal("");
	const [busy, setBusy] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const [fileName, setFileName] = createSignal<string | null>(null);
	const [limit, setLimit] = createSignal(60_000);
	let fileInput: HTMLInputElement | undefined;

	// The server owns the ceiling; showing it here stops a 29k paste from
	// failing only after the round trip.
	onMount(async () => {
		try {
			const res = await fetch("/api/health");
			const json: unknown = await res.json();
			if (isRecord(json) && isRecord(json.limits) && typeof json.limits.maxTranscriptChars === "number") {
				setLimit(json.limits.maxTranscriptChars);
			}
		} catch {
			// keep the default; the server still validates
		}
	});

	async function ingest(text: string) {
		setBusy(true);
		setError(null);
		try {
			const res = await fetch("/api/extract", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ transcript: text }),
			});
			const json: unknown = await res.json().catch(() => null);
			if (!res.ok) {
				const message = isRecord(json) && typeof json.error === "string" ? json.error : `request failed (${res.status})`;
				throw new Error(message);
			}
			if (!isExtractResponse(json)) throw new Error("extraction reply was malformed");

			if (!json.map || !json.kit) {
				const attempts = json.attempts ?? 1;
				const detail = json.problems.join("; ") || "unknown reason";
				throw new Error(
					`The AI drafter was rejected after ${attempts} attempt(s) — a model failure, not your transcript. Press Build again. (${detail})`,
				);
			}

			store.beginSession({
				transcript: text,
				draft: json.draft,
				map: json.map,
				kit: json.kit,
				model: json.model,
				promptVersion: json.promptVersion,
				durationMs: json.durationMs,
				fallback: json.fallback === true,
			});
		} catch (e) {
			setError(e instanceof Error ? e.message : "extraction failed");
		} finally {
			setBusy(false);
		}
	}

	async function onFile(file: File) {
		if (!/\.(txt|md)$/i.test(file.name)) {
			setError(
				`"${file.name}" is not supported. Audio and PDF are not implemented yet — use text or .txt.`,
			);
			return;
		}
		const text = await file.text();
		setTranscript(text);
		setFileName(file.name);
		setError(null);
	}

	const length = () => transcript().trim().length;
	const overLimit = () => length() > limit();
	const ready = () => length() >= 40 && !overLimit();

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

	return (
		<div class="mx-auto max-w-3xl px-4 py-10">
			<header class="mb-6">
				<h1 class="text-2xl font-semibold tracking-tight">Give it material</h1>
				<p class="mt-1 text-sm text-muted-foreground">
					Paste a transcript or drop a .txt. The system builds the reference map, the kit, and five
					diagnostic questions for you — then you take the pre-test.
				</p>
			</header>

			<div class="border border-border bg-card">
				<div class="space-y-3 p-4">
					<textarea
						value={transcript()}
						onInput={(e) => {
							setTranscript(e.currentTarget.value);
							setFileName(null);
						}}
						placeholder="Paste the lecture transcript here…"
						class="min-h-72 w-full resize-y border border-input bg-background px-3 py-2 font-mono text-xs leading-relaxed placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					/>

					<div class="flex flex-wrap items-center gap-2">
						<button
							type="button"
							onClick={() => void ingest(transcript())}
							disabled={busy() || !ready()}
							class="h-9 bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
						>
							{busy() ? "Building map…" : "Build map & kit"}
						</button>

						<button
							type="button"
							onClick={() => {
								setTranscript(SAMPLE);
								setFileName(null);
							}}
							class="h-9 border border-border px-3 text-sm hover:bg-accent"
						>
							Use sample
						</button>

						<button
							type="button"
							onClick={() => fileInput?.click()}
							class="h-9 border border-border px-3 text-sm hover:bg-accent"
						>
							Upload .txt
						</button>
						<input
							ref={fileInput}
							type="file"
							hidden
							accept=".txt,.md"
							onChange={(e) => {
								const f = e.target.files?.[0];
								if (f) void onFile(f);
							}}
						/>

						<button
							type="button"
							onClick={() => loadFixture(demo)}
							class="h-9 border border-border px-3 text-sm hover:bg-accent"
						>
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

						<span
							class="ml-auto font-mono text-[11px]"
							classList={{
								"text-destructive": overLimit(),
								"text-muted-foreground": !overLimit(),
							}}
						>
							<Show when={fileName()} fallback={`${length()} / ${limit()} chars`}>
								{fileName()} · {length()} / {limit()} chars
							</Show>
						</span>
					</div>

					<Show when={overLimit()}>
						<p class="text-[11px] text-destructive">
							That is {length() - limit()} characters over the {limit()} limit. Split the lecture or
							raise <span class="font-mono">MAX_TRANSCRIPT_CHARS</span> on the server.
						</p>
					</Show>

					<Show when={!overLimit() && length() > 0 && length() < 40}>
						<p class="text-[11px] text-muted-foreground">
							A little more text is needed — at least 40 characters.
						</p>
					</Show>

					<Show when={error()}>
						{(e) => (
							<div class="border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
								{e()}
							</div>
						)}
					</Show>

					<div class="border-t border-border pt-3 text-[11px] text-muted-foreground">
						<strong class="text-foreground">Supported:</strong> pasted text, .txt, .md.{" "}
						<strong class="text-foreground">Not yet:</strong> audio recording, PDF.
					</div>

					<Show when={bigO.source}>
						{(source) => (
							<p class="text-[11px] text-muted-foreground">
								Big O course transcript adapted from{" "}
								<a
									href={source().url}
									target="_blank"
									rel="noreferrer"
									class="underline underline-offset-2 hover:text-foreground"
								>
									{source().title} — {source().channel}
								</a>{" "}
								(YouTube). Test items written by the team for the offline demo.
							</p>
						)}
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
						<button
							type="button"
							onClick={() => store.setStep(1)}
							class="h-7 border border-border px-2 hover:bg-accent"
						>
							Go to pre-test →
						</button>
					</div>
				)}
			</Show>
		</div>
	);
}
