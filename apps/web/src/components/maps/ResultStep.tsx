import { A } from "@solidjs/router";
import ArrowRight from "lucide-solid/icons/arrow-right";
import { For, Show } from "solid-js";
import { compareMisconceptions, mapDelta } from "@/lib/result";
import { percent } from "~/lib/maps";
import { Button } from "~/components/ui/button";
import { FOCUS_RING } from "~/components/landing/SectionIntro";
import { cn } from "~/lib/cn";
import type { Flow } from "~/lib/flow";

/**
 * Step 05 — where the understanding landed.
 *
 * Three numbers, in the order they are earned: the pre-test (before), the map similarity
 * (during), the post-test (after). Nothing here is invented — every figure comes from a score
 * the server computed, and the panels say which of them is AI-drafted.
 *
 * The "what to learn next" section is optional by design: it is derived from the learner's own
 * wrong answers and the relations they did not build, so it is a list of specific gaps rather
 * than a recommendation engine. It stays collapsed until asked for, because the score is the
 * answer to "where am I" and the list is the answer to "what now" — different questions.
 */

export default function ResultStep(props: { flow: Flow; readOnly?: boolean }) {
	const pre = () => props.flow.preTest();
	const post = () => props.flow.postTest();
	const attempts = () => props.flow.attempts();
	const diagnosis = () => props.flow.diagnosis();

	const prePercent = () => (pre() ? percent(pre()!.correct, pre()!.total) : 0);
	const postPercent = () => (post() ? percent(post()!.correct, post()!.total) : 0);
	const gain = () => postPercent() - prePercent();

	const outcomes = () => {
		const before = pre();
		const after = post();
		if (!before || !after) return [];
		return compareMisconceptions(before, after);
	};

	/**
	 * Still-open misconceptions come from the *post* form, not from comparing the two: a learner
	 * can be confident and wrong on the second test about something the first test never asked
	 * the same way, and that is exactly the case worth naming.
	 */
	const openMisconceptions = () => (post()?.items ?? []).filter((item) => item.cell === "misconception");
	const resolved = () => outcomes().filter((outcome) => outcome.resolved);

	const missingRelations = () =>
		(diagnosis()?.items ?? []).filter((item) => item.verdict === "missing");

	const delta = () => mapDelta(attempts().filter((attempt) => !attempt.referenceViewed));
	const copied = () => attempts().some((attempt) => attempt.referenceViewed);

	const summary = () => {
		if (!post()) return "";
		if (openMisconceptions().length > 0) {
			return postPercent() >= 80
				? "Most of it landed — but at least one idea still reads wrong even though you were sure of it."
				: "Some ideas landed. The confident-and-wrong answers below are the ones worth repairing first.";
		}
		if (postPercent() >= 80) return "Strong. The post-test says the ideas landed.";
		if (postPercent() >= 50) return "Halfway there — some ideas landed, some are still loose.";
		return "Early. The map and the questions point at where to start.";
	};

	return (
		<div class="flex flex-col gap-5">
			<section class="overflow-hidden rounded-xl border border-line bg-surface">
				<div class="border-b border-line bg-bg px-5 py-5 md:px-6">
					<p class="text-xs font-semibold uppercase tracking-widest text-brand">Result</p>
					<div class="mt-2 flex flex-wrap items-end gap-x-6 gap-y-2">
						<div>
							<p class="font-display text-5xl font-bold leading-none tabular-nums text-ink">
								{postPercent()}
								<span class="text-2xl text-muted">%</span>
							</p>
							<p class="mt-1 text-sm text-muted">
								post-test — {post()?.correct ?? 0} of {post()?.total ?? 0} correct
							</p>
						</div>
						<div class="flex items-center gap-2 text-sm">
							<span class="rounded-full bg-line/60 px-2.5 py-1 tabular-nums text-muted">
								before {prePercent()}%
							</span>
							<ArrowRight class="size-4 text-muted" />
							<span
								class={cn(
									"rounded-full px-2.5 py-1 font-medium tabular-nums",
									gain() > 0
										? "bg-mastery-soft text-mastery"
										: gain() < 0
											? "bg-miscon-soft text-miscon"
											: "bg-line/60 text-muted",
								)}
							>
								{gain() > 0 ? `+${gain()}` : gain()} points
							</span>
						</div>
					</div>
					<p class="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{summary()}</p>
				</div>

				<div class="grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0">
					<Figure
						label="Pre-test"
						value={`${prePercent()}%`}
						detail={`${pre()?.correct ?? 0} of ${pre()?.total ?? 0} correct`}
					/>
					<Figure
						label="Map similarity"
						value={
							attempts().length > 0 ? `${Math.round((attempts().at(-1)?.score ?? 0) * 100)}%` : "—"
						}
						detail={
							attempts().length === 0
								? "no map submitted"
								: `${diagnosis()?.correct ?? 0} of ${diagnosis()?.totalGoalPropositions ?? 0} relations · ${attempts().length} attempt${attempts().length === 1 ? "" : "s"}`
						}
					/>
					<Figure
						label="Post-test"
						value={`${postPercent()}%`}
						detail={`${post()?.correct ?? 0} of ${post()?.total ?? 0} correct`}
					/>
				</div>
			</section>

			<section class="rounded-xl border border-line bg-surface p-5">
				<h3 class="font-display text-base font-semibold text-ink">How the answers broke down</h3>
				<p class="mt-1 text-sm text-muted">
					Each post-test answer lands in one cell. Only "confident and wrong" is a misconception
					worth repairing; "unsure and wrong" is simply a topic not learned yet.
				</p>
				<div class="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
					<Cell
						label="Mastery"
						value={post()?.mastery ?? 0}
						detail="confident and right"
						tone="mastery"
					/>
					<Cell label="Lucky guess" value={post()?.lucky ?? 0} detail="unsure and right" tone="lucky" />
					<Cell
						label="Misconception"
						value={post()?.misconception ?? 0}
						detail="confident and wrong"
						tone="miscon"
					/>
					<Cell label="Not yet" value={post()?.unknown ?? 0} detail="unsure and wrong" tone="notyet" />
				</div>

				<Show when={copied()}>
					<p class="mt-4 rounded-lg bg-lucky-soft px-3 py-2 text-xs leading-relaxed text-lucky">
						The reference map was open before one of your attempts, so that attempt's score is not
						evidence of what you knew — it is recorded as checked, and left out of the improvement
						figure.
					</p>
				</Show>
				<Show when={delta()}>
					{(change) => (
						<p class="mt-3 text-xs text-muted">
							First to latest attempt: {Math.round(change().first * 100)}% →{" "}
							{Math.round(change().latest * 100)}% across {change().attempts} attempt
							{change().attempts === 1 ? "" : "s"}.
						</p>
					)}
				</Show>
			</section>

			<section class="rounded-xl border border-line bg-surface">
				<div class="border-b border-line px-5 py-4">
					<h3 class="font-display text-base font-semibold text-ink">What to work on next</h3>
					<p class="mt-1 text-sm text-muted">
						Optional. These are the gaps your own answers and map pointed at — the parts you were
						sure about and got wrong, and the relations the reference has that yours did not.
					</p>
				</div>

				<div class="flex flex-col divide-y divide-line">
					<For each={openMisconceptions()}>
						{(item) => (
							<article class="px-5 py-4">
								<div class="flex flex-wrap items-center gap-2">
									<span class="rounded-full bg-miscon-soft px-2 py-0.5 text-[11px] font-medium text-miscon">
										Misconception
									</span>
									<span class="text-xs text-muted">{item.topic}</span>
								</div>
								<p class="mt-1.5 text-sm font-medium leading-relaxed text-ink">
									You were sure that: “{item.chosen.misconception ?? item.chosen.text}”
								</p>
								<Show when={item.chosen.explanation ?? item.feedback}>
									{(explanation) => (
										<p class="mt-1 text-sm leading-relaxed text-muted">What is true: {explanation()}</p>
									)}
								</Show>
							</article>
						)}
					</For>

					<Show when={missingRelations().length > 0}>
						<article class="px-5 py-4">
							<div class="flex flex-wrap items-center gap-2">
								<span class="rounded-full bg-notyet-soft px-2 py-0.5 text-[11px] font-medium text-notyet">
									Not connected
								</span>
								<span class="text-xs text-muted">
									{missingRelations().length} reference relation
									{missingRelations().length === 1 ? "" : "s"} missing from your map
								</span>
							</div>
							<ul class="mt-2 flex flex-col gap-1.5">
								<For each={missingRelations().slice(0, 8)}>
									{(item) => (
										<li class="rounded-lg bg-bg px-3 py-2 font-mono text-xs leading-relaxed text-ink">
											{item.proposition.text}
										</li>
									)}
								</For>
							</ul>
						</article>
					</Show>

					<Show
						when={
							(post()?.unknown ?? 0) > 0 &&
							openMisconceptions().length === 0 &&
							missingRelations().length === 0
						}
					>
						<article class="px-5 py-4">
							<p class="text-sm text-muted">
								{post()?.unknown} answer{post()?.unknown === 1 ? "" : "s"} were unsure and wrong —
								a first pass over those topics is the next step, not a repair.
							</p>
						</article>
					</Show>

					<Show when={resolved().length > 0}>
						<article class="px-5 py-4">
							<p class="text-sm font-medium text-mastery">
								{resolved().length} misconception{resolved().length === 1 ? "" : "s"} cleared
								between the two tests — those are the ideas that moved.
							</p>
							<ul class="mt-1.5 flex flex-col gap-1 text-sm text-muted">
								<For each={resolved()}>
									{(outcome) => (
										<li>
											{outcome.topic}: {outcome.misconception}
										</li>
									)}
								</For>
							</ul>
						</article>
					</Show>

					<Show
						when={
							openMisconceptions().length === 0 &&
							missingRelations().length === 0 &&
							(post()?.unknown ?? 0) === 0 &&
							(post()?.total ?? 0) > 0
						}
					>
						<article class="px-5 py-4">
							<p class="text-sm text-mastery">
								Nothing outstanding on this material — every answer was confident and correct and
								the map matched the reference.
							</p>
						</article>
					</Show>
				</div>

				<div class="border-t border-line px-5 py-3">
					<p class="text-xs leading-relaxed text-muted">
						The map and questions were drafted by AI and have not been verified by a lecturer, so
						treat this list as a starting point, not a syllabus.
					</p>
				</div>
			</section>

			<div class="flex flex-wrap items-center gap-2">
				<A
					href="/maps"
					class={cn(
						"inline-flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-sm font-medium text-white transition-colors hover:bg-brand",
						FOCUS_RING,
					)}
				>
					Back to my concept maps
				</A>
				{/* A saved map is a record: offering "start a new map" here would discard it in place. */}
				<Show when={!props.readOnly}>
					<Button
						variant="outline"
						class="rounded-full"
						onClick={() => {
							props.flow.reset();
							props.flow.setStep(0);
						}}
					>
						Start a new map
					</Button>
				</Show>
			</div>
		</div>
	);
}

