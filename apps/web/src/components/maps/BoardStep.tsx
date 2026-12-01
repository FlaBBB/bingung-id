import Eye from "lucide-solid/icons/eye";
import { createMemo, createSignal, For, Show, untrack } from "solid-js";
import { boardToMap, countPropositions, seedBoard, type BoardState } from "@/lib/board";
import { propositionsOf } from "@/lib/map";
import BoardCanvas, { type EdgeVerdict } from "~/components/maps/BoardCanvas";
import { Button } from "~/components/ui/button";
import type { Flow } from "~/lib/flow";
import type { MapDiagnosis } from "~/lib/maps";

/**
 * Step 03 — rebuild the structure, on the canvas the prototype uses.
 *
 * The board is the page: parts arrive pre-placed from the kit, and the only task is connecting
 * concept → relation → concept. A relation takes one input and one output, which is what makes
 * every edge belong to exactly one proposition — and therefore what lets a check paint each edge
 * without ambiguity.
 *
 * A check reports the score first. The correction is a deliberate second action, because the map
 * is the teaching material: seeing it answered is different from being told a number.
 */

/** What a check changed on the canvas. Missing relations have no edge to paint. */
function verdictsOf(diagnosis: MapDiagnosis | null): Record<string, EdgeVerdict> {
	const out: Record<string, EdgeVerdict> = {};
	for (const item of diagnosis?.items ?? []) {
		const linkId = item.proposition.linkId;
		if (!linkId) continue;
		if (item.verdict === "correct") out[linkId] = "correct";
		else if (item.verdict === "excessive") out[linkId] = "excessive";
	}
	return out;
}

function isDiagnosis(value: unknown): value is MapDiagnosis {
	if (value === null || typeof value !== "object") return false;
	const candidate = value as Record<string, unknown>;
	return (
		typeof candidate.score === "number" &&
		typeof candidate.correct === "number" &&
		typeof candidate.missing === "number" &&
		typeof candidate.excessive === "number" &&
		Array.isArray(candidate.items)
	);
}

