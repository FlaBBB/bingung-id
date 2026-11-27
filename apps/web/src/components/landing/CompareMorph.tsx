import { createSignal, For, Show } from "solid-js";
import { CELLS, COMPARE_SAMPLE, cellFor, type CellId } from "./content";
import Enter from "./motion/Enter";
import { flip } from "./motion/flip";
import { FOCUS_RING } from "./SectionIntro";

type View = "quiz" | "bingung";

const CELL_BG: Record<CellId, string> = {
  mastery: "bg-mastery",
  lucky: "bg-lucky",
  miscon: "bg-miscon",
  notyet: "bg-notyet",
};

const SCORE = COMPARE_SAMPLE.filter((a) => a.correct).length;

// Topics in first-seen order, each with the indexes of its answers.
const GROUPS = COMPARE_SAMPLE.reduce<{ topic: string; idx: number[] }[]>((acc, a, i) => {
  const g = acc.find((x) => x.topic === a.topic);
  if (g) g.idx.push(i);
  else acc.push({ topic: a.topic, idx: [i] });
  return acc;
}, []).reverse(); // weakest (last-taught) first reads better

const TABS: readonly { id: View; label: string }[] = [
  { id: "quiz", label: "Quiz score" },
  { id: "bingung", label: "bingung.id" },
];

const LEGEND: Record<View, { label: string; cls: string }[]> = {
  quiz: [
    { label: "Correct", cls: "bg-mastery" },
    { label: "Wrong", cls: "bg-miscon" },
  ],
  bingung: (Object.keys(CELLS) as CellId[]).map((c) => ({ label: CELLS[c].title, cls: CELL_BG[c] })),
};

const CHIP = "grid size-10 place-items-center rounded-xl text-xs font-semibold text-white";

/** The same ten answers, morphing between a quiz score and a bingung.id topic report. */
export default function CompareMorph() {
  let root!: HTMLDivElement;
  const [view, setView] = createSignal<View>("bingung");

  // Chips (`ans-i`) and the toggle pill glide to their new boxes (framer `layoutId`).
  function choose(next: View) {
    if (next !== view()) flip(root, () => setView(next), { scale: true });
  }

  return (
    <div ref={root} class="rounded-3xl border border-line bg-surface p-5 md:p-8">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p class="font-display text-xl font-bold">Same 10 answers. Two reports.</p>
          <p class="mt-1 text-sm text-muted">Flip between them and watch the answers regroup.</p>
        </div>
        <div class="relative flex rounded-full border border-line bg-bg p-1" role="group" aria-label="Report view">
          <For each={TABS}>
            {(t) => (
              <button
                type="button"
                aria-pressed={view() === t.id}
                onClick={() => choose(t.id)}
                class={`relative rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                  view() === t.id ? "text-white" : "text-muted hover:text-ink"
                } ${FOCUS_RING}`}
              >
                <Show when={view() === t.id}>
                  <span
                    data-flip="compare-toggle"
                    class={`absolute inset-0 rounded-full ${t.id === "quiz" ? "bg-ink" : "bg-brand"}`}
                  />
                </Show>
                <span class="relative">{t.label}</span>
              </button>
            )}
          </For>
        </div>
      </div>

      <div class="mt-8 min-h-[17rem]" aria-live="polite">
        <Show
          when={view() === "quiz"}
          fallback={
            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <For each={GROUPS}>
                {(g) => {
                  const miscon = g.idx.find((i) => COMPARE_SAMPLE[i].misconception);
                  const cells = g.idx.map((i) => cellFor(COMPARE_SAMPLE[i].correct, COMPARE_SAMPLE[i].sure));
                  return (
                    <Enter
                      from={{ opacity: 0 }}
                      to={{ opacity: 1 }}
                      class={`rounded-2xl border p-4 ${
                        miscon !== undefined ? "border-miscon/40 bg-miscon-soft" : "border-line bg-bg"
                      }`}
                    >
                      <p class="font-semibold text-ink">{g.topic}</p>
                      <div class="mt-3 flex gap-2">
                        <For each={g.idx}>
                          {(i, k) => (
                            <span
                              data-flip={`ans-${i}`}
                              title={CELLS[cells[k()]].title}
                              class={`${CHIP} ${CELL_BG[cells[k()]]}`}
                            >
                              Q{i + 1}
                            </span>
                          )}
                        </For>
                      </div>
                      <p class="mt-3 text-sm text-muted">
                        {[...new Set(cells.map((c) => CELLS[c].title))].join(" · ")}
                      </p>
                      <Show when={miscon !== undefined}>
                        <p class="mt-2 text-sm font-semibold text-miscon">
                          Confident but wrong: {COMPARE_SAMPLE[miscon!].misconception}
                        </p>
                      </Show>
                    </Enter>
                  );
                }}
              </For>
            </div>
          }
        >
          <div class="flex flex-col items-start gap-6">
            <Enter class="font-display text-6xl font-extrabold text-ink md:text-7xl">
              {SCORE}/10
            </Enter>
            <div class="flex flex-wrap gap-2">
              <For each={COMPARE_SAMPLE}>
                {(a, i) => (
                  <span
                    data-flip={`ans-${i()}`}
                    class={`${CHIP} ${a.correct ? "bg-mastery" : "bg-miscon"}`}
                  >
                    Q{i() + 1}
                  </span>
                )}
              </For>
            </div>
            <Enter from={{ opacity: 0 }} to={{ opacity: 1 }} delay={0.2} class="text-muted">
              Three wrong. Which topics? Was it a guess or a belief? The score can't say.
            </Enter>
          </div>
        </Show>
      </div>

      <ul class="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted" aria-label="Legend">
        <For each={LEGEND[view()]}>
          {(l) => (
            <li class="flex items-center gap-1.5">
              <span class={`size-2.5 rounded-sm ${l.cls}`} />
              {l.label}
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}
