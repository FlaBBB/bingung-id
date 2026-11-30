import { createMemo, createSignal, For, Show, untrack } from "solid-js";
import Eye from "lucide-solid/icons/eye";
import Trash2 from "lucide-solid/icons/trash";
import { labelOf } from "@/lib/board";
import { propositionsOf } from "@/lib/map";
import type { ConceptMap, Kit, MapEdge, MapNode } from "@/lib/types";
import { Button } from "~/components/ui/button";
import { FOCUS_RING } from "~/components/landing/SectionIntro";
import { cn } from "~/lib/cn";
import type { Flow } from "~/lib/flow";
import type { MapDiagnosis } from "~/lib/maps";

/**
 * Step 03 — rebuild the structure.
 *
 * The prototype hands the learner a pannable canvas with every concept and link card already
 * placed, and they drag a connector from one card to the next. That interaction is precise but
 * costly: it needs pointer math, a zoom/pan model, and a mouse. This step keeps the same
 * Kit-Build semantics — a proposition is concept → link → concept, and the score is how much
 * of the reference map you reproduced — but composes a proposition from three choices, which
 * works with a keyboard, on a phone, and shows the sentence before it is committed.
 *
 * A link may be reused across propositions here (the prototype spends one card per relation).
 * That is a deliberate difference: `diagnose()` compares propositions by label, so reuse is
 * harmless, and forcing a learner to find a second copy of "adalah" would be busywork.
 *
 * The reference map is behind a toggle and marks every attempt made after it was opened,
 * because a score copied from the answer is not a score.
 */

type Triple = { source: string; link: string; target: string };

const MAX_ATTEMPTS = 3;
/** Above this the prototype stops nudging the learner to try again. */
const GOOD_ENOUGH = 0.8;

/** Learner propositions as a `ConceptMap`: one link node per triple, so no cross-product. */
function learnerMapOf(triples: Triple[], kit: Kit): ConceptMap {
	const nodes = new Map<string, MapNode>();
	const edges: MapEdge[] = [];

	triples.forEach((triple, index) => {
		for (const conceptId of [triple.source, triple.target]) {
			if (!nodes.has(conceptId)) {
				nodes.set(conceptId, { id: conceptId, type: "concept", label: labelOf(conceptId, kit) });
			}
		}
		const linkId = `${triple.link}#${index}`;
		nodes.set(linkId, { id: linkId, type: "link", label: labelOf(triple.link, kit) });
		edges.push({ id: `in-${index}`, source: triple.source, target: linkId });
		edges.push({ id: `out-${index}`, source: linkId, target: triple.target });
	});

	return { nodes: [...nodes.values()], edges };
}

function isDiagnosis(value: unknown): value is MapDiagnosis {
	if (value === null || typeof value !== "object") return false;
	const candidate = value as Record<string, unknown>;
	return (
		typeof candidate.score === "number" &&
		typeof candidate.correct === "number" &&
		typeof candidate.missing === "number" &&
		typeof candidate.excessive === "number" &&
		Array.isArray(candidate.items) &&
		typeof candidate.totalGoalPropositions === "number"
	);
}

