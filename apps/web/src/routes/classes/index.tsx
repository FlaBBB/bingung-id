import GraduationCap from "lucide-solid/icons/graduation-cap";
import KeyRound from "lucide-solid/icons/key-round";
import Lock from "lucide-solid/icons/lock";
import Plus from "lucide-solid/icons/plus";
import Users from "lucide-solid/icons/users";
import { For, Show, createMemo, createSignal, onMount } from "solid-js";
import { FormError } from "~/components/layout/AuthLayout";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { authClient } from "~/lib/auth-client";
import {
	type ClassAggregate,
	type ClassLists,
	type ClassView,
	createClass,
	fetchClass,
	fetchClasses,
	joinClass,
} from "~/lib/class";
import { cellSplit, percent, plural } from "~/lib/dashboard-view";

/**
 * `/classes` — the lecturer slice.
 *
 * Two things are on this page and they are deliberately not mixed: the class (name, join
 * code, who is in it) and an anonymous aggregate of its members' finished sessions. The
 * aggregate is `null` until five students have contributed, and when it is `null` the page
 * says how many are still missing — it never renders a mean over four people, because four
 * numbers and a mean are the same four numbers.
 */

function shortDate(iso: string): string {
	return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(iso));
}

function Aggregate(props: { view: ClassView; aggregate: ClassAggregate }) {
	const cells = createMemo(() => cellSplit(props.aggregate));
	const delta = createMemo(
		() =>
			percent(props.aggregate.postCorrect, props.aggregate.postTotal) -
			percent(props.aggregate.preCorrect, props.aggregate.preTotal),
	);

	return (
		<div class="flex flex-col gap-5" data-testid="class-aggregate">
			<div class="grid gap-3 sm:grid-cols-3">
				<div class="rounded-lg border border-line bg-surface p-3">
					<p class="text-xs font-medium uppercase tracking-wide text-muted">Contributors</p>
					<p class="mt-1 font-mono text-lg text-ink">
						{props.aggregate.students}/{props.view.members}
					</p>
					<p class="text-xs text-muted">members with a session since joining</p>
				</div>
				<div class="rounded-lg border border-line bg-surface p-3">
					<p class="text-xs font-medium uppercase tracking-wide text-muted">Sessions</p>
					<p class="mt-1 font-mono text-lg text-ink">{props.aggregate.runs}</p>
					<p class="text-xs text-muted">counted in this class</p>
				</div>
				<div class="rounded-lg border border-line bg-surface p-3">
					<p class="text-xs font-medium uppercase tracking-wide text-muted">Change after the map</p>
					<p class="mt-1 font-mono text-lg text-ink">
						{delta() > 0 ? "+" : ""}
						{delta()} points
					</p>
					<p class="text-xs text-muted">
						{props.aggregate.preCorrect}/{props.aggregate.preTotal} before →{" "}
						{props.aggregate.postCorrect}/{props.aggregate.postTotal} after. Points are the change in the share
						of correct answers, not a grade.
					</p>
				</div>
			</div>

			<div class="grid gap-4 md:grid-cols-2">
				<div>
					<p class="text-sm font-medium text-ink">Answers after learning</p>
					<ul class="mt-2 flex flex-col gap-1.5">
						<For each={cells()}>
							{(cell) => (
								<li class="flex items-baseline justify-between gap-3 text-sm">
									<span class="text-muted">{cell.label}</span>
									<span class="font-mono text-xs text-ink">
										{cell.count} · {cell.share}%
									</span>
								</li>
							)}
						</For>
					</ul>
				</div>

				<div>
					<p class="text-sm font-medium text-ink">Topics with enough contributors</p>
					<Show
						when={props.aggregate.topics.length > 0}
						fallback={
							<p class="mt-2 text-sm text-muted">
								No topic has {props.view.threshold} contributors yet, so none is shown.
							</p>
						}
					>
						<ul class="mt-2 flex flex-col gap-1.5">
							<For each={props.aggregate.topics}>
								{(topic) => (
									<li class="flex flex-col gap-0.5 text-sm">
										<span class="text-ink">{topic.topic}</span>
										<span class="font-mono text-xs text-muted">
											{plural(topic.students, "student")} · {plural(topic.runs, "session")} ·{" "}
											{topic.misconception} sure · {topic.unknown} guessed
										</span>
									</li>
								)}
							</For>
						</ul>
					</Show>
					<Show when={props.aggregate.hiddenTopics > 0}>
						<p class="mt-2 text-xs text-muted">
							{plural(props.aggregate.hiddenTopics, "other topic")} has fewer than{" "}
							{props.view.threshold} contributors and is not shown.
						</p>
					</Show>
				</div>
			</div>
		</div>
	);
}

