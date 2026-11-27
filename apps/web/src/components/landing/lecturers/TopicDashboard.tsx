import ListOrdered from "lucide-solid/icons/list-ordered";
import Lock from "lucide-solid/icons/lock";
import { animate, inView } from "motion";
import {
  createEffect,
  createSignal,
  createUniqueId,
  For,
  on,
  onCleanup,
  onMount,
  Show,
  untrack,
  type JSX,
} from "solid-js";
import { CELLS, SAMPLE_CLASS_SIZE, TOPICS, type CellId } from "../content";
import { flip } from "../motion/flip";
import { EASE_OUT } from "../motion/Reveal";
import { prefersReducedMotion } from "../motion/reducedMotion";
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

/** Tweens from the previously shown value to `value`; stays at 0 until `start` is true. */
function AnimatedPercent(props: { value: number; start: boolean }) {
  let el!: HTMLSpanElement;
  const reduced = prefersReducedMotion();
  let current = reduced ? untrack(() => props.value) : 0;
  const show = (v: number) => {
    current = v;
    el.textContent = `${Math.round(v)}%`;
  };

  createEffect(() => {
    const value = props.value;
    if (reduced) return show(value);
    if (!props.start) return;
    const controls = animate(current, value, { duration: 0.8, ease: EASE_OUT, onUpdate: show });
    onCleanup(() => controls.stop());
  });

  return (
    <span ref={el} aria-hidden="true">
      {`${Math.round(current)}%`}
    </span>
  );
}

/**
 * Cross-fade between values in one grid cell (framer's `<AnimatePresence initial={false}>` with
 * enter and exit): the new layer rises in while the old one keeps rising out, then unmounts.
 */
function CrossFade<T>(props: {
  value: T;
  y: number;
  duration: number;
  class: string;
  children: (value: T) => JSX.Element;
}) {
  const reduced = prefersReducedMotion();
  let nextId = 0;
  const [layers, setLayers] = createSignal([{ id: 0, value: untrack(() => props.value) }]);

  createEffect(
    on(
      () => props.value,
      (value) => {
        const layer = { id: ++nextId, value };
        setLayers((ls) => (reduced ? [layer] : [...ls, layer]));
      },
      { defer: true },
    ),
  );

  return (
    <For each={layers()}>
      {(layer) => {
        let el!: HTMLDivElement;
        let leaving = false;
        const options = { duration: untrack(() => props.duration), ease: EASE_OUT };
        const y = untrack(() => props.y);

        onMount(() => {
          if (layer.id > 0 && !reduced) animate(el, { opacity: [0, 1], y: [y, 0] }, options);
        });
        createEffect(() => {
          const ls = layers();
          if (leaving || ls[ls.length - 1] === layer) return;
          leaving = true;
          void animate(el, { opacity: 0, y: -y }, options).then(() =>
            setLayers((cur) => cur.filter((l) => l !== layer)),
          );
        });

        return (
          <div ref={el} class={props.class}>
            {props.children(layer.value)}
          </div>
        );
      }}
    </For>
  );
}

/**
 * Lecturer dashboard mockup: a vertical tablist of sample topics (weakest first) and a detail
 * panel for the selected topic. Sample data only; the section labels it with a SampleTag.
 */
