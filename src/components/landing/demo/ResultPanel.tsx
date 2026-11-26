import { ArrowRight, RotateCcw } from "lucide-react";
import { motion } from "motion/react";
import { EASE_OUT } from "../motion/Reveal";
import Confetti from "../motion/Confetti";
import { CELLS, type CellId, type QuestionOption } from "../content";
import { BUTTON_PRIMARY, FOCUS_RING } from "../SectionIntro";
import { TONE_CLASSES, withInlineCode } from "./shared";

/** Feedback for a checked answer. Rendered inside the Demo's persistent live region. */
export default function ResultPanel({
  cell,
  option,
  burst,
  isLast,
  onNext,
  onRetry,
}: {
  cell: CellId;
  option: QuestionOption;
  /** Changes on every check, so the confetti refires. */
  burst: number;
  isLast: boolean;
  onNext: () => void;
  onRetry: () => void;
}) {
  const tone = TONE_CLASSES[cell];

  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}
      transition={{ duration: 0.4, ease: EASE_OUT }}
      className="relative rounded-3xl border border-line bg-bg p-5 md:p-7"
    >
      {option.correct ? <Confetti key={burst} seed={burst} /> : null}
      <motion.span
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 20, delay: 0.1 }}
        className={`inline-flex rounded-full px-3 py-1 text-sm font-semibold ${tone.soft} ${tone.text}`}
      >
        {CELLS[cell].title}
      </motion.span>
      <p className="mt-4 text-lg text-ink">{withInlineCode(option.feedback)}</p>
      {cell === "miscon" ? (
        <p className="mt-3 border-l-4 border-miscon pl-3 text-muted">
          This is what bingung.id flags first: you were sure, so it isn&apos;t a guess. It&apos;s
          a belief to fix.
        </p>
      ) : null}
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="button" onClick={onNext} className={`${BUTTON_PRIMARY} group`}>
          {isLast ? "See my summary" : "Next question"}
          <ArrowRight
            size={18}
            aria-hidden
            className="transition-transform group-hover:translate-x-1"
          />
        </button>
        <button
          type="button"
          onClick={onRetry}
          className={`inline-flex items-center gap-1.5 rounded font-medium text-brand underline underline-offset-4 hover:text-brand-ink ${FOCUS_RING}`}
        >
          <RotateCcw size={16} aria-hidden />
          Try another answer
        </button>
      </div>
    </motion.div>
  );
}
