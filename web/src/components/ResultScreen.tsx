import { For, Show, createMemo } from "solid-js";
import ReportWrongMap from "@/components/ReportWrongMap";
import { compareMisconceptions, mapDelta, percent } from "@/lib/result";
import { store } from "@/lib/store";
import type { AnswerCell } from "@/lib/types";

/**
 * Screen 05 — Result.
 *
 * Every number here is derived from the stored answers and map attempts of this
 * session. Normalized gain is deliberately absent: L1 has no control for
 * exposure, so a "gain" number would be a claim the design cannot support.
 */

const cellLabel: Record<AnswerCell, string> = {
	mastery: "sure & right",
	lucky: "unsure & right",
	misconception: "sure & wrong",
	unknown: "unsure & wrong",
};

const cellClass: Record<AnswerCell, string> = {
	mastery: "border-edge-correct/40 bg-edge-correct/10 text-edge-correct",
	lucky: "border-warning/40 bg-warning/10 text-foreground",
	misconception: "border-edge-missing/40 bg-edge-missing/10 text-edge-missing",
	unknown: "border-border bg-muted/40 text-muted-foreground",
};

export default function ResultScreen() {
	const pair = createMemo(() => {
		const pre = store.preTest();
		const post = store.postTest();
		return pre && post ? { pre, post } : null;
	});
	const outcomes = createMemo(() => {
		const current = pair();
		return current ? compareMisconceptions(current.pre, current.post) : [];
	});
	const map = createMemo(() => mapDelta(store.attempts()));
	const resolved = createMemo(() => outcomes().filter((outcome) => outcome.resolved).length);

	return (
		<div class="mx-auto max-w-3xl px-4 py-8">
			<Show
				when={pair()}
				fallback={
					<div class="border border-border bg-card p-4">
						<p class="text-sm text-muted-foreground">
							The result needs both tests. Take the pre-test, rebuild the map, then take the post-test.
						</p>
						<button
							type="button"
							onClick={() => store.setStep(store.preTest() ? 2 : 1)}
							class="mt-3 h-9 border border-border px-3 text-sm hover:bg-accent"
						>
							{store.preTest() ? "Go to the board →" : "Go to the pre-test →"}
						</button>
					</div>
				}
			>
				{(current) => (
					<div class="space-y-4">
						<header>
							<h1 class="text-2xl font-semibold tracking-tight">Your result</h1>
							<p class="mt-1 text-sm text-muted-foreground">
								{current().post.total} topics, before and after. Everything below comes from this
								session's stored answers — nothing is estimated.
							</p>
						</header>

						<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
							<For
								each={[
									{
										label: "Pre-test",
										value: `${percent(current().pre)}%`,
										detail: `${current().pre.correct}/${current().pre.total} correct`,
									},
									{
										label: "Post-test",
										value: `${percent(current().post)}%`,
										detail: `${current().post.correct}/${current().post.total} correct`,
									},
									{
										label: "Map attempt",
										value: map() ? `${Math.round(map()!.latest * 100)}%` : "—",
										detail: map()
											? map()!.attempts === 1
												? `${Math.round(map()!.latest * 100)}% · 1 attempt`
												: `${Math.round(map()!.first * 100)}% → ${Math.round(map()!.latest * 100)}% over ${map()!.attempts} attempts`
											: "no map attempt stored",
									},
									{
										label: "Misconceptions",
										value: `${resolved()}/${outcomes().length}`,
										detail: "resolved from pre to post",
									},
								]}
							>
								{(card) => (
									<div class="border border-border bg-card p-3">
										<div class="font-mono text-2xl tabular-nums">{card.value}</div>
										<div class="text-[10px] uppercase tracking-wider text-muted-foreground">
											{card.label}
										</div>
										<div class="mt-1 text-[11px] text-muted-foreground">{card.detail}</div>
									</div>
								)}
							</For>
						</div>

						<Show
							when={outcomes().length > 0}
							fallback={
								<div class="border border-border bg-card p-3 text-xs text-muted-foreground">
									No confident-but-wrong answers in the pre-test — nothing to call a
									misconception. Wrong answers you were unsure about are listed in the table below as
									"not yet known": those are gaps to revisit, not false beliefs.
								</div>
							}
						>
							<section class="border border-border bg-card">
								<h2 class="border-b border-border p-3 text-sm font-semibold">
									Misconceptions, pre → post
								</h2>
								<ul class="divide-y divide-border">
									<For each={outcomes()}>
										{(outcome) => (
											<li class="p-3">
												<div class="flex flex-wrap items-center gap-2">
													<span class="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
														{outcome.topic}
													</span>
													<span
														class="border px-1.5 py-0.5 text-[10px]"
														classList={{
															"border-edge-correct/40 bg-edge-correct/10 text-edge-correct": outcome.resolved,
															"border-edge-missing/40 bg-edge-missing/10 text-edge-missing": !outcome.resolved,
														}}
													>
														{outcome.resolved ? "resolved" : `still open · ${cellLabel[outcome.postCell]}`}
													</span>
												</div>
												<p class="mt-1 text-sm">{outcome.misconception}</p>
												<Show when={outcome.explanation}>
													<p class="mt-1 text-xs text-muted-foreground">{outcome.explanation}</p>
												</Show>
											</li>
										)}
									</For>
								</ul>
							</section>
						</Show>

						<section class="border border-border bg-card">
							<h2 class="border-b border-border p-3 text-sm font-semibold">Per topic</h2>
							<table class="w-full text-left text-xs">
								<thead class="text-[10px] uppercase tracking-wider text-muted-foreground">
									<tr>
										<th class="p-2 font-normal">Topic</th>
										<th class="p-2 font-normal">Pre</th>
										<th class="p-2 font-normal">Post</th>
									</tr>
								</thead>
								<tbody>
									<For each={current().pre.items}>
										{(item) => {
											const later = () => current().post.items.find((candidate) => candidate.itemId === item.itemId);
											return (
												<tr class="border-t border-border/60">
													<td class="p-2">{item.topic}</td>
													<td class="p-2">
														<span class={`border px-1.5 py-0.5 text-[10px] ${cellClass[item.cell]}`}>
															{cellLabel[item.cell]}
														</span>
													</td>
													<td class="p-2">
														<Show when={later()} fallback={<span class="text-muted-foreground">—</span>}>
															{(candidate) => (
																<span class={`border px-1.5 py-0.5 text-[10px] ${cellClass[candidate().cell]}`}>
																	{cellLabel[candidate().cell]}
																</span>
															)}
														</Show>
													</td>
												</tr>
											);
										}}
									</For>
								</tbody>
							</table>
						</section>

						<section class="space-y-2 border border-warning/40 bg-warning/5 p-3 text-[11px]">
							<p>
								<strong>What this is not:</strong> the reference map was generated by AI and not
								verified by a lecturer, so a map score is "similarity to the reference", never
								"correct". Normalized gain is not computed in this individual mode — a gain number
								needs a pre-test before any exposure, which a class session (L2) provides and a
								self-study session does not.
							</p>
							<p>
								<strong>Privacy:</strong> answers stay in this browser and are sent to the local API
								only for scoring. No other student sees them; no account exists yet.
							</p>
							<ReportWrongMap
								context={{
									model: store.extraction()?.model ?? "unknown",
									promptVersion: store.extraction()?.promptVersion ?? "unknown",
									goalPropositions: store.attempts()[0]
										? store.attempts()[0]!.correct + store.attempts()[0]!.missing
										: 0,
									items: current().pre.total,
									attempts: store.attempts().length,
								}}
							/>
						</section>

						<div class="flex flex-wrap gap-2">
							<button
								type="button"
								onClick={() => store.setStep(2)}
								class="h-9 border border-border px-3 text-sm hover:bg-accent"
							>
								← Back to the board
							</button>
							<button
								type="button"
								onClick={() => {
									if (confirm("Clear this session and start over with new material?")) store.reset();
								}}
								class="h-9 border border-destructive/40 px-3 text-sm text-destructive hover:bg-destructive/5"
							>
								Start over
							</button>
						</div>
					</div>
				)}
			</Show>
		</div>
	);
}
