import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import {
	type BoardState,
	fragmentStatus,
	kindOf,
	labelOf,
	linkSideTaken,
} from "@/lib/board";
import { edgeEndpoints, straightPath, type Box } from "@/lib/edges";
import { layoutBoard } from "@/lib/layout";
import type { Kit } from "@/lib/types";

/**
 * Concept-map canvas.
 *
 * Modelled on kitbuild-cf: the whole workspace is the canvas and every kit part
 * is already on it. Parts are durable — they cannot be removed, because the kit
 * is fixed and an unconnected part already means "not used in my map".
 *
 * Only connections are destructive, and never in one click: a click selects a
 * connection, then Delete (or the toolbar button) removes it. That mirrors
 * drawing tools, where a stray tap must not destroy work.
 *
 * Interactions:
 *  - drag empty space to pan, wheel to zoom at the cursor
 *  - drag a part to move it
 *  - click a part, then another, to connect (concept -> link -> concept)
 *  - click a connection to select it; Delete removes the selected connection
 */

/** The verdict for a link node after a check. Missing relations have no edge to colour. */
export type EdgeVerdict = "correct" | "excessive";

type Props = {
	kit: Kit;
	board: BoardState;
	material: string;
	onChange: (next: BoardState) => void;
	/**
	 * Painted after a check, keyed by link node id. Undefined means "not checked yet", which is the
	 * only state in which a relation keeps its neutral colour.
	 */
	verdicts?: Record<string, EdgeVerdict>;
	/** Fill the parent instead of a fixed viewport slice, so the board can be the whole page. */
	fill?: boolean;
	/**
	 * Relations the material has and the learner did not draw, shown as dashed ghosts. They are
	 * drawn between parts that are already on the board, which is why they can be shown at all.
	 */
	ghosts?: { source: string; link: string; target: string }[];
};

const NODE_W = 116;
const NODE_H = 34;
const LINK_MAX_W = 240;
const LINK_H = 26;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.5;

