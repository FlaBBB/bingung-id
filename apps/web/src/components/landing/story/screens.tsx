import Check from "lucide-solid/icons/check";
import EyeOff from "lucide-solid/icons/eye-off";
import FileText from "lucide-solid/icons/file-text";
import Lock from "lucide-solid/icons/lock";
import Pencil from "lucide-solid/icons/pencil";
import ShieldCheck from "lucide-solid/icons/shield-check";
import Sparkles from "lucide-solid/icons/sparkles";
import Timer from "lucide-solid/icons/timer";
import Upload from "lucide-solid/icons/upload";
import type { LucideIcon } from "lucide-solid";
import { animate, type AnimationOptions, type DOMKeyframesDefinition } from "motion";
import {
  createEffect,
  createSignal,
  For,
  on,
  onCleanup,
  onMount,
  Show,
  untrack,
  type Accessor,
  type JSX,
  type ParentProps,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import { QUESTIONS, SAMPLE_CLASS_SIZE, STORY, TOPICS } from "../content";
import { EASE_OUT } from "../motion/Reveal";
import { prefersReducedMotion } from "../motion/reducedMotion";

// Screen contents for the "How it works" story. Laptop screens are 464×290 design px, phone
// screens ~180px wide. Every screen animates on mount and, under reduced motion, renders its end
// state straight away (no entrance, no timers, no loops).

const QUESTION = QUESTIONS[0];

/** Animatable values used by the story mockups (motion's shorthand transform keys). */
export type Pose = {
  x?: number | string;
  y?: number;
  scale?: number;
  scaleX?: number;
  rotate?: number;
  opacity?: number;
  filter?: string;
};

/** Inline CSS for a pose, so an element paints in its starting pose before motion takes over. */
export function poseStyle(pose: Pose): JSX.CSSProperties {
  const transform = [
    pose.x === undefined ? "" : `translateX(${typeof pose.x === "number" ? `${pose.x}px` : pose.x})`,
    pose.y === undefined ? "" : `translateY(${pose.y}px)`,
    pose.scale === undefined ? "" : `scale(${pose.scale})`,
    pose.scaleX === undefined ? "" : `scaleX(${pose.scaleX})`,
    pose.rotate === undefined ? "" : `rotate(${pose.rotate}deg)`,
  ]
    .filter(Boolean)
    .join(" ");
  return { opacity: pose.opacity, filter: pose.filter, transform: transform || undefined };
}

/** `from → to` keyframes for every key of `to` (framer's `initial` + `animate`). */
export function fromTo(from: Pose, to: Pose): DOMKeyframesDefinition {
  const frames: Record<string, unknown> = {};
  for (const key of Object.keys(to) as (keyof Pose)[]) frames[key] = [from[key], to[key]];
  return frames as DOMKeyframesDefinition;
}

/** Counts 0 → max, one step every `every` ms after `delay` ms. Stops at max; idle when disabled. */
function createTicker(max: number, every: number, enabled: boolean, delay = every): Accessor<number> {
  const [count, setCount] = createSignal(0);
  if (enabled) {
    let id: number | undefined;
    const schedule = (n: number) => {
      if (n >= max) return;
      id = window.setTimeout(
        () => {
          setCount(n + 1);
          schedule(n + 1);
        },
        n === 0 ? delay : every,
      );
    };
    schedule(0);
    onCleanup(() => clearTimeout(id));
  }
  return count;
}

type Tag = "div" | "p" | "span" | "li";

/**
 * framer's `motion.<tag> initial={from} animate={to}`: plays `from → to` once `play` is true
 * (default: on mount). Under reduced motion it renders the end state and never animates.
 */
function MotionIn(
  props: ParentProps<{
    as?: Tag;
    class?: string;
    style?: JSX.CSSProperties;
    from: Pose;
    to: Pose;
    transition: AnimationOptions;
    play?: boolean;
  }>,
) {
  let el!: HTMLElement;
  const reduce = prefersReducedMotion();
  const from = untrack(() => props.from); // read once: the entrance plays once
  // Applied once in `ref`, not as a `style` prop: Dynamic spreads all props in one effect, and
  // Solid re-sets every style key when it re-runs, so any class change would snap the element
  // back to its `from` pose.
  const style = untrack(() => (reduce ? props.style : { ...props.style, ...poseStyle(from) }));
  let played = false;

  createEffect(() => {
    if (reduce || played || props.play === false) return;
    played = true;
    animate(el, fromTo(from, props.to), props.transition);
  });

  return (
    <Dynamic
      component={props.as ?? "div"}
      ref={(node: HTMLElement) => {
        el = node;
        for (const [key, value] of Object.entries(style ?? {})) {
          if (value != null) node.style.setProperty(key, String(value));
        }
      }}
      class={props.class}
    >
      {props.children}
    </Dynamic>
  );
}

/** An endlessly repeating animation (shimmer, caret, live dot). Only render it when motion is allowed. */
function Loop(props: { class: string; style?: JSX.CSSProperties; keyframes: DOMKeyframesDefinition; transition: AnimationOptions }) {
  let el!: HTMLSpanElement;
  onMount(() => {
    const controls = animate(el, props.keyframes, { ...props.transition, repeat: Infinity });
    onCleanup(() => controls.stop());
  });
  return <span ref={el} class={props.class} style={props.style} />;
}

/** framer's `animate={active ? { scale: [1, peak, 1] } : { scale: 1 }}`: a bump each time `active` turns on. */
function Pulse(props: ParentProps<{ as: "li" | "span"; class: string; active: boolean; peak: number }>) {
  let el!: HTMLElement;
  const reduce = prefersReducedMotion();
  createEffect(
    on(
      () => props.active,
      (active) => {
        if (active && !reduce) animate(el, { scale: [1, props.peak, 1] }, { duration: 0.35 });
      },
    ),
  );
  return (
    <Dynamic component={props.as} ref={(node: HTMLElement) => (el = node)} class={props.class}>
      {props.children}
    </Dynamic>
  );
}

function ScreenHeader(props: { icon: LucideIcon; title: string; meta: string; right?: JSX.Element }) {
  return (
    <div class="flex items-center gap-2.5">
      <span class="grid size-8 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
        <Dynamic component={props.icon} size={16} />
      </span>
      <div class="min-w-0 flex-1 leading-tight">
        <p class="truncate text-[13px] font-semibold text-ink">{props.title}</p>
        <p class="truncate text-[11px] text-muted">{props.meta}</p>
      </div>
      {props.right}
    </div>
  );
}

/* ───────────────────────── 1 · Upload ───────────────────────── */

export function UploadScreen() {
  const reduce = prefersReducedMotion();
  const [progress, setProgress] = createSignal(reduce ? 100 : 0);

  onMount(() => {
    if (reduce) return;
    const controls = animate(0, 100, {
      delay: 0.7,
      duration: 1.5,
      ease: "easeInOut",
      onUpdate: setProgress,
    });
    onCleanup(() => controls.stop());
  });

  return (
    <div class="flex h-full flex-col p-4">
      <ScreenHeader icon={Upload} title="New pre-test" meta={`${STORY.week} · Intro to Programming`} />
      <div class="relative mt-3 flex flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-brand/40 bg-brand-soft/60">
        <MotionIn
          as="p"
          class="absolute top-3 text-[11px] font-medium text-brand-ink/70"
          from={{ opacity: 1 }}
          to={{ opacity: 0.45 }}
          transition={{ delay: 0.4 }}
          style={reduce ? { opacity: 0.45 } : undefined}
        >
          Drop slides, notes or a handout
        </MotionIn>
        <MotionIn
          class="w-[300px] rounded-2xl border border-line bg-surface p-3 shadow-xl shadow-brand/15"
          from={{ y: -120, opacity: 0, rotate: -8 }}
          to={{ y: 0, opacity: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 240, damping: 18, delay: 0.15 }}
        >
          <div class="flex items-center gap-3">
            <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-miscon-soft text-miscon">
              <FileText size={20} />
            </span>
            <div class="min-w-0 flex-1">
              <p class="truncate font-mono text-[12px] font-semibold text-ink">{STORY.file.name}</p>
              <p class="text-[11px] text-muted">
                {STORY.file.size} · {STORY.file.detail}
              </p>
            </div>
            <MotionIn
              as="span"
              class="grid size-6 place-items-center rounded-full bg-mastery text-white"
              from={{ scale: 0, rotate: -90 }}
              to={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 400, damping: 15, delay: 2.3 }}
            >
              <Check size={14} stroke-width={3} />
            </MotionIn>
          </div>
          <div class="mt-3 flex items-center gap-2">
            <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
              <div class="h-full rounded-full bg-brand" style={{ width: `${progress()}%` }} />
            </div>
            <span class="w-8 text-right font-mono text-[10px] text-muted">{Math.round(progress())}%</span>
          </div>
        </MotionIn>
        <MotionIn
          as="p"
          class="mt-4 inline-flex items-center gap-1.5 rounded-full bg-mastery-soft px-3 py-1 text-[11px] font-semibold text-mastery"
          from={{ opacity: 0, y: 8 }}
          to={{ opacity: 1, y: 0 }}
          transition={{ delay: 2.5, duration: 0.4, ease: EASE_OUT }}
        >
          <Check size={12} stroke-width={3} /> Uploaded · ready to draft questions
        </MotionIn>
      </div>
    </div>
  );
}

