"use client";

import {
  Check,
  EyeOff,
  FileText,
  Lock,
  Pencil,
  ShieldCheck,
  Sparkles,
  Timer,
  Upload,
  type LucideIcon,
} from "lucide-react";
import {
  animate,
  motion,
  useMotionValue,
  useTransform,
} from "motion/react";
import { useReducedMotion } from "../motion/useReducedMotion";
import { useEffect, useState, type ReactNode } from "react";
import { QUESTIONS, SAMPLE_CLASS_SIZE, STORY, TOPICS } from "../content";
import { EASE_OUT } from "../motion/Reveal";

// Screen contents for the "How it works" story. Laptop screens are 464×290 design px, phone
// screens ~180px wide. Every screen animates on mount and, under reduced motion, renders its end
// state straight away (initial={false}, no timers, no loops).

const QUESTION = QUESTIONS[0];

/** `initial` prop that is skipped entirely under reduced motion. */
function from<T>(reduce: boolean, value: T): T | false {
  return reduce ? false : value;
}

/** Counts 0 → max, one step every `every` ms after `delay` ms. Stops at max; idle when disabled. */
function useTicker(max: number, every: number, enabled: boolean, delay = every) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled || count >= max) return;
    const id = setTimeout(() => setCount(count + 1), count === 0 ? delay : every);
    return () => clearTimeout(id);
  }, [count, max, every, delay, enabled]);
  return count;
}

function useReduce() {
  return useReducedMotion() ?? false;
}

function ScreenHeader({
  icon: Icon,
  title,
  meta,
  right,
}: {
  icon: LucideIcon;
  title: string;
  meta: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
        <Icon size={16} />
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-[13px] font-semibold text-ink">{title}</p>
        <p className="truncate text-[11px] text-muted">{meta}</p>
      </div>
      {right}
    </div>
  );
}

/* ───────────────────────── 1 · Upload ───────────────────────── */

export function UploadScreen() {
  const reduce = useReduce();
  const progress = useMotionValue(reduce ? 100 : 0);
  const width = useTransform(progress, (v) => `${v}%`);
  const label = useTransform(progress, (v) => `${Math.round(v)}%`);

  useEffect(() => {
    if (reduce) {
      progress.set(100);
      return;
    }
    const controls = animate(progress, 100, { delay: 0.7, duration: 1.5, ease: "easeInOut" });
    return () => controls.stop();
  }, [progress, reduce]);

  return (
    <div className="flex h-full flex-col p-4">
      <ScreenHeader icon={Upload} title="New pre-test" meta={`${STORY.week} · Intro to Programming`} />
      <div className="relative mt-3 flex flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-brand/40 bg-brand-soft/60">
        <motion.p
          className="absolute top-3 text-[11px] font-medium text-brand-ink/70"
          initial={from(reduce, { opacity: 1 })}
          animate={{ opacity: 0.45 }}
          transition={{ delay: 0.4 }}
        >
          Drop slides, notes or a handout
        </motion.p>
        <motion.div
          className="w-[300px] rounded-2xl border border-line bg-surface p-3 shadow-xl shadow-brand/15"
          initial={from(reduce, { y: -120, opacity: 0, rotate: -8 })}
          animate={{ y: 0, opacity: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 240, damping: 18, delay: 0.15 }}
        >
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-miscon-soft text-miscon">
              <FileText size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-[12px] font-semibold text-ink">{STORY.file.name}</p>
              <p className="text-[11px] text-muted">
                {STORY.file.size} · {STORY.file.detail}
              </p>
            </div>
            <motion.span
              className="grid size-6 place-items-center rounded-full bg-mastery text-white"
              initial={from(reduce, { scale: 0, rotate: -90 })}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 400, damping: 15, delay: 2.3 }}
            >
              <Check size={14} strokeWidth={3} />
            </motion.span>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
              <motion.div className="h-full rounded-full bg-brand" style={{ width }} />
            </div>
            <motion.span className="w-8 text-right font-mono text-[10px] text-muted">{label}</motion.span>
          </div>
        </motion.div>
        <motion.p
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-mastery-soft px-3 py-1 text-[11px] font-semibold text-mastery"
          initial={from(reduce, { opacity: 0, y: 8 })}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 2.5, duration: 0.4, ease: EASE_OUT }}
        >
          <Check size={12} strokeWidth={3} /> Uploaded · ready to draft questions
        </motion.p>
      </div>
    </div>
  );
}

/* ───────────────────────── 2 · AI drafts ───────────────────────── */