export default function BoardStep(props: { flow: Flow }) {
	const kit = () => props.flow.kit();
	const reference = () => props.flow.map();

	const [source, setSource] = createSignal("");
	const [link, setLink] = createSignal("");
	const [target, setTarget] = createSignal("");
	/** Null until the learner edits, so a reopened run starts from its stored propositions. */
	const [triples, setTriples] = createSignal<Triple[] | null>(null);
	const [busy, setBusy] = createSignal(false);
	const [problem, setProblem] = createSignal<string | null>(null);
	const [showReference, setShowReference] = createSignal(false);
	const [lastCheck, setLastCheck] = createSignal<MapDiagnosis | null>(untrack(() => props.flow.diagnosis()));

	/** Restore the propositions already checked, so reopening a run continues the same board. */
	const seeded = createMemo<Triple[]>(() => {
		const diagnosis = props.flow.diagnosis();
		if (!diagnosis) return [];
		const labels = new Map(kit()?.concepts.map((c) => [c.label.toLowerCase(), c.id]) ?? []);
		const links = new Map(kit()?.links.map((l) => [l.label.toLowerCase(), l.id]) ?? []);
		const out: Triple[] = [];
		for (const item of diagnosis.items) {
			if (item.verdict === "excessive") continue;
			const text = item.proposition.text;
			const match = /^(.*) --(.*)--> (.*)$/.exec(text);
			if (!match) continue;
			const s = labels.get(match[1]!.trim().toLowerCase());
			const l = links.get(match[2]!.trim().toLowerCase());
			const t = labels.get(match[3]!.trim().toLowerCase());
			if (s && l && t) out.push({ source: s, link: l, target: t });
		}
		return out;
	});

	const current = () => triples() ?? seeded();

	const readyToAdd = () => source() !== "" && link() !== "" && target() !== "" && source() !== target();

	function add() {
		if (!readyToAdd()) return;
		const triple = { source: source(), link: link(), target: target() };
		const exists = current().some(
			(entry) => entry.source === triple.source && entry.link === triple.link && entry.target === triple.target,
		);
		if (exists) {
			setProblem("That proposition is already on your map.");
			return;
		}
		setTriples([...current(), triple]);
		setSource("");
		setLink("");
		setTarget("");
		setProblem(null);
	}

	function remove(index: number) {
		setTriples(current().filter((_, position) => position !== index));
		setProblem(null);
	}

	const attempts = () => props.flow.attempts();
	const atLimit = () => attempts().length >= MAX_ATTEMPTS;
	const canCheck = () => current().length > 0 && !atLimit() && !busy();

	async function check() {
		const goal = reference();
		const built = kit();
		if (!goal || !built) return;

		setBusy(true);
		setProblem(null);
		try {
			const response = await fetch("/api/diagnose", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ goalMap: goal, learnerMap: learnerMapOf(current(), built) }),
			});
			const body: unknown = await response.json().catch(() => null);
			if (!response.ok) {
				throw new Error(
					body !== null && typeof body === "object" && "error" in body && typeof body.error === "string"
						? body.error
						: `the server answered ${response.status}`,
				);
			}
			if (!isDiagnosis(body)) throw new Error("the diagnosis reply was malformed");
			setLastCheck(body);
			await props.flow.submitAttempt({
				learnerMap: learnerMapOf(current(), built),
				diagnosis: body,
				referenceViewed: showReference(),
			});
		} catch (cause) {
			setProblem(cause instanceof Error ? cause.message : "the check failed");
		} finally {
			setBusy(false);
		}
	}

	const referencePropositions = () => (reference() ? propositionsOf(reference()!) : []);

	return (
		<div class="flex flex-col gap-5">
			<section class="rounded-xl border border-line bg-surface p-5">
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div>
						<h2 class="font-display text-lg font-semibold text-ink">Rebuild the structure</h2>
						<p class="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
							Read left to right: a concept, the relation between them, then the concept it points
							to. Pick the three parts and add the proposition. There is no single order — what
							counts is which relations exist.
						</p>
					</div>
					<span class="shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand-ink">
						Attempt {Math.min(attempts().length + 1, MAX_ATTEMPTS)} of {MAX_ATTEMPTS}
					</span>
				</div>

				{/* The composer reads as one sentence: concept → relation → concept. */}
				<div class="mt-4 rounded-xl border border-line bg-bg p-3">
					<div class="grid items-end gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
						<Choice label="Concept" value={source()} onChange={setSource} options={kit()?.concepts ?? []} />
						<span aria-hidden="true" class="hidden pb-2.5 text-center text-muted md:block">
							→
						</span>
						<Choice label="Relation" value={link()} onChange={setLink} options={kit()?.links ?? []} />
						<span aria-hidden="true" class="hidden pb-2.5 text-center text-muted md:block">
							→
						</span>
						<Choice label="Concept" value={target()} onChange={setTarget} options={kit()?.concepts ?? []} />
					</div>
					<div class="mt-3 flex justify-end">
						<Button class="w-full rounded-full md:w-auto" disabled={!readyToAdd()} onClick={add}>
							Add proposition
						</Button>
					</div>
				</div>

				<Show when={readyToAdd()}>
					<p class="mt-3 text-sm text-muted">
						<span class="font-medium text-ink">{labelOf(source(), kit()!)}</span>
						<span class="mx-1.5 text-brand">—{labelOf(link(), kit()!)}→</span>
						<span class="font-medium text-ink">{labelOf(target(), kit()!)}</span>
					</p>
				</Show>

				<Show when={problem()}>
					{(message) => (
						<p role="alert" class="mt-3 text-sm text-miscon">
							{message()}
						</p>
					)}
				</Show>
			</section>

			<section class="rounded-xl border border-line bg-surface">
				<div class="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
					<h3 class="font-display text-sm font-semibold text-ink">
						Your map
						<span class="ml-2 font-mono text-xs font-normal text-muted">
							{current().length} {current().length === 1 ? "proposition" : "propositions"}
						</span>
					</h3>
					<Show when={current().length > 0}>
						<Button
							variant="ghost"
							size="sm"
							class="rounded-full"
							onClick={() => {
								setTriples([]);
								setProblem(null);
							}}
						>
							Clear
						</Button>
					</Show>
				</div>

				<Show
					when={current().length > 0}
					fallback={
						<p class="px-5 py-8 text-center text-sm text-muted">
							Nothing added yet. Every proposition you add becomes a sentence on this list.
						</p>
					}
				>
					<ul class="divide-y divide-line">
						<For each={current()}>
							{(triple, index) => (
								<li class="flex items-center gap-3 px-5 py-2.5">
									<span class="font-mono text-[11px] tabular-nums text-muted">
										{String(index() + 1).padStart(2, "0")}
									</span>
									<p class="min-w-0 flex-1 text-sm leading-relaxed text-ink">
										<span class="font-medium">{labelOf(triple.source, kit()!)}</span>
										<span class="mx-1.5 text-brand">—{labelOf(triple.link, kit()!)}→</span>
										<span class="font-medium">{labelOf(triple.target, kit()!)}</span>
									</p>
									<button
										type="button"
										aria-label={`Remove proposition ${index() + 1}`}
										onClick={() => remove(index())}
										class={cn(
											"rounded-lg p-1.5 text-muted transition-colors hover:bg-miscon-soft hover:text-miscon",
											FOCUS_RING,
										)}
									>
										<Trash2 class="size-4" />
									</button>
								</li>
							)}
						</For>
					</ul>
				</Show>

				<div class="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3.5">
					<Button
						size="lg"
						class="rounded-full"
						disabled={!canCheck()}
						onClick={() => void check()}
					>
						{busy() ? "Checking…" : atLimit() ? "No attempts left" : "Check my map"}
					</Button>
					<Show when={!showReference() && !atLimit()}>
						<Button
							variant="ghost"
							size="lg"
							class="rounded-full"
							onClick={() => setShowReference(true)}
						>
							<Eye class="size-4" />
							Show the reference map
						</Button>
						<p class="text-xs text-muted">
							Opening it marks the next attempt as checked against the answer.
						</p>
					</Show>
					<Show when={showReference()}>
						<p class="text-xs text-lucky">
							Reference open — later attempts are recorded as checked against it.
						</p>
					</Show>
				</div>
			</section>

			<Show when={lastCheck()}>
				{(diagnosis) => (
					<section
						class={cn(
							"rounded-xl border p-5",
							diagnosis().score >= GOOD_ENOUGH
								? "border-mastery/25 bg-mastery-soft"
								: "border-line bg-surface",
						)}
						aria-live="polite"
					>
						<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
							<p class="font-display text-2xl font-bold tabular-nums text-ink">
								{Math.round(diagnosis().score * 100)}%
							</p>
							<p class="text-sm text-muted">
								similarity to the reference map — {diagnosis().correct} of{" "}
								{diagnosis().totalGoalPropositions} reference relations reproduced.
							</p>
						</div>

						<div class="mt-3 flex flex-wrap gap-2">
							<Tally label="Matched" value={diagnosis().correct} tone="mastery" />
							<Tally label="Still missing" value={diagnosis().missing} tone="notyet" />
							<Tally label="Relations to drop" value={diagnosis().excessive} tone="miscon" />
						</div>

						<Show when={diagnosis().missing > 0}>
							<div class="mt-4">
								<p class="text-sm font-medium text-ink">Relations the reference has that yours does not</p>
								<ul class="mt-2 flex flex-col gap-1.5">
									<For
										each={diagnosis()
											.items.filter((item) => item.verdict === "missing")
											.slice(0, 6)}
									>
										{(item) => (
											<li class="rounded-lg bg-surface px-3 py-2 font-mono text-xs leading-relaxed text-muted">
												{item.proposition.text}
											</li>
										)}
									</For>
								</ul>
								<Show when={diagnosis().missing > 6}>
									<p class="mt-1.5 text-xs text-muted">
										and {diagnosis().missing - 6} more — the rest are on the result screen.
									</p>
								</Show>
							</div>
						</Show>

						<Show when={diagnosis().score >= GOOD_ENOUGH}>
							<p class="mt-4 text-sm font-medium text-mastery">
								That is close enough to the reference to move on.
							</p>
						</Show>

						<div class="mt-4 flex flex-wrap items-center gap-2">
							<Button class="rounded-full" onClick={() => props.flow.setStep(3)}>
								Continue to the post-test
							</Button>
							<Show when={!atLimit()}>
								<Button variant="outline" class="rounded-full" onClick={() => setShowReference(true)}>
									Revise and check again
								</Button>
							</Show>
						</div>
					</section>
				)}
			</Show>

			<Show when={showReference()}>
				<section class="rounded-xl border border-brand/25 bg-brand-soft/40">
					<div class="flex items-center justify-between gap-3 border-b border-brand/20 px-5 py-3.5">
						<h3 class="font-display text-sm font-semibold text-ink">Reference map</h3>
						<p class="text-xs text-muted">AI-drafted, not verified by a lecturer.</p>
					</div>
					<ul class="grid gap-1.5 p-4 md:grid-cols-2">
						<For each={referencePropositions()}>
							{(proposition) => (
								<li class="rounded-lg bg-surface px-3 py-2 font-mono text-xs leading-relaxed text-ink">
									{proposition.text}
								</li>
							)}
						</For>
					</ul>
				</section>
			</Show>
		</div>
	);
}

