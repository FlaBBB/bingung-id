import { animate } from "motion";
import type { ParentProps } from "solid-js";
import { prefersReducedMotion } from "./reducedMotion";

const SPRING = { type: "spring", stiffness: 220, damping: 15, mass: 0.4 } as const;

/** Pulls its child a little toward a fine pointer, then springs back on leave. */
export default function Magnetic(props: ParentProps<{ strength?: number; class?: string }>) {
  const reduced = prefersReducedMotion();

  function onMove(e: PointerEvent & { currentTarget: HTMLSpanElement }) {
    if (reduced || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    const k = props.strength ?? 0.35;
    animate(
      e.currentTarget,
      { x: (e.clientX - (r.left + r.width / 2)) * k, y: (e.clientY - (r.top + r.height / 2)) * k },
      SPRING,
    );
  }

  function onLeave(e: PointerEvent & { currentTarget: HTMLSpanElement }) {
    if (reduced) return;
    animate(e.currentTarget, { x: 0, y: 0 }, SPRING);
  }

  return (
    <span class={props.class ?? "inline-flex"} onPointerMove={onMove} onPointerLeave={onLeave}>
      {props.children}
    </span>
  );
}
