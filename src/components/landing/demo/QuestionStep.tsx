import { Check, X } from "lucide-react";
import { motion } from "motion/react";
import type { Ref } from "react";
import type { OptionId, Question } from "../content";
import { BUTTON_PRIMARY } from "../SectionIntro";
import { CHOICE_LABEL, type Draft } from "./shared";

const CONFIDENCE = [
  { value: true, label: "I'm sure" },
  { value: false, label: "Just guessing" },
] as const;

/** One demo question: code, answer radios, confidence radios and the check button. */
export default function QuestionStep({
  question,
  index,
  draft,
  headingRef,
  onAnswer,
  onSure,
  onCheck,
}: {
  question: Question;
  index: number;
  draft: Draft;
  headingRef: Ref<HTMLHeadingElement>;
  onAnswer: (id: OptionId) => void;
  onSure: (sure: boolean) => void;
  onCheck: () => void;
}) {
  const ready = draft.choice !== null && draft.sure !== null;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onCheck();
      }}
    >
      <div className="relative">
        <span className="absolute right-3 top-3 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white">
          {question.language}
        </span>
        <pre className="overflow-x-auto rounded-2xl bg-ink p-5 pr-20 font-mono text-sm text-white md:text-base">
          <code>{question.code}</code>
        </pre>
      </div>
      <h3
        ref={headingRef}
        data-step={index}
        tabIndex={-1}
        className="mt-5 text-lg font-semibold text-ink outline-none"
      >
        <span className="sr-only">
          Question {index + 1}, {question.topic}:{" "}
        </span>
        {question.prompt}
      </h3>

      <fieldset className="mt-3">
        <legend className="sr-only">Answer</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {question.options.map((o) => {
            const verdict = draft.checked && draft.choice === o.id;
            return (
              <motion.label
                key={o.id}
                whileTap={{ scale: 0.98 }}
                className={`${CHOICE_LABEL} min-w-0 font-mono`}
              >
                <input
                  type="radio"
                  name={`answer-${index}`}
                  value={o.id}
                  checked={draft.choice === o.id}
                  onChange={() => onAnswer(o.id)}
                  className="peer sr-only"
                />
                <span className="grid size-6 shrink-0 place-items-center rounded-full border border-line bg-surface font-sans text-xs font-semibold uppercase text-muted">
                  {o.id}
                </span>
                <span className="min-w-0 break-words">{o.label}</span>
                {verdict ? (
                  <motion.span
                    initial={{ scale: 0, rotate: -45 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: "spring", stiffness: 500, damping: 22 }}
                    className={`ml-auto grid size-6 shrink-0 place-items-center rounded-full text-white ${
                      o.correct ? "bg-mastery" : "bg-miscon"
                    }`}
                  >
                    {o.correct ? (
                      <Check size={14} strokeWidth={3} aria-hidden />
                    ) : (
                      <X size={14} strokeWidth={3} aria-hidden />
                    )}
                    <span className="sr-only">{o.correct ? "correct" : "wrong"}</span>
                  </motion.span>
                ) : null}
              </motion.label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="mt-6">
        <legend className="font-semibold text-ink">How sure are you?</legend>
        <div className="mt-3 flex flex-wrap gap-3">
          {CONFIDENCE.map((c) => (
            <motion.label
              key={c.label}
              whileTap={{ scale: 0.96 }}
              className={`${CHOICE_LABEL} rounded-full py-2 text-sm font-medium`}
            >
              <input
                type="radio"
                name={`confidence-${index}`}
                value={String(c.value)}
                checked={draft.sure === c.value}
                onChange={() => onSure(c.value)}
                className="peer sr-only"
              />
              {c.label}
            </motion.label>
          ))}
        </div>
      </fieldset>

      <button
        type="submit"
        disabled={!ready}
        className={`${BUTTON_PRIMARY} mt-7 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-ink`}
      >
        Check my answer
      </button>
    </form>
  );
}
