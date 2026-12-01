import { useParams } from "@solidjs/router";
import { createEffect, createResource, createSignal, on, Show } from "solid-js";
import FlowShell from "~/components/maps/FlowShell";
import ResultStep from "~/components/maps/ResultStep";
import { createFlow } from "~/lib/flow";
import { getMap } from "~/lib/maps";

/**
 * `/maps/:id` — a saved map's result, read-only.
 *
 * The flow's own result step is reused rather than copied: the numbers on this screen and the
 * ones at the end of a run must be the same numbers from the same code, or they will drift.
 * `readOnly` only removes the "start a new map" action, which would otherwise discard this
 * record while pretending to be a fresh run.
 *
 * An unfinished run is sent back to the flow, where the next step is obvious; this screen has
 * nothing to say about a run that has no post-test yet.
 */
export default function SavedMap() {
	const params = useParams<{ id: string }>();
	const flow = createFlow();
	const [ready, setReady] = createSignal(false);
	const [missing, setMissing] = createSignal<string | null>(null);

	const [saved] = createResource(
		() => params.id,
		async (id: string) => {
			try {
				return await getMap(id);
			} catch (cause) {
				setMissing(cause instanceof Error ? cause.message : "that map could not be opened");
				return null;
			}
		},
	);

	createEffect(
		on(saved, (row) => {
			if (!row) return;
			flow.load(row);
			// `load` resumes at the furthest reachable step; a finished run belongs at the end.
			if (row.status === "completed") flow.setStep(4);
			setReady(true);
		}),
	);

	return (
		<Show
			when={ready()}
			fallback={
				<Show
					when={missing()}
					fallback={
						<div class="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-3 px-5 py-10">
							<div class="h-6 w-40 animate-pulse rounded bg-line/60" />
							<div class="h-32 animate-pulse rounded-xl border border-line bg-surface" />
						</div>
					}
				>
					{(message) => (
						<div class="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-3 px-5 text-center">
							<p class="font-display text-xl font-bold text-ink">This map is not available.</p>
							<p class="text-sm text-muted">{message()}</p>
							<a href="/maps" class="text-sm font-medium text-brand-ink underline-offset-4 hover:underline">
								Back to my concept maps
							</a>
						</div>
					)}
				</Show>
			}
		>
			<Show
				when={flow.postTest() !== null}
				fallback={
					<FlowShell flow={flow}>
						<section class="rounded-xl border border-line bg-surface px-5 py-10 text-center">
							<h2 class="font-display text-lg font-semibold text-ink">This run is not finished yet</h2>
							<p class="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
								There is no post-test on this map, so there is no result to show. Pick it up where
								you left it.
							</p>
							<a
								href={`/maps/new?id=${params.id}`}
								class="mt-5 inline-flex h-10 items-center rounded-full bg-ink px-4 text-sm font-medium text-white transition-colors hover:bg-brand"
							>
								Continue this run
							</a>
						</section>
					</FlowShell>
				}
			>
				<FlowShell flow={flow} subtitle={`Started ${new Date(saved()?.createdAt ?? Date.now()).toLocaleDateString()}`}>
					<ResultStep flow={flow} readOnly />
				</FlowShell>
			</Show>
		</Show>
	);
}
