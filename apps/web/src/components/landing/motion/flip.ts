import { animate } from "motion";
import { prefersReducedMotion } from "./reducedMotion";

const SPRING = { type: "spring", stiffness: 260, damping: 28 } as const;

/**
 * FLIP layout animation (the Solid stand-in for framer's `layoutId`). Every element under `root`
 * with a `data-flip="<id>"` attribute that exists before and after `mutate()` glides from its old
 * box to its new one, even if `mutate` replaced the DOM node. `mutate` must update the DOM
 * synchronously (setting Solid signals outside `batch`/transitions does).
 */
export function flip(root: HTMLElement, mutate: () => void, options: { scale?: boolean } = {}) {
  if (prefersReducedMotion()) {
    mutate();
    return;
  }
  const before = new Map<string, DOMRect>();
  for (const el of root.querySelectorAll<HTMLElement>("[data-flip]")) {
    before.set(el.dataset.flip!, el.getBoundingClientRect());
  }
  mutate();
  for (const el of root.querySelectorAll<HTMLElement>("[data-flip]")) {
    const prev = before.get(el.dataset.flip!);
    if (!prev) continue;
    const next = el.getBoundingClientRect();
    const dx = prev.left - next.left;
    const dy = prev.top - next.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && prev.width === next.width) continue;
    if (options.scale && next.width > 0 && next.height > 0) {
      el.style.transformOrigin = "top left";
      animate(
        el,
        { x: [dx, 0], y: [dy, 0], scaleX: [prev.width / next.width, 1], scaleY: [prev.height / next.height, 1] },
        SPRING,
      );
    } else {
      animate(el, { x: [dx, 0], y: [dy, 0] }, SPRING);
    }
  }
}
