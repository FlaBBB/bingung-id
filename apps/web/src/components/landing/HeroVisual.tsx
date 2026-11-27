import { animate, inView } from "motion";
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
} from "solid-js";
import { QUESTIONS, TOPICS } from "./content";
import PhoneFrame from "./devices/PhoneFrame";
import Enter from "./motion/Enter";
import { EASE_OUT } from "./motion/Reveal";
import { createReducedMotion } from "./motion/reducedMotion";
import Tilt from "./motion/Tilt";

const Q = QUESTIONS[0];
const PICK = Q.options[0]; // "6": the confident-but-wrong answer the loop acts out

// Auto-played student flow: 0 question · 1 tap answer · 2 tap "I'm sure" · 3 tap check · 4 result.
const PHASE_MS = [1400, 1100, 1100, 700, 3600];
const FINAL = PHASE_MS.length - 1;
const SPRING = { type: "spring", stiffness: 260, damping: 26 } as const;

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

/** Endless gentle drift on `el` (skipped under reduced motion). */
function drift(el: HTMLElement, keyframes: Record<string, number[]>, duration: number, delay = 0) {
  const controls = animate(el, keyframes, { duration, delay, repeat: Infinity, ease: "easeInOut" });
  onCleanup(() => controls.stop());
}

export default function HeroVisual() {
  let root!: HTMLDivElement;
  let blobA!: HTMLDivElement;
  let blobB!: HTMLDivElement;
  let phoneFloat!: HTMLDivElement;
  let mapFloat!: HTMLDivElement;
  let matrixFloat!: HTMLDivElement;
  const reduced = createReducedMotion();
  const [visible, setVisible] = createSignal(false);
  const [tick, setTick] = createSignal(0);

  onMount(() => {
    onCleanup(
      inView(
        root,
        () => {
          setVisible(true);
          return () => setVisible(false);
        },
        { amount: 0.3 },
      ),
    );
    if (reduced()) return;
    drift(blobA, { x: [0, 24, 0], y: [0, -18, 0] }, 9);
    drift(blobB, { x: [0, -20, 0], y: [0, 16, 0] }, 11);
    drift(phoneFloat, { y: [0, -10, 0] }, 6);
    drift(mapFloat, { y: [0, 8, 0] }, 7, 1);
    drift(matrixFloat, { y: [0, -8, 0] }, 5, 0.5);
  });

  // Advance the scripted flow only while on screen.
  createEffect(() => {
    if (reduced() || !visible()) return;
    const t = setTimeout(() => setTick((n) => n + 1), PHASE_MS[tick() % PHASE_MS.length]);
    onCleanup(() => clearTimeout(t));
  });

  const phase = () => (reduced() ? FINAL : tick() % PHASE_MS.length);

  return (
    <div ref={root} aria-hidden="true" class="relative mx-auto w-full max-w-[30rem] select-none">
      {/* soft glow blobs */}
      <div ref={blobA} class="absolute -left-6 top-10 size-56 rounded-full bg-brand/25 blur-3xl" />
      <div ref={blobB} class="absolute -right-4 bottom-6 size-48 rounded-full bg-lime/50 blur-3xl" />

      <Tilt max={7} class="relative">
        <div class="relative flex justify-center py-6 sm:justify-start sm:pl-2">
          <Enter
            from={{ opacity: 0, y: 40, rotate: -4 }}
            to={{ opacity: 1, y: 0, rotate: -2 }}
            duration={0.9}
            delay={0.3}
            class="w-[250px] sm:w-[270px]"
            style={{ transform: "rotate(-2deg)" }}
          >
            <div ref={phoneFloat}>
              <PhoneFrame>
                <PhoneScreen phase={phase} />
              </PhoneFrame>
            </div>
          </Enter>

          {/* Floating topic-map card */}
          <Enter
            from={{ opacity: 0, x: 40 }}
            to={{ opacity: 1, x: 0 }}
            duration={0.9}
            delay={0.7}
            class="absolute bottom-14 right-0 hidden w-48 sm:block"
          >
            <div
              ref={mapFloat}
              class="rotate-[3deg] rounded-2xl border border-line bg-surface/95 p-4 shadow-xl shadow-ink/10 backdrop-blur"
            >
              <p class="text-[11px] font-semibold uppercase tracking-widest text-muted">Topic map</p>
              <ul class="mt-3 space-y-2.5">
                <For each={TOPICS.slice(0, 3)}>
                  {(t, i) => {
                    let bar!: HTMLDivElement;
                    onMount(() => {
                      if (reduced()) return;
                      animate(
                        bar,
                        { width: ["0%", `${t.correct}%`] },
                        { duration: 1.2, ease: EASE_OUT, delay: 1 + i() * 0.15 },
                      );
                    });
                    return (
                      <li class="text-xs">
                        <div class="flex justify-between">
                          <span class="font-medium text-ink">{t.topic}</span>
                          <span class="font-mono text-muted">{t.correct}%</span>
                        </div>
                        <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                          <div
                            ref={bar}
                            class={`h-full rounded-full ${barColor(t.correct)}`}
                            style={{ width: reduced() ? `${t.correct}%` : "0%" }}
                          />
                        </div>
                      </li>
                    );
                  }}
                </For>
              </ul>
            </div>
          </Enter>

          {/* Floating confidence matrix: lights the cell the phone's answer lands in */}
          <Enter
            from={{ opacity: 0, x: 30 }}
            to={{ opacity: 1, x: 0 }}
            duration={0.9}
            delay={0.9}
            class="absolute right-0 top-10 hidden w-56 sm:block"
          >
            <div
              ref={matrixFloat}
              class="-rotate-[3deg] rounded-2xl border border-line bg-surface/95 p-3.5 shadow-xl shadow-ink/10 backdrop-blur"
            >
              <p class="text-[11px] font-semibold uppercase tracking-widest text-muted">
                Sure? × Right?
              </p>
              <div class="mt-2 grid grid-cols-2 gap-1.5">
                <For each={MINI_CELLS}>
                  {(c) => {
                    const lit = () => c.id === "miscon" && phase() === FINAL;
                    const dim = () => phase() === FINAL && !lit();
                    return (
                      <div
                        class={`rounded-lg px-1.5 py-1.5 text-[10px] font-semibold leading-tight transition-[scale,opacity] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none ${c.cls}`}
                        classList={{ "ring-2 ring-miscon scale-[1.08]": lit(), "opacity-45": dim() }}
                      >
                        {c.label}
                      </div>
                    );
                  }}
                </For>
              </div>
            </div>
          </Enter>
        </div>
      </Tilt>
    </div>
  );
}

