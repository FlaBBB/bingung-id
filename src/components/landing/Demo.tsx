"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { QUESTIONS, cellFor, type OptionId } from "./content";
import Matrix from "./demo/Matrix";
import QuestionStep from "./demo/QuestionStep";
import ResultPanel from "./demo/ResultPanel";
import { EMPTY_DRAFT, type Draft } from "./demo/shared";
import Stepper from "./demo/Stepper";
import Summary from "./demo/Summary";
import { EASE_OUT } from "./motion/Reveal";
import SampleTag from "./SampleTag";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

const SLIDE = {
  enter: (dir: number) => ({ opacity: 0, x: 48 * dir }),
  center: { opacity: 1, x: 0 },
  exit: (dir: number) => ({ opacity: 0, x: -48 * dir }),
};

/** Never mutated: `update` always maps to new objects. */
const FRESH_DRAFTS: readonly Draft[] = QUESTIONS.map(() => EMPTY_DRAFT);

export default function Demo() {
  const [drafts, setDrafts] = useState<readonly Draft[]>(FRESH_DRAFTS);
  const [step, setStep] = useState({ index: 0, dir: 1 });
  /** Counts checks so each one remounts the confetti. */
  const [checks, setChecks] = useState(0);
  const heading = useRef<HTMLHeadingElement | null>(null);
  /** Step whose heading should take focus when it mounts (after Next / jump / restart). */
  const focusStep = useRef<number | null>(null);

  const cells = drafts.map((d, i) => {
    const option = QUESTIONS[i].options.find((o) => o.id === d.choice);
    return d.checked && option && d.sure !== null ? cellFor(option.correct, d.sure) : null;
  });
  const summary = step.index >= QUESTIONS.length;
  const question = summary ? null : QUESTIONS[step.index];
  const draft = summary ? null : drafts[step.index];
  const cell = summary ? null : cells[step.index];
  const option = question?.options.find((o) => o.id === draft?.choice) ?? null;

  function update(i: number, patch: Partial<Draft>) {
    setDrafts((prev) => prev.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  }

  function goTo(index: number) {
    if (index === step.index) return;
    focusStep.current = index;
    setStep({ index, dir: index > step.index ? 1 : -1 });
  }

  function restart() {
    setDrafts(FRESH_DRAFTS);
    focusStep.current = 0;
    setStep({ index: 0, dir: -1 });
  }

  function headingRef(el: HTMLHeadingElement | null) {
    heading.current = el;
    if (el && focusStep.current === Number(el.dataset.step)) {
      focusStep.current = null;
      el.focus();
    }
  }

  return (
    <section id="demo" className={`${SECTION_CLASS} overflow-x-clip`}>
      <SectionIntro eyebrow="Try it" title="Answer like a student would." mark="student">
        Pick an answer, then tell us how sure you are.
      </SectionIntro>

      <div className="mt-12 grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <div className="min-w-0 rounded-3xl border border-line bg-bg p-5 md:p-7">
            <Stepper cells={cells} current={step.index} onJump={goTo} />
            <div className="mt-6">
              <AnimatePresence mode="wait" initial={false} custom={step.dir}>
                <motion.div
                  key={step.index}
                  custom={step.dir}
                  variants={SLIDE}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.3, ease: EASE_OUT }}
                >
                  {question && draft ? (
                    <QuestionStep
                      question={question}
                      index={step.index}
                      draft={draft}
                      headingRef={headingRef}
                      onAnswer={(id: OptionId) => update(step.index, { choice: id, checked: false })}
                      onSure={(sure) => update(step.index, { sure, checked: false })}
                      onCheck={() => {
                        update(step.index, { checked: true });
                        setChecks((n) => n + 1);
                      }}
                    />
                  ) : (
                    <Summary
                      drafts={drafts}
                      cells={cells}
                      headingRef={headingRef}
                      onRestart={restart}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          <div role="status" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              {cell && option ? (
                <ResultPanel
                  key={checks}
                  cell={cell}
                  option={option}
                  burst={checks}
                  isLast={step.index === QUESTIONS.length - 1}
                  onNext={() => goTo(step.index + 1)}
                  onRetry={() => {
                    update(step.index, EMPTY_DRAFT);
                    heading.current?.focus();
                  }}
                />
              ) : null}
            </AnimatePresence>
          </div>
        </div>

        <Matrix cells={cells} current={summary ? null : step.index} />
      </div>

      <div className="mt-6">
        <SampleTag>Interactive illustration, not the real app. Nothing you choose is saved.</SampleTag>
      </div>
    </section>
  );
}
