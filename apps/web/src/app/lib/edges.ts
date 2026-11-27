/**
 * Edge geometry for the board.
 *
 * A line drawn centre-to-centre looks wrong: it enters the node box and hides
 * behind it. The fix is the one kitbuild-cf uses in `floating-edge-utils.ts`:
 * intersect the line with each node's rectangle, and draw between those two
 * points.
 *
 * Edges are straight on purpose. User studies on node-link diagrams keep
 * finding curved edges slower and less accurate than straight ones, even when
 * participants prefer the look (Xu et al. 2012; Couch 2015; Holten & van Wijk
 * 2009), so the board uses straight lines with a small chevron for direction.
 */

export type Box = { x: number; y: number; w: number; h: number };

export type Point = { x: number; y: number };

export type EdgePoints = { sx: number; sy: number; tx: number; ty: number };

export function centre(box: Box): Point {
	return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

/**
 * Where the ray from the box centre towards `target` leaves the rectangle.
 * Compare the ray's slope with the box's corner slope to decide whether it
 * exits through a vertical or a horizontal side.
 */
export function boxIntersection(box: Box, target: Point): Point {
	const c = centre(box);
	const w = box.w / 2;
	const h = box.h / 2;

	const dx = target.x - c.x;
	const dy = target.y - c.y;

	if (dx === 0 && dy === 0) return { x: c.x, y: c.y - h };

	const slope = Math.abs(dy / dx);
	const cornerSlope = h / w;

	if (slope <= cornerSlope) {
		// exits left or right
		const x = dx > 0 ? box.x + box.w : box.x;
		const y = c.y + (dy * w) / Math.abs(dx);
		return { x, y };
	}

	// exits top or bottom
	const x = c.x + (dx * h) / Math.abs(dy);
	const y = dy > 0 ? box.y + box.h : box.y;
	return { x, y };
}

/** Start and end points for an edge between two boxes. */
export function edgeEndpoints(source: Box, target: Box): EdgePoints {
	const s = boxIntersection(source, centre(target));
	const t = boxIntersection(target, centre(source));
	return { sx: s.x, sy: s.y, tx: t.x, ty: t.y };
}

/** SVG path for a straight edge. */
export function straightPath(e: EdgePoints): string {
	return `M ${e.sx},${e.sy} L ${e.tx},${e.ty}`;
}
