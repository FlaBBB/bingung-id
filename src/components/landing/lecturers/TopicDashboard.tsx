"use client";

import { ListOrdered, Lock } from "lucide-react";
import {
  AnimatePresence,
  animate,
  motion,
  useInView,
  useMotionValue,
  useTransform,
} from "motion/react";
import { useReducedMotion } from "../motion/useReducedMotion";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { CELLS, SAMPLE_CLASS_SIZE, TOPICS, type CellId } from "../content";
import { EASE_OUT } from "../motion/Reveal";
import { FOCUS_RING } from "../SectionIntro";

type Tone = "miscon" | "lucky" | "mastery";

function toneFor(correct: number): Tone {
  if (correct < 50) return "miscon";
  if (correct < 70) return "lucky";
  return "mastery";
}

// Literal class maps: Tailwind cannot see interpolated class names.
const TONE_BAR: Record<Tone, string> = {
  miscon: "bg-miscon",
  lucky: "bg-lucky",
  mastery: "bg-mastery",
};
const TONE_TEXT: Record<Tone, string> = {
  miscon: "text-miscon",
  lucky: "text-lucky",
  mastery: "text-mastery",
};
const CELL_ORDER: readonly CellId[] = ["mastery", "lucky", "miscon", "notyet"];
const CELL_BG: Record<CellId, string> = {
  mastery: "bg-mastery",
  lucky: "bg-lucky",
  miscon: "bg-miscon",
  notyet: "bg-notyet",
};

/** Tweens from the previously shown value to `value`; starts at 0 until `start` is true. */
function AnimatedPercent({ value, start }: { value: number; start: boolean }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => `${Math.round(v)}%`);

  useEffect(() => {
    if (!start && !reduce) return;
    if (reduce) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { duration: 0.8, ease: EASE_OUT });
    return () => controls.stop();
  }, [mv, value, start, reduce]);

  return <motion.span aria-hidden>{text}</motion.span>;
}

/**
 * Lecturer dashboard mockup: a vertical tablist of sample topics (weakest first) and a detail
 * panel for the selected topic. Sample data only; the section labels it with a SampleTag.
 */