export default function TopicDashboard() {
  let root!: HTMLDivElement;
  let list!: HTMLDivElement;
  const tabs: HTMLButtonElement[] = [];
  const bars: HTMLSpanElement[] = [];
  const splits: HTMLSpanElement[] = [];
  const reduced = prefersReducedMotion();
  const baseId = createUniqueId();
  const [selected, setSelected] = createSignal(0);
  const [shown, setShown] = createSignal(reduced);

  const topic = () => TOPICS[selected()];
  const tabId = (i: number) => `${baseId}-tab-${i}`;
  const panelId = `${baseId}-panel`;

  onMount(() => {
    if (reduced) return;
    const stop = inView(
      root,
      () => {
        setShown(true);
        stop(); // once
      },
      { amount: 0.3 },
    );
    onCleanup(stop);
  });

  // Topic bars grow once, staggered, when the dashboard scrolls into view.
  createEffect(
    on(
      shown,
      (isShown) => {
        if (!isShown || reduced) return;
        TOPICS.forEach((t, i) => {
          animate(
            bars[i],
            { width: ["0%", `${t.correct}%`] },
            { duration: 0.9, delay: 0.15 + i * 0.08, ease: EASE_OUT },
          );
        });
      },
      { defer: true },
    ),
  );

  // The stacked confidence bar re-flows to the selected topic's split.
  createEffect(() => {
    const split = topic().split;
    if (!shown()) return;
    CELL_ORDER.forEach((c, i) => {
      const width = `${split[c]}%`;
      if (reduced) splits[i].style.width = width;
      else animate(splits[i], { width }, { duration: 0.9, delay: 0.1 * i, ease: EASE_OUT });
    });
  });

  // The active-row highlight glides between rows (framer `layoutId`).
  function choose(i: number) {
    if (i !== selected()) flip(list, () => setSelected(i), { scale: true });
  }

  function select(i: number) {
    const next = (i + TOPICS.length) % TOPICS.length;
    choose(next);
    tabs[next].focus();
  }

  function onKeyDown(e: KeyboardEvent, i: number) {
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
    <div ref={root} class="@container text-ink">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3 @xl:px-6 @xl:py-4">
        <div class="min-w-0">
          <p class="font-display text-base font-bold @xl:text-xl">Topic map · Week 6 sample</p>
          <p class="text-xs text-muted">
            Class IF-1A · {SAMPLE_CLASS_SIZE} students · sample data
          </p>
        </div>
        <p class="inline-flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 text-[11px] font-medium text-white @xl:text-xs">
          <Lock size={12} aria-hidden="true" />
          Anonymous view · names are never shown
        </p>
      </div>

      <div class="grid gap-4 p-3 @xl:grid-cols-[1fr_1.05fr] @xl:gap-6 @xl:p-6">
        <div class="min-w-0">
          <p class="mb-2 flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-widest text-muted">
            <ListOrdered size={14} aria-hidden="true" />
            Weakest first
          </p>
          <div
            ref={list}
            role="tablist"
            aria-orientation="vertical"
            aria-label="Topics, weakest first"
            class="flex flex-col gap-1"
          >
            <For each={TOPICS}>
              {(t, i) => {
                const active = () => i() === selected();
                return (
                  <button
                    ref={(el) => (tabs[i()] = el)}
                    id={tabId(i())}
                    type="button"
                    role="tab"
                    aria-selected={active()}
                    aria-controls={panelId}
                    aria-label={`${t.topic}, ${t.correct}% correct${
                      t.misconception ? `, dominant misconception: ${t.misconception.name}` : ""
                    }`}
                    tabIndex={active() ? 0 : -1}
                    onClick={() => choose(i())}
                    onFocus={() => choose(i())}
                    onPointerEnter={(e) => {
                      if (e.pointerType === "mouse") choose(i());
                    }}
                    onKeyDown={(e) => onKeyDown(e, i())}
                    class={`relative isolate w-full rounded-2xl px-3 py-2.5 text-left transition-colors ${
                      active() ? "" : "hover:bg-bg"
                    } ${FOCUS_RING}`}
                  >
                    {/* pointer-events-none: removing a hovered highlight makes Chromium re-fire
                        pointerenter on its row, which would snap selection back to the mouse row. */}
                    <Show when={active()}>
                      <span
                        data-flip="topic-active"
                        aria-hidden="true"
                        class="pointer-events-none absolute inset-0 -z-10 rounded-2xl bg-brand-soft ring-1 ring-brand/30"
                      />
                    </Show>
                    <span class="flex items-center justify-between gap-3">
                      <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <span class="font-medium">{t.topic}</span>
                        <Show when={t.misconception}>
                          {(m) => (
                            <span class="rounded-full bg-miscon-soft px-2 py-0.5 text-[11px] font-medium text-miscon">
                              Dominant: {m().name}
                            </span>
                          )}
                        </Show>
                      </span>
                      <span class="shrink-0 font-mono text-sm tabular-nums text-muted">
                        {t.correct}%
                      </span>
                    </span>
                    <span class="mt-2 block h-2 overflow-hidden rounded-full bg-line">
                      <span
                        ref={(el) => (bars[i()] = el)}
                        class={`block h-full rounded-full ${TONE_BAR[toneFor(t.correct)]}`}
                        style={{ width: reduced ? `${t.correct}%` : "0%" }}
                      />
                    </span>
                  </button>
                );
              }}
            </For>
          </div>
        </div>

        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={tabId(selected())}
          tabIndex={0}
          class={`min-w-0 rounded-2xl border border-line bg-bg p-4 @xl:p-5 ${FOCUS_RING}`}
        >
          <p aria-live="polite" class="sr-only">
            {`${topic().topic}: ${topic().correct}% correct. ${
              topic().misconception
                ? `Dominant misconception: ${topic().misconception!.name}.`
                : "No dominant misconception."
            }`}
          </p>

          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-semibold uppercase tracking-widest text-muted">
                Weakest #{selected() + 1} of {TOPICS.length}
              </p>
              <div class="grid">
                <CrossFade
                  value={topic()}
                  y={8}
                  duration={0.25}
                  class="[grid-area:1/1] font-display text-2xl font-bold"
                >
                  {(tp) => tp.topic}
                </CrossFade>
              </div>
            </div>
            <p class="text-right">
              <span
                class={`block font-display text-4xl font-extrabold leading-none tabular-nums transition-colors @xl:text-5xl ${TONE_TEXT[toneFor(topic().correct)]}`}
              >
                <AnimatedPercent value={topic().correct} start={shown()} />
                <span class="sr-only">{topic().correct}%</span>
              </span>
              <span class="text-xs text-muted">answered correctly</span>
            </p>
          </div>

          <p class="mt-5 text-sm font-medium">How sure were they?</p>
          <div class="mt-2 flex h-3 overflow-hidden rounded-full bg-line" aria-hidden="true">
            <For each={CELL_ORDER}>
              {(c, i) => (
                <span
                  ref={(el) => (splits[i()] = el)}
                  class={`block h-full ${CELL_BG[c]} ${i() > 0 ? "border-l-2 border-bg" : ""}`}
                  style={{ width: "0%" }}
                />
              )}
            </For>
          </div>
          <ul class="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            <For each={CELL_ORDER}>
              {(c) => (
                <li class="flex min-w-0 items-center gap-1.5">
                  <span aria-hidden="true" class={`size-2.5 shrink-0 rounded-full ${CELL_BG[c]}`} />
                  <span class="truncate text-muted">{CELLS[c].title}</span>
                  <span class="ml-auto font-mono tabular-nums">{topic().split[c]}%</span>
                </li>
              )}
            </For>
          </ul>

          <div class="mt-5 grid">
            <CrossFade value={topic()} y={10} duration={0.3} class="[grid-area:1/1]">
              {(tp) => (
                <Show
                  when={tp.misconception}
                  fallback={
                    <p class="rounded-2xl border border-mastery/25 bg-mastery-soft p-4 text-sm">
                      No dominant misconception. Wrong answers are spread out.
                    </p>
                  }
                >
                  {(m) => (
                    <div class="rounded-2xl border border-miscon/25 bg-miscon-soft p-4">
                      <p class="text-xs font-semibold uppercase tracking-widest text-miscon">
                        Dominant misconception
                      </p>
                      <p class="mt-1 font-display text-lg font-bold">{m().name}</p>
                      <dl class="mt-3 space-y-2 text-sm">
                        <div>
                          <dt class="font-medium text-muted">Typical wrong belief</dt>
                          <dd>{m().example}</dd>
                        </div>
                        <div>
                          <dt class="font-medium text-muted">Re-explain</dt>
                          <dd>{m().reteach}</dd>
                        </div>
                      </dl>
                    </div>
                  )}
                </Show>
              )}
            </CrossFade>
          </div>
        </div>
      </div>
    </div>
  );
}
