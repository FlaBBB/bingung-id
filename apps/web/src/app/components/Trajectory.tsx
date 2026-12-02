import { For, Show, createMemo, createSignal } from "solid-js";
import ChevronDown from "lucide-solid/icons/chevron-down";
import X from "lucide-solid/icons/x";
import { graphHash, traceToSteps, type Phase, type RunRecord, type Step } from "@/lib/trajectory";
import type { RunDetail } from "@/components/workbench/api";

/**
 * The trajectory panel: what the harness did on the way to the map, and what it did on earlier runs.
 *
 * Collapsed to a small tab so it never sits on the learner's flow; it is a lab instrument. Opened, it
 * reads top to bottom in the order the work happened: the material, the subject gate, the build's
 * stages, the questions, what came out. A row carries its own numbers, and opening one shows the
 * request and the reply that were exchanged with the server — the two things a build can only be
 * explained with. The history is what makes it useful for testing: prompt version, model and graph
 * hash per run, so "did that change help?" is answered by two rows instead of a memory.
 */

const clock = (at: number) =>
	new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const day = (at: number) => new Date(at).toLocaleDateString([], { day: "2-digit", month: "short" });

function since(start: number, at: number) {
	const ms = Math.max(0, at - start);
	return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

const PHASES: { key: Phase; label: string; hint: string }[] = [
	{ key: "read", label: "Read the material", hint: "what the files said, before any drafting" },
	{ key: "gate", label: "Subject gate", hint: "one subject or several" },
	{ key: "build", label: "Build the map", hint: "concepts, terminology, relations, and the checks on them" },
	{ key: "items", label: "Write the questions", hint: "five item pairs for the pre-test" },
];

/** Step colour by what it is: a model call, a tool, a check, a failure. */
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

function Facts(props: { step: Step }) {
	return (
		<Show when={props.step.facts && props.step.facts.length > 0}>
			<dl class="grid grid-cols-[7rem_1fr] gap-x-2 font-mono text-[10px]">
				<For each={props.step.facts}>
					{(fact) => (
						<>
							<dt class="text-muted-foreground">{fact.label}</dt>
							<dd class="break-words text-foreground">{fact.value}</dd>
						</>
					)}
				</For>
			</dl>
		</Show>
	);
}

function Payload(props: { label: string; text?: string; tone: "in" | "out" }) {
	return (
		<Show when={props.text}>
			{(text) => (
				<div class="mt-1">
					<p class="font-mono text-[9px] uppercase tracking-wide text-muted-foreground">{props.label}</p>
					<pre
						class="mt-0.5 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded border border-border bg-muted/40 px-2 py-1 font-mono text-[10px] leading-relaxed"
						classList={{ "text-destructive": props.tone === "in" && false }}
					>
						{text()}
					</pre>
				</div>
			)}
		</Show>
	);
}

function StepRow(props: { step: Step; runStart: number; open: boolean; onToggle: () => void }) {
	const expandable = () => Boolean(props.step.request || props.step.reply || props.step.facts?.length);
	return (
		<li class="relative pl-4">
			<span class={`absolute left-0 top-[6px] size-1.5 rounded-full ${DOT[props.step.kind]}`} />
			<span class="absolute bottom-0 left-[2.5px] top-[14px] w-px bg-border last:hidden" />
			<button
				type="button"
				onClick={() => expandable() && props.onToggle()}
				class="flex w-full items-baseline gap-2 py-0.5 text-left"
				classList={{ "cursor-default": !expandable() }}
			>
				<span class="shrink-0 text-[11px] font-medium leading-snug text-foreground">{props.step.name}</span>
				<Show when={props.step.detail}>
					<span class="min-w-0 flex-1 truncate font-mono text-[10px] text-muted-foreground">{props.step.detail}</span>
				</Show>
				<span class="ml-auto shrink-0 font-mono text-[10px] text-muted-foreground">
					+{since(props.runStart, props.step.at)}
				</span>
				<Show when={expandable()}>
					<ChevronDown
						size={11}
						class="shrink-0 text-muted-foreground transition-transform"
						classList={{ "rotate-180": props.open }}
					/>
				</Show>
			</button>
			<Show when={props.open}>
				<div class="mb-2 mt-1 rounded border border-border bg-background p-2">
					<Facts step={props.step} />
					<Payload label="sent to the server" text={props.step.request} tone="in" />
					<Payload label="came back" text={props.step.reply} tone="out" />
				</div>
			</Show>
		</li>
	);
}

function RunSummary(props: { run: RunRecord }) {
	return (
		<div class="rounded-lg border border-border bg-muted/30 p-2.5">
			<div class="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground">
				<span class="text-foreground">run {props.run.id}</span>
				<span>
					{day(props.run.startedAt)} {clock(props.run.startedAt)}
				</span>
				<span>
					{Math.round(((props.run.finishedAt ?? Date.now()) - props.run.startedAt) / 1000)} s
				</span>
				<Show when={props.run.build}>
					{(build) => (
						<>
							<span>graph {build().graphHash}</span>
							<span>build {build().buildId}</span>
							<span>{build().promptVersion}</span>
							<span>{build().model}</span>
							<span>
								{build().concepts}c · {build().propositions}p · {build().items}q
							</span>
							<Show when={build().attempts !== undefined && build().attempts! > 1}>
								<span class="text-amber-600">{build().attempts} attempts</span>
							</Show>
							<Show when={build().truncated}>
								<span class="text-destructive">material truncated</span>
							</Show>
							<Show when={build().focusedOn.length > 0}>
								<span>focus: {build().focusedOn.join(" · ")}</span>
							</Show>
						</>
					)}
				</Show>
			</div>
			<Show when={props.run.sources.length > 0}>
				<p class="mt-1 font-mono text-[10px] text-muted-foreground">
					{props.run.sources.map((source) => `${source.kind}:${source.label} (${source.chars})`).join(" · ")}
				</p>
			</Show>
		</div>
	);
}

const FILTERS = [
	{ key: "all", label: "All" },
	{ key: "model", label: "Model" },
	{ key: "tool", label: "Tools" },
	{ key: "guard", label: "Guards" },
	{ key: "error", label: "Errors" },
] as const;

type FilterKey = (typeof FILTERS)[number]["key"];

function RunBody(props: { run: RunRecord }) {
	const [open, setOpen] = createSignal<string | null>(null);
	const [filter, setFilter] = createSignal<FilterKey>("all");

	/** Steps that carried a duration, for the timeline strip: where the wall-clock time went. */
	const timed = createMemo(() => props.run.steps.filter((step) => (step.ms ?? 0) > 0));
	const totalMs = createMemo(() => timed().reduce((sum, step) => sum + (step.ms ?? 0), 0));

	/** Steps keep their order; a phase heading is emitted whenever the phase changes. */
	const blocks = createMemo(() => {
		const out: { phase: Phase; steps: { step: Step; index: number }[] }[] = [];
		props.run.steps.forEach((step, index) => {
			if (filter() !== "all" && step.kind !== filter()) return;
			const last = out[out.length - 1];
			if (last && last.phase === step.phase) last.steps.push({ step, index });
			else out.push({ phase: step.phase, steps: [{ step, index }] });
		});
		return out;
	});

	return (
		<div class="space-y-3">
			<RunSummary run={props.run} />

			<Show when={props.run.error}>
				<p class="rounded border border-destructive/40 bg-destructive/5 px-2 py-1.5 text-[11px] text-destructive">
					{props.run.error}
				</p>
			</Show>

			<Show when={props.run.steps.length > 0}>
				<div class="flex flex-wrap items-center gap-1">
					<For each={FILTERS}>
						{(entry) => (
							<button
								type="button"
								onClick={() => setFilter(entry.key)}
								class="rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-wide"
								classList={{
									"border-foreground bg-foreground text-background": filter() === entry.key,
									"border-border text-muted-foreground hover:border-foreground/40": filter() !== entry.key,
								}}
							>
								{entry.label}{" "}
								{entry.key === "all"
									? props.run.steps.length
									: props.run.steps.filter((step) => step.kind === entry.key).length}
							</button>
						)}
					</For>
				</div>
			</Show>

			<Show when={totalMs() > 0}>
				<div class="rounded border border-border p-2">
					<div class="flex items-baseline justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
						<span>timeline</span>
						<span>{(totalMs() / 1000).toFixed(1)}s measured</span>
					</div>
					<div class="mt-1.5 flex h-2.5 w-full gap-px overflow-hidden rounded-sm bg-muted/40">
						<For each={timed()}>
							{(step) => (
								<div
									class={DOT[step.kind]}
									style={{ width: `${Math.max(1.5, ((step.ms ?? 0) / totalMs()) * 100)}%` }}
									title={`${step.name} · ${((step.ms ?? 0) / 1000).toFixed(1)}s`}
								/>
							)}
						</For>
					</div>
				</div>
			</Show>

			<Show when={props.run.steps.length === 0}>
				<p class="py-6 text-center text-[11px] text-muted-foreground">This run stored no process events.</p>
			</Show>

			<For each={blocks()}>
				{(block) => (
					<section>
						<header class="mb-1 flex items-baseline gap-2">
							<h3 class="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
								{PHASES.find((phase) => phase.key === block.phase)?.label ?? block.phase}
							</h3>
							<span class="h-px flex-1 bg-border" />
						</header>
						<ol class="space-y-0.5">
							<For each={block.steps}>
								{(entry) => (
									<StepRow
										step={entry.step}
										runStart={props.run.startedAt}
										open={open() === `${props.run.id}:${entry.index}`}
										onToggle={() => {
											const key = `${props.run.id}:${entry.index}`;
											setOpen((value) => (value === key ? null : key));
										}}
									/>
								)}
							</For>
						</ol>
					</section>
				)}
			</For>
		</div>
	);
}

/** A stored run in the shape the panel renders: the trace becomes the steps, the row is the identity. */
function toRecord(run: RunDetail): RunRecord {
	const startedAt = new Date(run.createdAt).getTime();
	return {
		id: run.id,
		startedAt,
		finishedAt: startedAt + (run.totalDurationMs || run.durationMs || 0),
		status: run.status === "error" ? "error" : run.status === "cancelled" ? "cancelled" : "ok",
		sources: run.material.sources.map((source) => ({ kind: source.kind, label: source.label, chars: source.chars })),
		steps: traceToSteps(run.trace, "build", startedAt),
		build: {
			buildId: run.id.slice(0, 8),
			graphHash: run.outputs?.map ? graphHash(run.outputs.map) : "—",
			model: run.model,
			promptVersion: run.promptVersion,
			concepts: run.concepts,
			propositions: run.propositions,
			items: run.items,
			durationMs: run.durationMs,
			totalDurationMs: run.totalDurationMs,
			attempts: run.attempts,
			truncated: run.material.truncated,
			focusedOn: [],
		},
		...(run.error ? { error: run.error } : {}),
	};
}

/**
 * The process of one stored run.
 *
 * The panel belongs to a run, not to the browser: it appears only when a run's screen is open, and
 * what it shows is the trace that run stored. There is no local history and no "live" mode — a build
 * is inspected afterwards, on the run it produced, so two runs can never be confused for each other.
 */
export default function Trajectory(props: { run: RunDetail | null }) {
	const [open, setOpen] = createSignal(false);
	const record = createMemo(() => (props.run ? toRecord(props.run) : null));

	return (
		<Show when={record()}>
			{(run) => (
				<>
					<button
						type="button"
						onClick={() => setOpen((value) => !value)}
						class="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full border border-border bg-background px-3 py-2 font-mono text-[11px] shadow-sm hover:bg-accent"
						aria-expanded={open()}
					>
						<span class="size-1.5 rounded-full bg-primary" />
						trajectory · {run().steps.length}
					</button>

					<Show when={open()}>
						<aside class="fixed inset-y-4 right-4 z-40 flex w-[36rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl">
							<header class="flex items-start justify-between border-b border-border px-4 py-2.5">
								<div>
									<h2 class="text-sm font-semibold leading-tight">Trajectory</h2>
									<p class="font-mono text-[10px] text-muted-foreground">
										run {run().id.slice(0, 8)} · the process stored with it
									</p>
								</div>
								<button
									type="button"
									onClick={() => setOpen(false)}
									class="rounded p-1.5 hover:bg-accent"
									aria-label="Close trajectory"
								>
									<X size={14} />
								</button>
							</header>

							<div class="flex-1 overflow-y-auto px-4 py-3">
								<RunBody run={run()} />
							</div>
						</aside>
					</Show>
				</>
			)}
		</Show>
	);
}
