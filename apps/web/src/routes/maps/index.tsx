import { A } from "@solidjs/router";
import Plus from "lucide-solid/icons/plus";
import Trash2 from "lucide-solid/icons/trash";
import { createResource, createSignal, For, Show, Suspense } from "solid-js";
import { FOCUS_RING } from "~/components/landing/SectionIntro";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/cn";
import { deleteMap, listMaps, percent, type MapListItem } from "~/lib/maps";

/**
 * `/maps` — the learner's concept maps.
 *
 * This is the page the flow starts from, so it has to answer three questions without a click:
 * which maps exist, which one is unfinished, and how each one went. That is why the card shows
 * the post-test percentage *and* the map similarity rather than a single "score" — they measure
 * different things and the result screen explains both.
 *
 * The empty state is a real state, not a placeholder: a first-time account lands here, and the
 * only useful thing on the page is the action that starts a run.
 */

function when(iso: string): string {
	const date = new Date(iso);
	return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export default function ConceptMaps() {
	const [maps, { refetch }] = createResource(listMaps);
	const [removing, setRemoving] = createSignal<string | null>(null);
	const [error, setError] = createSignal<string | null>(null);

	async function remove(map: MapListItem) {
		const ok = confirm(`Delete "${map.title}"? This cannot be undone.`);
		if (!ok) return;
		setRemoving(map.id);
		setError(null);
		try {
			await deleteMap(map.id);
			await refetch();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "could not delete that map");
		} finally {
			setRemoving(null);
		}
	}

	return (
		<div class="flex flex-col gap-6">
			{/* The shell header already carries the primary action; repeating it here was noise. */}
			<div>
				<h1 class="font-display text-2xl font-bold tracking-tight text-ink">Concept maps</h1>
				<p class="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
					Each map is one run through the material: a pre-test, rebuilding the structure
					yourself, then the same topics again. The numbers are kept so you can see what
					changed.
				</p>
			</div>

			<Show when={error()}>
				{(message) => (
					<div role="alert" class="rounded-xl border border-miscon/25 bg-miscon-soft px-4 py-3 text-sm text-miscon">
						{message()}
					</div>
				)}
			</Show>

			<Suspense
				fallback={
					<div class="grid gap-4 sm:grid-cols-2">
						<div class="h-40 animate-pulse rounded-xl border border-line bg-surface" />
						<div class="h-40 animate-pulse rounded-xl border border-line bg-surface" />
					</div>
				}
			>
				<Show
					when={(maps()?.length ?? 0) > 0}
					fallback={
						<section class="rounded-xl border border-dashed border-line bg-surface px-6 py-14 text-center">
							<div class="mx-auto flex size-12 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
								<Plus class="size-5" />
							</div>
							<h2 class="mt-4 font-display text-lg font-semibold text-ink">No concept maps yet</h2>
							<p class="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
								Paste a lecture transcript or your notes, and bingung.id will draft a reference
								map and five questions. Rebuilding the map is what tells you where your
								understanding actually is.
							</p>
							<A
								href="/maps/new"
								class={cn(
									"mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-sm font-medium text-white transition-colors hover:bg-brand",
									FOCUS_RING,
								)}
							>
								<Plus class="size-4" />
								Create your first map
							</A>
						</section>
					}
				>
					<ul class="grid gap-4 sm:grid-cols-2">
						<For each={maps()}>
							{(map) => {
								const done = () => map.status === "completed";
								const score = () => percent(map.postCorrect, map.postTotal);
								return (
									<li>
										<article class="group flex h-full flex-col rounded-xl border border-line bg-surface transition-colors hover:border-brand/40">
											<div class="flex-1 p-5">
												<div class="flex items-start justify-between gap-3">
													<h2 class="min-w-0 text-base font-semibold leading-snug text-ink">
														{map.title}
													</h2>
													<span
														class={cn(
															"shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
															done()
																? "bg-mastery-soft text-mastery"
																: "bg-lucky-soft text-lucky",
														)}
													>
														{done() ? "Completed" : "In progress"}
													</span>
												</div>

												<dl class="mt-4 grid grid-cols-3 gap-2">
													<Stat label="Pre-test" value={map.preTotal > 0 ? `${percent(map.preCorrect, map.preTotal)}%` : "—"} />
													<Stat
														label="Map"
														value={map.mapScore === null ? "—" : `${Math.round(map.mapScore * 100)}%`}
													/>
													<Stat label="Post-test" value={map.postTotal > 0 ? `${score()}%` : "—"} />
												</dl>

												<p class="mt-3 text-xs text-muted">
													{map.mapAttempts > 0
														? `${map.mapAttempts} map attempt${map.mapAttempts === 1 ? "" : "s"}`
														: "No map submitted yet"}
													<span class="mx-1.5">·</span>
													Started {when(map.createdAt)}
												</p>
											</div>

											<div class="flex items-center gap-2 border-t border-line px-5 py-3">
												<A
													href={done() ? `/maps/${map.id}` : `/maps/new?id=${map.id}`}
													class={cn("text-sm font-medium text-brand-ink underline-offset-4 hover:underline", FOCUS_RING)}
												>
													{done() ? "View result" : "Continue"}
												</A>
												<Button
													variant="ghost"
													size="sm"
													aria-label={`Delete ${map.title}`}
													disabled={removing() === map.id}
													onClick={() => void remove(map)}
													class="ml-auto rounded-full text-muted hover:bg-miscon-soft hover:text-miscon"
												>
													<Trash2 class="size-4" />
												</Button>
											</div>
										</article>
									</li>
								);
							}}
						</For>
					</ul>
				</Show>
			</Suspense>
		</div>
	);
}

function Stat(props: { label: string; value: string }) {
	return (
		<div class="rounded-lg bg-bg px-2.5 py-2">
			<dt class="text-[10px] font-semibold uppercase tracking-wide text-muted">{props.label}</dt>
			<dd class="mt-0.5 font-mono text-sm font-medium tabular-nums text-ink">{props.value}</dd>
		</div>
	);
}