function ClassDetail(props: { view: ClassView }) {
	return (
		<Card data-testid="class-detail">
			<CardHeader>
				<CardTitle class="flex flex-wrap items-center gap-2">
					{props.view.name}
					<Badge variant={props.view.role === "owner" ? "brand" : "default"}>
						{props.view.role === "owner" ? "Your class" : "Joined"}
					</Badge>
				</CardTitle>
				<CardDescription>
					{plural(props.view.members, "member")} · created {shortDate(props.view.createdAt)}. Numbers come only
					from finished sessions stored on a member's account, and only from the day that member joined.
				</CardDescription>
			</CardHeader>
			<CardContent class="flex flex-col gap-4">
				<Show when={props.view.joinCode}>
					{(code) => (
						<div class="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface p-3">
							<KeyRound class="size-4 text-muted" />
							<span class="text-sm text-muted">Join code</span>
							<span class="font-mono text-lg tracking-[0.2em] text-ink" data-testid="join-code">
								{code()}
							</span>
							<span class="text-xs text-muted">Share it with your students. It is not a session code.</span>
						</div>
					)}
				</Show>

				<Show
					when={props.view.aggregate}
					fallback={
						<div class="flex items-start gap-2 rounded-lg border border-dashed border-line p-3" data-testid="class-suppressed">
							<Lock class="mt-0.5 size-4 shrink-0 text-muted" />
							<p class="text-sm text-muted">
								{props.view.contributors} of {props.view.threshold} contributors so far. Nothing about this
								class is shown until {props.view.threshold} students have each finished a session since
								joining — not even an average, because an average over a handful of people describes the
								people.
							</p>
						</div>
					}
				>
					{(aggregate) => <Aggregate view={props.view} aggregate={aggregate()} />}
				</Show>
			</CardContent>
		</Card>
	);
}