function PhoneScreen(props: { phase: Accessor<number> }) {
  let check!: HTMLDivElement;
  let resultCard!: HTMLDivElement;
  const picked = () => props.phase() >= 1;
  const sure = () => props.phase() >= 2;
  const result = () => props.phase() >= FINAL;

  // The result card slides up on the last phase and back down when the loop restarts.
  createEffect(
    on(
      result,
      (shown) => animate(resultCard, shown ? { y: "0%", opacity: 1 } : { y: "110%", opacity: 0 }, SPRING),
      { defer: true },
    ),
  );

  createEffect(
    on(
      () => props.phase() === 3,
      (pressing) => animate(check, { scale: pressing ? 0.95 : 1 }, { duration: 0.2 }),
      { defer: true },
    ),
  );

  return (
    <div class="flex h-full flex-col gap-2.5 px-3.5 pb-4 pt-2 text-ink">
      <div class="flex items-center justify-between">
        <span class="text-[10px] font-semibold uppercase tracking-widest text-brand">
          Pre-test · {Q.topic}
        </span>
        <span class="rounded-full bg-brand-soft px-2 py-0.5 font-mono text-[10px] text-brand-ink">
          09:12
        </span>
      </div>
      <pre class="overflow-hidden rounded-xl bg-ink p-2.5 font-mono text-[10px] leading-relaxed text-white">
        <code>{Q.code}</code>
      </pre>
      <p class="text-xs font-semibold">{Q.prompt}</p>
      <div class="grid grid-cols-2 gap-1.5">
        <For each={Q.options}>
          {(o) => {
            let el!: HTMLDivElement;
            const isPick = o.id === PICK.id;
            const on_ = () => picked() && isPick;
            createEffect(
              on(
                () => isPick && props.phase() === 1,
                (tapped) => tapped && animate(el, { scale: [1, 0.94, 1] }, { duration: 0.35 }),
                { defer: true },
              ),
            );
            return (
              <div
                ref={el}
                class="relative truncate rounded-lg border-2 px-2 py-1.5 font-mono text-[11px] transition-colors"
                classList={{
                  "border-brand bg-brand-soft": on_(),
                  "border-line bg-surface": !on_(),
                }}
              >
                {o.label}
                <Show when={isPick && props.phase() === 1}>
                  <TapRing />
                </Show>
              </div>
            );
          }}
        </For>
      </div>
      <div class="flex gap-1.5">
        <span
          class="relative rounded-full border-2 px-2.5 py-1 text-[10px] font-medium transition-colors"
          classList={{ "border-brand bg-brand-soft": sure(), "border-line": !sure() }}
        >
          I'm sure
          <Show when={props.phase() === 2}>
            <TapRing />
          </Show>
        </span>
        <span class="rounded-full border-2 border-line px-2.5 py-1 text-[10px] font-medium text-muted">
          Just guessing
        </span>
      </div>
      <div
        ref={check}
        class="relative rounded-full py-2 text-center text-[11px] font-semibold text-white transition-colors"
        classList={{ "bg-ink": sure(), "bg-ink/30": !sure() }}
      >
        Check my answer
        <Show when={props.phase() === 3}>
          <TapRing />
        </Show>
      </div>

      <div
        ref={resultCard}
        class="absolute inset-x-2 bottom-2 rounded-2xl border border-miscon/30 bg-miscon-soft p-3 shadow-lg"
        style={untrack(result) ? undefined : { transform: "translateY(110%)", opacity: 0 }}
      >
        <span class="inline-flex rounded-full bg-miscon px-2 py-0.5 text-[10px] font-semibold text-white">
          Confident but wrong
        </span>
        <p class="mt-1.5 text-xs font-semibold text-ink">Misconception: {PICK.misconception}</p>
        <p class="mt-1 text-[10.5px] leading-snug text-muted">
          hitung(0) calls hitung(-1), then hitung(-2)… there is nothing to stop it.
        </p>
      </div>
    </div>
  );
}

/** Expanding ring that marks a simulated tap. */
function TapRing() {
  let el!: HTMLSpanElement;
  onMount(() => {
    animate(el, { scale: [0.3, 1.8], opacity: [0.9, 0] }, { duration: 0.6, ease: "easeOut" });
  });
  return (
    <span
      ref={el}
      class="pointer-events-none absolute left-1/2 top-1/2 size-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-brand"
    />
  );
}
