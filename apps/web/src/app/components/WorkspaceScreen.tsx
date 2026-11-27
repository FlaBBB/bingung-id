import { For, Show, createMemo, createSignal } from "solid-js";
import ConceptBoard from "@/components/ConceptBoard";
import ReferenceMap from "@/components/ReferenceMap";
import ReportWrongMap from "@/components/ReportWrongMap";
import { isDiagnosisResponse } from "@/lib/api";
import { boardToMap, countPropositions } from "@/lib/board";
import { propositionsOf } from "@/lib/map";
import { mapDelta } from "@/lib/result";
import { store } from "@/lib/store";
import type { DiagnosisResponse, Verdict } from "@/lib/types";

/**
 * Screen 03 — Board.
 *
 * The learner sees the PARTS, not the answer, while drawing. The reference map
 * is one click away on purpose: hiding it would make "check my map" a guessing
 * game, but opening it before a check is recorded on the attempt, because a
 * score after copying the answer is not a diagnosis.
 *
 * Three attempts maximum, and the same attempt list is what makes the
 * iteration-1 → iteration-n delta a stored number instead of a memory.
 */

const MAX_ATTEMPTS = 3;
const PASS_SCORE = 0.8;

const verdictClass: Record<Verdict, string> = {
	correct: "border border-edge-correct/40 bg-edge-correct/10 text-edge-correct",
	missing: "border border-edge-missing/40 bg-edge-missing/10 text-edge-missing",
	excessive: "border border-edge-excessive/40 bg-edge-excessive/10 text-edge-excessive",
};