function Shimmer({ reduce, className }: { reduce: boolean; className: string }) {
  return (
    <div className={`relative overflow-hidden rounded-full bg-line/70 ${className}`}>
      {reduce ? null : (
        <motion.div
          className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/90 to-transparent"
          initial={{ x: "-100%" }}
          animate={{ x: "220%" }}
          transition={{ duration: 1.3, repeat: Infinity, ease: "easeInOut" }}
        />
      )}
    </div>
  );
}

export function DraftScreen() {
  const reduce = useReduce();
  const typed = useTicker(QUESTION.code.length, 24, !reduce, 350);
  const shown = reduce ? QUESTION.code.length : typed;
  const done = shown >= QUESTION.code.length;

  return (
    <div className="flex h-full flex-col gap-2 p-3">
      <ScreenHeader
        icon={Sparkles}
        title="Drafting questions"
        meta={`From ${STORY.file.name}`}
        right={
          <span className="rounded-full bg-lime px-2 py-0.5 text-[10px] font-semibold text-ink">AI draft</span>
        }
      />
      <div className="rounded-2xl border border-line bg-bg p-2.5">
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-ink">
            Q1 · {QUESTION.topic}
          </span>
          <span className="text-[10px] text-muted">{QUESTION.prompt}</span>
        </div>
        <pre className="mt-1.5 h-[54px] overflow-hidden rounded-xl bg-ink px-3 py-1.5 font-mono text-[11px] leading-[15px] text-white">
          {QUESTION.code.slice(0, shown)}
          {done ? null : (
            <motion.span
              className="ml-px inline-block h-3 w-1.5 translate-y-0.5 bg-lime"
              animate={{ opacity: [1, 0, 1] }}
              transition={{ duration: 0.8, repeat: Infinity }}
            />
          )}
        </pre>
        <ul className="mt-1.5 grid grid-cols-2 gap-1.5">
          {QUESTION.options.map((option, i) => (
            <motion.li
              key={option.id}
              className="flex min-w-0 items-center justify-between gap-1.5 rounded-lg border border-line bg-surface px-2 py-0.5"
              initial={from(reduce, { opacity: 0, y: 8 })}
              animate={done ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
              transition={{ delay: done ? i * 0.22 : 0, duration: 0.35, ease: EASE_OUT }}
            >
              <span className="truncate font-mono text-[11px] text-ink">
                {option.id}) {option.label}
              </span>
              <motion.span
                className={`shrink-0 rounded-full px-1.5 py-px text-[9px] font-semibold ${
                  option.correct ? "bg-mastery-soft text-mastery" : "bg-miscon-soft text-miscon"
                }`}
                initial={from(reduce, { opacity: 0, scale: 0.6 })}
                animate={done ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.6 }}
                transition={{ delay: done ? 0.25 + i * 0.22 : 0, type: "spring", stiffness: 380, damping: 18 }}
              >
                {option.correct ? "correct" : option.misconception}
              </motion.span>
            </motion.li>
          ))}
        </ul>
      </div>
      {QUESTIONS.slice(1).map((q, i) => (
        <div key={q.topic} className="flex items-center gap-2 rounded-xl border border-line px-3 py-1">
          <span className="shrink-0 text-[10px] font-semibold text-muted">
            Q{i + 2} · {q.topic}
          </span>
          <Shimmer reduce={reduce} className="h-2 flex-1" />
        </div>
      ))}
    </div>
  );
}

/* ───────────────────────── 3 · Lecturer approves ───────────────────────── */

