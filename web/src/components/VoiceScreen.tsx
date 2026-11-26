import { For, Show, createSignal } from "solid-js";
import { store } from "@/lib/store";
import type { ExtractResponse } from "@/lib/types";

const SAMPLE = `Oke, hari ini kita bahas inheritance di pemrograman berorientasi objek. Konsep
inheritance itu subclass mewarisi atribut dan method dari superclass. Contohnya class
Mahasiswa itu subclass dari class Person, jadi Mahasiswa otomatis punya atribut nama dan
umur dari Person tanpa nulis ulang. Tujuan inheritance sebenarnya untuk reuse kode. Tapi
ingat, kalau overloading itu beda ya, overloading itu nama method sama tapi parameter beda
dalam satu class. Sedangkan overriding itu subclass nulis ulang implementasi method yang
sama dari superclass. Nah banyak yang ketuker. Polimorfisme itu kemampuan objek merespon
method yang sama dengan cara beda, jadi ini konsekuensi dari overriding. Kalau encapsulation
itu soal menyembunyikan data dengan private, jadi aksesnya lewat getter setter.`;

export default function VoiceScreen() {
	const [transcript, setTranscript] = createSignal("");
	const [busy, setBusy] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const [result, setResult] = createSignal<ExtractResponse | null>(null);

	async function extract() {
		setBusy(true);
		setError(null);
		setResult(null);
		try {
			const res = await fetch("/api/extract", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ transcript: transcript() }),
			});
			const json = (await res.json()) as ExtractResponse & { error?: string };
			if (!res.ok) throw new Error(json.error ?? `request failed (${res.status})`);
			setResult(json);

			if (json.map) {
				store.setExtraction({
					transcript: transcript(),
					draft: json.draft,
					map: json.map,
					model: json.model,
					promptVersion: json.promptVersion,
					durationMs: json.durationMs,
				});
			}
		} catch (e) {
			setError(e instanceof Error ? e.message : "extraction failed");
		} finally {
			setBusy(false);
		}
	}

	const labelOf = (key: string) =>
		result()?.draft.concepts.find((c) => c.key === key)?.label ?? key;

	return (
		<div class="mx-auto max-w-5xl px-4 py-8">
			<header class="mb-6">
				<div class="mb-2 flex items-center gap-2">
					<span class="bg-secondary px-1.5 py-0.5 text-[11px] font-medium">Step 01</span>
					<span class="border border-border px-1.5 py-0.5 text-[11px]">M1–M2</span>
				</div>
				<h1 class="text-2xl font-semibold tracking-tight">Lecture → concept map</h1>
				<p class="mt-1 max-w-2xl text-sm text-muted-foreground">
					Paste what the lecturer said. The extractor turns it into concepts and propositions,
					then into a kit.
				</p>
			</header>

			<div class="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
				<section class="border border-border bg-card">
					<div class="flex flex-col gap-1 border-b border-border p-4">
						<h3 class="text-sm font-semibold">Transcript</h3>
						<p class="text-xs text-muted-foreground">
							Audio upload is <strong>not implemented</strong> — this step takes text.
						</p>
					</div>
					<div class="space-y-3 p-4">
						<textarea
							value={transcript()}
							onInput={(e) => setTranscript(e.currentTarget.value)}
							placeholder="Paste the lecture transcript here…"
							class="min-h-64 w-full resize-y border border-input bg-background px-3 py-2 font-mono text-xs leading-relaxed placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						/>
						<div class="flex flex-wrap items-center gap-2">
							<button
								type="button"
								onClick={extract}
								disabled={busy() || transcript().trim().length < 40}
								class="h-9 bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
							>
								{busy() ? "Extracting…" : "Extract concept map"}
							</button>
							<button
								type="button"
								onClick={() => setTranscript(SAMPLE)}
								class="h-9 border border-border px-3 text-sm hover:bg-accent"
							>
								Use sample transcript
							</button>
							<span class="ml-auto font-mono text-[11px] text-muted-foreground">
								{transcript().trim().length} chars
							</span>
						</div>
					</div>
				</section>

				<section class="border border-border bg-card">
					<div class="flex flex-col gap-1 border-b border-border p-4">
						<h3 class="text-sm font-semibold">Extraction</h3>
						<p class="text-xs text-muted-foreground">
							<Show
								when={result()}
								fallback="Nothing extracted yet."
							>
								{(r) =>
									`${r().model} · ${r().draft.concepts.length} concepts · ${r().draft.propositions.length} propositions · ${r().durationMs} ms`
								}
							</Show>
						</p>
					</div>
					<div class="space-y-3 p-4">
						<Show when={error()}>
							{(e) => (
								<div class="border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
									{e()}
								</div>
							)}
						</Show>

						<Show when={(result()?.problems.length ?? 0) > 0}>
							<div class="border border-warning/40 bg-warning/10 p-3 text-xs">
								<div class="mb-1 font-medium">Draft rejected by validation:</div>
								<ul class="list-inside list-disc text-muted-foreground">
									<For each={result()?.problems}>{(p) => <li>{p}</li>}</For>
								</ul>
							</div>
						</Show>

						<Show when={result()}>
							{(r) => (
								<div class="space-y-3">
									<div>
										<div class="mb-1 text-[11px] uppercase tracking-wider text-muted-foreground">
											Concepts
										</div>
										<div class="flex flex-wrap gap-1">
											<For each={r().draft.concepts}>
												{(c) => (
													<span class="border border-border bg-secondary px-1.5 py-0.5 font-mono text-[11px]">
														{c.label}
													</span>
												)}
											</For>
										</div>
									</div>

									<div>
										<div class="mb-1 text-[11px] uppercase tracking-wider text-muted-foreground">
											Propositions
										</div>
										<ul class="space-y-1">
											<For each={r().draft.propositions}>
												{(p) => (
													<li class="font-mono text-[11px] text-muted-foreground">
														<span class="text-foreground">{labelOf(p.concept)}</span>
														<span class="mx-1 text-primary">—{p.link}→</span>
														<span class="text-foreground">{labelOf(p.to)}</span>
													</li>
												)}
											</For>
										</ul>
									</div>

									<Show when={r().map && r().kit}>
										<button
											type="button"
											onClick={() => store.setStep(1)}
											class="w-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
										>
											Build kit ({r().kit!.concepts.length} concepts,{" "}
											{r().kit!.links.length} links)
										</button>
									</Show>
								</div>
							)}
						</Show>
					</div>
				</section>
			</div>
		</div>
	);
}
