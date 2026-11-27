/**
 * Edge geometry for the board.
 *
 * A line drawn centre-to-centre looks wrong: it enters the node box and hides
 * behind it. The fix is the one kitbuild-cf uses in `floating-edge-utils.ts`:
 * intersect the line with each node's rectangle, and draw between those two
 * points. Ported to plain maths here (no React, no React Flow types).
 */

export type Box = { x: number; y: number; w: number; h: number };

export type Point = { x: number; y: number };

export function centre(box: Box): Point {
	return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

/**
 * Where the ray from the box centre towards `target` leaves the rectangle.
 * Mirrors getNodeIntersection(): compare the ray's slope with the box's corner
 * slope to decide whether it exits through a vertical or a horizontal side.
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
export function edgeEndpoints(source: Box, target: Box): { sx: number; sy: number; tx: number; ty: number } {
	const s = boxIntersection(source, centre(target));
	const t = boxIntersection(target, centre(source));
	return { sx: s.x, sy: s.y, tx: t.x, ty: t.y };
}

/**
 * Control point for a quadratic curve. Mirrors getQuadraticControlPoint():
 * offset along the normal, clamped so short edges do not bow absurdly.
 */
export function controlPoint(
	e: { sx: number; sy: number; tx: number; ty: number },
	curveOffset: number,
): Point {
	const dx = e.tx - e.sx;
	const dy = e.ty - e.sy;
	const length = Math.hypot(dx, dy);

	if (length === 0 || curveOffset === 0) {
		return { x: (e.sx + e.tx) / 2, y: (e.sy + e.ty) / 2 };
	}

	const nx = -dy / length;
	const ny = dx / length;
	const mx = (e.sx + e.tx) / 2;
	const my = (e.sy + e.ty) / 2;

	const maxOffset = Math.max(12, length * 0.35);
	const clamped = Math.max(-maxOffset, Math.min(maxOffset, curveOffset));

	return { x: mx + nx * clamped, y: my + ny * clamped };
}

/** SVG path for a quadratic edge, bowed slightly so parallel lines stay distinct. */
export function curvePath(
	e: { sx: number; sy: number; tx: number; ty: number },
	curveOffset = 14,
): string {
	const c = controlPoint(e, curveOffset);
	return `M ${e.sx},${e.sy} Q ${c.x},${c.y} ${e.tx},${e.ty}`;
}

/** Midpoint of the quadratic curve, where a direction arrow is placed. */
export function curveMidpoint(
	e: { sx: number; sy: number; tx: number; ty: number },
	curveOffset = 14,
): Point {
	const c = controlPoint(e, curveOffset);
	const t = 0.5;
	const mt = 1 - t;
	return {
		x: mt * mt * e.sx + 2 * mt * t * c.x + t * t * e.tx,
		y: mt * mt * e.sy + 2 * mt * t * c.y + t * t * e.ty,
	};
}

/** Angle of the tangent at the curve midpoint, for rotating the arrow head. */
export function curveMidAngle(
	e: { sx: number; sy: number; tx: number; ty: number },
	curveOffset = 14,
): number {
	const c = controlPoint(e, curveOffset);
	// derivative at t = 0.5 of the quadratic Bezier
	const dx = e.tx - c.x;
	const dy = e.ty - c.y;
	return (Math.atan2(dy, dx) * 180) / Math.PI;
}
