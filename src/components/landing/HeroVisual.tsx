"use client";

import { AnimatePresence, motion, useInView } from "motion/react";
import { useReducedMotion } from "./motion/useReducedMotion";
import { useEffect, useRef, useState } from "react";
import { QUESTIONS, TOPICS } from "./content";
import PhoneFrame from "./devices/PhoneFrame";
import { EASE_OUT } from "./motion/Reveal";
import Tilt from "./motion/Tilt";

const Q = QUESTIONS[0];
const PICK = Q.options[0]; // "6": the confident-but-wrong answer the loop acts out

// Auto-played student flow: 0 question · 1 tap answer · 2 tap "I'm sure" · 3 tap check · 4 result.
const PHASE_MS = [1400, 1100, 1100, 700, 3600];
const FINAL = PHASE_MS.length - 1;

const MINI_CELLS = [
  { id: "mastery", label: "Mastery", cls: "bg-mastery-soft text-mastery" },
  { id: "lucky", label: "Lucky guess", cls: "bg-lucky-soft text-lucky" },
  { id: "miscon", label: "Misconception", cls: "bg-miscon-soft text-miscon" },
  { id: "notyet", label: "Not known yet", cls: "bg-notyet-soft text-notyet" },
] as const;

function barColor(correct: number) {
  if (correct < 50) return "bg-miscon";
  if (correct < 70) return "bg-lucky";
  return "bg-mastery";
}

