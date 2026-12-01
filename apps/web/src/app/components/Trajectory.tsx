import { For, Show, createMemo, createSignal } from "solid-js";
import { trajectory, type RunRecord } from "@/lib/trajectory";

/**
 * The trajectory panel: every step the harness took, and every run it has taken before.
 *
 * Collapsed to a small tab so it never sits on the flow; it is a lab instrument, not part of the
 * learner's screen. The history is what makes it useful for testing: the same material twice, with
 * the prompt version, model and graph hash of each, is how "did that change help?" gets answered.
 */

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const day = (at: number) => new Date(at).toLocaleDateString([], { day: "2-digit", month: "short" });

function since(start: number, at: number) {
	const ms = at - start;
	return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

function BuildLine(props: { run: RunRecord }) {
	return (
		<Show when={props.run.build}>
			{(build) => (
				<div class="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 border-t border-border pt-2 font-mono text-[10px] text-muted-foreground">
					<span>graph {build().graphHash}</span>
					<span>build {build().buildId}</span>
					<span>prompt {build().promptVersion}</span>
					<span>model {build().model}</span>
					<span>
						{build().concepts} concepts · {build().propositions} props
					</span>
					<span>
						{build().items} items · {Math.round((build().totalDurationMs ?? build().durationMs) / 1000)}s
					</span>
					<Show when={build().attempts !== undefined && build().attempts! > 1}>
						<span>{build().attempts} attempts</span>
					</Show>
					<Show when={build().truncated}>
						<span class="text-destructive">material truncated</span>
					</Show>
					<Show when={build().focusedOn.length > 0}>
						<span class="col-span-2">focus: {build().focusedOn.join(" · ")}</span>
					</Show>
				</div>
			)}
		</Show>
	);
}

function Steps(props: { run: RunRecord }) {
	return (
		<ol class="mt-2 flex flex-col gap-1 border-l border-border pl-3">
			<For each={props.run.steps}>
				{(entry) => (
					<li class="relative text-[11px] leading-snug">
						<span class="absolute -left-[17px] top-1.5 size-1.5 rounded-full bg-primary" />
						<div class="flex items-baseline justify-between gap-2">
							<span class="font-medium text-foreground">{entry.name}</span>
							<span class="shrink-0 font-mono text-[10px] text-muted-foreground">
								+{since(props.run.startedAt, entry.at)}
							</span>
						</div>
						<Show when={entry.detail}>
							<p class="font-mono text-[10px] text-muted-foreground">{entry.detail}</p>
						</Show>
					</li>
				)}
			</For>
		</ol>
	);
}

export default function Trajectory() {
	const [open, setOpen] = createSignal(false);
	const [expanded, setExpanded] = createSignal<string | null>(null);
	const runs = trajectory.runs;
	const current = trajectory.current;
	const count = createMemo(() => runs().length + (current() ? 1 : 0));

	return (
		<>
			<button
				type="button"
				onClick={() => setOpen((value) => !value)}
				class="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full border border-border bg-background px-3 py-2 font-mono text-[11px] shadow-sm hover:bg-accent"
				aria-expanded={open()}
			>
				<span class="size-1.5 rounded-full" classList={{ "bg-primary animate-pulse": current() !== null, "bg-muted-foreground": current() === null }} />
				trajectory · {count()}
			</button>

			<Show when={open()}>
				<aside class="fixed bottom-16 right-4 z-40 flex max-h-[78vh] w-[26rem] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-xl">
					<header class="flex items-center justify-between border-b border-border px-4 py-2.5">
						<div>
							<h2 class="text-sm font-semibold">Trajectory</h2>
							<p class="font-mono text-[10px] text-muted-foreground">local only · never uploaded</p>
						</div>
						<div class="flex items-center gap-2">
							<button
								type="button"
								onClick={() => trajectory.clearHistory()}
								class="rounded border border-border px-2 py-1 text-[11px] hover:bg-accent"
							>
								Clear
							</button>
							<button type="button" onClick={() => setOpen(false)} class="rounded px-2 py-1 text-sm hover:bg-accent" aria-label="Close">
								×
							</button>
						</div>
					</header>

					<div class="flex-1 overflow-y-auto px-4 py-3">
						<Show when={current()}>
							{(run) => (
								<section class="mb-4 rounded-lg border border-primary/30 bg-primary/[0.03] p-3">
									<div class="flex items-center justify-between">
										<span class="font-mono text-[11px] font-medium">run {run().id}</span>
										<span class="font-mono text-[10px] text-primary">running</span>
									</div>
									<Show when={run().sources.length > 0}>
										<p class="mt-1 font-mono text-[10px] text-muted-foreground">
											{run().sources.map((source) => `${source.kind}:${source.label} (${source.chars})`).join(" · ")}
										</p>
									</Show>
									<Steps run={run()} />
									<BuildLine run={run()} />
								</section>
							)}
						</Show>

						<Show when={runs().length === 0 && current() === null}>
							<p class="py-8 text-center text-sm text-muted-foreground">
								No runs yet. Add material and build a map — every step lands here.
							</p>
						</Show>

						<For each={runs()}>
							{(run) => (
								<section class="mb-2 rounded-lg border border-border p-3">
									<button
										type="button"
										onClick={() => setExpanded((id) => (id === run.id ? null : run.id))}
										class="flex w-full items-start justify-between gap-2 text-left"
									>
										<span class="min-w-0">
											<span class="flex items-center gap-2">
												<span
													class="size-1.5 shrink-0 rounded-full"
													classList={{ "bg-emerald-500": run.status === "ok", "bg-destructive": run.status === "error" }}
												/>
												<span class="truncate font-mono text-[11px]">run {run.id}</span>
												<span class="shrink-0 font-mono text-[10px] text-muted-foreground">
													{day(run.startedAt)} {clock(run.startedAt)}
												</span>
											</span>
											<span class="mt-0.5 block truncate font-mono text-[10px] text-muted-foreground">
												{run.build
													? `graph ${run.build.graphHash} · ${run.build.concepts}c/${run.build.propositions}p · ${run.build.promptVersion}`
													: run.error ?? "no build"}
											</span>
										</span>
										<span class="shrink-0 font-mono text-[10px] text-muted-foreground">
											{Math.round(((run.finishedAt ?? run.startedAt) - run.startedAt) / 1000)}s
										</span>
									</button>
									<Show when={expanded() === run.id}>
										<Show when={run.error}>
											<p class="mt-2 rounded bg-destructive/10 px-2 py-1 text-[11px] text-destructive">{run.error}</p>
										</Show>
										<Steps run={run} />
										<BuildLine run={run} />
									</Show>
								</section>
							)}
						</For>
					</div>
				</aside>
			</Show>
		</>
	);
}
