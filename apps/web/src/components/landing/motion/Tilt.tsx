import { animate } from "motion";
import type { ParentProps } from "solid-js";
import { prefersReducedMotion } from "./reducedMotion";

const SPRING = { type: "spring", stiffness: 150, damping: 18 } as const;

/** 3D tilt toward a fine pointer. `max` is the tilt in degrees at the edges. */
export default function Tilt(props: ParentProps<{ class?: string; max?: number }>) {
  let inner!: HTMLDivElement;
  const reduced = prefersReducedMotion();

  function onMove(e: PointerEvent & { currentTarget: HTMLDivElement }) {
    if (reduced || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    const max = props.max ?? 8;
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    animate(inner, { rotateY: px * 2 * max, rotateX: -py * 2 * max }, SPRING);
  }

  function onLeave() {
    if (reduced) return;
    animate(inner, { rotateX: 0, rotateY: 0 }, SPRING);
  }

  return (
    <div
      class={props.class}
      style={{ perspective: "1200px" }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      <div ref={inner} class="h-full" style={{ "transform-style": "preserve-3d" }}>
        {props.children}
      </div>
    </div>
  );
}