/* ───────────────────────── 2 · AI drafts ───────────────────────── */

function Shimmer(props: { reduce: boolean; class: string }) {
  return (
    <div class={`relative overflow-hidden rounded-full bg-line/70 ${props.class}`}>
      <Show when={!props.reduce}>
        <Loop
          class="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/90 to-transparent"
          style={{ transform: "translateX(-100%)" }}
          keyframes={{ x: ["-100%", "220%"] }}
          transition={{ duration: 1.3, ease: "easeInOut" }}
        />
      </Show>
    </div>
  );
}

export function DraftScreen() {
  const reduce = prefersReducedMotion();
  const typed = createTicker(QUESTION.code.length, 24, !reduce, 350);
  const shown = () => (reduce ? QUESTION.code.length : typed());
  const done = () => shown() >= QUESTION.code.length;

  return (
    <div class="flex h-full flex-col gap-2 p-3">
      <ScreenHeader
        icon={Sparkles}
        title="Drafting questions"
        meta={`From ${STORY.file.name}`}
        right={<span class="rounded-full bg-lime px-2 py-0.5 text-[10px] font-semibold text-ink">AI draft</span>}
      />
      <div class="rounded-2xl border border-line bg-bg p-2.5">
        <div class="flex items-center justify-between">
          <span class="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-ink">
            Q1 · {QUESTION.topic}
          </span>
          <span class="text-[10px] text-muted">{QUESTION.prompt}</span>
        </div>
        <pre class="mt-1.5 h-[54px] overflow-hidden rounded-xl bg-ink px-3 py-1.5 font-mono text-[11px] leading-[15px] text-white">
          {QUESTION.code.slice(0, shown())}
          <Show when={!done()}>
            <Loop
              class="ml-px inline-block h-3 w-1.5 translate-y-0.5 bg-lime"
              keyframes={{ opacity: [1, 0, 1] }}
              transition={{ duration: 0.8 }}
            />
          </Show>
        </pre>
        <ul class="mt-1.5 grid grid-cols-2 gap-1.5">
          <For each={QUESTION.options}>
            {(option, i) => (
              <MotionIn
                as="li"
                class="flex min-w-0 items-center justify-between gap-1.5 rounded-lg border border-line bg-surface px-2 py-0.5"
                from={{ opacity: 0, y: 8 }}
                to={{ opacity: 1, y: 0 }}
                play={done()}
                transition={{ delay: i() * 0.22, duration: 0.35, ease: EASE_OUT }}
              >
                <span class="truncate font-mono text-[11px] text-ink">
                  {option.id}) {option.label}
                </span>
                <MotionIn
                  as="span"
                  class={`shrink-0 rounded-full px-1.5 py-px text-[9px] font-semibold ${
                    option.correct ? "bg-mastery-soft text-mastery" : "bg-miscon-soft text-miscon"
                  }`}
                  from={{ opacity: 0, scale: 0.6 }}
                  to={{ opacity: 1, scale: 1 }}
                  play={done()}
                  transition={{ delay: 0.25 + i() * 0.22, type: "spring", stiffness: 380, damping: 18 }}
                >
                  {option.correct ? "correct" : option.misconception}
                </MotionIn>
              </MotionIn>
            )}
          </For>
        </ul>
      </div>
      <For each={QUESTIONS.slice(1)}>
        {(q, i) => (
          <div class="flex items-center gap-2 rounded-xl border border-line px-3 py-1">
            <span class="shrink-0 text-[10px] font-semibold text-muted">
              Q{i() + 2} · {q.topic}
            </span>
            <Shimmer reduce={reduce} class="h-2 flex-1" />
          </div>
        )}
      </For>
    </div>
  );
}

