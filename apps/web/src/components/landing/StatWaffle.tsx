import { animate, inView, stagger } from "motion";
import { Index, onCleanup, onMount } from "solid-js";
import { prefersReducedMotion } from "./motion/reducedMotion";

const ON = "#6c4dff";
const OFF = "#e7e5de";

/** 10×10 waffle chart: `value` of 100 squares fill in one after another when scrolled into view. */
export default function StatWaffle(props: { value: number }) {
  let grid!: HTMLDivElement;
  const reduced = prefersReducedMotion();

  onMount(() => {
    if (reduced) return;
    const stop = inView(
      grid,
      () => {
        const on = Array.from(grid.children).slice(0, props.value);
        animate(
          on,
          { backgroundColor: [OFF, ON], scale: [0.4, 1.15, 1] },
          { duration: 0.35, delay: stagger(0.018, { startDelay: 0.25 }) },
        );
        stop(); // once
      },
      { amount: 0.5 },
    );
    onCleanup(stop);
  });

  return (
    <div ref={grid} aria-hidden="true" class="grid w-28 shrink-0 grid-cols-10 gap-[3px] sm:w-32">
      <Index each={Array.from({ length: 100 })}>
        {(_, i) => (
          <span
            class="block aspect-square rounded-[3px]"
            style={{ "background-color": reduced && i < props.value ? ON : OFF }}
          />
        )}
      </Index>
    </div>
  );
}
