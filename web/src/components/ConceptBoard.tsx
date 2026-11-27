import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import {
	type BoardState,
	EMPTY_BOARD,
	fragmentStatus,
	kindOf,
	labelOf,
} from "@/lib/board";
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

export default function ConceptBoard(props: Props) {
	const [pending, setPending] = createSignal<string | null>(null);
	const [hover, setHover] = createSignal<string | null>(null);
	const [notice, setNotice] = createSignal<string | null>(null);
	let canvas: HTMLDivElement | undefined;

	const placed = createMemo(() => new Set(props.board.nodes.map((n) => n.id)));

	const parts = createMemo(() => ({
		concepts: props.kit.concepts.filter((c) => !placed().has(c.id)),
		links: props.kit.links.filter((l) => !placed().has(l.id)),
	}));

	const centres = createMemo(() => {
		const m = new Map<string, { x: number; y: number }>();
		for (const n of props.board.nodes) m.set(n.id, { x: n.x, y: n.y });
		return m;
	});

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
			if (inside) addNode(id, ev.clientX - rect.left, ev.clientY - rect.top);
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
			moveNode(
				id,
				Math.min(rect.width, Math.max(0, origin.x + dx)),
				Math.min(rect.height, Math.max(0, origin.y + dy)),
			);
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
			if (e.key === "Escape") setPending(null);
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
					<Show when={props.board.nodes.length === 0}>
						<div class="pointer-events-none absolute inset-0 grid place-items-center text-xs text-muted-foreground">
							Drag parts here, then click two nodes to connect them
						</div>
					</Show>

					{/* edges */}
					<svg class="pointer-events-none absolute inset-0 size-full">
						<For each={props.board.edges}>
							{(edge) => {
								const a = () => centres().get(edge.source);
								const b = () => centres().get(edge.target);
								const status = () => fragmentStatus(edge, props.kit);
								return (
									<Show when={a() && b()}>
										<line
											x1={a()!.x}
											y1={a()!.y}
											x2={b()!.x}
											y2={b()!.y}
											stroke={
												status() === "closed"
													? "var(--color-edge-correct)"
													: "var(--color-edge-neutral)"
											}
											stroke-width={2}
											stroke-dasharray={status() === "open" ? "4 4" : undefined}
										/>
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
									style={{
										left: `${node.x - NODE_W / 2}px`,
										top: `${node.y - NODE_H / 2}px`,
										width: `${NODE_W}px`,
										"min-height": `${NODE_H}px`,
									}}
									class="absolute flex cursor-pointer select-none items-center justify-center px-2 py-1 text-center text-[11px] leading-tight"
									classList={{
										"rounded-full border border-primary/50 bg-primary/10 font-mono text-[10px] text-primary":
											isLink(),
										"border border-border bg-card": !isLink(),
										"ring-2 ring-primary": isPending(),
										"ring-1 ring-primary/40": hover() === node.id && !isPending(),
									}}
								>
									{labelOf(node.id, props.kit)}
								</div>
							);
						}}
					</For>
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
						<Show when={hover()}>
							<button
								type="button"
								onClick={() => removeNode(hover()!)}
								class="border border-destructive/40 px-2 py-0.5 text-[11px] text-destructive"
							>
								Remove "{labelOf(hover()!, props.kit)}"
							</button>
						</Show>
						<button
							type="button"
							onClick={() => props.onChange(EMPTY_BOARD)}
							class="border border-border px-2 py-0.5 text-[11px] hover:bg-accent"
						>
							Clear board
						</button>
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
