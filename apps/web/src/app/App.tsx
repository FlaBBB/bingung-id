import { For, Match, Show, Switch, createSignal, onCleanup, onMount } from "solid-js";
import ResultScreen from "@/components/ResultScreen";
import SourceScreen from "@/components/SourceScreen";
import TestScreen from "@/components/TestScreen";
import Trajectory from "@/components/Trajectory";
import WorkspaceScreen from "@/components/WorkspaceScreen";
import { store } from "@/lib/store";

const steps = [
	{ n: "01", label: "Source" },
	{ n: "02", label: "Pre-test" },
	{ n: "03", label: "Board" },
	{ n: "04", label: "Post-test" },
	{ n: "05", label: "Result" },
] as const;

/** A step opens only when its input exists; the guard is the flow, not a hint. */
function canOpen(index: number): boolean {
	if (index === 0) return true;
	if (!store.extraction()) return false;
	if (index === 1) return true;
	if (index === 2) return store.preTest() !== null;
	if (index === 3) return store.attempts().length > 0;
	if (index === 4) return store.postTest() !== null;
	return false;
}

export default function App() {
	const [now, setNow] = createSignal(Date.now());

	onMount(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);
		onCleanup(() => clearInterval(timer));
	});

	const elapsed = () => {
		const started = store.startedAt();
		if (!started) return null;
		const seconds = Math.max(0, Math.floor((now() - started) / 1000));
		const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
		const ss = String(seconds % 60).padStart(2, "0");
		return `${mm}:${ss}`;
	};

	return (
		<div class="min-h-screen bg-background text-foreground">
			<nav class="flex flex-wrap items-center gap-1 border-b border-border bg-card px-4">
				<span class="mr-4 flex items-center gap-2 py-3">
					<span class="size-2 bg-primary" />
					<span class="font-heading text-sm font-semibold tracking-tight">bingung.id</span>
					<span class="text-[10px] uppercase tracking-widest text-muted-foreground">prototype</span>
				</span>

				<For each={steps}>
					{(step, index) => (
						<button
							type="button"
							onClick={() => store.setStep(index())}
							disabled={!canOpen(index())}
							aria-current={store.step() === index() ? "step" : undefined}
							title={canOpen(index()) ? undefined : "Finish the previous step first"}
							class="flex items-baseline gap-2 border-b-2 px-3 py-3 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40"
							classList={{
								"border-primary text-foreground": store.step() === index(),
								"border-transparent text-muted-foreground hover:text-foreground":
									store.step() !== index() && canOpen(index()),
							}}
						>
							<span class="font-mono text-[10px] opacity-60">{step.n}</span>
							{step.label}
						</button>
					)}
				</For>

				<div class="ml-auto flex items-center gap-3 py-2">
					<Show when={elapsed()}>
						{(value) => (
							<span
								class="border border-border px-2 py-1 font-mono text-[10px] tabular-nums text-muted-foreground"
								title="Session time — starts when material is added"
							>
								{value()}
							</span>
						)}
					</Show>
					<Show when={store.extraction()}>
						<button
							type="button"
							onClick={() => {
								if (confirm("Clear this session and start over with new material?")) store.reset();
							}}
							class="border border-border px-2 py-1 text-[10px] text-muted-foreground hover:border-destructive hover:text-destructive"
						>
							Start over
						</button>
					</Show>
					<span class="font-mono text-[10px] text-muted-foreground">bun · elysia · solid</span>
				</div>
			</nav>

			<Switch>
				<Match when={store.step() === 0}>
					<SourceScreen />
				</Match>
				<Match when={store.step() === 1}>
					<TestScreen form="pre" />
				</Match>
				<Match when={store.step() === 2}>
					<WorkspaceScreen />
				</Match>
				<Match when={store.step() === 3}>
					<TestScreen form="post" />
				</Match>
				<Match when={store.step() === 4}>
					<ResultScreen />
				</Match>
			</Switch>

			<Trajectory />
		</div>
	);
}
