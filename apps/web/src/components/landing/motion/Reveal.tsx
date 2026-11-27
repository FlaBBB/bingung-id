import { animate, inView } from "motion";
import { onCleanup, onMount, untrack, type JSX, type ParentProps } from "solid-js";
import { prefersReducedMotion } from "./reducedMotion";

export const EASE_OUT = [0.22, 1, 0.36, 1] as const;

/**
 * Fades and lifts its children into place the first time they scroll into view.
 * Under reduced motion the content is simply shown.
 */
export default function Reveal(
  props: ParentProps<{ class?: string; delay?: number; y?: number; style?: JSX.CSSProperties }>,
) {
  let el!: HTMLDivElement;
  const reduced = prefersReducedMotion();
  const y = untrack(() => props.y ?? 28); // read once: the entrance runs once

  onMount(() => {
    if (reduced) return;
    const stop = inView(
      el,
      () => {
        animate(
          el,
          { opacity: [0, 1], y: [y, 0] },
          { duration: 0.7, delay: props.delay ?? 0, ease: EASE_OUT },
        );
        stop(); // once
      },
      { amount: 0.2 },
    );
    onCleanup(stop);
  });

  return (
    <div
      ref={el}
      class={props.class}
      style={reduced ? props.style : { ...props.style, opacity: 0, transform: `translateY(${y}px)` }}
    >
      {props.children}
    </div>
  );
}
