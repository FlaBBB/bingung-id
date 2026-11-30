import ArrowRight from "lucide-solid/icons/arrow-right";
import Check from "lucide-solid/icons/check";
import Flame from "lucide-solid/icons/flame";
import Lock from "lucide-solid/icons/lock";
import Medal from "lucide-solid/icons/medal";
import Target from "lucide-solid/icons/target";
import { For, Show, createMemo, createSignal, onMount } from "solid-js";
import PrototypeLink from "~/components/layout/PrototypeLink";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Progress } from "~/components/ui/progress";
import { Separator, Skeleton } from "~/components/ui/separator";
import { authClient } from "~/lib/auth-client";
import { cn } from "~/lib/cn";
import {
	fetchProgress,
	postRun,
	type CellTotals,
	type Momentum,
	type ProgressRun,
	type ProgressSummary,
} from "~/lib/progress";
import { runClaimState, readRunOwner, writeRunClaim, writeRunDeclined } from "~/lib/run-claim";
import { readRunSnapshot, type RunSnapshot } from "@/lib/snapshot";

/**
 * Dashboard overview. Every figure below is summed by the API from `lesson_run` rows for
 * this account — nothing is a placeholder and nothing is recomputed from a local blob.
 *
 * The one write this page makes is a finished prototype run, and only after the person
 * confirms it: a run found in this browser that no account has decided about is offered in
 * a card ("Add to my account" / "Not mine"), and the answer is remembered per
 * `clientRunId` in `~/lib/run-claim`. The server still dedupes by `(user, clientRunId)`,
 * so a double click cannot store two rows.
 */

const CELLS = [
	{ key: "mastery", label: "Right, sure", bar: "bg-mastery", text: "text-mastery" },
	{ key: "lucky", label: "Right, guessed", bar: "bg-lucky", text: "text-lucky" },
	{ key: "misconception", label: "Wrong, sure", bar: "bg-miscon", text: "text-miscon" },
	{ key: "unknown", label: "Wrong, guessed", bar: "bg-notyet", text: "text-notyet" },
] as const satisfies readonly { key: keyof CellTotals; label: string; bar: string; text: string }[];

const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

function formatWhen(iso: string | null): string {
	if (!iso) return "not recorded";
	const date = new Date(iso);
	return Number.isNaN(date.getTime()) ? "not recorded" : when.format(date);
}

function percent(part: number, total: number): number {
	return total > 0 ? Math.round((part / total) * 100) : 0;
}