export default function HeroVisual() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.3 });
  const reduce = useReducedMotion();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (reduce || !inView) return;
    const t = setTimeout(() => setTick((n) => n + 1), PHASE_MS[tick % PHASE_MS.length]);
    return () => clearTimeout(t);
  }, [tick, inView, reduce]);

  const phase = reduce ? FINAL : tick % PHASE_MS.length;
  const loop = Math.floor(tick / PHASE_MS.length);

  return (
    <div ref={ref} aria-hidden className="relative mx-auto w-full max-w-[30rem] select-none">
      {/* soft glow blobs */}
      <motion.div
        className="absolute -left-6 top-10 size-56 rounded-full bg-brand/25 blur-3xl"
        animate={{ x: [0, 24, 0], y: [0, -18, 0] }}
        transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute -right-4 bottom-6 size-48 rounded-full bg-lime/50 blur-3xl"
        animate={{ x: [0, -20, 0], y: [0, 16, 0] }}
        transition={{ duration: 11, repeat: Infinity, ease: "easeInOut" }}
      />

      <Tilt max={7} className="relative">
        <div className="relative flex justify-center py-6 sm:justify-start sm:pl-2">
          <motion.div
            initial={{ opacity: 0, y: 40, rotate: -4 }}
            animate={{ opacity: 1, y: 0, rotate: -2 }}
            transition={{ duration: 0.9, ease: EASE_OUT, delay: 0.3 }}
            className="w-[250px] sm:w-[270px]"
          >
            <motion.div
              animate={reduce ? undefined : { y: [0, -10, 0] }}
              transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
            >
              <PhoneFrame>
                <PhoneScreen phase={phase} loop={loop} />
              </PhoneFrame>
            </motion.div>
          </motion.div>

          {/* Floating topic-map card */}
          <motion.div
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            className="absolute bottom-14 right-0 hidden w-48 sm:block"
            transition={{ duration: 0.9, ease: EASE_OUT, delay: 0.7 }}
          >
            <motion.div
              animate={reduce ? undefined : { y: [0, 8, 0] }}
              transition={{ duration: 7, repeat: Infinity, ease: "easeInOut", delay: 1 }}
              className="rotate-[3deg] rounded-2xl border border-line bg-surface/95 p-4 shadow-xl shadow-ink/10 backdrop-blur"
            >
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted">
                Topic map
              </p>
              <ul className="mt-3 space-y-2.5">
                {TOPICS.slice(0, 3).map((t, i) => (
                  <li key={t.topic} className="text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium text-ink">{t.topic}</span>
                      <span className="font-mono text-muted">{t.correct}%</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                      <motion.div
                        className={`h-full rounded-full ${barColor(t.correct)}`}
                        initial={{ width: 0 }}
                        animate={{ width: `${t.correct}%` }}
                        transition={{ duration: 1.2, ease: EASE_OUT, delay: 1 + i * 0.15 }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </motion.div>
          </motion.div>

          {/* Floating confidence matrix: lights the cell the phone's answer lands in */}
          <motion.div
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.9, ease: EASE_OUT, delay: 0.9 }}
            className="absolute right-0 top-10 hidden w-56 sm:block"
          >
            <motion.div
              animate={reduce ? undefined : { y: [0, -8, 0] }}
              transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay: 0.5 }}
              className="-rotate-[3deg] rounded-2xl border border-line bg-surface/95 p-3.5 shadow-xl shadow-ink/10 backdrop-blur"
            >
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted">
                Sure? × Right?
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {MINI_CELLS.map((c) => {
                  const lit = c.id === "miscon" && phase === FINAL;
                  return (
                    <motion.div
                      key={c.id}
                      animate={{ scale: lit ? 1.08 : 1, opacity: phase === FINAL && !lit ? 0.45 : 1 }}
                      transition={{ type: "spring", stiffness: 300, damping: 20 }}
                      className={`rounded-lg px-1.5 py-1.5 text-[10px] font-semibold leading-tight ${c.cls} ${
                        lit ? "ring-2 ring-miscon" : ""
                      }`}
                    >
                      {c.label}
                    </motion.div>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        </div>
      </Tilt>
    </div>
  );
}

function PhoneScreen({ phase, loop }: { phase: number; loop: number }) {
  const picked = phase >= 1;
  const sure = phase >= 2;
  const pressing = phase === 3;
  const result = phase >= 4;

  return (
    <div className="flex h-full flex-col gap-2.5 px-3.5 pb-4 pt-2 text-ink">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-brand">
          Pre-test · {Q.topic}
        </span>
        <span className="rounded-full bg-brand-soft px-2 py-0.5 font-mono text-[10px] text-brand-ink">
          09:12
        </span>
      </div>
      <pre className="overflow-hidden rounded-xl bg-ink p-2.5 font-mono text-[10px] leading-relaxed text-white">
        <code>{Q.code}</code>
      </pre>
      <p className="text-xs font-semibold">{Q.prompt}</p>
      <div className="grid grid-cols-2 gap-1.5">
        {Q.options.map((o) => {
          const on = picked && o.id === PICK.id;
          return (
            <motion.div
              key={o.id}
              animate={on ? { scale: [1, 0.94, 1] } : { scale: 1 }}
              transition={{ duration: 0.35 }}
              className={`relative truncate rounded-lg border-2 px-2 py-1.5 font-mono text-[11px] transition-colors ${
                on ? "border-brand bg-brand-soft" : "border-line bg-surface"
              }`}
            >
              {o.label}
              {on && phase === 1 ? <TapRing key={`tap-a-${loop}`} /> : null}
            </motion.div>
          );
        })}
      </div>
      <div className="flex gap-1.5">
        <span
          className={`relative rounded-full border-2 px-2.5 py-1 text-[10px] font-medium transition-colors ${
            sure ? "border-brand bg-brand-soft" : "border-line"
          }`}
        >
          I&apos;m sure
          {phase === 2 ? <TapRing key={`tap-s-${loop}`} /> : null}
        </span>
        <span className="rounded-full border-2 border-line px-2.5 py-1 text-[10px] font-medium text-muted">
          Just guessing
        </span>
      </div>
      <motion.div
        animate={{ scale: pressing ? 0.95 : 1 }}
        className={`relative rounded-full py-2 text-center text-[11px] font-semibold text-white transition-colors ${
          sure ? "bg-ink" : "bg-ink/30"
        }`}
      >
        Check my answer
        {pressing ? <TapRing key={`tap-c-${loop}`} /> : null}
      </motion.div>

      <AnimatePresence>
        {result ? (
          <motion.div
            key={`result-${loop}`}
            initial={{ y: "110%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "110%", opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="absolute inset-x-2 bottom-2 rounded-2xl border border-miscon/30 bg-miscon-soft p-3 shadow-lg"
          >
            <span className="inline-flex rounded-full bg-miscon px-2 py-0.5 text-[10px] font-semibold text-white">
              Confident but wrong
            </span>
            <p className="mt-1.5 text-xs font-semibold text-ink">
              Misconception: {PICK.misconception}
            </p>
            <p className="mt-1 text-[10.5px] leading-snug text-muted">
              hitung(0) calls hitung(-1), then hitung(-2)… there is nothing to stop it.
            </p>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Expanding ring that marks a simulated tap. */
function TapRing() {
  return (
    <motion.span
      className="pointer-events-none absolute left-1/2 top-1/2 size-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-brand"
      initial={{ scale: 0.3, opacity: 0.9 }}
      animate={{ scale: 1.8, opacity: 0 }}
      transition={{ duration: 0.6, ease: "easeOut" }}
    />
  );
}
