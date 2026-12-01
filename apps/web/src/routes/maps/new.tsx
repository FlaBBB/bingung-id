import { useSearchParams } from "@solidjs/router";
import { createEffect, createResource, createSignal, Match, on, Show, Switch } from "solid-js";
import BoardStep from "~/components/maps/BoardStep";
import FlowShell from "~/components/maps/FlowShell";
import ResultStep from "~/components/maps/ResultStep";
import SourceStep from "~/components/maps/SourceStep";
import TestStep from "~/components/maps/TestStep";
import { createFlow } from "~/lib/flow";
import { getMap } from "~/lib/maps";

/**
 * `/maps/new` — one run, five steps.
 *
 * With `?id=` it reopens a stored run instead of starting one: the row is the record, so the
 * screen is rebuilt from the server rather than from anything this tab remembers. That is also
 * what makes "Continue" on `/maps` work after a closed tab or another device.
 *
 * The button that starts a run lives on the source step, so this route has no separate
 * "create" action — creating without material would leave an empty map in the list.
 */
export default function NewMap() {
	const [params] = useSearchParams<{ id?: string }>();
	const flow = createFlow();
	const [ready, setReady] = createSignal(!params.id);

	const [reopened] = createResource(
		() => params.id,
		async (id: string) => getMap(id),
	);

	// Load once the row arrives; a fresh run never fetches.
	createEffect(
		on(reopened, (saved) => {
			if (!saved) return;
			flow.load(saved);
			setReady(true);
		}),
	);

	return (
		<Show
			when={ready()}
			fallback={
				<div class="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-3 px-5 py-10">
					<div class="h-6 w-40 animate-pulse rounded bg-line/60" />
					<div class="h-24 animate-pulse rounded-xl border border-line bg-surface" />
					<div class="h-64 animate-pulse rounded-xl border border-line bg-surface" />
				</div>
			}
		>
			<FlowShell
				flow={flow}
				bleed={flow.step() === 2}
				subtitle={
					flow.map()
						? "Every step is saved to this map as you go — you can stop and come back."
						: undefined
				}
			>
				<Switch>
					<Match when={flow.step() === 0}>
						<SourceStep flow={flow} />
					</Match>
					<Match when={flow.step() === 1}>
						<TestStep flow={flow} form="pre" />
					</Match>
					<Match when={flow.step() === 2}>
						<BoardStep flow={flow} />
					</Match>
					<Match when={flow.step() === 3}>
						<TestStep flow={flow} form="post" />
					</Match>
					<Match when={flow.step() === 4}>
						<ResultStep flow={flow} />
					</Match>
				</Switch>
			</FlowShell>
		</Show>
	);
}