/** `plural(1, "answer")` → `"1 answer"`; `plural(2, "answer")` → `"2 answers"`. */
function plural(count: number, noun: string): string {
	return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function runCells(run: ProgressRun): CellTotals {
	return {
		mastery: run.mastery,
		lucky: run.lucky,
		misconception: run.misconception,
		unknown: run.unknown,
	};
}

/**
 * The gamified strip: streak, weekly goal, five badges. Every number is a count over the
 * `lesson_run` rows the API returned, so it renders before the first run too — zeros are
 * facts, and a new account should see what there is to earn. No points or XP anywhere.
 */
function MomentumCard(props: { momentum: Momentum; class?: string }) {
	return (
		<Card class={cn("min-w-0", props.class)}>
			<CardHeader>
				<CardTitle>Your momentum</CardTitle>
				<CardDescription>
					Streak, weekly goal and badges are counted from the sessions stored on this account. Each one is a check
					on data you already have — there is no score to farm.
				</CardDescription>
			</CardHeader>
			<CardContent class="grid gap-5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]">
				<div class="flex items-start gap-3">
					<span class="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink">
						<Flame class="size-5" aria-hidden="true" />
					</span>
					<div>
						<p class="text-xs font-semibold uppercase tracking-widest text-muted">Streak</p>
						<p class="mt-0.5 font-display text-2xl font-bold text-ink">
							<Show when={props.momentum.streak.current > 0} fallback="None yet">
								{plural(props.momentum.streak.current, "day")}
							</Show>
						</p>
						<p class="mt-1 text-xs leading-relaxed text-muted">
							<Show when={props.momentum.streak.current > 0} fallback="Finish a session today to start one.">
								{props.momentum.streak.today
									? "Today is counted. Come back tomorrow to extend it."
									: "A session today keeps it alive."}
							</Show>
							<Show when={props.momentum.streak.longest > props.momentum.streak.current}>
								{" "}
								Longest: {plural(props.momentum.streak.longest, "day")}.
							</Show>
						</p>
					</div>
				</div>

				<div class="flex items-start gap-3">
					<span class="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink">
						<Target class="size-5" aria-hidden="true" />
					</span>
					<div class="min-w-0 flex-1">
						<p class="text-xs font-semibold uppercase tracking-widest text-muted">This week</p>
						<p class="mt-0.5 font-display text-2xl font-bold text-ink">
							{props.momentum.week.sessions}
							<span class="text-base font-semibold text-muted">/{props.momentum.week.goal}</span>
						</p>
						<Progress
							class="mt-2 h-2"
							label={`${props.momentum.week.sessions} of ${props.momentum.week.goal} sessions finished in the last seven days`}
							segments={[
								{ value: props.momentum.week.sessions, class: "bg-brand", label: "Finished" },
								{
									value: Math.max(props.momentum.week.goal - props.momentum.week.sessions, 0),
									class: "bg-transparent",
									label: "To go",
								},
							]}
						/>
						<p class="mt-1.5 text-xs text-muted">sessions in the last seven days</p>
					</div>
				</div>

				<div class="sm:col-span-2 lg:col-span-1">
					<p class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-muted">
						<Medal class="size-3.5" aria-hidden="true" />
						Badges
					</p>
					<ul class="mt-2 flex flex-wrap gap-2">
						<For each={props.momentum.badges}>
							{(badge) => (
								<li>
									<Badge
										variant={badge.earned ? "mastery" : "default"}
										class={badge.earned ? undefined : "text-muted/70"}
										title={`${badge.hint}${badge.target > 1 ? ` (${badge.current}/${badge.target})` : ""}`}
									>
										<Show when={badge.earned} fallback={<Lock class="size-3" aria-hidden="true" />}>
											<Check class="size-3" aria-hidden="true" />
										</Show>
										{badge.label}
									</Badge>
								</li>
							)}
						</For>
					</ul>
					<p class="mt-2 text-xs leading-relaxed text-muted">
						{props.momentum.badges.filter((badge) => badge.earned).length} of {props.momentum.badges.length} earned.
						Hover a badge to see what unlocks it.
					</p>
				</div>
			</CardContent>
		</Card>
	);
}

export default function Dashboard() {
	const session = authClient.useSession();
	const [summary, setSummary] = createSignal<ProgressSummary | null>(null);
	const [loadError, setLoadError] = createSignal<string | null>(null);
	const [recordError, setRecordError] = createSignal<string | null>(null);
	/** A finished run in this browser that no account has decided about yet. */
	const [pending, setPending] = createSignal<RunSnapshot | null>(null);
	const [claiming, setClaiming] = createSignal(false);

	const user = () => session().data?.user;
	const firstName = () => (user()?.name ?? "").split(/\s+/)[0] || "there";
	const isLecturer = () => user()?.role === "lecturer";

	onMount(() => {
		void load();
	});

	async function load() {
		const snapshot = readRunSnapshot();
		const userId = user()?.id;
		// Never post on mount. The run is in this browser, not in the account, so the person
		// has to say it is theirs — that is the whole difference between this and the old
		// silent claim, which handed one learner's finished session to the next sign-in.
		if (snapshot && userId && runClaimState(readRunOwner(), snapshot.clientRunId, userId) === "unclaimed") {
			setPending(snapshot);
		}
		try {
			setSummary(await fetchProgress());
		} catch {
			setLoadError("Could not load your progress. Check that the API is running, then reload.");
		}
	}

	async function addRun() {
		const snapshot = pending();
		const userId = user()?.id;
		if (!snapshot || !userId || claiming()) return;
		setClaiming(true);
		setRecordError(null);
		try {
			await postRun(snapshot);
			writeRunClaim(snapshot.clientRunId, userId);
			setPending(null);
			setSummary(await fetchProgress());
		} catch {
			setRecordError("Your last session could not be saved to this account. It is still on this device.");
		} finally {
			setClaiming(false);
		}
	}

	function declineRun() {
		const snapshot = pending();
		if (!snapshot) return;
		writeRunDeclined(snapshot.clientRunId);
		setPending(null);
	}

	const runs = createMemo(() => summary()?.runs ?? []);
	const answered = createMemo(() => {
		const totals = summary()?.totals;
		return totals ? totals.mastery + totals.lucky + totals.misconception + totals.unknown : 0;
	});

	/** Pre and post correct answers summed over every stored run. */
	const answers = createMemo(() => {
		let pre = 0;
		let preTotal = 0;
		let post = 0;
		let postTotal = 0;
		for (const run of runs()) {
			pre += run.preCorrect;
			preTotal += run.preTotal;
			post += run.postCorrect;
			postTotal += run.postTotal;
		}
		return {
			pre,
			preTotal,
			post,
			postTotal,
			deltaPoints: percent(post, postTotal) - percent(pre, preTotal),
		};
	});

	const nextStep = createMemo(() => {
		const weak = summary()?.weakTopics[0];
		if (weak) {
			const wrong = weak.misconception + weak.unknown;
			return {
				title: "Revisit a finished session",
				body: `${plural(wrong, "wrong answer")} on ${weak.topic} across ${plural(weak.runs, "session")}; ${weak.misconception} ${weak.misconception === 1 ? "was" : "were"} answered with confidence.`,
			};
		}
		return {
			title: "Run a session on a new topic",
			body: "Every stored post-test answer was right, so no topic stands out for review. A new transcript is the fastest way to find where understanding breaks.",
		};
	});

	return (
		<div class="flex flex-col gap-6">
			<header class="flex flex-col gap-1">
				<h1 class="font-display text-2xl font-bold tracking-tight text-ink md:text-3xl">Hi, {firstName()}.</h1>
				<p class="text-sm text-muted">
					{isLecturer()
						? "Your own sessions, recorded on this account."
						: "Your learning progress, recorded from the sessions you finished."}
				</p>
			</header>

			<Show when={pending()}>
				{(snapshot) => (
					<Card class="border-brand/30 bg-brand-soft" data-testid="claim-run">
						<CardHeader>
							<CardTitle>Add this session to {firstName()}'s account?</CardTitle>
							<CardDescription>
								This browser has a finished session that is not stored on any account yet:{" "}
								<span class="font-medium text-ink">{snapshot().topic}</span> — pre-test{" "}
								{snapshot().pre.correct}/{snapshot().pre.total}, post-test {snapshot().post.correct}/
								{snapshot().post.total}, {plural(snapshot().mapAttempts, "map attempt")}. Adding it copies
								those numbers to this account; nothing is recalculated.
							</CardDescription>
						</CardHeader>
						<CardContent class="flex flex-wrap items-center gap-2">
							<Button variant="brand" disabled={claiming()} onClick={() => void addRun()}>
								{claiming() ? "Adding…" : "Add to my account"}
							</Button>
							<Button variant="outline" disabled={claiming()} onClick={declineRun}>
								Not mine
							</Button>
							<p class="w-full text-xs leading-relaxed text-muted">
								"Not mine" leaves the session on this device and records no run on your account. It is asked
								once per finished session, so a shared computer never hands your numbers to the next person.
							</p>
						</CardContent>
					</Card>
				)}
			</Show>

			<Show when={recordError()}>
				{(message) => (
					<p role="alert" class="rounded-lg border border-lucky/30 bg-lucky-soft px-4 py-3 text-sm text-lucky">
						{message()}
					</p>
				)}
			</Show>
			<Show when={loadError()}>
				{(message) => (
					<p role="alert" class="rounded-lg border border-miscon/30 bg-miscon-soft px-4 py-3 text-sm text-miscon">
						{message()}
					</p>
				)}
			</Show>

			<Show
				when={summary()}
				fallback={
					<div class="grid gap-4 lg:grid-cols-3" aria-hidden="true">
						<Skeleton class="h-44 lg:col-span-2" />
						<Skeleton class="h-44" />
						<Skeleton class="h-40 lg:col-span-2" />
						<Skeleton class="h-40" />
					</div>
				}
			>
				{(data) => (
					<Show
						when={data().runs.length > 0}
						fallback={
							<div class="flex flex-col gap-4">
								<Card class="border-dashed">
									<CardHeader>
										<CardTitle>No sessions recorded yet</CardTitle>
										<CardDescription>
											Finish a session in the prototype — source, pre-test, map, post-test — and its numbers
											land here. Nothing is estimated: the dashboard only shows runs that were actually
											completed.
										</CardDescription>
									</CardHeader>
									<CardContent>
										<PrototypeLink class="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-white transition-colors hover:bg-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
											Start a session
											<ArrowRight class="size-4" />
										</PrototypeLink>
									</CardContent>
								</Card>
								{/* Zeros are facts too: the first run is what turns these on. */}
								<MomentumCard momentum={data().momentum} />
							</div>
						}
					>
						<Card class="border-brand/20 bg-brand-soft">
							<CardContent class="flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
								<div>
									<p class="text-xs font-semibold uppercase tracking-widest text-brand-ink">Next step</p>
									<p class="mt-1 font-display text-lg font-semibold text-ink">{nextStep().title}</p>
									<p class="mt-1 text-sm text-ink/70">{nextStep().body}</p>
								</div>
								<PrototypeLink class="inline-flex h-10 shrink-0 items-center gap-2 self-start rounded-full bg-ink px-5 text-sm font-medium text-white transition-colors hover:bg-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand md:self-auto">
									New session
									<ArrowRight class="size-4" />
								</PrototypeLink>
							</CardContent>
						</Card>

						<div class="grid gap-4 lg:grid-cols-3">
							<MomentumCard momentum={data().momentum} class="lg:col-span-3" />

							<Card class="min-w-0 lg:col-span-2">
								<CardHeader>
									<CardTitle>Answers after learning</CardTitle>
									<CardDescription>
										Every post-test answer from {plural(runs().length, "session")},
										split by whether it was right and whether it was confident.
									</CardDescription>
								</CardHeader>
								<CardContent class="flex flex-col gap-4">
									<Progress
										class="h-3"
										label={`${answered()} post-test answers: ${CELLS.map((cell) => `${data().totals[cell.key]} ${cell.label.toLowerCase()}`).join(", ")}`}
										segments={CELLS.map((cell) => ({
											value: data().totals[cell.key],
											class: cell.bar,
											label: cell.label,
										}))}
									/>
									<ul class="grid gap-2 sm:grid-cols-2">
										<For each={CELLS}>
											{(cell) => (
												<li class="flex items-baseline justify-between gap-3 text-sm">
													<span class="flex items-center gap-2">
														<span aria-hidden="true" class={`size-2.5 rounded-full ${cell.bar}`} />
														<span class="text-ink">{cell.label}</span>
													</span>
													<span class="font-mono text-xs text-muted">
														{data().totals[cell.key]} · {percent(data().totals[cell.key], answered())}%
													</span>
												</li>
											)}
										</For>
									</ul>
								</CardContent>
							</Card>

							<Card>
								<CardHeader>
									<CardTitle>Correct answers</CardTitle>
									<CardDescription>Before vs after, summed over all sessions.</CardDescription>
								</CardHeader>
								<CardContent class="flex flex-col gap-3">
									<div class="flex items-baseline gap-2">
										<span class="font-display text-3xl font-bold text-ink">
											{answers().post}/{answers().postTotal}
										</span>
										<span class="text-sm text-muted">after</span>
									</div>
									<p class="text-sm text-muted">
										{answers().pre}/{answers().preTotal} before the map
									</p>
									<Separator />
									<Badge variant={answers().deltaPoints >= 0 ? "mastery" : "miscon"} class="self-start">
										{answers().deltaPoints >= 0 ? "+" : ""}
										{answers().deltaPoints} points
									</Badge>
									<p class="text-xs leading-relaxed text-muted">
										Points are the change in the share of correct answers, not a grade.
									</p>
								</CardContent>
							</Card>

							<Card class="min-w-0 lg:col-span-2">
								<CardHeader>
									<CardTitle>Last lesson</CardTitle>
									<CardDescription>{formatWhen(data().last?.createdAt ?? null)}</CardDescription>
								</CardHeader>
								<Show when={data().last}>
									{(run) => (
										<CardContent class="flex flex-col gap-4">
											<p class="font-display text-lg font-semibold leading-snug text-ink">{run().topic}</p>
											<Progress
												class="h-2"
												label={`${run().postTotal} post-test answers in the last session`}
												segments={CELLS.map((cell) => ({
													value: runCells(run())[cell.key],
													class: cell.bar,
													label: cell.label,
												}))}
											/>
											<dl class="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
												<div>
													<dt class="text-xs uppercase tracking-wide text-muted">Before</dt>
													<dd class="mt-0.5 font-medium text-ink">
														{run().preCorrect}/{run().preTotal}
													</dd>
												</div>
												<div>
													<dt class="text-xs uppercase tracking-wide text-muted">After</dt>
													<dd class="mt-0.5 font-medium text-ink">
														{run().postCorrect}/{run().postTotal}
													</dd>
												</div>
												<div>
													<dt class="text-xs uppercase tracking-wide text-muted">Wrong, sure</dt>
													<dd class="mt-0.5 font-medium text-ink">{run().misconception}</dd>
												</div>
												<div>
													<dt class="text-xs uppercase tracking-wide text-muted">Map attempts</dt>
													<dd class="mt-0.5 font-medium text-ink">
														{run().mapAttempts}
														<Show when={run().mapScore !== null}>
															<span class="font-mono text-xs text-muted">
																{" "}
																· score {run().mapScore?.toFixed(2)}
															</span>
														</Show>
													</dd>
												</div>
											</dl>
										</CardContent>
									)}
								</Show>
							</Card>

							<Card>
								<CardHeader>
									<CardTitle>Sessions to revisit</CardTitle>
									<CardDescription>Grouped by the topic set of the session, not by single topic.</CardDescription>
								</CardHeader>
								<CardContent>
									<Show
										when={data().weakTopics.length > 0}
										fallback={<p class="text-sm text-muted">Every stored post-test answer was right. Run a new topic next.</p>}
									>
										<ul class="flex flex-col gap-3">
											<For each={data().weakTopics.slice(0, 4)}>
												{(topic) => (
													<li class="flex items-start justify-between gap-3 text-sm">
														<span class="text-ink">{topic.topic}</span>
														<span class="shrink-0 font-mono text-xs text-muted">
															{plural(topic.runs, "session")} · {topic.misconception} sure · {topic.unknown} guessed
														</span>
													</li>
												)}
											</For>
										</ul>
									</Show>
								</CardContent>
							</Card>

							<Card class="min-w-0 lg:col-span-3">
								<CardHeader>
									<CardTitle>Recent sessions</CardTitle>
									<CardDescription>Newest first. The list is capped at 100 runs by the API.</CardDescription>
								</CardHeader>
								<CardContent class="overflow-x-auto">
									<table class="w-full min-w-lg text-left text-sm">
										<thead>
											<tr class="border-b border-line text-xs uppercase tracking-wide text-muted">
												<th scope="col" class="pb-2 pr-4 font-medium">Topics</th>
												<th scope="col" class="pb-2 pr-4 font-medium">Before</th>
												<th scope="col" class="pb-2 pr-4 font-medium">After</th>
												<th scope="col" class="pb-2 pr-4 font-medium">Wrong, sure</th>
												<th scope="col" class="pb-2 font-medium">Recorded</th>
											</tr>
										</thead>
										<tbody>
											<For each={runs().slice(0, 8)}>
												{(run) => (
													<tr class="border-b border-line/60 last:border-0">
														<td class="py-2 pr-4 text-ink">{run.topic}</td>
														<td class="py-2 pr-4 font-mono text-xs text-muted">
															{run.preCorrect}/{run.preTotal}
														</td>
														<td class="py-2 pr-4 font-mono text-xs text-muted">
															{run.postCorrect}/{run.postTotal}
														</td>
														<td class="py-2 pr-4 font-mono text-xs text-muted">{run.misconception}</td>
														<td class="py-2 text-xs text-muted">{formatWhen(run.createdAt)}</td>
													</tr>
												)}
											</For>
										</tbody>
									</table>
								</CardContent>
							</Card>
						</div>
					</Show>
				)}
			</Show>

			<Show when={isLecturer()}>
				<Card class="border-dashed">
					<CardHeader>
						<CardTitle>Class tools are not built yet</CardTitle>
						<CardDescription>
							Your account can run sessions, and this page shows your own. Per-class leakage, join codes and cohort
							reports are still 🔴 in <span class="font-mono text-xs">docs/status.md</span>, so nothing here
							pretends to be a class view.
						</CardDescription>
					</CardHeader>
				</Card>
			</Show>
		</div>
	);
}
