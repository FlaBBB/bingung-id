import { animate, press } from "motion";
import { onCleanup } from "solid-js";
import type { CellId, OptionId } from "../content";
import { prefersReducedMotion } from "../motion/reducedMotion";

/** One question's in-progress answer. The resulting cell is always derived, never stored. */
export type Draft = { choice: OptionId | null; sure: boolean | null; checked: boolean };

export const EMPTY_DRAFT: Draft = { choice: null, sure: null, checked: false };

// Literal class names so Tailwind can see them; never build these by interpolation.
export const TONE_CLASSES: Record<
  CellId,
  { soft: string; text: string; ring: string; solid: string }
> = {
  mastery: {
    soft: "bg-mastery-soft",
    text: "text-mastery",
    ring: "ring-mastery",
    solid: "bg-mastery",
  },
  lucky: { soft: "bg-lucky-soft", text: "text-lucky", ring: "ring-lucky", solid: "bg-lucky" },
  miscon: {
    soft: "bg-miscon-soft",
    text: "text-miscon",
    ring: "ring-miscon",
    solid: "bg-miscon",
  },
  notyet: {
    soft: "bg-notyet-soft",
    text: "text-notyet",
    ring: "ring-notyet",
    solid: "bg-notyet",
  },
};

export const CHOICE_LABEL =
  "flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-line bg-surface px-4 py-3 transition-colors hover:border-ink/40 has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand";

/** Feedback copy marks code with backticks; render those spans as inline code. */
export function withInlineCode(text: string) {
  return text.split("`").map((part, i) =>
    i % 2 === 1 ? (
      <code class="rounded bg-line/70 px-1.5 py-0.5 font-mono text-[0.9em]">{part}</code>
    ) : (
      part
    ),
  );
}

const TAP_SPRING = { type: "spring", stiffness: 500, damping: 25 } as const;

/** framer's `whileTap={{ scale }}`: use as a `ref` callback. Off under reduced motion. */
export function tapScale(scale: number) {
  return (el: HTMLElement) => {
    if (prefersReducedMotion()) return;
    const stop = press(el, (target) => {
      animate(target, { scale }, TAP_SPRING);
      return () => animate(target, { scale: 1 }, TAP_SPRING);
    });
    onCleanup(stop);
  };
}

/**
 * Per-question marker. Its `data-flip` id lets `flip()` (run by the Demo around every state
 * change) make it fly between the dock and matrix cells, like framer's shared `layoutId`.
 */
export function Marker(props: { q: number; emphasis: boolean }) {
  return (
    <span
      data-flip={`demo-marker-${props.q}`}
      aria-hidden="true"
      class={`inline-flex h-7 items-center rounded-full px-2.5 font-mono text-xs font-semibold ${
        props.emphasis
          ? "bg-ink text-white shadow-md ring-2 ring-lime"
          : "border border-line bg-surface text-ink"
      }`}
    >
      Q{props.q + 1}
    </span>
  );
}
