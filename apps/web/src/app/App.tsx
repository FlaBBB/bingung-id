import { Match, Switch, createSignal, onMount } from "solid-js";
import Trajectory from "@/components/Trajectory";
import NewRun from "@/components/workbench/NewRun";
import RunDetail from "@/components/workbench/RunDetail";
import RunList from "@/components/workbench/RunList";
import { listRuns, RunsError, type RunDetail as RunDetailData, type RunSummary } from "@/components/workbench/api";

/**
 * The prototype shell: a workbench, not a learner walkthrough.
 *
 * A learner's five screens live on the account side; this bundle exists to look at what the harness
 * produces. So there are three views and no steps: the list of stored runs, one run's outputs and
 * process, and the material input that makes a new run.
 */

type View = { name: "list" } | { name: "new" } | { name: "run"; id: string };

export default function App() {
	const [view, setView] = createSignal<View>({ name: "list" });
	const [runs, setRuns] = createSignal<RunSummary[] | null>(null);
	const [error, setError] = createSignal<string | null>(null);
	const [signedOut, setSignedOut] = createSignal(false);
	/** The run whose screen is open. The trajectory panel exists only while this is set. */
	const [openedRun, setOpenedRun] = createSignal<RunDetailData | null>(null);

	async function load() {
		setRuns(null);
		setError(null);
		setSignedOut(false);
		try {
			setRuns(await listRuns());
		} catch (e) {
			const message = e instanceof Error ? e.message : "the run list could not be loaded";
			setSignedOut(e instanceof RunsError && e.status === 401);
			setError(message);
			setRuns([]);
		}
	}

	onMount(() => {
		void load();
	});

	function openRun(id: string) {
		setOpenedRun(null);
		setView({ name: "run", id });
	}

	function created(run: RunDetailData) {
		// The reply is the whole run, so the list gains its summary without a second request.
		setRuns((previous) => (previous === null ? [run] : [run, ...previous]));
		setOpenedRun(run);
		setView({ name: "run", id: run.id });
	}

	return (
		<div class="min-h-screen bg-background text-foreground">
			<nav class="flex flex-wrap items-center gap-3 border-b border-border bg-card px-4 py-3">
				<a href="/" class="flex items-center gap-2">
					<span class="size-2 bg-primary" />
					<span class="font-heading text-sm font-semibold tracking-tight">bingung.id</span>
				</a>
				<span class="text-[10px] uppercase tracking-widest text-muted-foreground">prototype · workbench</span>
				<button
					type="button"
					onClick={() => {
						setView({ name: "list" });
						void load();
					}}
					class="border-b-2 border-transparent px-1 py-0.5 text-xs text-muted-foreground hover:text-foreground"
					classList={{ "!border-primary !text-foreground": view().name !== "new" }}
				>
					Runs
				</button>
				<button
					type="button"
					onClick={() => setView({ name: "new" })}
					class="border-b-2 border-transparent px-1 py-0.5 text-xs text-muted-foreground hover:text-foreground"
					classList={{ "!border-primary !text-foreground": view().name === "new" }}
				>
					New run
				</button>
				<span class="ml-auto font-mono text-[10px] text-muted-foreground">bun · elysia · solid</span>
			</nav>

			<Switch>
				<Match when={view().name === "list"}>
					<RunList
						runs={runs()}
						error={error()}
						signedOut={signedOut()}
						onOpen={openRun}
						onNew={() => setView({ name: "new" })}
						onRefresh={() => void load()}
					/>
				</Match>
				<Match when={view().name === "new"}>
					<NewRun onCreated={created} />
				</Match>
				<Match when={view().name === "run"}>
					<RunDetail
						id={(view() as { name: "run"; id: string }).id}
						onLoaded={setOpenedRun}
						onBack={() => {
							setOpenedRun(null);
							setView({ name: "list" });
							void load();
						}}
						onNew={() => {
							setOpenedRun(null);
							setView({ name: "new" });
						}}
					/>
				</Match>
			</Switch>

			{/* The process belongs to an opened run: no run, no panel. */}
			<Trajectory run={view().name === "run" ? openedRun() : null} />
		</div>
	);
}
