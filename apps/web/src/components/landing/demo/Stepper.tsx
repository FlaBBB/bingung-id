import { For, Show } from "solid-js";
import { CELLS, QUESTIONS, type CellId } from "../content";
import { FOCUS_RING } from "../SectionIntro";
import { TONE_CLASSES } from "./shared";

/**
 * "Question n of 3" header with one segment per question, coloured by its resulting cell.
 * The dot under the current segment carries `data-flip`, so the Demo's `flip()` slides it.
 */
export default function Stepper(props: {
  cells: readonly (CellId | null)[];
  /** Index on screen; QUESTIONS.length means the summary. */
  current: number;
  onJump: (index: number) => void;
}) {
  const total = QUESTIONS.length;

  return (
    <div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm font-semibold text-ink">
          {props.current >= total ? "Your summary" : `Question ${props.current + 1} of ${total}`}
        </p>
        <Show when={QUESTIONS[props.current]}>
          {(q) => (
            <span class="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-ink">
              {q().topic}
            </span>
          )}
        </Show>
      </div>
      <ol aria-label="Questions" class="mt-3 flex gap-2">
        <For each={QUESTIONS}>
          {(q, i) => {
            const cell = () => props.cells[i()];
            // A question opens once every earlier one has been checked.
            const reachable = () => props.cells.slice(0, i()).every((c) => c !== null);
            const here = () => i() === props.current;
            const fill = () => {
              const c = cell();
              return c ? TONE_CLASSES[c].solid : here() ? "bg-ink" : "bg-line";
            };
            return (
              <li class="relative flex-1">
                <button
                  type="button"
                  disabled={!reachable()}
                  onClick={() => props.onJump(i())}
                  aria-current={here() ? "step" : undefined}
                  aria-label={`Question ${i() + 1}, ${q.topic}: ${(() => {
                    const c = cell();
                    return c ? CELLS[c].title : "not answered yet";
                  })()}`}
                  class={`flex h-6 w-full cursor-pointer items-center rounded-full disabled:cursor-not-allowed ${FOCUS_RING}`}
                >
                  <span
                    class={`h-2 w-full rounded-full transition-colors duration-300 motion-reduce:transition-none ${fill()}`}
                  />
                </button>
                <Show when={here()}>
                  <span
                    data-flip="demo-step-dot"
                    aria-hidden="true"
                    class="absolute inset-x-0 -bottom-1.5 mx-auto size-1.5 rounded-full bg-brand"
                  />
                </Show>
              </li>
            );
          }}
        </For>
      </ol>
    </div>
  );
}
