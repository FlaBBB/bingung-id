import RotateCcw from "lucide-solid/icons/rotate-ccw";
import { animate } from "motion";
import { For, onMount, Show } from "solid-js";
import { EASE_OUT } from "../motion/Reveal";
import { prefersReducedMotion } from "../motion/reducedMotion";
import { CELLS, QUESTIONS, type CellId } from "../content";
import { BUTTON_PRIMARY } from "../SectionIntro";
import { TONE_CLASSES, type Draft } from "./shared";

/** End screen: one row per question with the visitor's cell and, when wrong, the misconception. */
export default function Summary(props: {
  drafts: readonly Draft[];
  cells: readonly (CellId | null)[];
  /** Receives the heading once it is in the document (the Demo moves focus to it). */
  headingRef: (el: HTMLHeadingElement) => void;
  onRestart: () => void;
}) {
  const reduced = prefersReducedMotion();
  const correct = () => props.cells.filter((c) => c === "mastery" || c === "lucky").length;
  const confidentMistakes = () => props.cells.filter((c) => c === "miscon").length;
  let heading!: HTMLHeadingElement;
  onMount(() => props.headingRef(heading));

  return (
    <div>
      <h3
        ref={heading}
        data-step={QUESTIONS.length}
        tabIndex={-1}
        class="font-display text-3xl font-bold tracking-tight text-ink outline-none"
      >
        Your sample profile
      </h3>
      <p class="mt-2 text-muted">
        {correct()} of {QUESTIONS.length} correct · {confidentMistakes()} confident{" "}
        {confidentMistakes() === 1 ? "mistake" : "mistakes"}
      </p>

      <ul class="mt-6 grid gap-3">
        <For each={QUESTIONS}>
          {(q, i) => {
            const option = () => q.options.find((o) => o.id === props.drafts[i()].choice);
            return (
              <Show when={props.cells[i()]}>
                {(cell) => {
                  let li!: HTMLLIElement;
                  onMount(() => {
                    if (reduced) return;
                    animate(
                      li,
                      { opacity: [0, 1], y: [12, 0] },
                      { duration: 0.45, delay: 0.1 + i() * 0.12, ease: EASE_OUT },
                    );
                  });
                  return (
                    <li
                      ref={li}
                      // Hidden until its staggered entrance starts, as framer's `initial` would.
                      style={reduced ? undefined : { opacity: 0 }}
                      class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-surface px-4 py-3"
                    >
                      <span class="font-mono text-xs font-semibold text-muted">Q{i() + 1}</span>
                      <span class="font-semibold text-ink">{q.topic}</span>
                      <span
                        class={`ml-auto rounded-full px-2.5 py-0.5 text-sm font-semibold ${TONE_CLASSES[cell()].soft} ${TONE_CLASSES[cell()].text}`}
                      >
                        {CELLS[cell()].title}
                      </span>
                      <Show when={option()?.misconception}>
                        {(name) => (
                          <span class="basis-full text-sm text-muted">
                            Likely misconception:{" "}
                            <span class="font-medium text-ink">{name()}</span>
                          </span>
                        )}
                      </Show>
                    </li>
                  );
                }}
              </Show>
            );
          }}
        </For>
      </ul>

      <p class="mt-5 text-sm text-muted">
        In the planned app, your lecturer would only see answers like these anonymously, grouped
        by topic across the whole class. This breakdown would stay private to you.
      </p>

      <button type="button" onClick={() => props.onRestart()} class={`${BUTTON_PRIMARY} mt-6`}>
        <RotateCcw size={18} aria-hidden="true" />
        Start over
      </button>
    </div>
  );
}
