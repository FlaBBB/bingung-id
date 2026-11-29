import ArrowRight from "lucide-solid/icons/arrow-right";
import { For, Show, createMemo, createSignal, onMount } from "solid-js";
import PrototypeLink from "~/components/layout/PrototypeLink";
import { Badge } from "~/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Progress } from "~/components/ui/progress";
import { Separator, Skeleton } from "~/components/ui/separator";
import { authClient } from "~/lib/auth-client";
import { fetchProgress, postRun, type CellTotals, type ProgressRun, type ProgressSummary } from "~/lib/progress";
import { isForeignRun, readRunOwner, readRunSnapshot, writeRunOwner } from "@/lib/snapshot";

/**
 * Dashboard overview. Every figure below is summed by the API from `lesson_run` rows for
 * this account — nothing is a placeholder and nothing is recomputed from a local blob.
 * The one thing this page writes is the finished prototype run, posted once per mount;
 * the server dedupes it by `clientRunId`, so reloading cannot double count.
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

export default function Dashboard() {
	const session = authClient.useSession();
	const [summary, setSummary] = createSignal<ProgressSummary | null>(null);
	const [loadError, setLoadError] = createSignal<string | null>(null);
	const [recordError, setRecordError] = createSignal<string | null>(null);

	const user = () => session().data?.user;
	const firstName = () => (user()?.name ?? "").split(/\s+/)[0] || "there";
	const isLecturer = () => user()?.role === "lecturer";

	onMount(() => {
		void load();
	});

	async function load() {
		const snapshot = readRunSnapshot();
		const userId = user()?.id;
		if (snapshot && userId && !isForeignRun(readRunOwner(), snapshot.clientRunId, userId)) {
			try {
				await postRun(snapshot);
				writeRunOwner(snapshot.clientRunId, userId);
			} catch {
				setRecordError("Your last session could not be saved to this account. It is still on this device.");
			}
		}
		try {
			setSummary(await fetchProgress());
		} catch {
			setLoadError("Could not load your progress. Check that the API is running, then reload.");
		}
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
							<Card class="border-dashed">
								<CardHeader>
									<CardTitle>No sessions recorded yet</CardTitle>
									<CardDescription>
										Finish a session in the prototype — source, pre-test, map, post-test — and its numbers land
										here. Nothing is estimated: the dashboard only shows runs that were actually completed.
									</CardDescription>
								</CardHeader>
								<CardContent>
									<PrototypeLink class="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-white transition-colors hover:bg-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
										Start a session
										<ArrowRight class="size-4" />
									</PrototypeLink>
								</CardContent>
							</Card>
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
