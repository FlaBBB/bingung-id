"use client";

import {
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react";
import { useReducedMotion } from "../motion/useReducedMotion";
import { useRef, useState } from "react";
import { STEPS } from "../content";
import Tilt from "../motion/Tilt";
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
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLOListElement>(null);
  const stepRefs = useRef<(HTMLLIElement | null)[]>([]);
  const reduce = useReducedMotion() ?? false;

  // 0 when the list's top reaches the viewport centre, 1 when its bottom does. Steps are equal
  // height, so the centre line sits in step floor(progress × count).
  const { scrollYProgress } = useScroll({ target: listRef, offset: ["start center", "end center"] });
  useMotionValueEvent(scrollYProgress, "change", (progress) => {
    setActive(Math.min(STEPS.length - 1, Math.max(0, Math.floor(progress * STEPS.length))));
  });

  // The rail runs between the first and last step centres (half a step in from each end), so
  // it is empty at progress 0.1 and full at 0.9.
  const railFill = useTransform(scrollYProgress, [0.5 / STEPS.length, 1 - 0.5 / STEPS.length], [0, 1]);
  const railSpring = useSpring(railFill, { stiffness: 220, damping: 32, restDelta: 0.001 });

  function goTo(index: number) {
    stepRefs.current[index]?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  }

  return (
    <div className="mt-12 md:mt-6 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-10 lg:gap-16">
      <div className="relative min-w-0">
        <div
          aria-hidden
          className="absolute inset-y-[35vh] left-[19px] hidden w-0.5 rounded-full bg-line md:block"
        >
          <motion.div
            className="h-full w-full origin-top rounded-full bg-brand"
            style={{ scaleY: reduce ? railFill : railSpring }}
          />
        </div>

        <ol ref={listRef} className="flex flex-col gap-14 md:gap-0">
          {STEPS.map((step, i) => {
            const Icon = step.icon;
            const isActive = i === active;
            const number = String(i + 1).padStart(2, "0");
            return (
              <li
                key={step.title}
                ref={(el) => {
                  stepRefs.current[i] = el;
                }}
                className="min-w-0 md:flex md:h-[70vh] md:min-h-[20rem] md:items-center"
              >
                <div className="flex w-full items-center gap-6">
                  <span
                    aria-hidden
                    className={`relative z-10 hidden size-10 shrink-0 place-items-center rounded-full border-2 font-mono text-sm font-semibold transition-all duration-500 motion-reduce:transition-none md:grid ${
                      isActive
                        ? "scale-110 border-brand bg-brand text-white shadow-lg shadow-brand/30"
                        : "border-line bg-bg text-muted"
                    }`}
                  >
                    {number}
                  </span>
                  <div
                    className={`relative min-w-0 flex-1 overflow-hidden rounded-3xl border bg-surface p-6 transition-all duration-500 motion-reduce:transition-none ${
                      isActive
                        ? "border-line md:border-brand/40 md:shadow-xl md:shadow-brand/10"
                        : "border-line md:opacity-35"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`absolute inset-y-6 left-0 hidden w-1 origin-center rounded-r-full bg-brand transition-transform duration-500 motion-reduce:transition-none md:block ${
                        isActive ? "scale-y-100" : "scale-y-0"
                      }`}
                    />
                    <div className="flex items-center justify-between gap-3">
                      <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand">
                        <Icon size={22} aria-hidden />
                      </span>
                      <span
                        aria-hidden
                        className="font-display text-3xl font-extrabold tracking-tight text-brand md:hidden"
                      >
                        {number}
                      </span>
                    </div>
                    <h3 className="mt-5 font-display text-2xl font-bold tracking-tight text-ink">{step.title}</h3>
                    <p className="mt-2 text-muted md:text-lg">{step.body}</p>
                  </div>
                </div>

                <div className="mt-5 md:hidden">
                  <FitScale width={STAGE_WIDTH} height={STAGE_HEIGHT} className="mx-auto">
                    <SceneStage step={i} />
                  </FitScale>
                  <div className="mt-3 flex justify-center">
                    <SampleTag>{SAMPLE_LABEL}</SampleTag>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="hidden min-w-0 md:block">
        <div className="sticky top-24 flex h-[calc(100svh-8rem)] min-h-[28rem] flex-col justify-center">
          <Tilt max={4}>
            <FitScale width={STAGE_WIDTH} height={STAGE_HEIGHT} max={1.15} className="mx-auto">
              <SceneStage step={active} />
            </FitScale>
          </Tilt>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <SampleTag>{SAMPLE_LABEL}</SampleTag>
            <nav aria-label="Jump to step" className="flex items-center gap-1">
              {STEPS.map((step, i) => (
                <button
                  key={step.title}
                  type="button"
                  onClick={() => goTo(i)}
                  aria-label={`Step ${i + 1}: ${step.title}`}
                  aria-current={i === active ? "step" : undefined}
                  className={`group grid h-6 place-items-center rounded-full px-1 ${FOCUS_RING}`}
                >
                  <span
                    className={`block h-2 rounded-full transition-all duration-300 motion-reduce:transition-none ${
                      i === active ? "w-7 bg-brand" : "w-2 bg-line group-hover:bg-muted"
                    }`}
                  />
                </button>
              ))}
            </nav>
          </div>
        </div>
      </div>
    </div>
  );
}