/** Unique per instance, so two composers on one screen cannot share a label target. */
let choiceSeq = 0;

/** A labelled native select: keyboard-operable and readable at 12+ options. */
function Choice(props: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	options: { id: string; label: string }[];
}) {
	const id = `choice-${++choiceSeq}`;
	return (
		<div class="flex min-w-0 flex-col gap-1">
			<label for={id} class="text-[11px] font-medium uppercase tracking-wide text-muted">
				{props.label}
			</label>
			<select
				id={id}
				value={props.value}
				onChange={(event) => props.onChange(event.currentTarget.value)}
				class={cn(
					"h-10 w-full min-w-0 truncate rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none transition-colors",
					"focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-brand/30",
					FOCUS_RING,
				)}
			>
				<option value="">Choose…</option>
				<For each={props.options}>{(option) => <option value={option.id}>{option.label}</option>}</For>
			</select>
		</div>
	);
}

function Tally(props: { label: string; value: number; tone: "mastery" | "notyet" | "miscon" }) {
	const tone = () =>
		props.tone === "mastery"
			? "bg-mastery-soft text-mastery"
			: props.tone === "notyet"
				? "bg-notyet-soft text-notyet"
				: "bg-miscon-soft text-miscon";
	return (
		<span class={cn("inline-flex items-baseline gap-1.5 rounded-full px-3 py-1 text-xs font-medium", tone())}>
			<span class="font-mono tabular-nums">{props.value}</span>
			{props.label}
		</span>
	);
}
