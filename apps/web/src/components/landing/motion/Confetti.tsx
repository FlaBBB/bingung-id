import { animate } from "motion";
import { For, onMount, Show, untrack } from "solid-js";
import { prefersReducedMotion } from "./reducedMotion";

const COLORS = ["#6c4dff", "#d4f53c", "#12a150", "#3a7bd5", "#c27c00", "#e5484d"];

/** Deterministic hash noise in [0, 1). */
function noise(i: number, k: number, seed: number) {
  const v = Math.sin(i * 12.9898 + k * 78.233 + seed * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * One confetti burst from the centre of its (relatively positioned) parent. Re-mount it
 * (e.g. `<Show keyed when={burstId()}>`) to fire again. Renders nothing under reduced motion.
 */
export default function Confetti(props: { count?: number; seed?: number }) {
  const reduced = prefersReducedMotion();
  // Read once: a burst is fixed at mount; remount to fire a new one.
  const seed = untrack(() => props.seed ?? 1);
  const pieces = Array.from({ length: untrack(() => props.count ?? 36) }, (_, i) => {
    const angle = noise(i, 1, seed) * Math.PI * 2;
    const dist = 90 + noise(i, 2, seed) * 170;
    const round = noise(i, 6, seed) > 0.6;
    const w = 6 + noise(i, 4, seed) * 6;
    return {
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist - 60,
      rotate: noise(i, 3, seed) * 720 - 360,
      color: COLORS[i % COLORS.length],
      w,
      h: round ? w : 8 + noise(i, 5, seed) * 8,
      round,
      delay: noise(i, 7, seed) * 0.08,
    };
  });

  return (
    <Show when={!reduced}>
      <div
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 grid place-items-center overflow-visible"
      >
        <For each={pieces}>
          {(p) => {
            let el!: HTMLSpanElement;
            onMount(() => {
              animate(
                el,
                {
                  x: [0, p.x],
                  y: [0, p.y, p.y + 140],
                  opacity: [1, 1, 0],
                  rotate: [0, p.rotate],
                  scale: [0.6, 1],
                },
                { duration: 1.3, delay: p.delay, ease: [0.2, 0.7, 0.3, 1], times: [0, 0.55, 1] },
              );
            });
            return (
              <span
                ref={el}
                class="absolute"
                style={{
                  width: `${p.w}px`,
                  height: `${p.h}px`,
                  background: p.color,
                  "border-radius": p.round ? "999px" : "2px",
                }}
              />
            );
          }}
        </For>
      </div>
    </Show>
  );
}