export default function BoardStep(props: { flow: Flow }) {
	const kit = () => props.flow.kit();
	const reference = () => props.flow.map();

	const [busy, setBusy] = createSignal(false);
	const [problem, setProblem] = createSignal<string | null>(null);
	const [showReference, setShowReference] = createSignal(false);
	const [painting, setPainting] = createSignal(false);
	const [check, setCheck] = createSignal<MapDiagnosis | null>(untrack(() => props.flow.diagnosis()));

	const board = () => props.flow.board();
	const connected = () => (kit() ? countPropositions(board(), kit()!) : 0);
	const attempts = () => props.flow.attempts();
	const checked = () => attempts().length > 0;
	const canCheck = () => connected() > 0 && !busy();

	const verdicts = createMemo(() => (painting() ? verdictsOf(check()) : undefined));

	const missing = () => (check()?.items ?? []).filter((item) => item.verdict === "missing");

	/** The missed relations, as paths between parts that are already on the board. */
	const ghosts = createMemo(() =>
		painting()
			? missing().map((item) => ({
					source: item.proposition.sourceId,
					link: item.proposition.linkId,
					target: item.proposition.targetId,
				}))
			: [],
	);

	const referencePropositions = () => (reference() ? propositionsOf(reference()!) : []);

	async function submit(reveal: boolean) {
		const goal = reference();
		const built = kit();
		if (!goal || !built) return;

		setBusy(true);
		setProblem(null);
		try {
			const learnerMap = boardToMap(board(), built);
			const response = await fetch("/api/diagnose", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ goalMap: goal, learnerMap }),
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
			setCheck(body);
			setPainting(reveal);
			await props.flow.submitAttempt({
				learnerMap,
				diagnosis: body,
				referenceViewed: showReference(),
			});
		} catch (cause) {
			setProblem(cause instanceof Error ? cause.message : "the check failed");
		} finally {
			setBusy(false);
		}
	}

	function reset() {
		setPainting(false);
		setCheck(null);
		setProblem(null);
		if (kit()) props.flow.setBoard(seedBoard(kit()!));
	}

	return (
		<div class="flex h-full min-h-0 flex-col">
			{/* One strip of chrome: state on the left, the two actions on the right. */}
			<div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2">
				<p class="text-sm text-muted">
					<span class="font-mono tabular-nums text-ink">{connected()}</span> connected
					<span class="mx-2 text-line">·</span>
					<b class="font-medium text-ink">{kit()?.concepts.length ?? 0}</b> concepts,
					<b class="font-medium text-ink">{kit()?.links.length ?? 0}</b> relations
				</p>
				<p class="hidden text-xs text-muted md:block">Click a concept, then a relation, then a concept.</p>

				<div class="ml-auto flex items-center gap-2">
					<Button
						variant="ghost"
						size="sm"
						class="rounded-full"
						onClick={() => setShowReference((open) => !open)}
					>
						<Eye class="size-4" />
						{showReference() ? "Hide reference" : "Show reference"}
					</Button>
					<Button size="sm" class="rounded-full" disabled={!canCheck()} onClick={() => void submit(false)}>
						{busy() ? "Checking…" : checked() ? "Check again" : "Check my map"}
					</Button>
				</div>
			</div>

			<Show when={problem()}>
				{(message) => (
					<p role="alert" class="border-b border-miscon/25 bg-miscon-soft px-4 py-2 text-sm text-miscon">
						{message()}
					</p>
				)}
			</Show>

			<div class="flex min-h-0 flex-1">
				<div class="relative min-h-0 flex-1">
					<Show when={kit()}>
						{(parts) => (
							<BoardCanvas
								kit={parts()}
								board={board()}
								material={props.flow.transcript()}
								onChange={(next: BoardState) => props.flow.setBoard(next)}
								verdicts={verdicts()}
								ghosts={ghosts()}
								fill
							/>
						)}
					</Show>

					<Show when={showReference()}>
						<section class="absolute bottom-4 left-4 max-h-[45%] w-full max-w-md overflow-y-auto rounded-xl border border-brand/25 bg-surface/95 shadow-sm backdrop-blur">
							<div class="flex items-center justify-between gap-3 border-b border-line px-3.5 py-2.5">
								<h3 class="font-display text-sm font-semibold text-ink">Reference map</h3>
								<p class="text-[11px] text-muted">AI-drafted, not verified</p>
							</div>
							<ul class="flex flex-col gap-1 p-2.5">
								<For each={referencePropositions()}>
									{(proposition) => (
										<li class="rounded-lg bg-bg px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-ink">
											{proposition.text}
										</li>
									)}
								</For>
							</ul>
						</section>
					</Show>
				</div>

				{/* The result sits beside the canvas, so the painted map stays whole. */}
				<Show when={check()}>
					{(diagnosis) => (
						<aside
							class="w-[21rem] shrink-0 overflow-y-auto border-l border-line bg-surface"
							aria-live="polite"
						>
							<div class="border-b border-line px-4 py-3">
								<div class="flex items-baseline gap-2">
									<p class="font-display text-3xl font-bold tabular-nums text-ink">
										{Math.round(diagnosis().score * 100)}%
									</p>
									<p class="text-xs leading-snug text-muted">
										similarity · {diagnosis().correct}/{diagnosis().totalGoalPropositions} matched
									</p>
								</div>
							</div>

							<div class="flex flex-col gap-3 p-4">
								<Show
									when={painting()}
									fallback={
										<>
											<p class="text-sm leading-relaxed text-muted">
												Your score is in. See which connections the material supports — or keep going
												blind and try again.
											</p>
											<Button class="rounded-full" onClick={() => void submit(true)} disabled={busy()}>
												Show what I got wrong
											</Button>
										</>
									}
								>
									<Legend
										matched={diagnosis().correct}
										wrong={diagnosis().excessive}
										missed={diagnosis().missing}
									/>

									<Show when={missing().length > 0}>
										<div>
											<p class="text-xs font-medium text-ink">Not connected by you</p>
											<ul class="mt-1.5 flex flex-col gap-1">
												<For each={missing().slice(0, 6)}>
													{(item) => (
														<li class="rounded-lg bg-bg px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-muted">
															{item.proposition.text}
														</li>
													)}
												</For>
											</ul>
										</div>
									</Show>

									<div class="flex flex-wrap items-center gap-2">
										<Button variant="outline" size="sm" class="rounded-full" onClick={reset}>
											Try again
										</Button>
										<Button size="sm" class="rounded-full" onClick={() => props.flow.setStep(3)}>
											Continue
										</Button>
									</div>
								</Show>
							</div>
						</aside>
					)}
				</Show>
			</div>
		</div>
	);
}

/** The three states, in the colours the canvas uses. Colour is never the only signal. */
function Legend(props: { matched: number; wrong: number; missed: number }) {
	return (
		<ul class="flex flex-col gap-1.5 text-sm">
			<li class="flex items-center gap-2">
				<span class="h-0.5 w-5 rounded bg-mastery" aria-hidden="true" />
				<span class="text-ink">Matched</span>
				<span class="ml-auto font-mono text-xs text-muted">{props.matched}</span>
			</li>
			<li class="flex items-center gap-2">
				<span class="h-0.5 w-5 rounded bg-miscon" aria-hidden="true" />
				<span class="text-ink">Not in the material</span>
				<span class="ml-auto font-mono text-xs text-muted">{props.wrong}</span>
			</li>
			<li class="flex items-center gap-2">
				<span class="h-0.5 w-5 rounded border-t-2 border-dashed border-notyet" aria-hidden="true" />
				<span class="text-ink">You did not connect</span>
				<span class="ml-auto font-mono text-xs text-muted">{props.missed}</span>
			</li>
		</ul>
	);
}
