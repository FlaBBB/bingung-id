import { For, Show } from "solid-js";
import type { RunSummary } from "@/components/workbench/api";

/**
 * The run list: what this account has built, newest first.
 *
 * A card is the identity of a run, not its contents — date, material, model, prompt version, and
 * the three counts that say whether the build produced a map, how big it is, and whether its
 * questions exist. Opening one fetches the outputs and the process.
 */

const clock = (iso: string) => {
	const date = new Date(iso);
	return `${date.toLocaleDateString([], { day: "2-digit", month: "short" })} ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
};

const seconds = (ms: number) => `${Math.round(ms / 1000)} s`;

export default function RunList(props: {
	runs: RunSummary[] | null;
	error: string | null;
	signedOut: boolean;
	onOpen: (id: string) => void;
	onNew: () => void;
	onRefresh: () => void;
}) {
	return (
		<div class="mx-auto max-w-5xl px-4 py-10">
			<header class="mb-6 flex flex-wrap items-end justify-between gap-3">
				<div>
					<p class="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">workbench</p>
					<h1 class="mt-1 text-2xl font-semibold tracking-tight">Runs</h1>
					<p class="mt-1 max-w-2xl text-sm text-muted-foreground">
						Every build is stored with what went in, what came out and how it was produced. Open one to read its
						concept map, question pairs and process.
					</p>
				</div>
				<div class="flex items-center gap-2">
					<button type="button" onClick={() => props.onRefresh()} class="h-9 border border-border px-3 text-sm hover:bg-accent">
						Refresh
					</button>
					<button type="button" onClick={() => props.onNew()} class="h-9 bg-primary px-4 text-sm font-medium text-primary-foreground">
						New run
					</button>
				</div>
			</header>

			<Show when={props.error}>
				<div class="mb-4 border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
					{props.error}
					<Show when={props.signedOut}>
						<a href="/sign-in" class="ml-2 underline underline-offset-2">
							Sign in
						</a>
					</Show>
				</div>
			</Show>

			<Show when={props.runs === null}>
				<p class="py-16 text-center text-sm text-muted-foreground">Loading runs…</p>
			</Show>

			<Show when={props.runs !== null && props.runs!.length === 0 && !props.error}>
				<div class="border border-dashed border-border px-6 py-16 text-center">
					<p class="text-sm font-medium">No runs yet.</p>
					<p class="mt-1 text-sm text-muted-foreground">Add material and build one — the map, the questions and the process are stored.</p>
					<button type="button" onClick={() => props.onNew()} class="mt-4 h-9 bg-primary px-4 text-sm font-medium text-primary-foreground">
						New run
					</button>
				</div>
			</Show>

			<Show when={props.runs !== null && props.runs!.length > 0}>
				<ul class="grid gap-3 sm:grid-cols-2">
					<For each={props.runs!}>
						{(run) => (
							<li>
								<button
									type="button"
									onClick={() => props.onOpen(run.id)}
									class="group flex h-full w-full flex-col gap-2 border border-border bg-card p-4 text-left transition-colors hover:border-foreground/40 hover:bg-accent/40"
								>
									<div class="flex items-center gap-2">
										<span
											class="size-2 shrink-0 rounded-full"
											classList={{
												"bg-emerald-500": run.status === "ok" && run.items > 0,
												"bg-amber-500": run.status === "ok" && run.items === 0,
												"bg-destructive": run.status !== "ok",
											}}
										/>
										<span class="font-mono text-[11px] text-muted-foreground">{clock(run.createdAt)}</span>
										<span class="ml-auto font-mono text-[10px] text-muted-foreground">{run.id.slice(0, 8)}</span>
									</div>

									<p class="line-clamp-2 text-sm font-medium leading-snug">
										{run.material.sources.map((source) => source.label).join(" · ") || "material"}
									</p>

									<div class="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground">
										<span>{run.concepts} concepts</span>
										<span>{run.propositions} propositions</span>
										<span>{run.items} questions</span>
										<span>{run.attempts} attempt(s)</span>
										<span>{seconds(run.totalDurationMs)}</span>
									</div>

									<div class="flex flex-wrap items-center gap-x-3 font-mono text-[10px] text-muted-foreground">
										<span>{run.promptVersion}</span>
										<span class="truncate">{run.model}</span>
										<Show when={run.material.truncated}>
											<span class="text-amber-600">material truncated</span>
										</Show>
										<Show when={run.failures > 0}>
											<span class="text-destructive">
												{run.failures} failure{run.failures === 1 ? "" : "s"}
											</span>
										</Show>
									</div>
								</button>
							</li>
						)}
					</For>
				</ul>
			</Show>
		</div>
	);
}