function Figure(props: { label: string; value: string; detail: string }) {
	return (
		<div class="px-5 py-4 md:px-6">
			<p class="text-[11px] font-semibold uppercase tracking-widest text-muted">{props.label}</p>
			<p class="mt-1 font-display text-2xl font-bold tabular-nums text-ink">{props.value}</p>
			<p class="mt-0.5 text-xs text-muted">{props.detail}</p>
		</div>
	);
}

function Cell(props: {
	label: string;
	value: number;
	detail: string;
	tone: "mastery" | "lucky" | "miscon" | "notyet";
}) {
	const tone = () =>
		props.tone === "mastery"
			? "border-mastery/25 bg-mastery-soft text-mastery"
			: props.tone === "lucky"
				? "border-lucky/25 bg-lucky-soft text-lucky"
				: props.tone === "miscon"
					? "border-miscon/25 bg-miscon-soft text-miscon"
					: "border-notyet/25 bg-notyet-soft text-notyet";
	return (
		<div class={cn("rounded-lg border px-3.5 py-3", tone())}>
			<div class="flex items-baseline justify-between gap-2">
				<span class="text-xs font-medium">{props.label}</span>
				<span class="font-mono text-lg font-semibold tabular-nums">{props.value}</span>
			</div>
			<p class="mt-0.5 text-[11px] opacity-80">{props.detail}</p>
		</div>
	);
}
