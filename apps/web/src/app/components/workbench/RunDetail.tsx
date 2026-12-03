import { For, Show, createEffect, createSignal, onCleanup } from "solid-js";
import ReferenceMap from "@/components/ReferenceMap";
import { getRun, type RunDetail as RunDetailData } from "@/components/workbench/api";
import type { TestForm } from "@/lib/types";

/**
 * One stored run: what went in, what came out, how it was produced.
 *
 * This is the screen the prototype exists for. It shows the outputs as artefacts rather than as a
 * learner flow — the reference map, the pre-test and post-test forms with their answers and
 * misconceptions. The process that produced them opens in the trajectory panel, which belongs to
 * this run; nothing here expects a learner to click through a session, and that lives on the
 * account side.
 */

const time = (iso: string) => {
	const date = new Date(iso);
	return date.toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
};

const stat = (label: string, value: string) => ({ label, value });

function Form(props: { title: string; form: TestForm; tone: "pre" | "post" }) {
	return (
		<div class="border border-border bg-background p-3">
			<p class="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">{props.title}</p>
			<p class="mt-1 text-sm font-medium leading-snug">{props.form.stem}</p>
			<ul class="mt-2 space-y-1">
				<For each={props.form.options}>
					{(option) => (
						<li class="flex gap-2 text-[11px] leading-snug">
							<span class="mt-[3px] shrink-0">
								{option.correct ? <span class="inline-block size-2 rounded-full bg-emerald-500" /> : <span class="inline-block size-2 rounded-full border border-muted-foreground/40" />}
							</span>
							<span class="min-w-0">
								<span classList={{ "font-medium": option.correct }}>{option.text}</span>
								<Show when={!option.correct && option.misconception}>
									<span class="block font-mono text-[10px] text-muted-foreground">misconception: {option.misconception}</span>
								</Show>
							</span>
						</li>
					)}
				</For>
			</ul>
		</div>
	);
}

