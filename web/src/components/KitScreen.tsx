import { For, Show, createMemo, createSignal } from "solid-js";
import { store } from "@/lib/store";
import { composePropositions } from "@/lib/types";

type Placement = { id: string; x: number; y: number };

/**
 * Screen 02 — the kit.
 *
 * A Kit-Build kit is the goal map broken into parts: every concept and every
 * link, with structure removed. The learner drags parts onto the workspace.
 * This build demonstrates part selection; link drawing is not implemented yet.
 */
export default function KitScreen() {
	const [placements, setPlacements] = createSignal<Record<string, Placement>>({});
	const [dragging, setDragging] = createSignal<string | null>(null);

	const extraction = createMemo(() => store.extraction());
	const kit = createMemo(() => {
		const map = extraction()?.map;
		if (!map) return null;
		return {
			concepts: map.nodes.filter((n) => n.type === "concept").map((n) => ({ id: n.id, label: n.label })),
			links: map.nodes.filter((n) => n.type === "link").map((n) => ({ id: n.id, label: n.label })),
		};
	});
	const goalProps = createMemo(() => (extraction() ? composePropositions(extraction()!.map) : []));

	const placedIds = createMemo(() => Object.keys(placements()));
	const total = createMemo(() => (kit() ? kit()!.concepts.length + kit()!.links.length : 0));

	function place(id: string, x: number, y: number) {
		setPlacements((prev) => ({ ...prev, [id]: { id, x, y } }));
	}

	function goToStart() {
		const map = extraction()?.map;
		const k = kit();
		if (!map || !k) return;

		const placed = new Set(placedIds());
		store.setLearnerMap({
			nodes: [
				...k.concepts.filter((c) => placed.has(c.id)).map((c) => ({ ...c, type: "concept" as const })),
				...k.links.filter((l) => placed.has(l.id)).map((l) => ({ ...l, type: "link" as const })),
			],
			// Placed parts keep the goal structure in this build.
			edges: map.edges.filter((e) => placed.has(e.source) && placed.has(e.target)),
		});
		store.setStep(2);
	}

	return (
		<Show
			keyed
			when={extraction() && kit()}
			fallback={
				<div class="mx-auto max-w-5xl px-4 py-16">
					<p class="text-sm text-muted-foreground">
						No map yet. Extract a transcript on step 01 first.
					</p>
					<button
						type="button"
						onClick={() => store.setStep(0)}
						class="mt-3 h-9 border border-border px-3 text-sm hover:bg-accent"
					>
						← Back to voice
					</button>
				</div>
			}
		>
			<div class="mx-auto max-w-6xl px-4 py-8">
					<header class="mb-6">
						<div class="mb-2 flex items-center gap-2">
							<span class="bg-secondary px-1.5 py-0.5 text-[11px] font-medium">Step 02</span>
							<span class="border border-border px-1.5 py-0.5 text-[11px]">M4</span>
						</div>
						<h1 class="text-2xl font-semibold tracking-tight">Kit</h1>
						<p class="mt-1 max-w-2xl text-sm text-muted-foreground">
							{goalProps().length} propositions were decomposed into {total()} parts. Structure is
							removed — the learner rebuilds it.
						</p>
					</header>

					<div class="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
						<section class="border border-border bg-card">
							<div class="border-b border-border p-4">
								<h3 class="text-sm font-semibold">Parts</h3>
								<p class="text-xs text-muted-foreground">Drag a part onto the workspace.</p>
							</div>
							<div class="space-y-4 p-4">
								<div>
									<div class="mb-2 flex items-baseline justify-between">
										<span class="text-[11px] uppercase tracking-wider text-muted-foreground">
											Concepts
										</span>
										<span class="font-mono text-[11px] text-muted-foreground">
											{kit()!.concepts.filter((c) => placements()[c.id]).length}/
											{kit()!.concepts.length}
										</span>
									</div>
									<div class="flex flex-wrap gap-1.5">
										<For each={kit()!.concepts}>
											{(c) => {
												const placed = () => Boolean(placements()[c.id]);
												return (
													<button
														type="button"
														draggable={!placed()}
														onDragStart={() => setDragging(c.id)}
														onDragEnd={() => setDragging(null)}
														class="border px-2 py-1 text-xs transition-colors"
														classList={{
															"border-border/40 text-muted-foreground line-through opacity-50": placed(),
															"cursor-grab border-border bg-card hover:border-primary": !placed(),
														}}
													>
														{c.label}
													</button>
												);
											}}
										</For>
									</div>
								</div>

								<div>
									<div class="mb-2 flex items-baseline justify-between">
										<span class="text-[11px] uppercase tracking-wider text-muted-foreground">
											Links
										</span>
										<span class="font-mono text-[11px] text-muted-foreground">
											{kit()!.links.filter((l) => placements()[l.id]).length}/{kit()!.links.length}
										</span>
									</div>
									<div class="flex flex-wrap gap-1.5">
										<For each={kit()!.links}>
											{(l) => {
												const placed = () => Boolean(placements()[l.id]);
												return (
													<button
														type="button"
														draggable={!placed()}
														onDragStart={() => setDragging(l.id)}
														onDragEnd={() => setDragging(null)}
														class="border px-2 py-1 font-mono text-[11px] transition-colors"
														classList={{
															"border-border/40 text-muted-foreground line-through opacity-50": placed(),
															"cursor-grab border-primary/40 bg-primary/5 text-primary hover:bg-primary/10":
																!placed(),
														}}
													>
														{l.label}
													</button>
												);
											}}
										</For>
									</div>
								</div>

								<div class="flex items-center justify-between border-t border-border pt-3">
									<button
										type="button"
										onClick={() => setPlacements({})}
										class="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
									>
										Reset
									</button>
									<span class="font-mono text-[11px] text-muted-foreground">
										{placedIds().length}/{total()} placed
									</span>
								</div>
							</div>
						</section>

						<section class="border border-border bg-card">
							<div class="border-b border-border p-4">
								<h3 class="text-sm font-semibold">Workspace</h3>
								<p class="text-xs text-muted-foreground">
									Drop parts here. Placed parts keep the goal structure in this build.
								</p>
							</div>
							<div class="p-4">
								<div
									onDragOver={(e) => e.preventDefault()}
									onDrop={(e) => {
										e.preventDefault();
										const id = dragging();
										if (!id) return;
										const rect = e.currentTarget.getBoundingClientRect();
										place(id, Math.round(e.clientX - rect.left), Math.round(e.clientY - rect.top));
										setDragging(null);
									}}
									class="relative h-80 overflow-hidden border border-dashed border-border bg-muted/30"
								>
									<Show when={placedIds().length === 0}>
										<div class="absolute inset-0 grid place-items-center text-xs text-muted-foreground">
											Drop parts here
										</div>
									</Show>

									<For each={Object.values(placements())}>
										{(p) => {
											const node = () =>
												kit()!.concepts.find((c) => c.id === p.id) ??
												kit()!.links.find((l) => l.id === p.id);
											const isLink = () => kit()!.links.some((l) => l.id === p.id);
											return (
												<div
													draggable
													onDragStart={() => setDragging(p.id)}
													onDragEnd={() => setDragging(null)}
													style={{ left: `${p.x}px`, top: `${p.y}px` }}
													class="absolute -translate-x-1/2 -translate-y-1/2 cursor-grab whitespace-nowrap px-2 py-1 text-xs"
													classList={{
														"rounded-full border border-primary/40 bg-primary/10 font-mono text-[11px] text-primary":
															isLink(),
														"border border-border bg-card": !isLink(),
													}}
												>
													{node()?.label}
												</div>
											);
										}}
									</For>
								</div>

								<div class="mt-3 flex items-center justify-between">
									<button
										type="button"
										onClick={() => setPlacements({})}
										class="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
									>
										Clear workspace
									</button>
									<button
										type="button"
										onClick={goToStart}
										disabled={placedIds().length === 0}
										class="h-9 bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
									>
										Start session →
									</button>
								</div>
							</div>
						</section>
					</div>
			</div>
		</Show>
	);
}
