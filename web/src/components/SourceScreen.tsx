import { Show, createSignal } from "solid-js";
import { store } from "@/lib/store";
import type { ExtractResponse } from "@/lib/types";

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
	let fileInput: HTMLInputElement | undefined;

	async function ingest(text: string) {
		setBusy(true);
		setError(null);
		try {
			const res = await fetch("/api/extract", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ transcript: text }),
			});
			const json = (await res.json()) as ExtractResponse & { error?: string };
			if (!res.ok) throw new Error(json.error ?? `request failed (${res.status})`);

			if (!json.map || !json.kit) {
				throw new Error(`Draft rejected: ${json.problems.join("; ") || "unknown reason"}`);
			}

			store.setExtraction({
				transcript: text,
				draft: json.draft,
				map: json.map,
				kit: json.kit,
				model: json.model,
				promptVersion: json.promptVersion,
				durationMs: json.durationMs,
			});
			store.setStep(1);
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

	const ready = () => transcript().trim().length >= 40;

	return (
		<div class="mx-auto max-w-3xl px-4 py-10">
			<header class="mb-6">
				<h1 class="text-2xl font-semibold tracking-tight">Give it material</h1>
				<p class="mt-1 text-sm text-muted-foreground">
					Paste a transcript or drop a .txt. The system builds the reference map and the kit for
					you — you go straight to the board afterwards.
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

						<span class="ml-auto font-mono text-[11px] text-muted-foreground">
							<Show when={fileName()} fallback={`${transcript().trim().length} chars`}>
								{fileName()} · {transcript().trim().length} chars
							</Show>
						</span>
					</div>

					<Show when={!ready() && transcript().length > 0}>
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
				</div>
			</div>

			<Show when={store.extraction()}>
				{(ex) => (
					<div class="mt-3 flex items-center justify-between border border-border bg-card px-3 py-2 text-xs">
						<span class="text-muted-foreground">
							Map ready · {ex().draft.concepts.length} concepts · {ex().kit.links.length} links ·{" "}
							{ex().model}
						</span>
						<button
							type="button"
							onClick={() => store.setStep(1)}
							class="h-7 border border-border px-2 hover:bg-accent"
						>
							Go to board →
						</button>
					</div>
				)}
			</Show>
		</div>
	);
}
