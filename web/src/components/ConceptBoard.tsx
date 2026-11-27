import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import {
	type BoardState,
	EMPTY_BOARD,
	fragmentStatus,
	kindOf,
	labelOf,
} from "@/lib/board";
import { curvePath, edgeEndpoints, type Box } from "@/lib/edges";
import { layoutBoard } from "@/lib/layout";
import type { Kit } from "@/lib/types";

/**
 * Concept-map board.
 *
 * Interactions:
 *  - drag a part from the tray to place it
 *  - drag a placed node to move it
 *  - click a node, then click another, to draw a connection
 *  - click a connection to remove it
 *
 * Connections must alternate concept -> link or link -> concept. Anything else
 * is refused at draw time, because a link->link edge is not a proposition and
 * would pollute the diagnosis.
 */

type Props = {
	kit: Kit;
	board: BoardState;
	onChange: (next: BoardState) => void;
};

const NODE_W = 116;
const NODE_H = 34;
const LINK_MAX_W = 190;
const LINK_H = 26;

export default function ConceptBoard(props: Props) {
	const [pending, setPending] = createSignal<string | null>(null);
	const [hover, setHover] = createSignal<string | null>(null);
	/** Persistent selection: the delete affordance must not depend on hover. */
	const [selected, setSelected] = createSignal<string | null>(null);
	const [notice, setNotice] = createSignal<string | null>(null);
	// Canvas view: zoom factor and pan offset, applied as a CSS transform.
	const [view, setView] = createSignal({ zoom: 1, x: 0, y: 0 });
	let canvas: HTMLDivElement | undefined;

	const placed = createMemo(() => new Set(props.board.nodes.map((n) => n.id)));

	const parts = createMemo(() => ({
		concepts: props.kit.concepts.filter((c) => !placed().has(c.id)),
		links: props.kit.links.filter((l) => !placed().has(l.id)),
	}));

	/** Rendered width of a link pill, approximated from its label length. */
	function linkWidth(id: string): number {
		const label = labelOf(id, props.kit);
		return Math.min(LINK_MAX_W, Math.max(56, label.length * 6.2 + 20));
	}

	const centres = createMemo(() => {
		const m = new Map<string, { x: number; y: number }>();
		for (const n of props.board.nodes) m.set(n.id, { x: n.x, y: n.y });
		return m;
	});

	/** Convert a pointer position to board coordinates, undoing zoom and pan. */
	function toBoardCoords(clientX: number, clientY: number) {
		if (!canvas) return { x: 0, y: 0 };
		const r = canvas.getBoundingClientRect();
		const v = view();
		return {
			x: (clientX - r.left - v.x) / v.zoom,
			y: (clientY - r.top - v.y) / v.zoom,
		};
	}

	function autoLayout() {
		props.onChange({ ...props.board, nodes: layoutBoard(props.board) });
		setNoticeSafe("Layout applied.");
	}

	/** Fit every node into view, mimicking React Flow's fitView({ padding: 0.2 }). */
	function fitView() {
		if (!canvas || props.board.nodes.length === 0) {
			setView({ zoom: 1, x: 0, y: 0 });
			return;
		}
		const r = canvas.getBoundingClientRect();
		const xs = props.board.nodes.map((n) => n.x);
		const ys = props.board.nodes.map((n) => n.y);
		const minX = Math.min(...xs) - 90;
		const maxX = Math.max(...xs) + 90;
		const minY = Math.min(...ys) - 60;
		const maxY = Math.max(...ys) + 60;
		const w = maxX - minX;
		const h = maxY - minY;
		const zoom = Math.min(1.4, Math.max(0.35, Math.min(r.width / w, r.height / h) * 0.85));
		setView({
			zoom,
			x: r.width / 2 - ((minX + maxX) / 2) * zoom,
			y: r.height / 2 - ((minY + maxY) / 2) * zoom,
		});
	}

	function zoomBy(factor: number) {
		setView((v) => ({ ...v, zoom: Math.min(2, Math.max(0.3, v.zoom * factor)) }));
	}

	/**
	 * Pick a part out of the tray and drag it onto the board.
	 *
	 * Uses pointer events rather than HTML5 drag-and-drop: Solid renders
	 * `draggable` without a value, which leaves the property false and makes the
	 * tray undraggable in real browsers.
	 */
	function pickUp(e: PointerEvent, id: string) {
		e.preventDefault();
		const rect = canvas?.getBoundingClientRect();
		if (!rect) return;

		const onMove = () => undefined;
		const onUp = (ev: PointerEvent) => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			const inside =
				ev.clientX >= rect.left &&
				ev.clientX <= rect.right &&
				ev.clientY >= rect.top &&
				ev.clientY <= rect.bottom;
			if (inside) {
				const p = toBoardCoords(ev.clientX, ev.clientY);
				addNode(id, p.x, p.y);
			}
		};
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
	}

	// Pointer-based move: click-to-connect and drag-to-move share the same element,
	// so a drag suppresses the click that would otherwise start a connection.
	let moved = false;

	function startMove(e: PointerEvent, id: string) {
		e.preventDefault();
		const rect = canvas?.getBoundingClientRect();
		if (!rect) return;
		const startX = e.clientX;
		const startY = e.clientY;
		const origin = props.board.nodes.find((n) => n.id === id);
		if (!origin) return;
		moved = false;

		const onMove = (ev: PointerEvent) => {
			const dx = ev.clientX - startX;
			const dy = ev.clientY - startY;
			if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
			moved = true;
			const z = view().zoom;
			moveNode(id, origin.x + dx / z, origin.y + dy / z);
		};
		const onUp = () => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
		};
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
	}

	function setNoticeSafe(text: string | null) {
		setNotice(text);
		if (text) {
			const t = setTimeout(() => setNotice(null), 2600);
			onCleanup(() => clearTimeout(t));
		}
	}

	function addNode(id: string, x: number, y: number) {
		if (placed().has(id)) return;
		props.onChange({
			...props.board,
			nodes: [...props.board.nodes, { id, x: Math.round(x), y: Math.round(y) }],
		});
	}

	function moveNode(id: string, x: number, y: number) {
		props.onChange({
			...props.board,
			nodes: props.board.nodes.map((n) =>
				n.id === id ? { id, x: Math.round(x), y: Math.round(y) } : n,
			),
		});
	}

	function removeNode(id: string) {
		props.onChange({
			nodes: props.board.nodes.filter((n) => n.id !== id),
			edges: props.board.edges.filter((e) => e.source !== id && e.target !== id),
		});
		if (pending() === id) setPending(null);
	}

	function removeEdge(edgeId: string) {
		props.onChange({
			...props.board,
			edges: props.board.edges.filter((e) => e.id !== edgeId),
		});
	}

	function connect(a: string, b: string) {
		if (a === b) return;
		const candidate = { source: a, target: b };
		const status = fragmentStatus(candidate, props.kit);

		if (status === "invalid") {
			const ka = kindOf(a, props.kit);
			const kb = kindOf(b, props.kit);
			setNoticeSafe(
				ka === kb
					? `A ${ka} cannot connect directly to a ${kb} — go through a link.`
					: "That connection is not allowed.",
			);
			return;
		}

		const exists = props.board.edges.some(
			(e) =>
				(e.source === a && e.target === b) || (e.source === b && e.target === a),
		);
		if (exists) {
			setNoticeSafe("Those two are already connected.");
			return;
		}

		props.onChange({
			...props.board,
			edges: [
				...props.board.edges,
				{ id: `e-${a}-${b}-${props.board.edges.length}`, source: a, target: b },
			],
		});
	}

	function onNodeClick(id: string) {
		setSelected(id);
		const cur = pending();
		if (!cur) {
			setPending(id);
			return;
		}
		if (cur === id) {
			setPending(null);
			return;
		}
		connect(cur, id);
		setPending(null);
	}

	// Cancel a pending connection on Escape.
	onMount(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				setPending(null);
				setSelected(null);
				return;
			}
			const tag = (e.target as HTMLElement | null)?.tagName;
			if (tag === "INPUT" || tag === "TEXTAREA") return;
			if (e.key === "Delete" || e.key === "Backspace") {
				const id = selected() ?? hover();
				if (!id) return;
				e.preventDefault();
				removeNode(id);
				setSelected(null);
			}
		};
		window.addEventListener("keydown", onKey);
		onCleanup(() => window.removeEventListener("keydown", onKey));
	});

	return (
		<div class="grid gap-3 lg:grid-cols-[220px_1fr]">
			{/* ---- tray ---- */}
			<div class="border border-border bg-card">
				<div class="border-b border-border px-3 py-2">
					<h3 class="text-xs font-semibold">Parts</h3>
					<p class="mt-0.5 text-[11px] text-muted-foreground">Drag onto the board.</p>
				</div>
				<div class="max-h-[26rem] space-y-3 overflow-auto p-3">
					<div>
						<div class="mb-1 flex justify-between text-[10px] uppercase tracking-wider text-muted-foreground">
							<span>Concepts</span>
							<span class="font-mono">
								{props.kit.concepts.length - parts().concepts.length}/{props.kit.concepts.length}
							</span>
						</div>
						<div class="flex flex-wrap gap-1">
							<For each={parts().concepts}>
								{(c) => (
									<button
										type="button"
										onPointerDown={(e) => pickUp(e, c.id)}
										class="cursor-grab border border-border bg-background px-1.5 py-0.5 text-[11px] hover:border-primary active:cursor-grabbing"
									>
										{c.label}
									</button>
								)}
							</For>
						</div>
					</div>
					<div>
						<div class="mb-1 flex justify-between text-[10px] uppercase tracking-wider text-muted-foreground">
							<span>Links</span>
							<span class="font-mono">
								{props.kit.links.length - parts().links.length}/{props.kit.links.length}
							</span>
						</div>
						<div class="flex flex-wrap gap-1">
							<For each={parts().links}>
								{(l) => (
									<button
										type="button"
										onPointerDown={(e) => pickUp(e, l.id)}
										class="cursor-grab rounded-full border border-primary/40 bg-primary/5 px-1.5 py-0.5 font-mono text-[10px] text-primary hover:bg-primary/10 active:cursor-grabbing"
									>
										{l.label}
									</button>
								)}
							</For>
						</div>
					</div>
				</div>
			</div>

			{/* ---- canvas ---- */}
			<div class="relative">
				<div
					ref={canvas}
					class="relative h-[26rem] overflow-hidden border border-dashed border-border bg-muted/20"
					classList={{ "ring-2 ring-primary/30": pending() !== null }}
				>
					{/* transformed layer: zoom + pan, the same idea as React Flow's viewport */}
					<div
						class="absolute inset-0 origin-top-left"
						style={{
							transform: `translate(${view().x}px, ${view().y}px) scale(${view().zoom})`,
						}}
					>
					<Show when={props.board.nodes.length === 0}>
						<div class="pointer-events-none absolute inset-0 grid place-items-center text-xs text-muted-foreground">
							Drag parts here, then click two nodes to connect them
						</div>
					</Show>

					{/* edges */}
					<svg class="absolute inset-0 size-full overflow-visible">
						<defs>
							<marker
								id="arrow-closed"
								viewBox="0 0 10 10"
								refX="9"
								refY="5"
								markerWidth="7"
								markerHeight="7"
								orient="auto-start-reverse"
								markerUnits="strokeWidth"
							>
								<path d="M 0 0 L 10 5 L 0 10 z" fill="var(--color-edge-correct)" />
							</marker>
							<marker
								id="arrow-open"
								viewBox="0 0 10 10"
								refX="9"
								refY="5"
								markerWidth="7"
								markerHeight="7"
								orient="auto-start-reverse"
								markerUnits="strokeWidth"
							>
								<path d="M 0 0 L 10 5 L 0 10 z" fill="var(--color-edge-neutral)" />
							</marker>
						</defs>

						<For each={props.board.edges}>
							{(edge) => {
								const boxOf = (id: string): Box | null => {
									const p = centres().get(id);
									if (!p) return null;
									const isLink = kindOf(id, props.kit) === "link";
									const w = isLink ? linkWidth(id) : NODE_W;
									const h = isLink ? LINK_H : NODE_H;
									return { x: p.x - w / 2, y: p.y - h / 2, w, h };
								};
								const geom = () => {
									const a = boxOf(edge.source);
									const b = boxOf(edge.target);
									if (!a || !b) return null;
									return edgeEndpoints(a, b);
								};
								const status = () => fragmentStatus(edge, props.kit);
								const colour = () =>
									status() === "closed"
										? "var(--color-edge-correct)"
										: "var(--color-edge-neutral)";

								return (
									<Show when={geom()}>
										{(g) => {
											return (
												<g>
													{/* fat invisible hit area: a 2px line is impossible to click */}
													<path
														d={curvePath(g(), 14)}
														fill="none"
														stroke="transparent"
														stroke-width={16}
														class="cursor-pointer"
														style={{ "pointer-events": "stroke" }}
														onClick={(ev) => {
															ev.stopPropagation();
															removeEdge(edge.id);
														}}
													/>
													<path
														d={curvePath(g(), 14)}
														fill="none"
														stroke={colour()}
														stroke-width={2}
														style={{ "pointer-events": "none" }}
														stroke-dasharray={status() === "open" ? "5 4" : undefined}
														marker-end={status() === "closed" ? "url(#arrow-closed)" : "url(#arrow-open)"}
													/>
												</g>
											);
										}}
									</Show>
								);
							}}
						</For>
					</svg>

					{/* nodes */}
					<For each={props.board.nodes}>
						{(node) => {
							const isLink = () => kindOf(node.id, props.kit) === "link";
							const isPending = () => pending() === node.id;
							return (
								<div
									onPointerDown={(e) => startMove(e, node.id)}
									onClick={(e) => {
										e.stopPropagation();
										// A drag suppresses the click so moving never draws a line.
										if (moved) {
											moved = false;
											return;
										}
										onNodeClick(node.id);
									}}
									onMouseEnter={() => setHover(node.id)}
									onMouseLeave={() => setHover(null)}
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
									class="absolute flex cursor-pointer select-none items-center justify-center px-2 py-1 text-center text-[11px] leading-tight"
									classList={{
										"rounded-full border border-primary/50 bg-primary/10 font-mono text-[10px] text-primary":
											isLink(),
										"border border-border bg-card": !isLink(),
										"ring-2 ring-primary": isPending(),
										"ring-1 ring-primary/40": hover() === node.id && !isPending(),
										"ring-2 ring-destructive/60": selected() === node.id,
									}}
								>
									{labelOf(node.id, props.kit)}
								</div>
							);
						}}
					</For>
					</div>
				</div>

				{/* canvas controls, in the spirit of kitbuild-cf's bottom toolbar */}
				<div class="mt-2 flex flex-wrap items-center gap-1 border border-border bg-card px-1 py-1 text-[11px]">
					<button
						type="button"
						onClick={autoLayout}
						disabled={props.board.nodes.length === 0}
						class="h-7 border border-border px-2 hover:bg-accent disabled:opacity-40"
						title="Arrange nodes automatically"
					>
						Auto-layout
					</button>
					<span class="mx-1 h-4 w-px bg-border" />
					<button
						type="button"
						onClick={() => zoomBy(1 / 1.2)}
						class="h-7 w-7 border border-border hover:bg-accent"
						title="Zoom out"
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
					>
						+
					</button>
					<button
						type="button"
						onClick={fitView}
						class="h-7 border border-border px-2 hover:bg-accent"
						title="Fit all nodes in view"
					>
						Fit
					</button>
					<span class="mx-1 h-4 w-px bg-border" />
					<button
						type="button"
						onClick={() => props.onChange(EMPTY_BOARD)}
						class="h-7 border border-destructive/40 px-2 text-destructive hover:bg-destructive/5"
					>
						Clear
					</button>
				</div>

				<div class="mt-2 flex flex-wrap items-center gap-2">
					<span class="text-[11px] text-muted-foreground">
						<Show
							when={pending()}
							fallback="Click a node to start a connection."
						>
							Connected from <strong>{labelOf(pending()!, props.kit)}</strong> — click another node
							(Esc to cancel).
						</Show>
					</span>

					<Show when={notice()}>
						<span class="border border-warning/40 bg-warning/10 px-2 py-0.5 text-[11px]">
							{notice()}
						</span>
					</Show>

					<div class="ml-auto flex gap-1">
						<Show when={hover() ?? selected()}>
							{(target) => (
								<button
									type="button"
									onClick={() => removeNode(target())}
									class="border border-destructive/40 px-2 py-0.5 text-[11px] text-destructive hover:bg-destructive/5"
								>
									Remove "{labelOf(target(), props.kit)}"
								</button>
							)}
						</Show>
					</div>
				</div>

				{/* edge list, so a mis-drawn line can be removed by name */}
				<Show when={props.board.edges.length > 0}>
					<div class="mt-2 flex flex-wrap gap-1">
						<For each={props.board.edges}>
							{(edge) => (
								<button
									type="button"
									onClick={() => removeEdge(edge.id)}
									title="Remove connection"
									class="border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:border-destructive hover:text-destructive"
								>
									{labelOf(edge.source, props.kit)} → {labelOf(edge.target, props.kit)} ×
								</button>
							)}
						</For>
					</div>
				</Show>
			</div>
		</div>
	);
}
