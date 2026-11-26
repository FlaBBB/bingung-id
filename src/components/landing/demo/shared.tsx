import { motion } from "motion/react";
import type { CellId, OptionId } from "../content";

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
      <code key={i} className="rounded bg-line/70 px-1.5 py-0.5 font-mono text-[0.9em]">
        {part}
      </code>
    ) : (
      part
    ),
  );
}

/** Per-question marker; the shared layoutId makes it fly between the dock and matrix cells. */
export function Marker({ q, emphasis }: { q: number; emphasis: boolean }) {
  return (
    <motion.span
      layoutId={`demo-marker-${q}`}
      transition={{ type: "spring", stiffness: 420, damping: 32 }}
      aria-hidden
      className={`inline-flex h-7 items-center rounded-full px-2.5 font-mono text-xs font-semibold ${
        emphasis
          ? "bg-ink text-white shadow-md ring-2 ring-lime"
          : "border border-line bg-surface text-ink"
      }`}
    >
      Q{q + 1}
    </motion.span>
  );
}
