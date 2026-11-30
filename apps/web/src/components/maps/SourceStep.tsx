import { createSignal, onMount, Show, untrack } from "solid-js";
import { bigO } from "@/fixtures/big-o";
import { demo } from "@/fixtures/demo";
import type { DemoFixture } from "@/fixtures/types";
import { isExtractResponse } from "@/lib/api";
import { isRecord } from "@/lib/guards";
import { isTestItem } from "@/lib/items";
import type { Kit, TestItem } from "@/lib/types";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/cn";
import { createMap } from "~/lib/maps";
import type { Flow } from "~/lib/flow";

/**
 * Step 01 — the material.
 *
 * Same inputs as the prototype (paste, .txt/.md, a sample, the offline demo) because the
 * backend is the same; what changes is that a build here is saved under the learner's account,
 * so the next visit starts from "which maps do I have" instead of an empty session.
 *
 * Honesty rules kept from the prototype: unsupported formats say so instead of silently
 * doing nothing, the character ceiling comes from the server, and a failed build reports the
 * model failure as the model's, not the learner's.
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

export default function SourceStep(props: { flow: Flow }) {
	const [text, setText] = createSignal(untrack(() => props.flow.transcript()));
	const [busy, setBusy] = createSignal(false);
	const [stage, setStage] = createSignal("");
	const [problem, setProblem] = createSignal<string | null>(null);
	const [fileName, setFileName] = createSignal<string | null>(null);
	const [limit, setLimit] = createSignal(60_000);
	let fileInput: HTMLInputElement | undefined;

	onMount(async () => {
		try {
			const response = await fetch("/api/health");
			const body: unknown = await response.json();
			if (isRecord(body) && isRecord(body.limits) && typeof body.limits.maxTranscriptChars === "number") {
				setLimit(body.limits.maxTranscriptChars);
			}
		} catch {
			// keep the default; the server validates anyway
		}
	});

	const length = () => text().trim().length;
	const overLimit = () => length() > limit();
	const ready = () => length() >= 40 && !overLimit() && !busy();

	/** Persist the built map, then hand the run to the next step. */
	async function persist(input: {
		transcript: string;
		map: Parameters<typeof createMap>[0]["map"];
		kit: Kit;
		items: TestItem[];
		draft: Parameters<typeof createMap>[0]["draft"];
		model: string;
		promptVersion: string;
	}) {
		setStage("Saving this map to your account…");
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

	async function build() {
		setBusy(true);
		setProblem(null);
		props.flow.setError(null);
		const material = text().trim();

		try {
			setStage("Reading the material and drafting the map…");
			const extractResponse = await fetch("/api/extract", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ transcript: material }),
			});
			const extractBody: unknown = await extractResponse.json().catch(() => null);
			if (!extractResponse.ok) {
				const message =
					isRecord(extractBody) && typeof extractBody.error === "string"
						? extractBody.error
						: `the server answered ${extractResponse.status}`;
				throw new Error(message);
			}
			if (!isExtractResponse(extractBody)) throw new Error("the map reply was malformed");
			if (!extractBody.map || !extractBody.kit) {
				const detail = extractBody.problems.slice(0, 2).join("; ") || "no reason given";
				throw new Error(`The model could not build a usable map. Try again. (${detail})`);
			}

			const builtMap = extractBody.map;
			const builtKit = extractBody.kit;

			setStage("Writing the five diagnostic questions…");
			const itemsResponse = await fetch("/api/items", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					transcript: material,
					concepts: builtKit.concepts.map((concept) => concept.label),
				}),
			});
			const itemsBody: unknown = await itemsResponse.json().catch(() => null);
			if (!itemsResponse.ok) {
				const message =
					isRecord(itemsBody) && typeof itemsBody.error === "string"
						? itemsBody.error
						: `the server answered ${itemsResponse.status}`;
				throw new Error(message);
			}
			if (!isRecord(itemsBody) || !Array.isArray(itemsBody.items) || !itemsBody.items.every(isTestItem)) {
				const detail =
					isRecord(itemsBody) && Array.isArray(itemsBody.problems)
						? itemsBody.problems.slice(0, 2).join("; ")
						: "no reason given";
				throw new Error(`The model could not write a usable question set. Try again. (${detail})`);
			}

			await persist({
				transcript: material,
				map: builtMap,
				kit: builtKit,
				items: itemsBody.items,
				draft: extractBody.draft ?? null,
				model: extractBody.model,
				promptVersion: extractBody.promptVersion,
			});
		} catch (cause) {
			setProblem(cause instanceof Error ? cause.message : "the build failed");
		} finally {
			setBusy(false);
			setStage("");
		}
	}

	/** No API key, no network: the shipped extraction and team-written items, end to end. */
	async function offline(fixture: DemoFixture) {
		setBusy(true);
		setProblem(null);
		try {
			await persist({
				transcript: fixture.transcript,
				map: fixture.map,
				kit: fixture.kit,
				items: fixture.items,
				draft: fixture.draft,
				model: fixture.model,
				promptVersion: fixture.promptVersion,
			});
		} catch (cause) {
			setProblem(cause instanceof Error ? cause.message : "the demo could not be saved");
		} finally {
			setBusy(false);
		}
	}

	async function onFile(file: File) {
		if (!/\.(txt|md)$/i.test(file.name)) {
			setProblem(`"${file.name}" is not supported. Use a .txt or .md file, or paste the text.`);
			return;
		}
		setText(await file.text());
		setFileName(file.name);
		setProblem(null);
	}

	return (
		<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
			<section class="rounded-xl border border-line bg-surface">
				<div class="border-b border-line px-5 py-4">
					<h2 class="font-display text-lg font-semibold text-ink">Paste the material</h2>
					<p class="mt-1 text-sm leading-relaxed text-muted">
						A lecture transcript or your own notes. The system builds the reference map, the
						pieces to rebuild it, and five questions — then you take the pre-test.
					</p>
				</div>

				<div class="p-5">
					<label for="transcript" class="sr-only">
						Lecture transcript or notes
					</label>
					<textarea
						id="transcript"
						value={text()}
						onInput={(event) => setText(event.currentTarget.value)}
						disabled={busy()}
						rows={12}
						placeholder="Paste the lecture transcript or your notes here…"
						class={cn(
							"w-full resize-y rounded-lg border border-line bg-bg px-3.5 py-3 text-sm leading-relaxed text-ink outline-none transition-colors",
							"placeholder:text-muted/70 focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-brand/30",
							"disabled:opacity-60",
							overLimit() && "border-miscon focus-visible:border-miscon",
						)}
					/>

					<div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
						<span class={cn("font-mono tabular-nums", overLimit() && "text-miscon")}>
							{length().toLocaleString()} / {limit().toLocaleString()} characters
						</span>
						<Show when={fileName()}>
							{(name) => <span class="truncate">Loaded from {name()}</span>}
						</Show>
						<Show when={length() > 0 && length() < 40}>
							<span>A little more text is needed to build a map.</span>
						</Show>
					</div>

					<Show when={problem()}>
						{(message) => (
							<div
								role="alert"
								class="mt-4 rounded-lg border border-miscon/25 bg-miscon-soft px-3.5 py-2.5 text-sm leading-relaxed text-miscon"
							>
								{message()}
							</div>
						)}
					</Show>

					<div class="mt-5 flex flex-wrap items-center gap-2">
						<Button
							size="lg"
							disabled={!ready()}
							onClick={() => void build()}
							class="rounded-full"
						>
							{busy() ? "Building…" : "Build map & questions"}
						</Button>
						<Button
							variant="outline"
							size="lg"
							disabled={busy()}
							onClick={() => {
								setText(SAMPLE);
								setFileName(null);
								setProblem(null);
							}}
							class="rounded-full"
						>
							Use a sample
						</Button>
						<input
							ref={(element) => (fileInput = element)}
							type="file"
							accept=".txt,.md,text/plain,text/markdown"
							class="sr-only"
							onChange={(event) => {
								const file = event.currentTarget.files?.[0];
								if (file) void onFile(file);
							}}
						/>
						<Button
							variant="outline"
							size="lg"
							disabled={busy()}
							onClick={() => fileInput?.click()}
							class="rounded-full"
						>
							Upload .txt
						</Button>
					</div>

					<Show when={busy() && stage()}>
						<p class="mt-4 flex items-center gap-2 text-sm text-muted" aria-live="polite">
							<span class="size-1.5 animate-pulse rounded-full bg-brand" />
							{stage()}
						</p>
					</Show>
				</div>
			</section>

			<aside class="flex flex-col gap-4">
				<section class="rounded-xl border border-line bg-surface p-5">
					<h3 class="font-display text-sm font-semibold text-ink">No API key?</h3>
					<p class="mt-1.5 text-sm leading-relaxed text-muted">
						The offline demo runs the whole flow on a stored extraction and questions written
						by the team. Every number it shows is real; none of it came from a model today.
					</p>
					<div class="mt-3 flex flex-col gap-2">
						<Button
							variant="outline"
							disabled={busy()}
							onClick={() => void offline(demo)}
							class="w-full rounded-full"
						>
							Inheritance demo
						</Button>
						<Button
							variant="outline"
							disabled={busy()}
							onClick={() => void offline(bigO)}
							class="w-full rounded-full"
						>
							Big O course demo
						</Button>
					</div>
				</section>

				<section class="rounded-xl border border-line bg-bg p-5">
					<h3 class="text-sm font-semibold text-ink">What is supported</h3>
					<ul class="mt-2 flex flex-col gap-1.5 text-sm text-muted">
						<li class="flex gap-2">
							<span class="text-mastery">✓</span> Pasted text, .txt, .md
						</li>
						<li class="flex gap-2">
							<span class="text-miscon">✕</span> Audio recording, PDF — not yet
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