/* ───────────────────────── 3 · Lecturer approves ───────────────────────── */

export function ApproveScreen() {
  const reduce = prefersReducedMotion();
  const ticks = createTicker(QUESTIONS.length, 750, !reduce, 600);
  const approved = () => (reduce ? QUESTIONS.length : ticks());

  return (
    <div class="flex h-full flex-col gap-2 p-3">
      <ScreenHeader
        icon={ShieldCheck}
        title="Review drafts"
        meta={`${STORY.week} · ${QUESTIONS.length} questions`}
        right={
          <span class="font-mono text-[11px] text-muted">
            {approved()}/{QUESTIONS.length} approved
          </span>
        }
      />
      <ul class="flex flex-col gap-2">
        <For each={QUESTIONS}>
          {(q, i) => {
            const isApproved = () => i() < approved();
            const mapped = q.options.filter((o) => o.misconception).length;
            return (
              <MotionIn
                as="li"
                class={`flex items-center gap-3 rounded-2xl border px-3 py-1.5 transition-colors duration-300 ${
                  isApproved() ? "border-mastery/40 bg-mastery-soft/60" : "border-line bg-surface"
                }`}
                from={{ opacity: 0, x: -16 }}
                to={{ opacity: 1, x: 0 }}
                transition={{ delay: i() * 0.1, duration: 0.4, ease: EASE_OUT }}
              >
                <div class="min-w-0 flex-1">
                  <p class="truncate text-[12px] font-semibold text-ink">
                    Q{i() + 1} · {q.topic}
                    <span class="font-medium text-miscon"> · {mapped} misconceptions mapped</span>
                  </p>
                  <p class="truncate font-mono text-[10px] text-muted">{q.code.split("\n")[0]}</p>
                </div>
                <span class="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[10px] font-medium text-muted">
                  <Pencil size={10} /> Edit
                </span>
                <span
                  class={`inline-flex w-[84px] shrink-0 items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors duration-300 ${
                    isApproved() ? "bg-mastery text-white" : "bg-ink text-white"
                  }`}
                >
                  <Show when={isApproved()} fallback="Approve">
                    <MotionIn
                      as="span"
                      class="inline-flex items-center gap-1"
                      from={{ scale: 0.4, opacity: 0 }}
                      to={{ scale: 1, opacity: 1 }}
                      transition={{ type: "spring", stiffness: 420, damping: 16 }}
                    >
                      <Check size={11} stroke-width={3} /> Approved
                    </MotionIn>
                  </Show>
                </span>
              </MotionIn>
            );
          }}
        </For>
      </ul>
      <div class="mt-auto flex items-center justify-between gap-3">
        <p class="flex items-center gap-1.5 text-[11px] font-medium text-ink">
          <ShieldCheck size={14} class="text-mastery" />
          Nothing reaches students until approved.
        </p>
        <span
          class={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors duration-500 ${
            approved() >= QUESTIONS.length ? "bg-brand text-white" : "bg-line text-muted"
          }`}
        >
          Publish pre-test
        </span>
      </div>
    </div>
  );
}

/* ───────────────────────── 4 · Pre-test (lecturer + student) ───────────────────────── */

const SEATS = Array.from({ length: SAMPLE_CLASS_SIZE }, (_, i) => i);

export function LiveScreen() {
  const reduce = prefersReducedMotion();
  const ticks = createTicker(STORY.answered, 90, !reduce, 500);
  const answered = () => (reduce ? STORY.answered : ticks());

  return (
    <div class="flex h-full flex-col gap-3 p-4">
      <div class="max-w-[250px]">
        <ScreenHeader
          icon={Timer}
          title="Pre-test is live"
          meta={QUESTIONS.map((q) => q.topic).join(" · ")}
          right={
            <span class="relative flex size-2.5">
              <Show when={!reduce}>
                <Loop
                  class="absolute inset-0 rounded-full bg-miscon"
                  keyframes={{ scale: [1, 2.4], opacity: [0.6, 0] }}
                  transition={{ duration: 1.2 }}
                />
              </Show>
              <span class="relative size-2.5 rounded-full bg-miscon" />
            </span>
          }
        />
      </div>
      <div class="max-w-[250px] rounded-2xl border border-line bg-bg p-3">
        <p class="font-display text-[34px] font-extrabold leading-none text-ink">
          {answered()}
          <span class="text-[18px] font-bold text-muted">/{SAMPLE_CLASS_SIZE}</span>
        </p>
        <p class="mt-1 text-[11px] text-muted">students answered</p>
        <div class="mt-3 grid grid-cols-16 gap-1">
          <For each={SEATS}>
            {(i) => (
              <span
                class={`aspect-square rounded-md transition-colors duration-300 ${
                  i < answered() ? "bg-brand" : "bg-line"
                }`}
              />
            )}
          </For>
        </div>
      </div>
      <p class="flex max-w-[250px] items-center gap-1.5 text-[11px] text-muted">
        <EyeOff size={13} class="shrink-0 text-brand" />
        Anonymous: you see topics, not names.
      </p>
    </div>
  );
}

export function PretestScreen() {
  const reduce = prefersReducedMotion();
  const seconds = createTicker(600, 1000, !reduce);
  const phaseTicks = createTicker(2, 1000, !reduce, 1100);
  const phase = () => (reduce ? 2 : phaseTicks());
  const clock = () => {
    const left = 600 - (reduce ? 3 : seconds());
    return `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  };
  const picked = QUESTION.options[0];

  return (
    <div class="flex h-full flex-col gap-2 px-3 pb-3 pt-1">
      <div class="flex items-center justify-between">
        <span class="text-[11px] font-semibold text-ink">Pre-test · Q1</span>
        <span class="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-lime">
          <Timer size={10} /> {clock()}
        </span>
      </div>
      <div class="h-1 overflow-hidden rounded-full bg-line">
        <div class="h-full w-[12%] rounded-full bg-brand" />
      </div>
      <pre class="overflow-hidden whitespace-pre rounded-xl bg-ink p-2 font-mono text-[8px] leading-[12px] text-white">
        {QUESTION.code}
      </pre>
      <p class="text-[11px] font-semibold text-ink">{QUESTION.prompt}</p>
      <ul class="flex flex-col gap-1">
        <For each={QUESTION.options}>
          {(option) => {
            const selected = () => phase() >= 1 && option.id === picked.id;
            return (
              <Pulse
                as="li"
                peak={1.04}
                active={selected()}
                class={`rounded-lg border-2 px-2 py-1 font-mono text-[10px] transition-colors duration-300 ${
                  selected() ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface text-ink"
                }`}
              >
                {option.label}
              </Pulse>
            );
          }}
        </For>
      </ul>
      <p class="mt-1 text-[10px] font-semibold text-muted">How sure are you?</p>
      <div class="grid grid-cols-2 gap-1.5">
        <For each={["I'm sure", "Just guessing"]}>
          {(choice, i) => {
            const selected = () => phase() >= 2 && i() === 0;
            return (
              <Pulse
                as="span"
                peak={1.08}
                active={selected()}
                class={`rounded-full border-2 px-1 py-1 text-center text-[9.5px] font-semibold transition-colors duration-300 ${
                  selected() ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink"
                }`}
              >
                {choice}
              </Pulse>
            );
          }}
        </For>
      </div>
    </div>
  );
}

/* ───────────────────────── 5 · Topic map + private feedback ───────────────────────── */

export function MapScreen() {
  return (
    <div class="flex h-full flex-col gap-3 p-4">
      <div class="max-w-[350px]">
        <ScreenHeader
          icon={Sparkles}
          title={`Topic map · ${STORY.week}`}
          meta={`${SAMPLE_CLASS_SIZE} students · anonymous · weakest first`}
        />
      </div>
      <ul class="flex max-w-[340px] flex-col gap-2">
        <For each={TOPICS}>
          {(row, i) => (
            <li>
              <div class="flex items-center gap-2">
                <span class="w-[70px] shrink-0 text-[11px] font-medium text-ink">{row.topic}</span>
                <div class="h-2 flex-1 overflow-hidden rounded-full bg-line">
                  <MotionIn
                    class={`h-full origin-left rounded-full ${
                      row.correct < 50 ? "bg-miscon" : row.correct < 70 ? "bg-lucky" : "bg-mastery"
                    }`}
                    style={{ width: `${row.correct}%` }}
                    from={{ scaleX: 0 }}
                    to={{ scaleX: 1 }}
                    transition={{ delay: 0.2 + i() * 0.1, duration: 0.9, ease: EASE_OUT }}
                  />
                </div>
                <span class="w-8 shrink-0 text-right font-mono text-[11px] text-ink">{row.correct}%</span>
              </div>
              <Show when={row.misconception}>
                {(misconception) => (
                  <MotionIn
                    as="span"
                    class="ml-[78px] mt-1 inline-block rounded-full bg-miscon-soft px-2 py-px text-[9.5px] font-semibold text-miscon"
                    from={{ opacity: 0, x: -6 }}
                    to={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.9 + i() * 0.12, duration: 0.35 }}
                  >
                    Dominant: {misconception().name}
                  </MotionIn>
                )}
              </Show>
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}

export function FeedbackScreen() {
  return (
    <div class="flex h-full flex-col gap-2 px-3 pb-3 pt-1">
      <div class="flex items-center justify-between">
        <span class="text-[11px] font-semibold text-ink">Your result</span>
        <span class="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[9px] font-semibold text-brand-ink">
          <Lock size={9} /> Only you
        </span>
      </div>
      <MotionIn
        class="rounded-2xl border border-miscon/30 bg-miscon-soft p-3"
        from={{ opacity: 0, y: 24, scale: 0.95 }}
        to={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 240, damping: 20, delay: 0.15 }}
      >
        <p class="text-[10px] font-semibold uppercase tracking-wider text-miscon">Misconception</p>
        <p class="mt-0.5 font-display text-[17px] font-bold leading-tight text-ink">
          {QUESTION.options[0].misconception}
        </p>
        <MotionIn
          as="p"
          class="mt-2 text-[10px] leading-snug text-ink/80"
          from={{ opacity: 0, y: 6 }}
          to={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.53, duration: 0.4, ease: EASE_OUT }}
        >
          You chose <span class="font-mono font-semibold">{STORY.feedback.chose}</span> and were sure.{" "}
          {STORY.feedback.line}
        </MotionIn>
      </MotionIn>
      <MotionIn
        from={{ opacity: 0, y: 6 }}
        to={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.71, duration: 0.4, ease: EASE_OUT }}
      >
        <p class="text-[10px] font-semibold text-muted">Try this fix</p>
        <pre class="mt-1 overflow-hidden whitespace-pre rounded-xl bg-ink p-2 font-mono text-[9px] leading-[13px] text-lime">
          {STORY.feedback.fix}
        </pre>
      </MotionIn>
    </div>
  );
}
