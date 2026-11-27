import { For, Show } from "solid-js";
import SourceScreen from "@/components/SourceScreen";
import WorkspaceScreen from "@/components/WorkspaceScreen";
import { store } from "@/lib/store";

const steps = [
	{ n: "01", label: "Source" },
	{ n: "02", label: "Board" },
] as const;

export default function App() {
	return (
		<div class="min-h-screen bg-background text-foreground">
			<nav class="flex items-center gap-1 border-b border-border bg-card px-4">
				<span class="mr-4 flex items-center gap-2 py-3">
					<span class="size-2 bg-primary" />
					<span class="font-heading text-sm font-semibold tracking-tight">bingung.id</span>
					<span class="text-[10px] uppercase tracking-widest text-muted-foreground">prototype</span>
				</span>

				<For each={steps}>
					{(s, i) => (
						<button
							type="button"
							onClick={() => store.setStep(i() as 0 | 1)}
							class="flex items-baseline gap-2 border-b-2 px-3 py-3 text-xs transition-colors"
							classList={{
								"border-primary text-foreground": store.step() === i(),
								"border-transparent text-muted-foreground hover:text-foreground":
									store.step() !== i(),
							}}
						>
							<span class="font-mono text-[10px] opacity-60">{s.n}</span>
							{s.label}
						</button>
					)}
				</For>

				<span class="ml-auto font-mono text-[10px] text-muted-foreground">bun · elysia · solid</span>
			</nav>

			<Show when={store.step() === 0}>
				<SourceScreen />
			</Show>
			<Show when={store.step() === 1}>
				<WorkspaceScreen />
			</Show>
		</div>
	);
}
