import { RotateCcw } from "lucide-react";
import { motion } from "motion/react";
import type { Ref } from "react";
import { EASE_OUT } from "../motion/Reveal";
import { CELLS, QUESTIONS, type CellId } from "../content";
import { BUTTON_PRIMARY } from "../SectionIntro";
import { TONE_CLASSES, type Draft } from "./shared";

/** End screen: one row per question with the visitor's cell and, when wrong, the misconception. */
export default function Summary({
  drafts,
  cells,
  headingRef,
  onRestart,
}: {
  drafts: readonly Draft[];
  cells: readonly (CellId | null)[];
  headingRef: Ref<HTMLHeadingElement>;
  onRestart: () => void;
}) {
  const correct = cells.filter((c) => c === "mastery" || c === "lucky").length;
  const confidentMistakes = cells.filter((c) => c === "miscon").length;

  return (
    <div>
      <h3
        ref={headingRef}
        data-step={QUESTIONS.length}
        tabIndex={-1}
        className="font-display text-3xl font-bold tracking-tight text-ink outline-none"
      >
        Your sample profile
      </h3>
      <p className="mt-2 text-muted">
        {correct} of {QUESTIONS.length} correct · {confidentMistakes} confident{" "}
        {confidentMistakes === 1 ? "mistake" : "mistakes"}
      </p>

      <ul className="mt-6 grid gap-3">
        {QUESTIONS.map((q, i) => {
          const cell = cells[i];
          const option = q.options.find((o) => o.id === drafts[i].choice);
          if (!cell || !option) return null;
          const tone = TONE_CLASSES[cell];
          return (
            <motion.li
              key={q.topic}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.1 + i * 0.12, ease: EASE_OUT }}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-surface px-4 py-3"
            >
              <span className="font-mono text-xs font-semibold text-muted">Q{i + 1}</span>
              <span className="font-semibold text-ink">{q.topic}</span>
              <span
                className={`ml-auto rounded-full px-2.5 py-0.5 text-sm font-semibold ${tone.soft} ${tone.text}`}
              >
                {CELLS[cell].title}
              </span>
              {option.misconception ? (
                <span className="basis-full text-sm text-muted">
                  Likely misconception:{" "}
                  <span className="font-medium text-ink">{option.misconception}</span>
                </span>
              ) : null}
            </motion.li>
          );
        })}
      </ul>

      <p className="mt-5 text-sm text-muted">
        In the planned app, your lecturer would only see answers like these anonymously, grouped
        by topic across the whole class. This breakdown would stay private to you.
      </p>

      <button type="button" onClick={onRestart} className={`${BUTTON_PRIMARY} mt-6`}>
        <RotateCcw size={18} aria-hidden />
        Start over
      </button>
    </div>
  );
}
