import { motion } from "motion/react";
import { CELLS, QUESTIONS, type CellId } from "../content";
import { FOCUS_RING } from "../SectionIntro";
import { TONE_CLASSES } from "./shared";

/** "Question n of 3" header with one segment per question, coloured by its resulting cell. */
export default function Stepper({
  cells,
  current,
  onJump,
}: {
  cells: readonly (CellId | null)[];
  /** Index on screen; QUESTIONS.length means the summary. */
  current: number;
  onJump: (index: number) => void;
}) {
  const total = QUESTIONS.length;
  const summary = current >= total;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">
          {summary ? "Your summary" : `Question ${current + 1} of ${total}`}
        </p>
        {summary ? null : (
          <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-ink">
            {QUESTIONS[current].topic}
          </span>
        )}
      </div>
      <ol aria-label="Questions" className="mt-3 flex gap-2">
        {QUESTIONS.map((q, i) => {
          const cell = cells[i];
          // A question opens once every earlier one has been checked.
          const reachable = cells.slice(0, i).every((c) => c !== null);
          const here = i === current;
          const fill = cell
            ? TONE_CLASSES[cell].solid
            : here
              ? "bg-ink"
              : "bg-line";
          return (
            <li key={q.topic} className="relative flex-1">
              <button
                type="button"
                disabled={!reachable}
                onClick={() => onJump(i)}
                aria-current={here ? "step" : undefined}
                aria-label={`Question ${i + 1}, ${q.topic}: ${cell ? CELLS[cell].title : "not answered yet"}`}
                className={`flex h-6 w-full cursor-pointer items-center rounded-full disabled:cursor-not-allowed ${FOCUS_RING}`}
              >
                <span
                  className={`h-2 w-full rounded-full transition-colors duration-300 motion-reduce:transition-none ${fill}`}
                />
              </button>
              {here ? (
                <motion.span
                  layoutId="demo-step-dot"
                  aria-hidden
                  className="absolute inset-x-0 -bottom-1.5 mx-auto size-1.5 rounded-full bg-brand"
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
