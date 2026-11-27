import { motionValue, scroll, springValue } from "motion";
import { createSignal, For, onCleanup, onMount } from "solid-js";
import { STEPS } from "../content";
import Tilt from "../motion/Tilt";
import { createReducedMotion } from "../motion/reducedMotion";
import SampleTag from "../SampleTag";
import { FOCUS_RING } from "../SectionIntro";
import FitScale from "./FitScale";
import SceneStage, { STAGE_HEIGHT, STAGE_WIDTH } from "./SceneStage";

const SAMPLE_LABEL = "Design preview · not the working app";

/**
 * Scroll-driven walkthrough of STEPS. md+: tall step blocks on the left, the step crossing the
 * viewport centre is active and drives a sticky mockup on the right. Below md: each step card is
 * followed by its own mockup, which animates when it scrolls into view.
 */
export default function StepStory() {
  const [active, setActive] = createSignal(0);
  const reduce = createReducedMotion();
  const stepEls: HTMLLIElement[] = [];
  let list!: HTMLOListElement;
  let rail!: HTMLDivElement;

  onMount(() => {
    // The rail runs between the first and last step centres (half a step in from each end), so
    // it is empty at progress 0.1 and full at 0.9; a spring smooths it unless motion is reduced.
    const edge = 0.5 / STEPS.length;
    const fill = motionValue(0);
    const smooth = springValue(fill, { stiffness: 220, damping: 32, restDelta: 0.001 });
    const unsubscribe = smooth.on("change", (v) => (rail.style.transform = `scaleY(${v})`));

    // 0 when the list's top reaches the viewport centre, 1 when its bottom does. Steps are equal
    // height, so the centre line sits in step floor(progress × count).
    const stop = scroll(
      (progress: number) => {
        setActive(Math.min(STEPS.length - 1, Math.max(0, Math.floor(progress * STEPS.length))));
        const target = Math.min(1, Math.max(0, (progress - edge) / (1 - 2 * edge)));
        if (reduce()) smooth.jump(target);
        else fill.set(target);
      },
      { target: list, offset: ["start center", "end center"] },
    );

    onCleanup(() => {
      stop();
      unsubscribe();
      smooth.destroy();
      fill.destroy();
    });
  });

  function goTo(index: number) {
    stepEls[index]?.scrollIntoView({ behavior: reduce() ? "auto" : "smooth", block: "center" });
  }

  return (
    <div class="mt-12 md:mt-6 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-10 lg:gap-16">
      <div class="relative min-w-0">
        <div
          aria-hidden="true"
          class="absolute inset-y-[35vh] left-[19px] hidden w-0.5 rounded-full bg-line md:block"
        >
          <div ref={rail} class="h-full w-full origin-top rounded-full bg-brand" style={{ transform: "scaleY(0)" }} />
        </div>

        <ol ref={list} class="flex flex-col gap-14 md:gap-0">
          <For each={STEPS}>
            {(step, i) => {
              const isActive = () => i() === active();
              const number = () => String(i() + 1).padStart(2, "0");
              return (
                <li
                  ref={(el) => (stepEls[i()] = el)}
                  class="min-w-0 md:flex md:h-[70vh] md:min-h-[20rem] md:items-center"
                >
                  <div class="flex w-full items-center gap-6">
                    <span
                      aria-hidden="true"
                      class={`relative z-10 hidden size-10 shrink-0 place-items-center rounded-full border-2 font-mono text-sm font-semibold transition-all duration-500 motion-reduce:transition-none md:grid ${
                        isActive()
                          ? "scale-110 border-brand bg-brand text-white shadow-lg shadow-brand/30"
                          : "border-line bg-bg text-muted"
                      }`}
                    >
                      {number()}
                    </span>
                    <div
                      class={`relative min-w-0 flex-1 overflow-hidden rounded-3xl border bg-surface p-6 transition-all duration-500 motion-reduce:transition-none ${
                        isActive()
                          ? "border-line md:border-brand/40 md:shadow-xl md:shadow-brand/10"
                          : "border-line md:opacity-35"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        class={`absolute inset-y-6 left-0 hidden w-1 origin-center rounded-r-full bg-brand transition-transform duration-500 motion-reduce:transition-none md:block ${
                          isActive() ? "scale-y-100" : "scale-y-0"
                        }`}
                      />
                      <div class="flex items-center justify-between gap-3">
                        <span class="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand">
                          <step.icon size={22} aria-hidden="true" />
                        </span>
                        <span
                          aria-hidden="true"
                          class="font-display text-3xl font-extrabold tracking-tight text-brand md:hidden"
                        >
                          {number()}
                        </span>
                      </div>
                      <h3 class="mt-5 font-display text-2xl font-bold tracking-tight text-ink">{step.title}</h3>
                      <p class="mt-2 text-muted md:text-lg">{step.body}</p>
                    </div>
                  </div>

                  <div class="mt-5 md:hidden">
                    <FitScale width={STAGE_WIDTH} height={STAGE_HEIGHT} class="mx-auto">
                      <SceneStage step={i()} />
                    </FitScale>
                    <div class="mt-3 flex justify-center">
                      <SampleTag>{SAMPLE_LABEL}</SampleTag>
                    </div>
                  </div>
                </li>
              );
            }}
          </For>
        </ol>
      </div>

      <div class="hidden min-w-0 md:block">
        <div class="sticky top-24 flex h-[calc(100svh-8rem)] min-h-[28rem] flex-col justify-center">
          <Tilt max={4}>
            <FitScale width={STAGE_WIDTH} height={STAGE_HEIGHT} max={1.15} class="mx-auto">
              <SceneStage step={active()} />
            </FitScale>
          </Tilt>
          <div class="mt-6 flex flex-wrap items-center justify-between gap-3">
            <SampleTag>{SAMPLE_LABEL}</SampleTag>
            <nav aria-label="Jump to step" class="flex items-center gap-1">
              <For each={STEPS}>
                {(step, i) => (
                  <button
                    type="button"
                    onClick={() => goTo(i())}
                    aria-label={`Step ${i() + 1}: ${step.title}`}
                    aria-current={i() === active() ? "step" : undefined}
                    class={`group grid h-6 place-items-center rounded-full px-1 ${FOCUS_RING}`}
                  >
                    <span
                      class={`block h-2 rounded-full transition-all duration-300 motion-reduce:transition-none ${
                        i() === active() ? "w-7 bg-brand" : "w-2 bg-line group-hover:bg-muted"
                      }`}
                    />
                  </button>
                )}
              </For>
            </nav>
          </div>
        </div>
      </div>
    </div>
  );
}
