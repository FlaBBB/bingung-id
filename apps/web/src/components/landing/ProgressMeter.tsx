import { animate, inView } from "motion";
import { For, onCleanup, onMount } from "solid-js";
import { EASE_OUT } from "./motion/Reveal";
import { prefersReducedMotion } from "./motion/reducedMotion";

/** Segmented bar of roadmap items: done / building / later, filling in on view. */
export default function ProgressMeter(props: { done: number; next: number; later: number }) {
  let ref!: HTMLDivElement;
  const bars: HTMLDivElement[] = [];
  const reduced = prefersReducedMotion();
  const total = () => props.done + props.next + props.later;
  const segments = () => [
    { n: props.done, cls: "bg-mastery", label: "done" },
    {
      n: props.next,
      cls: "bg-lucky/70 bg-[repeating-linear-gradient(45deg,transparent_0_6px,rgb(255_255_255/0.35)_6px_12px)]",
      label: "building now",
    },
    { n: props.later, cls: "bg-line", label: "later" },
  ];

  onMount(() => {
    if (reduced) return;
    const stop = inView(
      ref,
      () => {
        segments().forEach((s, i) => {
          animate(
            bars[i],
            { flexGrow: [0.0001, s.n] },
            { duration: 1, delay: 0.15 + i * 0.25, ease: EASE_OUT },
          );
        });
        stop(); // once
      },
      { amount: 0.6 },
    );
    onCleanup(stop);
  });

  return (
    <div ref={ref}>
      <p class="text-sm text-muted">
        <span class="font-semibold text-ink">
          {props.done} of {total()}
        </span>{" "}
        roadmap items done
      </p>
      <div
        role="img"
        aria-label={`${props.done} of ${total()} roadmap items done, ${props.next} being built, ${props.later} later`}
        class="mt-3 flex h-3 gap-1 overflow-hidden rounded-full"
      >
        <For each={segments()}>
          {(s, i) => (
            <div
              ref={(el) => (bars[i()] = el)}
              class={`h-full rounded-full ${s.cls}`}
              style={{ "flex-basis": "0", "flex-grow": String(reduced ? s.n : 0.0001) }}
            />
          )}
        </For>
      </div>
    </div>
  );
}