export default function Classes() {
	const session = authClient.useSession();
	const isLecturer = () => session().data?.user.role === "lecturer";

	const [lists, setLists] = createSignal<ClassLists | null>(null);
	const [loadError, setLoadError] = createSignal<string | null>(null);

	const [selected, setSelected] = createSignal<ClassView | null>(null);
	const [detailError, setDetailError] = createSignal<string | null>(null);

	const [creating, setCreating] = createSignal(false);
	const [createError, setCreateError] = createSignal<string | null>(null);
	const [joining, setJoining] = createSignal(false);
	const [joinError, setJoinError] = createSignal<string | null>(null);
	const [joinNotice, setJoinNotice] = createSignal<string | null>(null);

	async function reload(): Promise<void> {
		try {
			setLists(await fetchClasses());
			setLoadError(null);
		} catch {
			setLoadError("Could not load your classes. Check that the API is running, then reload.");
		}
	}

	async function open(id: string): Promise<void> {
		setDetailError(null);
		try {
			setSelected(await fetchClass(id));
		} catch (error) {
			setSelected(null);
			setDetailError(error instanceof Error ? error.message : "Could not load that class.");
		}
	}

	async function submitCreate(event: SubmitEvent) {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const name = String(new FormData(form).get("name") ?? "");
		setCreateError(null);
		setCreating(true);
		try {
			const created = await createClass(name);
			form.reset();
			await reload();
			await open(created.id);
		} catch (error) {
			setCreateError(error instanceof Error ? error.message : "Could not create the class.");
		} finally {
			setCreating(false);
		}
	}

	async function submitJoin(event: SubmitEvent) {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const code = String(new FormData(form).get("code") ?? "");
		setJoinError(null);
		setJoinNotice(null);
		setJoining(true);
		try {
			const result = await joinClass(code);
			form.reset();
			setJoinNotice(
				result.alreadyJoined
					? `You are already in ${result.name}.`
					: `Joined ${result.name}. Sessions you finish from now on count for the class.`,
			);
			await reload();
			await open(result.id);
		} catch (error) {
			setJoinError(error instanceof Error ? error.message : "Could not join that class.");
		} finally {
			setJoining(false);
		}
	}

	onMount(() => {
		void reload();
	});

	return (
		<div class="flex flex-col gap-6">
			<header class="flex flex-col gap-1">
				<h1 class="font-display text-2xl font-bold tracking-tight text-ink md:text-3xl">Classes</h1>
				<p class="text-sm text-muted">
					{isLecturer()
						? "Create a class, share its join code, and see an anonymous aggregate of what its students know after the map."
						: "Join a class with the code your lecturer gives you. Your own dashboard is unchanged; the class only counts sessions you finish from the day you join."}
				</p>
			</header>

			<Show when={loadError()}>{(message) => <FormError>{message()}</FormError>}</Show>

			<Show when={isLecturer()}>
				<Card>
					<CardHeader>
						<CardTitle class="flex items-center gap-2">
							<GraduationCap class="size-4 text-muted" />
							New class
						</CardTitle>
						<CardDescription>
							A class is a name and a join code. The code is generated here, not chosen, so it cannot be guessed
							from the class name.
						</CardDescription>
					</CardHeader>
					<CardContent>
						<form onSubmit={submitCreate} class="flex max-w-md flex-col gap-3">
							<div class="flex flex-col gap-1.5">
								<Label for="class-name">Class name</Label>
								<Input id="class-name" name="name" required minLength={2} maxLength={80} placeholder="Struktur Data A" />
							</div>
							<Show when={createError()}>{(message) => <FormError>{message()}</FormError>}</Show>
							<Button type="submit" variant="brand" disabled={creating()} class="self-start">
								<Plus class="size-4" />
								{creating() ? "Creating…" : "Create class"}
							</Button>
						</form>
					</CardContent>
				</Card>
			</Show>

			<Show when={!isLecturer()}>
				<Card>
					<CardHeader>
						<CardTitle class="flex items-center gap-2">
							<KeyRound class="size-4 text-muted" />
							Join a class
						</CardTitle>
						<CardDescription>Enter the six-character code your lecturer gave you.</CardDescription>
					</CardHeader>
					<CardContent>
						<form onSubmit={submitJoin} class="flex max-w-md flex-col gap-3">
							<div class="flex flex-col gap-1.5">
								<Label for="class-code">Join code</Label>
								<Input
									id="class-code"
									name="code"
									required
									maxLength={20}
									autocomplete="off"
									autocapitalize="characters"
									placeholder="ABC234"
									class="font-mono uppercase tracking-[0.2em]"
								/>
							</div>
							<Show when={joinError()}>{(message) => <FormError>{message()}</FormError>}</Show>
							<Show when={joinNotice()}>
								<p role="status" aria-live="polite" class="text-sm text-mastery">
									{joinNotice()}
								</p>
							</Show>
							<Button type="submit" variant="brand" disabled={joining()} class="self-start">
								{joining() ? "Joining…" : "Join class"}
							</Button>
						</form>
					</CardContent>
				</Card>
			</Show>

			<div class="grid gap-4 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
				<Card>
					<CardHeader>
						<CardTitle class="flex items-center gap-2">
							<Users class="size-4 text-muted" />
							Your classes
						</CardTitle>
					</CardHeader>
					<CardContent class="flex flex-col gap-2">
						<Show
							when={(lists()?.owned.length ?? 0) + (lists()?.joined.length ?? 0) > 0}
							fallback={
								<p class="text-sm text-muted">
									{isLecturer() ? "You have not created a class yet." : "You have not joined a class yet."}
								</p>
							}
						>
							<For each={lists()?.owned ?? []}>
								{(row) => (
									<button
										type="button"
										onClick={() => void open(row.id)}
										class="flex flex-col items-start gap-0.5 rounded-lg border border-line px-3 py-2 text-left transition-colors hover:bg-brand-soft"
										aria-current={selected()?.id === row.id ? "true" : undefined}
									>
										<span class="text-sm font-medium text-ink">{row.name}</span>
										<span class="font-mono text-xs text-muted">{plural(row.members, "member")} · you teach</span>
									</button>
								)}
							</For>
							<For each={lists()?.joined ?? []}>
								{(row) => (
									<button
										type="button"
										onClick={() => void open(row.id)}
										class="flex flex-col items-start gap-0.5 rounded-lg border border-line px-3 py-2 text-left transition-colors hover:bg-brand-soft"
										aria-current={selected()?.id === row.id ? "true" : undefined}
									>
										<span class="text-sm font-medium text-ink">{row.name}</span>
										<span class="font-mono text-xs text-muted">
											{plural(row.members, "member")} · {row.lecturerName}
										</span>
									</button>
								)}
							</For>
						</Show>
					</CardContent>
				</Card>

				<Show
					when={selected()}
					fallback={
						<Card class="border-dashed">
							<CardContent class="py-8">
								<p class="text-sm text-muted">
									Pick a class to see its aggregate. Nothing about a class is shown on this page until you
									open one.
								</p>
							</CardContent>
						</Card>
					}
				>
					{(view) => <ClassDetail view={view()} />}
				</Show>
			</div>

			<Show when={detailError()}>{(message) => <FormError>{message()}</FormError>}</Show>
		</div>
	);
}