export default function TopicDashboard() {
  const [selected, setSelected] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const inView = useInView(rootRef, { once: true, amount: 0.3 });
  const reduce = useReducedMotion();
  const baseId = useId();
  const shown = inView || Boolean(reduce);

  const topic = TOPICS[selected];
  const tone = toneFor(topic.correct);
  const tabId = (i: number) => `${baseId}-tab-${i}`;
  const panelId = `${baseId}-panel`;

  function grow(delay: number) {
    return reduce ? { duration: 0 } : { duration: 0.9, delay, ease: EASE_OUT };
  }

  function select(i: number) {
    const next = (i + TOPICS.length) % TOPICS.length;
    setSelected(next);
    tabRefs.current[next]?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    switch (e.key) {
      case "ArrowDown":
      case "ArrowRight":
        select(i + 1);
        break;
      case "ArrowUp":
      case "ArrowLeft":
        select(i - 1);
        break;
      case "Home":
        select(0);
        break;
      case "End":
        select(TOPICS.length - 1);
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  return (
    <div ref={rootRef} className="@container text-ink">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3 @xl:px-6 @xl:py-4">
        <div className="min-w-0">
          <p className="font-display text-base font-bold @xl:text-xl">Topic map · Week 6 sample</p>
          <p className="text-xs text-muted">
            Class IF-1A · {SAMPLE_CLASS_SIZE} students · sample data
          </p>
        </div>
        <p className="inline-flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 text-[11px] font-medium text-white @xl:text-xs">
          <Lock size={12} aria-hidden />
          Anonymous view · names are never shown
        </p>
      </div>

      <div className="grid gap-4 p-3 @xl:grid-cols-[1fr_1.05fr] @xl:gap-6 @xl:p-6">
        <div className="min-w-0">
          <p className="mb-2 flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-widest text-muted">
            <ListOrdered size={14} aria-hidden />
            Weakest first
          </p>
          <div
            role="tablist"
            aria-orientation="vertical"
            aria-label="Topics, weakest first"
            className="flex flex-col gap-1"
          >
            {TOPICS.map((t, i) => {
              const active = i === selected;
              const rowTone = toneFor(t.correct);
              return (
                <button
                  key={t.topic}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  id={tabId(i)}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={panelId}
                  aria-label={`${t.topic}, ${t.correct}% correct${
                    t.misconception ? `, dominant misconception: ${t.misconception.name}` : ""
                  }`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => setSelected(i)}
                  onFocus={() => setSelected(i)}
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") setSelected(i);
                  }}
                  onKeyDown={(e) => onKeyDown(e, i)}
                  className={`relative isolate w-full rounded-2xl px-3 py-2.5 text-left transition-colors ${
                    active ? "" : "hover:bg-bg"
                  } ${FOCUS_RING}`}
                >
                  {active ? (
                    <motion.span
                      layoutId={`${baseId}-active`}
                      aria-hidden
                      className="absolute inset-0 -z-10 rounded-2xl bg-brand-soft ring-1 ring-brand/30"
                      transition={{ type: "spring", stiffness: 480, damping: 38 }}
                    />
                  ) : null}
                  <span className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium">{t.topic}</span>
                      {t.misconception ? (
                        <span className="rounded-full bg-miscon-soft px-2 py-0.5 text-[11px] font-medium text-miscon">
                          Dominant: {t.misconception.name}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 font-mono text-sm tabular-nums text-muted">
                      {t.correct}%
                    </span>
                  </span>
                  <span className="mt-2 block h-2 overflow-hidden rounded-full bg-line">
                    <motion.span
                      className={`block h-full rounded-full ${TONE_BAR[rowTone]}`}
                      initial={{ width: 0 }}
                      animate={{ width: shown ? `${t.correct}%` : 0 }}
                      transition={grow(0.15 + i * 0.08)}
                    />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={tabId(selected)}
          tabIndex={0}
          className={`min-w-0 rounded-2xl border border-line bg-bg p-4 @xl:p-5 ${FOCUS_RING}`}
        >
          <p aria-live="polite" className="sr-only">
            {`${topic.topic}: ${topic.correct}% correct. ${
              topic.misconception
                ? `Dominant misconception: ${topic.misconception.name}.`
                : "No dominant misconception."
            }`}
          </p>

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted">
                Weakest #{selected + 1} of {TOPICS.length}
              </p>
              <div className="grid">
                <AnimatePresence initial={false}>
                  <motion.p
                    key={topic.topic}
                    className="[grid-area:1/1] font-display text-2xl font-bold"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.25, ease: EASE_OUT }}
                  >
                    {topic.topic}
                  </motion.p>
                </AnimatePresence>
              </div>
            </div>
            <p className="text-right">
              <span
                className={`block font-display text-4xl font-extrabold leading-none tabular-nums transition-colors @xl:text-5xl ${TONE_TEXT[tone]}`}
              >
                <AnimatedPercent value={topic.correct} start={shown} />
                <span className="sr-only">{topic.correct}%</span>
              </span>
              <span className="text-xs text-muted">answered correctly</span>
            </p>
          </div>

          <p className="mt-5 text-sm font-medium">How sure were they?</p>
          <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-line" aria-hidden>
            {CELL_ORDER.map((c, i) => (
              <motion.span
                key={c}
                className={`block h-full ${CELL_BG[c]} ${i > 0 ? "border-l-2 border-bg" : ""}`}
                initial={{ width: 0 }}
                animate={{ width: shown ? `${topic.split[c]}%` : 0 }}
                transition={grow(0.1 * i)}
              />
            ))}
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            {CELL_ORDER.map((c) => (
              <li key={c} className="flex min-w-0 items-center gap-1.5">
                <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${CELL_BG[c]}`} />
                <span className="truncate text-muted">{CELLS[c].title}</span>
                <span className="ml-auto font-mono tabular-nums">{topic.split[c]}%</span>
              </li>
            ))}
          </ul>

          <div className="mt-5 grid">
            <AnimatePresence initial={false}>
              <motion.div
                key={topic.topic}
                className="[grid-area:1/1]"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3, ease: EASE_OUT }}
              >
                {topic.misconception ? (
                  <div className="rounded-2xl border border-miscon/25 bg-miscon-soft p-4">
                    <p className="text-xs font-semibold uppercase tracking-widest text-miscon">
                      Dominant misconception
                    </p>
                    <p className="mt-1 font-display text-lg font-bold">
                      {topic.misconception.name}
                    </p>
                    <dl className="mt-3 space-y-2 text-sm">
                      <div>
                        <dt className="font-medium text-muted">Typical wrong belief</dt>
                        <dd>{topic.misconception.example}</dd>
                      </div>
                      <div>
                        <dt className="font-medium text-muted">Re-explain</dt>
                        <dd>{topic.misconception.reteach}</dd>
                      </div>
                    </dl>
                  </div>
                ) : (
                  <p className="rounded-2xl border border-mastery/25 bg-mastery-soft p-4 text-sm">
                    No dominant misconception. Wrong answers are spread out.
                  </p>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
