import { animate, inView } from "motion";
import { onCleanup, onMount } from "solid-js";
import { prefersReducedMotion } from "./reducedMotion";

/**
 * Counts from 0 to `value` once it scrolls into view, writing straight to the DOM.
 * Under reduced motion it just shows the value.
 */
export default function CountUp(props: { value: number; suffix?: string; duration?: number }) {
  let el!: HTMLSpanElement;
  const reduced = prefersReducedMotion();
  const text = (n: number) => `${n}${props.suffix ?? ""}`;

  onMount(() => {
    if (reduced) return;
    const stop = inView(
      el,
      () => {
        animate(0, props.value, {
          duration: props.duration ?? 1.6,
          ease: [0.16, 1, 0.3, 1],
          onUpdate: (v) => {
            el.textContent = text(Math.round(v));
          },
        });
        stop(); // once
      },
      { amount: 0.6 },
    );
    onCleanup(stop);
  });

  return (
    <span ref={el} class="tabular-nums">
      {text(reduced ? props.value : 0)}
    </span>
  );
}