export function ApproveScreen() {
  const reduce = useReduce();
  const ticks = useTicker(QUESTIONS.length, 750, !reduce, 600);
  const approved = reduce ? QUESTIONS.length : ticks;
  const allDone = approved >= QUESTIONS.length;

  return (
    <div className="flex h-full flex-col gap-2 p-3">
      <ScreenHeader
        icon={ShieldCheck}
        title="Review drafts"
        meta={`${STORY.week} · ${QUESTIONS.length} questions`}
        right={
          <span className="font-mono text-[11px] text-muted">
            {approved}/{QUESTIONS.length} approved
          </span>
        }
      />
      <ul className="flex flex-col gap-2">
        {QUESTIONS.map((q, i) => {
          const isApproved = i < approved;
          const mapped = q.options.filter((o) => o.misconception).length;
          return (
            <motion.li
              key={q.topic}
              className={`flex items-center gap-3 rounded-2xl border px-3 py-1.5 transition-colors duration-300 ${
                isApproved ? "border-mastery/40 bg-mastery-soft/60" : "border-line bg-surface"
              }`}
              initial={from(reduce, { opacity: 0, x: -16 })}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.1, duration: 0.4, ease: EASE_OUT }}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold text-ink">
                  Q{i + 1} · {q.topic}
                  <span className="font-medium text-miscon"> · {mapped} misconceptions mapped</span>
                </p>
                <p className="truncate font-mono text-[10px] text-muted">{q.code.split("\n")[0]}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[10px] font-medium text-muted">
                <Pencil size={10} /> Edit
              </span>
              <span
                className={`inline-flex w-[84px] shrink-0 items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors duration-300 ${
                  isApproved ? "bg-mastery text-white" : "bg-ink text-white"
                }`}
              >
                {isApproved ? (
                  <motion.span
                    className="inline-flex items-center gap-1"
                    initial={from(reduce, { scale: 0.4, opacity: 0 })}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 420, damping: 16 }}
                  >
                    <Check size={11} strokeWidth={3} /> Approved
                  </motion.span>
                ) : (
                  "Approve"
                )}
              </span>
            </motion.li>
          );
        })}
      </ul>
      <div className="mt-auto flex items-center justify-between gap-3">
        <p className="flex items-center gap-1.5 text-[11px] font-medium text-ink">
          <ShieldCheck size={14} className="text-mastery" />
          Nothing reaches students until approved.
        </p>
        <span
          className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors duration-500 ${
            allDone ? "bg-brand text-white" : "bg-line text-muted"
          }`}
        >
          Publish pre-test
        </span>
      </div>
    </div>
  );
}

/* ───────────────────────── 4 · Pre-test (lecturer + student) ───────────────────────── */

export function LiveScreen() {
  const reduce = useReduce();
  const ticks = useTicker(STORY.answered, 90, !reduce, 500);
  const answered = reduce ? STORY.answered : ticks;

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="max-w-[250px]">
        <ScreenHeader
          icon={Timer}
          title="Pre-test is live"
          meta={QUESTIONS.map((q) => q.topic).join(" · ")}
          right={
            <span className="relative flex size-2.5">
              {reduce ? null : (
                <motion.span
                  className="absolute inset-0 rounded-full bg-miscon"
                  animate={{ scale: [1, 2.4], opacity: [0.6, 0] }}
                  transition={{ duration: 1.2, repeat: Infinity }}
                />
              )}
              <span className="relative size-2.5 rounded-full bg-miscon" />
            </span>
          }
        />
      </div>
      <div className="max-w-[250px] rounded-2xl border border-line bg-bg p-3">
        <p className="font-display text-[34px] font-extrabold leading-none text-ink">
          {answered}
          <span className="text-[18px] font-bold text-muted">/{SAMPLE_CLASS_SIZE}</span>
        </p>
        <p className="mt-1 text-[11px] text-muted">students answered</p>
        <div className="mt-3 grid grid-cols-16 gap-1">
          {Array.from({ length: SAMPLE_CLASS_SIZE }, (_, i) => (
            <span
              key={i}
              className={`aspect-square rounded-md transition-colors duration-300 ${
                i < answered ? "bg-brand" : "bg-line"
              }`}
            />
          ))}
        </div>
      </div>
      <p className="flex max-w-[250px] items-center gap-1.5 text-[11px] text-muted">
        <EyeOff size={13} className="shrink-0 text-brand" />
        Anonymous: you see topics, not names.
      </p>
    </div>
  );
}

export function PretestScreen() {
  const reduce = useReduce();
  const seconds = useTicker(600, 1000, !reduce);
  const phaseTicks = useTicker(2, 1000, !reduce, 1100);
  const phase = reduce ? 2 : phaseTicks;
  const left = 600 - (reduce ? 3 : seconds);
  const clock = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  const picked = QUESTION.options[0];

  return (
    <div className="flex h-full flex-col gap-2 px-3 pb-3 pt-1">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-ink">Pre-test · Q1</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-lime">
          <Timer size={10} /> {clock}
        </span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-line">
        <div className="h-full w-[12%] rounded-full bg-brand" />
      </div>
      <pre className="overflow-hidden whitespace-pre rounded-xl bg-ink p-2 font-mono text-[8px] leading-[12px] text-white">
        {QUESTION.code}
      </pre>
      <p className="text-[11px] font-semibold text-ink">{QUESTION.prompt}</p>
      <ul className="flex flex-col gap-1">
        {QUESTION.options.map((option) => {
          const selected = phase >= 1 && option.id === picked.id;
          return (
            <motion.li
              key={option.id}
              className={`rounded-lg border-2 px-2 py-1 font-mono text-[10px] transition-colors duration-300 ${
                selected ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface text-ink"
              }`}
              animate={selected && !reduce ? { scale: [1, 1.04, 1] } : { scale: 1 }}
              transition={{ duration: 0.35 }}
            >
              {option.label}
            </motion.li>
          );
        })}
      </ul>
      <p className="mt-1 text-[10px] font-semibold text-muted">How sure are you?</p>
      <div className="grid grid-cols-2 gap-1.5">
        {["I'm sure", "Just guessing"].map((choice, i) => {
          const selected = phase >= 2 && i === 0;
          return (
            <motion.span
              key={choice}
              className={`rounded-full border-2 px-1 py-1 text-center text-[9.5px] font-semibold transition-colors duration-300 ${
                selected ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink"
              }`}
              animate={selected && !reduce ? { scale: [1, 1.08, 1] } : { scale: 1 }}
              transition={{ duration: 0.35 }}
            >
              {choice}
            </motion.span>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────────────────── 5 · Topic map + private feedback ───────────────────────── */

export function MapScreen() {
  const reduce = useReduce();

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="max-w-[350px]">
        <ScreenHeader
          icon={Sparkles}
          title={`Topic map · ${STORY.week}`}
          meta={`${SAMPLE_CLASS_SIZE} students · anonymous · weakest first`}
        />
      </div>
      <ul className="flex max-w-[340px] flex-col gap-2">
        {TOPICS.map((row, i) => (
          <li key={row.topic}>
            <div className="flex items-center gap-2">
              <span className="w-[70px] shrink-0 text-[11px] font-medium text-ink">{row.topic}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-line">
                <motion.div
                  className={`h-full origin-left rounded-full ${
                    row.correct < 50 ? "bg-miscon" : row.correct < 70 ? "bg-lucky" : "bg-mastery"
                  }`}
                  style={{ width: `${row.correct}%` }}
                  initial={from(reduce, { scaleX: 0 })}
                  animate={{ scaleX: 1 }}
                  transition={{ delay: 0.2 + i * 0.1, duration: 0.9, ease: EASE_OUT }}
                />
              </div>
              <span className="w-8 shrink-0 text-right font-mono text-[11px] text-ink">{row.correct}%</span>
            </div>
            {row.misconception ? (
              <motion.span
                className="ml-[78px] mt-1 inline-block rounded-full bg-miscon-soft px-2 py-px text-[9.5px] font-semibold text-miscon"
                initial={from(reduce, { opacity: 0, x: -6 })}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.9 + i * 0.12, duration: 0.35 }}
              >
                Dominant: {row.misconception.name}
              </motion.span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FeedbackScreen() {
  const reduce = useReduce();
  return (
    <div className="flex h-full flex-col gap-2 px-3 pb-3 pt-1">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-ink">Your result</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[9px] font-semibold text-brand-ink">
          <Lock size={9} /> Only you
        </span>
      </div>
      <motion.div
        className="rounded-2xl border border-miscon/30 bg-miscon-soft p-3"
        initial={from(reduce, { opacity: 0, y: 24, scale: 0.95 })}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 240, damping: 20, delay: 0.15 }}
      >
        <p className="text-[10px] font-semibold uppercase tracking-wider text-miscon">Misconception</p>
        <p className="mt-0.5 font-display text-[17px] font-bold leading-tight text-ink">
          {QUESTION.options[0].misconception}
        </p>
        <motion.p
          className="mt-2 text-[10px] leading-snug text-ink/80"
          initial={from(reduce, { opacity: 0, y: 6 })}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.53, duration: 0.4, ease: EASE_OUT }}
        >
          You chose <span className="font-mono font-semibold">{STORY.feedback.chose}</span> and were sure.{" "}
          {STORY.feedback.line}
        </motion.p>
      </motion.div>
      <motion.div
        initial={from(reduce, { opacity: 0, y: 6 })}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.71, duration: 0.4, ease: EASE_OUT }}
      >
        <p className="text-[10px] font-semibold text-muted">Try this fix</p>
        <pre className="mt-1 overflow-hidden whitespace-pre rounded-xl bg-ink p-2 font-mono text-[9px] leading-[13px] text-lime">
          {STORY.feedback.fix}
        </pre>
      </motion.div>
    </div>
  );
}
