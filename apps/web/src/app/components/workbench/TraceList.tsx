import { For, Show, createMemo, createSignal } from "solid-js";
import { traceToSteps, type Phase, type Step } from "@/lib/trajectory";

/**
 * The stored process, as rows.
 *
 * The same reading the live drawer uses, over the trace the server kept: phases in the order the
 * work happened, one row per model call or tool, and the request/reply behind it. This is what makes
 * a bad map explainable after the fact — "attempt 3 delivered" and "the relation stage burned its
 * whole budget on reasoning" are rows here, not guesses.
 */

const PHASES: Record<Phase, string> = {
	read: "Read the material",
	gate: "Subject gate",
	build: "Build the map",
	items: "Write the questions",
};

const DOT: Record<Step["kind"], string> = {
	note: "bg-muted-foreground",
	model: "bg-primary",
	tool: "bg-sky-500",
	guard: "bg-amber-500",
	attempt: "bg-violet-500",
	rubric: "bg-amber-500",
	rewrite: "bg-emerald-500",
	error: "bg-destructive",
};

const since = (start: number, at: number) => {
	const ms = Math.max(0, at - start);
	return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
};

export default function TraceList(props: { trace: unknown[]; startedAt: number }) {
	const steps = createMemo(() => traceToSteps(props.trace, "build", props.startedAt));
	const [open, setOpen] = createSignal<number | null>(null);

	const blocks = createMemo(() => {
		const out: { phase: Phase; rows: { step: Step; index: number }[] }[] = [];
		steps().forEach((step, index) => {
			const last = out[out.length - 1];
			if (last && last.phase === step.phase) last.rows.push({ step, index });
			else out.push({ phase: step.phase, rows: [{ step, index }] });
		});
		return out;
	});

	return (
		<Show when={steps().length > 0} fallback={<p class="text-[11px] text-muted-foreground">This run stored no process events.</p>}>
			<div class="space-y-3">
				<For each={blocks()}>
					{(block) => (
						<section>
							<header class="mb-1 flex items-baseline gap-2">
								<h3 class="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">{PHASES[block.phase]}</h3>
								<span class="h-px flex-1 bg-border" />
							</header>
							<ol class="space-y-0.5">
								<For each={block.rows}>
									{(row) => (
										<li class="relative pl-4">
											<span class={`absolute left-0 top-[7px] size-1.5 rounded-full ${DOT[row.step.kind]}`} />
											<button
												type="button"
												onClick={() => setOpen((value) => (value === row.index ? null : row.index))}
												class="flex w-full items-baseline gap-2 py-0.5 text-left"
												classList={{ "cursor-default": !row.step.request && !row.step.reply }}
											>
												<span class="shrink-0 text-[11px] font-medium text-foreground">{row.step.name}</span>
												<Show when={row.step.detail}>
													<span class="min-w-0 flex-1 truncate font-mono text-[10px] text-muted-foreground">{row.step.detail}</span>
												</Show>
												<span class="ml-auto shrink-0 font-mono text-[10px] text-muted-foreground">
													+{since(props.startedAt, row.step.at)}
												</span>
											</button>
											<Show when={open() === row.index}>
												<div class="mb-2 mt-1 space-y-1 rounded border border-border bg-background p-2">
													<Show when={row.step.request}>
														{(text) => (
															<div>
																<p class="font-mono text-[9px] uppercase tracking-wide text-muted-foreground">sent</p>
																<pre class="mt-0.5 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded border border-border bg-muted/40 px-2 py-1 font-mono text-[10px] leading-relaxed">
																	{text()}
																</pre>
															</div>
														)}
													</Show>
													<Show when={row.step.reply}>
														{(text) => (
															<div>
																<p class="font-mono text-[9px] uppercase tracking-wide text-muted-foreground">came back</p>
																<pre class="mt-0.5 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded border border-border bg-muted/40 px-2 py-1 font-mono text-[10px] leading-relaxed">
																	{text()}
																</pre>
															</div>
														)}
													</Show>
												</div>
											</Show>
										</li>
									)}
								</For>
							</ol>
						</section>
					)}
				</For>
			</div>
		</Show>
	);
}