export default function RunDetail(props: {
	id: string;
	onBack: () => void;
	onNew: () => void;
	/** The opened run, for the trajectory panel: its process is shown there, not on this page. */
	onLoaded?: (run: RunDetailData | null) => void;
}) {
	const [run, setRun] = createSignal<RunDetailData | null>(null);
	const [error, setError] = createSignal<string | null>(null);
	/** The map rendered small on this page opens full-screen; dense maps need the room. */
	const [expanded, setExpanded] = createSignal(false);
	let dialogEl: HTMLDivElement | undefined;

	createEffect(() => {
		if (!expanded()) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") setExpanded(false);
		};
		document.addEventListener("keydown", onKey);
		queueMicrotask(() => dialogEl?.focus());
		onCleanup(() => document.removeEventListener("keydown", onKey));
	});

	createEffect(() => {
		const id = props.id;
		setRun(null);
		setError(null);
		props.onLoaded?.(null);
		void getRun(id)
			.then((value) => {
				setRun(value);
				props.onLoaded?.(value);
			})
			.catch((e: unknown) => {
				setError(e instanceof Error ? e.message : "the run could not be loaded");
				props.onLoaded?.(null);
			});
	});

	return (
		<div class="mx-auto max-w-5xl px-4 py-8">
			<div class="mb-5 flex flex-wrap items-center gap-2">
				<button type="button" onClick={() => props.onBack()} class="h-8 border border-border px-3 text-[11px] hover:bg-accent">
					← Runs
				</button>
				<span class="font-mono text-[11px] text-muted-foreground">run {props.id.slice(0, 8)}</span>
				<Show when={run()}>
					{(value) => <span class="font-mono text-[11px] text-muted-foreground">{time(value().createdAt)}</span>}
				</Show>
				<button type="button" onClick={() => props.onNew()} class="ml-auto h-8 bg-primary px-3 text-[11px] font-medium text-primary-foreground">
					New run
				</button>
			</div>

			<Show when={error()}>
				<div class="border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error()}</div>
			</Show>

			<Show when={!run() && !error()}>
				<p class="py-16 text-center text-sm text-muted-foreground">Loading run…</p>
			</Show>

			<Show when={run()}>
				{(value) => (
					<div class="space-y-6">
						<header>
							<h1 class="text-xl font-semibold tracking-tight">
								{value().material.sources.map((source) => source.label).join(" · ") || "run"}
							</h1>
							<p class="mt-1 font-mono text-[11px] text-muted-foreground">
								{value().promptVersion} · {value().model} · {value().attempts} attempt(s) ·{" "}
								{Math.round(value().totalDurationMs / 1000)} s
							</p>
						</header>

						<section class="grid grid-cols-2 gap-px border border-border bg-border sm:grid-cols-4">
							<For
								each={[
									stat("concepts", String(value().concepts)),
									stat("propositions", String(value().propositions)),
									stat("questions", String(value().items)),
									stat("working chars", value().material.workingChars.toLocaleString("en")),
								]}
							>
								{(entry) => (
									<div class="bg-background px-3 py-2">
										<p class="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">{entry.label}</p>
										<p class="mt-0.5 font-mono text-sm tabular-nums">{entry.value}</p>
									</div>
								)}
							</For>
						</section>

						<Show when={value().error}>
							<div class="border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{value().error}</div>
						</Show>

						<Show when={value().failureDetail.length > 0}>
							<section>
								<h2 class="font-mono text-[9px] uppercase tracking-[0.14em] text-destructive">
									failures during the build ({value().failureDetail.length})
								</h2>
								<ul class="mt-1 space-y-1 border-l-2 border-destructive/50 pl-3">
									<For each={value().failureDetail}>
										{(failure) => (
											<li class="text-[11px] leading-snug">
												<span class="font-mono text-[10px] text-destructive">{failure.kind}</span>{" "}
												<span class="font-mono text-[10px]">{failure.name}</span>
												<Show when={failure.target}>
													<span class="break-all font-mono text-[10px] text-muted-foreground"> · {failure.target}</span>
												</Show>
												<span class="block text-muted-foreground">{failure.reason}</span>
											</li>
										)}
									</For>
								</ul>
							</section>
						</Show>

						<Show when={value().outputs && value().outputs!.problems.length > 0}>
							<section>
								<h2 class="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">problems at delivery</h2>
								<ul class="mt-1 space-y-0.5 border-l-2 border-amber-500/50 pl-3">
									<For each={value().outputs!.problems}>
										{(problem) => <li class="text-[11px] leading-snug text-muted-foreground">{problem}</li>}
									</For>
								</ul>
							</section>
						</Show>

						<section>
							<h2 class="mb-2 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">material</h2>
							<div class="flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted-foreground">
								<For each={value().material.sources}>
									{(source) => (
										<span class="border border-border px-2 py-0.5">
											{source.kind}:{source.label} ({source.chars})
										</span>
									)}
								</For>
								<Show when={value().material.truncated}>
									<span class="text-amber-600">cut to the working limit</span>
								</Show>
							</div>
							<details class="mt-2">
								<summary class="cursor-pointer font-mono text-[10px] text-muted-foreground">show the text the map was built from</summary>
								<pre class="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words border border-border bg-muted/30 p-2 font-mono text-[10px] leading-relaxed">
									{value().material.text}
								</pre>
							</details>
						</section>

						<Show when={value().outputs?.map}>
							{(map) => (
								<section>
									<div class="mb-2 flex items-baseline justify-between gap-3">
										<h2 class="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">reference map</h2>
										<button
											type="button"
											onClick={() => setExpanded(true)}
											class="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
										>
											expand
										</button>
									</div>
									<button
										type="button"
										onClick={() => setExpanded(true)}
										class="block w-full cursor-zoom-in text-left"
										aria-label="Expand the reference map"
										title="Click to expand"
									>
										<ReferenceMap map={map()} />
									</button>
									<Show when={value().outputs?.kit}>
										{(kit) => (
											<p class="mt-1 font-mono text-[10px] text-muted-foreground">
												kit: {kit().concepts.length} concepts · {kit().links.length} links · {kit().concepts.length + kit().links.length} parts
											</p>
										)}
									</Show>
								</section>
							)}
						</Show>

						<Show when={value().outputs?.items && value().outputs!.items!.length > 0}>
							<section>
								<h2 class="mb-2 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
									question pairs — pre-test and post-test
								</h2>
								<ol class="space-y-3">
									<For each={value().outputs!.items!}>
										{(item, index) => (
											<li>
												<p class="mb-1 font-mono text-[10px] text-muted-foreground">
													{String(index() + 1).padStart(2, "0")} · {item.topic}
												</p>
												<div class="grid gap-2 sm:grid-cols-2">
													<Form title="pre-test" form={item.pre} tone="pre" />
													<Form title="post-test" form={item.post} tone="post" />
												</div>
											</li>
										)}
									</For>
								</ol>
							</section>
						</Show>

						<Show when={value().outputs && value().outputs!.items === null}>
							<p class="border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-700">
								The map was built, but the five question pairs were not delivered: the item reply failed validation.
							</p>
						</Show>

						<Show when={value().outputs?.draft}>
							{(draft) => (
								<details>
									<summary class="cursor-pointer font-mono text-[10px] text-muted-foreground">raw draft the map was built from</summary>
									<pre class="mt-1 max-h-80 overflow-auto whitespace-pre-wrap break-words border border-border bg-muted/30 p-2 font-mono text-[10px] leading-relaxed">
										{JSON.stringify(draft(), null, 2)}
									</pre>
								</details>
							)}
						</Show>

						<Show when={expanded() && value().outputs?.map}>
							{(map) => (
								<div
									class="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3 backdrop-blur-sm"
									onClick={() => setExpanded(false)}
								>
									<div
										ref={dialogEl}
										role="dialog"
										aria-modal="true"
										aria-label="Reference map, expanded"
										tabindex="-1"
										class="flex max-h-[94vh] w-[min(96vw,120rem)] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl outline-none"
										onClick={(event) => event.stopPropagation()}
									>
										<header class="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
											<div>
												<h2 class="text-sm font-semibold leading-tight">Reference map</h2>
												<p class="font-mono text-[10px] text-muted-foreground">click outside or press Esc to close</p>
											</div>
											<button
												type="button"
												onClick={() => setExpanded(false)}
												class="rounded border border-border px-2 py-1 text-[11px] hover:bg-accent"
												aria-label="Close the expanded map"
											>
												Close
											</button>
										</header>
										<div class="flex-1 overflow-auto bg-background p-2">
											<ReferenceMap map={map()} />
										</div>
									</div>
								</div>
							)}
						</Show>
					</div>
				)}
			</Show>
		</div>
	);
}
