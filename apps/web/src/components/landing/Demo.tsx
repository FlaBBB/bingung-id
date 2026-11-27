import { animate } from "motion";
import { batch, createMemo, createSignal, onMount, Show } from "solid-js";
import { QUESTIONS, cellFor } from "./content";
import Matrix from "./demo/Matrix";
import QuestionStep from "./demo/QuestionStep";
import ResultPanel from "./demo/ResultPanel";
import { EMPTY_DRAFT, type Draft } from "./demo/shared";
import Stepper from "./demo/Stepper";
import Summary from "./demo/Summary";
import { flip } from "./motion/flip";
import { prefersReducedMotion } from "./motion/reducedMotion";
import { EASE_OUT } from "./motion/Reveal";
import SampleTag from "./SampleTag";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

/** Never mutated: `update` always maps to new objects. */
const FRESH_DRAFTS: readonly Draft[] = QUESTIONS.map(() => EMPTY_DRAFT);

export default function Demo() {
  const [drafts, setDrafts] = createSignal<readonly Draft[]>(FRESH_DRAFTS);
  /** A new object on every move, so the keyed slide below remounts. */
  const [step, setStep] = createSignal({ index: 0, dir: 1 });
  /** Counts checks so each one remounts the result panel and its confetti. */
  const [checks, setChecks] = createSignal(0);
  let section!: HTMLElement;
  let heading: HTMLHeadingElement | undefined;
  /** Step whose heading should take focus when it mounts (after Next / jump / restart). */
  let focusStep: number | null = null;
  /** The first slide appears in place (framer `initial={false}`). */
  let slideIn = false;

  const cells = createMemo(() =>
    drafts().map((d, i) => {
      const option = QUESTIONS[i].options.find((o) => o.id === d.choice);
      return d.checked && option && d.sure !== null ? cellFor(option.correct, d.sure) : null;
    }),
  );
  const summary = () => step().index >= QUESTIONS.length;
  const cell = () => (summary() ? null : cells()[step().index]);
  const option = () =>
    QUESTIONS[step().index]?.options.find((o) => o.id === drafts()[step().index].choice) ?? null;

  /** Every state change runs through here so the markers and the step dot glide (layoutId). */
  function layout(mutate: () => void) {
    flip(section, () => batch(mutate));
  }

  function update(i: number, patch: Partial<Draft>) {
    layout(() => setDrafts((prev) => prev.map((d, j) => (j === i ? { ...d, ...patch } : d))));
  }

  function goTo(index: number) {
    const from = step().index;
    if (index === from) return;
    focusStep = index;
    layout(() => setStep({ index, dir: index > from ? 1 : -1 }));
  }

  function restart() {
    focusStep = 0;
    layout(() => {
      setDrafts(FRESH_DRAFTS);
      setStep({ index: 0, dir: -1 });
    });
  }

  function headingRef(el: HTMLHeadingElement) {
    heading = el;
    if (focusStep === Number(el.dataset.step)) {
      focusStep = null;
      // After flip() has measured, so a focus scroll can't skew the layout animation.
      queueMicrotask(() => el.focus());
    }
  }

  return (
    <section ref={section} id="demo" class={`${SECTION_CLASS} overflow-x-clip`}>
      <SectionIntro eyebrow="Try it" title="Answer like a student would." mark="student">
        Pick an answer, then tell us how sure you are.
      </SectionIntro>

      <div class="mt-12 grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-start">
        <div class="flex min-w-0 flex-col gap-6">
          <div class="min-w-0 rounded-3xl border border-line bg-bg p-5 md:p-7">
            <Stepper cells={cells()} current={step().index} onJump={goTo} />
            <div class="mt-6">
              <Show keyed when={step()}>
                {(s) => {
                  let el!: HTMLDivElement;
                  onMount(() => {
                    const animateIn = slideIn && !prefersReducedMotion();
                    slideIn = true;
                    if (!animateIn) return;
                    animate(
                      el,
                      { opacity: [0, 1], x: [48 * s.dir, 0] },
                      { duration: 0.3, ease: EASE_OUT },
                    );
                  });
                  return (
                    <div ref={el}>
                      <Show
                        when={QUESTIONS[s.index]}
                        fallback={
                          <Summary
                            drafts={drafts()}
                            cells={cells()}
                            headingRef={headingRef}
                            onRestart={restart}
                          />
                        }
                      >
                        {(question) => (
                          <QuestionStep
                            question={question()}
                            index={s.index}
                            draft={drafts()[s.index]}
                            headingRef={headingRef}
                            onAnswer={(id) => update(s.index, { choice: id, checked: false })}
                            onSure={(sure) => update(s.index, { sure, checked: false })}
                            onCheck={() => {
                              setChecks((n) => n + 1);
                              update(s.index, { checked: true });
                            }}
                          />
                        )}
                      </Show>
                    </div>
                  );
                }}
              </Show>
            </div>
          </div>

          <div role="status" aria-live="polite">
            <Show keyed when={cell() && option() ? checks() : undefined}>
              {(burst) => (
                <ResultPanel
                  cell={cell()!}
                  option={option()!}
                  burst={burst}
                  isLast={step().index === QUESTIONS.length - 1}
                  onNext={() => goTo(step().index + 1)}
                  onRetry={() => {
                    update(step().index, EMPTY_DRAFT);
                    heading?.focus();
                  }}
                />
              )}
            </Show>
          </div>
        </div>

        <Matrix cells={cells()} current={summary() ? null : step().index} />
      </div>

      <div class="mt-6">
        <SampleTag>Interactive illustration, not the real app. Nothing you choose is saved.</SampleTag>
      </div>
    </section>
  );
}