export default function BoardCanvas(props: Props) {
	/** Geometry for any part, shared by real edges and ghosts. Null until the part is placed. */
	const boxFor = (id: string) => {
		const point = props.board.nodes.find((node) => node.id === id);
		if (!point) return null;
		const isLink = kindOf(id, props.kit) === "link";
		const width = isLink ? linkWidth(id) : NODE_W;
		const height = isLink ? LINK_H : NODE_H;
		return { x: point.x - width / 2, y: point.y - height / 2, w: width, h: height };
	};

	const ghostSegment = (fromId: string, toId: string): string | null => {
		const from = boxFor(fromId);
		const to = boxFor(toId);
		if (!from || !to) return null;
		return straightPath(edgeEndpoints(from, to));
	};

	const [pending, setPending] = createSignal<string | null>(null);
	const [hoverNode, setHoverNode] = createSignal<string | null>(null);
	const [selectedEdge, setSelectedEdge] = createSignal<string | null>(null);
	const [hoverEdge, setHoverEdge] = createSignal<string | null>(null);
	const [notice, setNotice] = createSignal<string | null>(null);
	const [confirmReset, setConfirmReset] = createSignal(false);
	const [view, setView] = createSignal({ zoom: 1, x: 0, y: 0 });
	const [panning, setPanning] = createSignal(false);
	const [showMaterial, setShowMaterial] = createSignal(false);
	let canvas: HTMLDivElement | undefined;

	/** Rendered width of a link pill, approximated from its label length (10px mono). */
	function linkWidth(id: string): number {
		const label = labelOf(id, props.kit);
		return Math.min(LINK_MAX_W, Math.max(56, label.length * 6.6 + 22));
	}

	const centres = createMemo(() => {
		const map = new Map<string, { x: number; y: number }>();
		for (const node of props.board.nodes) map.set(node.id, { x: node.x, y: node.y });
		return map;
	});

	/** Zoom while keeping the point under (px, py) fixed — the drawing-tool rule. */
	function zoomAt(px: number, py: number, factor: number) {
		const current = view();
		const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.zoom * factor));
		const scale = zoom / current.zoom;
		setView({
			zoom,
			x: px - (px - current.x) * scale,
			y: py - (py - current.y) * scale,
		});
	}

	function zoomBy(factor: number) {
		if (!canvas) return;
		const rect = canvas.getBoundingClientRect();
		zoomAt(rect.width / 2, rect.height / 2, factor);
	}

	/** Fit every part into view, mimicking a drawing tool's "fit to screen". */
	function fitView() {
		if (!canvas || props.board.nodes.length === 0) {
			setView({ zoom: 1, x: 0, y: 0 });
			return;
		}
		const rect = canvas.getBoundingClientRect();
		// Before the flex parent has laid out, the canvas measures 0 — fit would clamp to MIN_ZOOM.
		if (rect.width < 80 || rect.height < 80) return;
		const xs = props.board.nodes.map((node) => node.x);
		const ys = props.board.nodes.map((node) => node.y);
		const minX = Math.min(...xs) - 110;
		const maxX = Math.max(...xs) + 110;
		const minY = Math.min(...ys) - 60;
		const maxY = Math.max(...ys) + 60;
		const fit = Math.min(rect.width / (maxX - minX), rect.height / (maxY - minY)) * 0.9;
		// Never open below 0.7: a board nobody can read is worse than one that needs a pan.
		const zoom = Math.min(1.4, Math.max(0.7, fit));
		setView({
			zoom,
			x: rect.width / 2 - ((minX + maxX) / 2) * zoom,
			y: rect.height / 2 - ((minY + maxY) / 2) * zoom,
		});
	}

	onMount(() => {
		const element = canvas;
		if (!element) return;

		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			const rect = element.getBoundingClientRect();
			zoomAt(event.clientX - rect.left, event.clientY - rect.top, Math.exp(-event.deltaY * 0.0015));
		};
		element.addEventListener("wheel", onWheel, { passive: false });

		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setPending(null);
				setSelectedEdge(null);
				setConfirmReset(false);
				return;
			}
			const tag = (event.target as HTMLElement | null)?.tagName;
			if (tag === "INPUT" || tag === "TEXTAREA") return;
			if (event.key !== "Delete" && event.key !== "Backspace") return;
			const edge = selectedEdge();
			if (!edge) return;
			event.preventDefault();
			removeEdge(edge);
		};

		// One frame later the camera has a size; fitting earlier measured 0 and pinned the zoom.
		requestAnimationFrame(() => fitView());

		// The result panel changes the canvas width when it appears; refit instead of clipping the map.
		const observer = new ResizeObserver(() => fitView());
		observer.observe(element);
		window.addEventListener("keydown", onKey);
		onCleanup(() => {
			observer.disconnect();
			element.removeEventListener("wheel", onWheel);
			window.removeEventListener("keydown", onKey);
		});
	});

	// A token instead of a timer handle: a stale notice must not clear a newer one.
	let noticeToken = 0;

	function setNoticeSafe(text: string | null) {
		setNotice(text);
		noticeToken += 1;
		if (!text) return;
		const token = noticeToken;
		setTimeout(() => {
			if (token === noticeToken) setNotice(null);
		}, 2600);
	}

	function autoLayout() {
		props.onChange({ ...props.board, nodes: layoutBoard(props.board) });
		setNoticeSafe("Layout applied.");
		setTimeout(fitView, 0);
	}

	/** Pan with the empty canvas; a click without movement clears the selection. */
	function startPan(event: PointerEvent) {
		if (event.button !== 0) return;
		const target = event.target as HTMLElement;
		if (target.closest("[data-node]") || target.closest("[data-ui]")) return;

		const startX = event.clientX;
		const startY = event.clientY;
		const startView = view();
		let moved = false;

		const onMove = (move: PointerEvent) => {
			const dx = move.clientX - startX;
			const dy = move.clientY - startY;
			if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
			moved = true;
			setPanning(true);
			setView({ zoom: startView.zoom, x: startView.x + dx, y: startView.y + dy });
		};
		const onUp = () => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			setPanning(false);
			if (!moved) {
				setPending(null);
				setSelectedEdge(null);
			}
		};

		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
	}

	// Pointer-based move: click-to-connect and drag-to-move share the same element,
	// so a drag suppresses the click that would otherwise start a connection.
	let moved = false;

	function startMove(event: PointerEvent, id: string) {
		event.preventDefault();
		const origin = props.board.nodes.find((node) => node.id === id);
		if (!origin) return;
		const startX = event.clientX;
		const startY = event.clientY;
		moved = false;

		const onMove = (move: PointerEvent) => {
			const dx = move.clientX - startX;
			const dy = move.clientY - startY;
			if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
			moved = true;
			const zoom = view().zoom;
			moveNode(id, origin.x + dx / zoom, origin.y + dy / zoom);
		};
		const onUp = () => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
		};
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
	}

	function moveNode(id: string, x: number, y: number) {
		props.onChange({
			...props.board,
			nodes: props.board.nodes.map((node) =>
				node.id === id ? { id, x: Math.round(x), y: Math.round(y) } : node,
			),
		});
	}

	function removeEdge(edgeId: string) {
		props.onChange({
			...props.board,
			edges: props.board.edges.filter((edge) => edge.id !== edgeId),
		});
		if (selectedEdge() === edgeId) setSelectedEdge(null);
	}

	function connect(a: string, b: string): "open" | "closed" | "refused" {
		if (a === b) return "refused";
		const status = fragmentStatus({ source: a, target: b }, props.kit);

		if (status === "invalid") {
			const kindA = kindOf(a, props.kit);
			const kindB = kindOf(b, props.kit);
			setNoticeSafe(
				kindA === kindB
					? `A ${kindA} cannot connect directly to a ${kindB} — go through a link.`
					: "That connection is not allowed.",
			);
			return "refused";
		}

		if (props.board.edges.some((edge) => edge.source === a && edge.target === b)) {
			setNoticeSafe("Those two are already connected.");
			return "refused";
		}

		const reverse = props.board.edges.find((edge) => edge.source === b && edge.target === a);
		const taken = linkSideTaken(
			reverse ? props.board.edges.filter((edge) => edge.id !== reverse.id) : props.board.edges,
			props.kit,
			a,
			b,
		);
		if (taken) {
			const card = labelOf(taken === "input" ? b : a, props.kit);
			setNoticeSafe(
				`That "${card}" card already has an ${taken}. One card per proposition — use another "${card}".`,
			);
			return "refused";
		}

		if (reverse) {
			props.onChange({
				...props.board,
				edges: props.board.edges.map((edge) =>
					edge.id === reverse.id ? { ...edge, source: a, target: b } : edge,
				),
			});
			setNoticeSafe(`Direction reversed: ${labelOf(a, props.kit)} → ${labelOf(b, props.kit)}.`);
			return "refused";
		}

		props.onChange({
			...props.board,
			edges: [
				...props.board.edges,
				{ id: `e-${a}-${b}-${props.board.edges.length}`, source: a, target: b },
			],
		});
		return fragmentStatus({ source: a, target: b }, props.kit) as "open" | "closed";
	}

	function onNodeClick(id: string) {
		const current = pending();
		if (!current) {
			setPending(id);
			return;
		}
		if (current === id) {
			setPending(null);
			return;
		}
		const result = connect(current, id);
		// Keep the relation selected so the learner can point it at a concept next; a proposition
		// is concept → relation → concept, and asking them to click the relation twice is busywork.
		setPending(result === "open" ? id : null);
	}

	const selectedEdgeLabel = () => {
		const edge = props.board.edges.find((candidate) => candidate.id === selectedEdge());
		return edge ? `${labelOf(edge.source, props.kit)} → ${labelOf(edge.target, props.kit)}` : null;
	};

	return (
		<div classList={{ "h-full": props.fill }}>
			<div class="relative" classList={{ "h-full": props.fill }}>
				<div
					ref={canvas}
				role="application"
				aria-label="Concept map canvas. Drag empty space to pan, scroll to zoom, click two parts to connect them."
				class="relative touch-none overflow-hidden border border-border bg-background"
				classList={{
					"h-full": props.fill,
					"h-[calc(100vh-15rem)] min-h-[520px]": !props.fill,
					"cursor-grabbing": panning(),
					"cursor-grab": !panning(),
				}}
				style={{
					"background-image": "radial-gradient(var(--color-border) 1px, transparent 1px)",
					"background-size": `${24 * view().zoom}px ${24 * view().zoom}px`,
					"background-position": `${view().x}px ${view().y}px`,
				}}
				onPointerDown={startPan}
			>
				<div
					class="absolute inset-0 origin-top-left"
					style={{
						transform: `translate(${view().x}px, ${view().y}px) scale(${view().zoom})`,
					}}
				>
					{/* edges */}
					<svg class="absolute inset-0 size-full overflow-visible">
						<defs>
							<marker
								id="edge-arrow"
								viewBox="0 0 10 10"
								refX="8"
								refY="5"
								markerWidth="6"
								markerHeight="6"
								orient="auto-start-reverse"
								markerUnits="strokeWidth"
							>
								<path
									d="M 1.5 1.5 L 8 5 L 1.5 8.5"
									fill="none"
									stroke="var(--color-edge-complete)"
									stroke-width="1.5"
									stroke-linecap="round"
									stroke-linejoin="round"
								/>
							</marker>
							<marker
								id="edge-arrow-selected"
								viewBox="0 0 10 10"
								refX="8"
								refY="5"
								markerWidth="6"
								markerHeight="6"
								orient="auto-start-reverse"
								markerUnits="strokeWidth"
							>
								<path
									d="M 1.5 1.5 L 8 5 L 1.5 8.5"
									fill="none"
									stroke="var(--color-primary)"
									stroke-width="1.8"
									stroke-linecap="round"
									stroke-linejoin="round"
								/>
							</marker>
						</defs>

						<For each={props.board.edges}>
							{(edge) => {
								const boxOf = (id: string): Box | null => {
									const point = centres().get(id);
									if (!point) return null;
									const isLink = kindOf(id, props.kit) === "link";
									const width = isLink ? linkWidth(id) : NODE_W;
									const height = isLink ? LINK_H : NODE_H;
									return { x: point.x - width / 2, y: point.y - height / 2, w: width, h: height };
								};
								const geom = () => {
									const from = boxOf(edge.source);
									const to = boxOf(edge.target);
									if (!from || !to) return null;
									return edgeEndpoints(from, to);
								};
								const status = () => fragmentStatus(edge, props.kit);
								const active = () => selectedEdge() === edge.id;
								const hovered = () => hoverEdge() === edge.id;
								const linkId = () =>
									kindOf(edge.source, props.kit) === "link" ? edge.source : edge.target;
								const verdict = () => props.verdicts?.[linkId()];
								/**
								 * A relation's two edges are both complete once the relation has an input and an
								 * output. Dashing per edge made every inbound half look unfinished even when the
								 * proposition was done, which read as "wrong" next to the verdict colours.
								 */
								const complete = () =>
									props.board.edges.some((other) => other.target === linkId()) &&
									props.board.edges.some((other) => other.source === linkId());
								const stroke = () =>
									verdict() === "correct"
										? "var(--color-edge-correct)"
										: verdict() === "excessive"
											? "var(--color-miscon)"
											: active()
												? "var(--color-primary)"
												: status() === "closed"
													? "var(--color-edge-complete)"
													: "var(--color-edge-neutral)";

								return (
									<Show when={geom()}>
										{(points) => (
											<g data-ui="edge">
												{/* wide invisible hit area: a 2px line is impossible to click */}
												<path
													d={straightPath(points())}
													fill="none"
													stroke="transparent"
													stroke-width={18}
													class="cursor-pointer"
													style={{ "pointer-events": "stroke" }}
													onPointerEnter={() => setHoverEdge(edge.id)}
													onPointerLeave={() => setHoverEdge(null)}
													onClick={(event) => {
														event.stopPropagation();
														setPending(null);
														setSelectedEdge((current) => (current === edge.id ? null : edge.id));
													}}
												/>
												<path
													d={straightPath(points())}
													fill="none"
													stroke={stroke()}
													stroke-width={verdict() ? 3 : active() ? 3 : hovered() ? 2.4 : 1.8}
													style={{ "pointer-events": "none" }}
													stroke-linecap="round"
													stroke-dasharray={!complete() && status() !== "invalid" ? "5 5" : undefined}
												opacity={verdict() ? 1 : 1}
													marker-end={
														active() ? "url(#edge-arrow-selected)" : "url(#edge-arrow)"
													}
												/>
											</g>
										)}
									</Show>
								);
							}}
						</For>
					</svg>

					{/* ghost relations — what the material has and the learner did not connect */}
					<For each={props.ghosts ?? []}>
						{(ghost) => (
							<>
								<Show when={ghostSegment(ghost.source, ghost.link)}>
									{(d) => (
										<path
											d={d()}
											fill="none"
											stroke="var(--color-notyet)"
											stroke-width={1.6}
											stroke-dasharray="6 6"
											stroke-linecap="round"
											opacity={0.75}
											style={{ "pointer-events": "none" }}
										/>
									)}
								</Show>
								<Show when={ghostSegment(ghost.link, ghost.target)}>
									{(d) => (
										<path
											d={d()}
											fill="none"
											stroke="var(--color-notyet)"
											stroke-width={1.6}
											stroke-dasharray="6 6"
											stroke-linecap="round"
											opacity={0.75}
											style={{ "pointer-events": "none" }}
										/>
									)}
								</Show>
							</>
						)}
					</For>

					{/* parts — durable: they move and connect, but never disappear */}
					<For each={props.board.nodes}>
						{(node) => {
							const isLink = () => kindOf(node.id, props.kit) === "link";
							const isPending = () => pending() === node.id;
							return (
								<div
									data-node={node.id}
									role="button"
									tabIndex={0}
									aria-label={`${isLink() ? "Link" : "Concept"}: ${labelOf(node.id, props.kit)}`}
									aria-pressed={isPending()}
									onPointerDown={(event) => startMove(event, node.id)}
									onClick={(event) => {
										event.stopPropagation();
										// A drag suppresses the click so moving never draws a line.
										if (moved) {
											moved = false;
											return;
										}
										onNodeClick(node.id);
									}}
									onKeyDown={(event) => {
										if (event.key !== "Enter" && event.key !== " ") return;
										event.preventDefault();
										onNodeClick(node.id);
									}}
									onMouseEnter={() => setHoverNode(node.id)}
									onMouseLeave={() => setHoverNode(null)}
									style={
										isLink()
											? {
													left: `${node.x}px`,
													top: `${node.y}px`,
													width: `${linkWidth(node.id)}px`,
													height: `${LINK_H}px`,
													"max-width": `${LINK_MAX_W}px`,
													transform: "translate(-50%, -50%)",
												}
											: {
													left: `${node.x - NODE_W / 2}px`,
													top: `${node.y - NODE_H / 2}px`,
													width: `${NODE_W}px`,
													"min-height": `${NODE_H}px`,
												}
									}
									class="absolute flex cursor-pointer select-none items-center justify-center px-2 py-1 text-center text-[11px] leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
									classList={{
										"whitespace-nowrap": isLink(),
										"rounded-full border border-primary/50 bg-primary/10 font-mono text-[10px] text-primary":
											isLink(),
										"border border-border bg-card": !isLink(),
										"ring-2 ring-primary": isPending(),
										"ring-1 ring-primary/40": hoverNode() === node.id && !isPending(),
									}}
								>
									{labelOf(node.id, props.kit)}
								</div>
							);
						}}
					</For>
				</div>

				{/* status: what the next click does */}
				<div class="pointer-events-none absolute left-3 top-3 max-w-md space-y-1 text-[11px]">
					<div class="border border-border bg-card/90 px-2 py-1 text-muted-foreground">
						<Show
							when={pending()}
							fallback={
								<Show
									when={selectedEdgeLabel()}
									fallback="Drag empty space to pan · scroll to zoom · click two parts to connect."
								>
									{(label) => (
										<>
											Selected connection <strong class="text-foreground">{label()}</strong> — press
											Delete to remove it.
										</>
									)}
								</Show>
							}
						>
							{(id) => (
								<>
									Connected from <strong class="text-foreground">{labelOf(id(), props.kit)}</strong>{" "}
									— click another part (Esc to cancel).
								</>
							)}
						</Show>
					</div>
					<Show when={notice()}>
						<div class="border border-warning/40 bg-warning/10 px-2 py-1 text-foreground">
							{notice()}
						</div>
					</Show>
				</div>

				<div class="pointer-events-none absolute bottom-3 left-3 font-mono text-[10px] text-muted-foreground">
					{props.board.nodes.length} parts · {props.board.edges.length} connections
				</div>
			</div>

			{/* toolbar, toolkit-style: outside the canvas so a press never pans */}
			<div class="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
				<div
					data-ui="toolbar"
					class="pointer-events-auto flex flex-wrap items-center gap-1 border border-border bg-card px-1 py-1 text-[11px] shadow-sm"
				>
					<button
						type="button"
						onClick={autoLayout}
						disabled={props.board.nodes.length === 0}
						class="h-7 border border-border px-2 hover:bg-accent disabled:opacity-40"
						title="Arrange parts automatically"
					>
						Auto-layout
					</button>
					<span class="mx-1 h-4 w-px bg-border" />
					<button
						type="button"
						onClick={() => zoomBy(1 / 1.2)}
						class="h-7 w-7 border border-border hover:bg-accent"
						title="Zoom out"
						aria-label="Zoom out"
					>
						−
					</button>
					<span class="w-10 text-center font-mono tabular-nums">
						{Math.round(view().zoom * 100)}%
					</span>
					<button
						type="button"
						onClick={() => zoomBy(1.2)}
						class="h-7 w-7 border border-border hover:bg-accent"
						title="Zoom in"
						aria-label="Zoom in"
					>
						+
					</button>
					<button type="button" onClick={fitView} class="h-7 border border-border px-2 hover:bg-accent">
						Fit
					</button>
					<span class="mx-1 h-4 w-px bg-border" />
					<button
						type="button"
						onClick={() => setShowMaterial((value) => !value)}
						aria-pressed={showMaterial()}
						class="h-7 border border-border px-2 hover:bg-accent"
						classList={{ "bg-accent": showMaterial() }}
					>
						Material
					</button>
					<span class="mx-1 h-4 w-px bg-border" />
					<Show when={selectedEdge()}>
						<button
							type="button"
							onClick={() => {
								const edge = selectedEdge();
								if (edge) removeEdge(edge);
							}}
							class="h-7 border border-primary/50 bg-primary/5 px-2 text-primary hover:bg-primary/10"
							title="Remove the selected connection (Delete)"
						>
							Remove connection
						</button>
					</Show>
					<Show
						when={confirmReset()}
						fallback={
							<button
								type="button"
								onClick={() => setConfirmReset(true)}
								disabled={props.board.edges.length === 0}
								class="h-7 border border-destructive/40 px-2 text-destructive hover:bg-destructive/5 disabled:opacity-40"
								title="Remove every connection, keeping all parts"
							>
								Reset connections
							</button>
						}
					>
						<button
							type="button"
							onClick={() => {
								props.onChange({ ...props.board, edges: [] });
								setSelectedEdge(null);
								setConfirmReset(false);
								setNoticeSafe("All connections removed. Parts are untouched.");
							}}
							class="h-7 border border-destructive bg-destructive/10 px-2 text-destructive"
						>
							Delete {props.board.edges.length} connection{props.board.edges.length === 1 ? "" : "s"}?
						</button>
						<button
							type="button"
							onClick={() => setConfirmReset(false)}
							class="h-7 border border-border px-2 hover:bg-accent"
						>
							Keep
						</button>
					</Show>
				</div>
			</div>

			{/* material panel: the transcript, so studying never leaves the board */}
			<Show when={showMaterial()}>
				<div
					data-ui="material"
					class="absolute right-3 top-3 z-10 flex max-h-[70%] w-[22rem] max-w-[calc(100%-1.5rem)] flex-col border border-border bg-card shadow-sm"
				>
					<div class="flex items-center justify-between border-b border-border px-2 py-1 text-[11px]">
						<span class="font-semibold">Material</span>
						<button
							type="button"
							onClick={() => setShowMaterial(false)}
							class="border border-border px-1.5 hover:bg-accent"
						>
							Close
						</button>
					</div>
					<p class="overflow-auto whitespace-pre-wrap p-2 font-mono text-[10px] leading-relaxed">
						{props.material}
					</p>
				</div>
			</Show>

			</div>

			<Show when={props.board.edges.length > 0}>
				<details class="mt-2 border border-border bg-card">
					<summary class="cursor-pointer px-3 py-1.5 text-[11px] text-muted-foreground">
						Connections ({props.board.edges.length}) — select one to remove it
					</summary>
					<div class="flex flex-wrap gap-1 border-t border-border p-2">
						<For each={props.board.edges}>
							{(edge) => (
								<button
									type="button"
									onClick={() => setSelectedEdge((current) => (current === edge.id ? null : edge.id))}
									aria-pressed={selectedEdge() === edge.id}
									class="border px-1.5 py-0.5 font-mono text-[10px]"
									classList={{
										"border-primary bg-primary/5 text-primary": selectedEdge() === edge.id,
										"border-border text-muted-foreground hover:border-primary/60":
											selectedEdge() !== edge.id,
									}}
								>
									{labelOf(edge.source, props.kit)} → {labelOf(edge.target, props.kit)}
								</button>
							)}
						</For>
					</div>
				</details>
			</Show>
		</div>
	);
}
