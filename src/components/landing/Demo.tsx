"use client";

import { useState } from "react";
import { CELLS, QUESTION, type CellId, type OptionId } from "./content";
import SampleTag from "./SampleTag";
import SectionIntro, { BUTTON_PRIMARY, FOCUS_RING, SECTION_CLASS } from "./SectionIntro";

// Literal class names so Tailwind can see them; never build these by interpolation.
const TONE_CLASSES: Record<CellId, { soft: string; text: string; ring: string }> = {
  mastery: { soft: "bg-mastery-soft", text: "text-mastery", ring: "ring-mastery" },
  lucky: { soft: "bg-lucky-soft", text: "text-lucky", ring: "ring-lucky" },
  miscon: { soft: "bg-miscon-soft", text: "text-miscon", ring: "ring-miscon" },
  notyet: { soft: "bg-notyet-soft", text: "text-notyet", ring: "ring-notyet" },
};

const MATRIX_ROWS: { label: string; cells: [CellId, CellId] }[] = [
  { label: "Correct", cells: ["mastery", "lucky"] },
  { label: "Wrong", cells: ["miscon", "notyet"] },
];

const CHOICE_LABEL =
  "flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-line bg-surface px-4 py-3 transition-colors hover:border-ink/40 has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand";

/** Feedback copy marks code with backticks; render those spans as inline code. */
function withInlineCode(text: string) {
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

export default function Demo() {
  const [choice, setChoice] = useState<OptionId | null>(null);
  const [sure, setSure] = useState<boolean | null>(null);
  const [checked, setChecked] = useState(false);

  const option = QUESTION.options.find((o) => o.id === choice) ?? null;
  const cell: CellId | null =
    checked && option && sure !== null
      ? option.correct
        ? sure
          ? "mastery"
          : "lucky"
        : sure
          ? "miscon"
          : "notyet"
      : null;

  function pickAnswer(id: OptionId) {
    setChoice(id);
    setChecked(false);
  }

  function pickSure(value: boolean) {
    setSure(value);
    setChecked(false);
  }

  function reset() {
    setChoice(null);
    setSure(null);
    setChecked(false);
  }

  return (
    <section id="demo" className={SECTION_CLASS}>
      <SectionIntro eyebrow="Try it" title="Answer like a student would.">
        Pick an answer, then tell us how sure you are.
      </SectionIntro>

      <div className="mt-12 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <form
          className="min-w-0 rounded-3xl border border-line bg-bg p-5 md:p-7"
          onSubmit={(e) => {
            e.preventDefault();
            if (choice && sure !== null) setChecked(true);
          }}
        >
          <div className="relative">
            <span className="absolute right-3 top-3 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white">
              {QUESTION.language}
            </span>
            <pre className="overflow-x-auto rounded-2xl bg-ink p-5 pr-20 font-mono text-sm text-white md:text-base">
              <code>{QUESTION.code}</code>
            </pre>
          </div>
          <p className="mt-5 text-lg font-semibold text-ink">{QUESTION.prompt}</p>

          <fieldset className="mt-3">
            <legend className="sr-only">Answer</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {QUESTION.options.map((o) => (
                <label key={o.id} className={`${CHOICE_LABEL} font-mono`}>
                  <input
                    type="radio"
                    name="answer"
                    value={o.id}
                    checked={choice === o.id}
                    onChange={() => pickAnswer(o.id)}
                    className="peer sr-only"
                  />
                  <span className="grid size-6 shrink-0 place-items-center rounded-full border border-line bg-surface font-sans text-xs font-semibold uppercase text-muted">
                    {o.id}
                  </span>
                  {o.label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="mt-6">
            <legend className="font-semibold text-ink">How sure are you?</legend>
            <div className="mt-3 flex flex-wrap gap-3">
              {[
                { value: true, label: "I'm sure" },
                { value: false, label: "Just guessing" },
              ].map((c) => (
                <label key={c.label} className={`${CHOICE_LABEL} rounded-full py-2 text-sm font-medium`}>
                  <input
                    type="radio"
                    name="confidence"
                    value={String(c.value)}
                    checked={sure === c.value}
                    onChange={() => pickSure(c.value)}
                    className="peer sr-only"
                  />
                  {c.label}
                </label>
              ))}
            </div>
          </fieldset>

          <button
            type="submit"
            disabled={!choice || sure === null}
            className={`${BUTTON_PRIMARY} mt-7 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-ink`}
          >
            Check my answer
          </button>
        </form>

        <div className="min-w-0 rounded-3xl border border-line bg-bg p-4 md:p-7">
          <div className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] gap-2 sm:gap-3">
            <span />
            <span className="text-center text-sm font-semibold text-muted">Sure</span>
            <span className="text-center text-sm font-semibold text-muted">Unsure</span>
            {MATRIX_ROWS.map((row) => (
              <div key={row.label} className="contents">
                <span className="self-center text-sm font-semibold text-muted [writing-mode:vertical-rl] rotate-180 sm:[writing-mode:horizontal-tb] sm:rotate-0">
                  {row.label}
                </span>
                {row.cells.map((id) => {
                  const tone = TONE_CLASSES[CELLS[id].tone];
                  const active = cell === id;
                  const dimmed = cell !== null && !active;
                  return (
                    <div
                      key={id}
                      data-cell={id}
                      className={`rounded-2xl p-3 sm:p-4 transition duration-300 motion-reduce:transition-none ${tone.soft} ${
                        active ? `scale-[1.03] shadow-lg ring-2 ${tone.ring}` : ""
                      } ${dimmed ? "opacity-40" : ""}`}
                    >
                      <p className={`font-display text-base font-bold hyphens-auto sm:text-lg ${tone.text}`}>
                        {CELLS[id].title}
                      </p>
                      <p className="mt-1 text-sm text-ink">{CELLS[id].body}</p>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div role="status" aria-live="polite" className="mt-6">
        {cell && option ? (
          <div className="rounded-3xl border border-line bg-bg p-5 md:p-7">
            <span
              className={`inline-flex rounded-full px-3 py-1 text-sm font-semibold ${TONE_CLASSES[cell].soft} ${TONE_CLASSES[cell].text}`}
            >
              {CELLS[cell].title}
            </span>
            <p className="mt-4 text-lg text-ink">{withInlineCode(option.feedback)}</p>
            {cell === "miscon" ? (
              <p className="mt-3 text-muted">
                This is what bingung.id flags first: you were sure, so it isn&apos;t a guess.
                It&apos;s a belief to fix.
              </p>
            ) : null}
            <button
              type="button"
              onClick={reset}
              className={`mt-5 rounded font-medium text-brand underline underline-offset-4 hover:text-brand-ink ${FOCUS_RING}`}
            >
              Try another answer
            </button>
          </div>
        ) : null}
      </div>

      <div className="mt-6">
        <SampleTag>Interactive illustration, not the real app. Nothing you choose is saved.</SampleTag>
      </div>
    </section>
  );
}