export default function WorkspaceScreen() {
	const [diagnosis, setDiagnosis] = createSignal<DiagnosisResponse | null>(null);
	const [busy, setBusy] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const [showReference, setShowReference] = createSignal(false);

	const extraction = createMemo(() => store.extraction());
	const reference = createMemo(() => (extraction() ? propositionsOf(extraction()!.map) : []));
	const drawn = createMemo(() =>
		extraction() ? countPropositions(store.board(), extraction()!.kit) : 0,
	);
	const used = createMemo(() => store.attempts().length);
	const maxed = createMemo(() => used() >= MAX_ATTEMPTS);
	const delta = createMemo(() => mapDelta(store.attempts()));
	const passed = createMemo(() => {
		const attempts = store.attempts();
		return attempts.length > 0 && attempts[attempts.length - 1]!.score >= PASS_SCORE;
	});

	async function check() {
		const ex = extraction();
		if (!ex || maxed()) return;
		setBusy(true);
		setError(null);
		try {
			const learnerMap = boardToMap(store.board(), ex.kit);
			const res = await fetch("/api/diagnose", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ goalMap: ex.map, learnerMap }),
			});
			const json: unknown = await res.json().catch(() => null);
			if (!res.ok) {
				const message =
					json && typeof json === "object" && "error" in json && typeof json.error === "string"
						? json.error
						: `request failed (${res.status})`;
				throw new Error(message);
			}
			if (!isDiagnosisResponse(json)) throw new Error("diagnosis reply was malformed");
			setDiagnosis(json);
			store.addAttempt({
				iteration: used() + 1,
				score: json.score,
				correct: json.correct,
				missing: json.missing,
				excessive: json.excessive,
				at: Date.now(),
				referenceViewed: store.referenceViewed(),
			});
		} catch (e) {
			setError(e instanceof Error ? e.message : "diagnosis failed");
		} finally {
			setBusy(false);
		}
	}

	return (
		<Show
			when={extraction()}
			fallback={
				<div class="mx-auto max-w-3xl px-4 py-16">
					<p class="text-sm text-muted-foreground">
						No material yet. Add a transcript on step 01 to generate the map and kit.
					</p>
					<button
						type="button"
						onClick={() => store.setStep(0)}
						class="mt-3 h-9 border border-border px-3 text-sm hover:bg-accent"
					>
						← Back to source
					</button>
				</div>
			}
		>
			{(ex) => (
				<div class="mx-auto max-w-6xl px-4 py-6">
					<header class="mb-4 flex flex-wrap items-end justify-between gap-3">
						<div>
							<h1 class="text-xl font-semibold tracking-tight">Rebuild the map</h1>
							<p class="text-xs text-muted-foreground">
								Every part is already on the canvas. Drag empty space to pan, scroll to zoom,
								then connect concept → link → concept. {used()} of {MAX_ATTEMPTS} attempts used.
							</p>
						</div>
						<div class="flex items-center gap-2">
							<span class="font-mono text-[11px] text-muted-foreground">
								{drawn()} proposition{drawn() === 1 ? "" : "s"} drawn
							</span>
							<button
								type="button"
								onClick={() => {
									setShowReference((value) => !value);
									store.setReferenceViewed(true);
								}}
								aria-pressed={showReference()}
								class="h-9 border border-border px-3 text-xs hover:bg-accent"
								classList={{ "bg-accent": showReference() }}
								title="Show the map this session is scored against"
							>
								{showReference() ? "Hide reference map" : "Show reference map"}
							</button>
							<button
								type="button"
								onClick={() => void check()}
								disabled={busy() || store.board().nodes.length === 0 || maxed()}
								class="h-9 bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
							>
								{busy() ? "Checking…" : "Check my map"}
							</button>
						</div>
					</header>

					<Show when={ex().fallback}>
						<div class="mb-3 border border-warning/50 bg-warning/10 p-3 text-xs">
							<strong class="text-foreground">Fallback map.</strong> The AI draft could not be repaired
							after three attempts, so this map was built automatically from the transcript's own
							terms. It is a rough sketch, not a diagnosis-ready reference — treat the score
							accordingly.
						</div>
					</Show>

					<Show when={showReference()}>
						<section class="mb-3 border border-warning/40 bg-warning/5">
							<div class="flex flex-wrap items-center justify-between gap-2 border-b border-warning/30 px-3 py-2">
								<div>
									<h2 class="text-xs font-semibold">
										Reference map · {reference().length} propositions
									</h2>
									<p class="text-[11px] text-muted-foreground">
										Generated by AI, not verified by a lecturer.
										<Show when={used() === 0}>
											{" "}
											Opened before checking — a score after this measures copying, not
											understanding.
										</Show>
									</p>
								</div>
								<button
									type="button"
									onClick={() => setShowReference(false)}
									class="h-7 border border-border bg-card px-2 text-[11px] hover:bg-accent"
								>
									Close
								</button>
							</div>
							<div class="p-3">
								<ReferenceMap map={ex().map} />
								<details class="mt-2">
									<summary class="cursor-pointer text-[11px] text-muted-foreground">
										Propositions as text ({reference().length}){diagnosis() ? ", with verdicts" : ""}
									</summary>
									<Show
										when={diagnosis()}
										fallback={
											<ul class="mt-1 max-h-48 space-y-0.5 overflow-auto font-mono text-[11px]">
												<For each={reference()}>
													{(item) => <li class="text-muted-foreground">{item.text}</li>}
												</For>
											</ul>
										}
									>
										{(d) => (
											<ul class="mt-1 max-h-48 space-y-1 overflow-auto">
												<For each={d().items}>
													{(item) => (
														<li class="flex items-start gap-2 font-mono text-[11px]">
															<span
																class={`mt-0.5 shrink-0 px-1 text-[10px] ${verdictClass[item.verdict]}`}
															>
																{item.verdict}
															</span>
															<span>{item.proposition.text}</span>
														</li>
													)}
												</For>
											</ul>
										)}
									</Show>
								</details>
							</div>
						</section>
					</Show>

					<Show when={error()}>
						{(message) => (
							<div class="mb-3 border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
								{message()}
							</div>
						)}
					</Show>

					<Show when={maxed()}>
						<div class="mb-3 border border-warning/40 bg-warning/10 p-3 text-xs">
							{MAX_ATTEMPTS} attempts used. The last stored score stays as the result of this step
							— move on to the post-test.
							<button
								type="button"
								onClick={() => store.setStep(3)}
								class="ml-2 border border-border bg-card px-2 py-0.5 hover:bg-accent"
							>
								Go to the post-test →
							</button>
						</div>
					</Show>

					<ConceptBoard
						kit={ex().kit}
						board={store.board()}
						material={ex().transcript}
						onChange={(next) => {
							store.setBoard(next);
							// A stale result must never outlive the map it described.
							setDiagnosis(null);
						}}
					/>

					<p class="mt-2 text-[11px] text-muted-foreground">
						Parts stay on the canvas — a part you do not connect simply counts as unused in the
						diagnosis. To remove a connection, click it once to select it, then press Delete.
					</p>

					{/* ---- attempts ---- */}
					<Show when={used() > 0}>
						<section class="mt-4 border border-border bg-card">
							<h2 class="border-b border-border p-3 text-xs font-semibold">Attempts</h2>
							<ul class="divide-y divide-border">
								<For each={store.attempts()}>
									{(attempt) => (
										<li class="flex flex-wrap items-center gap-3 px-3 py-2 font-mono text-[11px]">
											<span class="text-muted-foreground">#{attempt.iteration}</span>
											<span class="tabular-nums">{Math.round(attempt.score * 100)}%</span>
											<span class="text-edge-correct">{attempt.correct} matched</span>
											<span class="text-edge-missing">{attempt.missing} missing</span>
											<span class="text-edge-excessive">{attempt.excessive} excessive</span>
											<Show when={attempt.referenceViewed}>
												<span class="border border-warning/50 bg-warning/10 px-1.5 text-[10px]">
													reference viewed
												</span>
											</Show>
											<span class="ml-auto text-muted-foreground">
												{new Date(attempt.at).toLocaleTimeString()}
											</span>
										</li>
									)}
								</For>
							</ul>
							<Show when={delta() && used() > 1}>
								<p class="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
									Iteration 1 → {used()}:{" "}
									<strong class="text-foreground">
										{Math.round(delta()!.first * 100)}% → {Math.round(delta()!.latest * 100)}% (
										{delta()!.delta >= 0 ? "+" : ""}
										{Math.round(delta()!.delta * 100)} points)
									</strong>
								</p>
							</Show>
						</section>
					</Show>

					{/* ---- diagnosis ---- */}
					<Show when={diagnosis()}>
						{(d) => (
							<section class="mt-6 border border-border bg-card">
								<div class="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4">
									<div>
										<h2 class="text-sm font-semibold">Diagnosis</h2>
										<p class="text-xs text-muted-foreground">
											{Math.round(d().score * 100)}% similarity to the reference map
										</p>
									</div>
									<span class="border border-warning/40 bg-warning/10 px-2 py-1 text-[10px]">
										{d().disclaimer}
									</span>
								</div>

								<div class="space-y-4 p-4">
									<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
										<For
											each={[
												{
													label: "Score",
													value: `${Math.round(d().score * 100)}%`,
													cls: "text-foreground",
												},
												{ label: "Matched", value: String(d().correct), cls: "text-edge-correct" },
												{ label: "Missing", value: String(d().missing), cls: "text-edge-missing" },
												{
													label: "Excessive",
													value: String(d().excessive),
													cls: "text-edge-excessive",
												},
											]}
										>
											{(stat) => (
												<div class="border border-border p-2">
													<div class={`font-mono text-xl tabular-nums ${stat.cls}`}>{stat.value}</div>
													<div class="text-[10px] uppercase tracking-wider text-muted-foreground">
														{stat.label}
													</div>
												</div>
											)}
										</For>
									</div>

									<div>
										<div class="mb-1 text-[11px] uppercase tracking-wider text-muted-foreground">
											Propositions ({d().items.length})
										</div>
										<ul class="max-h-72 space-y-1 overflow-auto pr-1">
											<For each={d().items}>
												{(item) => (
													<li class="flex items-start gap-2 border border-border/60 px-2 py-1 font-mono text-[11px]">
														<span
															class={`mt-0.5 shrink-0 px-1 text-[10px] ${verdictClass[item.verdict]}`}
														>
															{item.verdict}
														</span>
														<span>{item.proposition.text}</span>
													</li>
												)}
											</For>
										</ul>
									</div>

									<div class="flex flex-wrap items-center gap-2">
										<Show when={!maxed()}>
											<button
												type="button"
												onClick={() => void check()}
												class="h-8 border border-border px-3 text-xs hover:bg-accent"
											>
												Re-check
											</button>
										</Show>
										<ReportWrongMap
											context={{
												model: ex().model,
												promptVersion: ex().promptVersion,
												iteration: used(),
												score: d().score,
												totalGoalPropositions: d().totalGoalPropositions,
											}}
										/>
										<Show when={passed()}>
											<button
												type="button"
												onClick={() => store.setStep(3)}
												class="ml-auto h-8 bg-primary px-3 text-xs font-medium text-primary-foreground"
											>
												≥80% — continue to post-test →
											</button>
										</Show>
									</div>

									<div class="flex flex-wrap items-center gap-2 border-t border-border pt-3">
										<p class="text-[11px] text-muted-foreground">
											Reading the result: <strong class="text-foreground">missing</strong> = a relation
											in the material you did not draw.{" "}
											<strong class="text-foreground">excessive</strong> = a relation you drew that
											the material never states — the most useful misconception signal. Excessive
											relations do not lower the score.
										</p>
										<button
											type="button"
											onClick={() => store.setStep(3)}
											class="ml-auto h-8 border border-border px-3 text-xs hover:bg-accent"
										>
											Post-test →
										</button>
									</div>
								</div>
							</section>
						)}
					</Show>
				</div>
			)}
		</Show>
	);
}
