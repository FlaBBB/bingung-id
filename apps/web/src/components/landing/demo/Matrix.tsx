import ArrowDownRight from "lucide-solid/icons/arrow-down-right";
import { For, Match, Switch } from "solid-js";
import { CELLS, type CellId } from "../content";
import { Marker, TONE_CLASSES } from "./shared";

const ROWS: { label: string; cells: [CellId, CellId] }[] = [
  { label: "Correct", cells: ["mastery", "lucky"] },
  { label: "Wrong", cells: ["miscon", "notyet"] },
];

/**
 * The 2×2 correctness × confidence matrix. `cells[q]` is question q's resulting cell (null =
 * not checked). `current` is the question on screen, or null on the summary screen.
 */
export default function Matrix(props: {
  cells: readonly (CellId | null)[];
  current: number | null;
}) {
  const activeCell = () => (props.current === null ? null : props.cells[props.current]);

  return (
    <div class="min-w-0 rounded-3xl border border-line bg-bg p-4 md:p-7 lg:sticky lg:top-24">
      <h3 class="font-display text-xl font-bold tracking-tight text-ink">
        {props.current === null ? "Your answers on the map" : "Where your answer lands"}
      </h3>
      <div class="mt-5 grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] gap-2 sm:gap-3">
        <span />
        <span class="text-center text-sm font-semibold text-muted">Sure</span>
        <span class="text-center text-sm font-semibold text-muted">Unsure</span>
        <For each={ROWS}>
          {(row) => (
            <div class="contents">
              <span class="rotate-180 self-center text-sm font-semibold text-muted [writing-mode:vertical-rl] sm:rotate-0 sm:[writing-mode:horizontal-tb]">
                {row.label}
              </span>
              <For each={row.cells}>
                {(id) => {
                  const tone = TONE_CLASSES[CELLS[id].tone];
                  const active = () => activeCell() === id;
                  const dimmed = () => activeCell() !== null && !active();
                  return (
                    <div
                      data-cell={id}
                      class={`flex min-w-0 flex-col rounded-2xl p-3 transition duration-300 motion-reduce:transition-none sm:p-4 ${tone.soft} ${
                        active() ? `scale-[1.03] shadow-lg ring-2 ${tone.ring}` : ""
                      } ${dimmed() ? "opacity-40" : ""}`}
                    >
                      <p
                        class={`font-display text-sm font-bold leading-tight break-words hyphens-auto sm:text-lg ${tone.text}`}
                      >
                        {CELLS[id].title}
                      </p>
                      <p class="mt-1 text-xs text-ink hyphens-auto sm:text-sm">{CELLS[id].body}</p>
                      <div class="mt-auto flex min-h-7 flex-wrap gap-1.5 pt-3">
                        <For each={props.cells.flatMap((c, q) => (c === id ? [q] : []))}>
                          {(q) => (
                            <Marker
                              q={q}
                              emphasis={props.current === null || q === props.current}
                            />
                          )}
                        </For>
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
          )}
        </For>
      </div>

      <div class="mt-4 flex min-h-12 items-center gap-3 rounded-2xl border border-dashed border-line px-3 py-2 text-sm text-muted">
        <Switch
          fallback={
            <span>Each answer is placed by whether it was right and how sure you were.</span>
          }
        >
          <Match when={props.current !== null && activeCell() === null}>
            <Marker q={props.current!} emphasis />
            <span>Check your answer to drop it on the map.</span>
          </Match>
          <Match when={activeCell()}>
            {(cell) => (
              <>
                <ArrowDownRight
                  size={18}
                  aria-hidden="true"
                  class={TONE_CLASSES[cell()].text}
                />
                <span>
                  Q{(props.current ?? 0) + 1} landed in{" "}
                  <strong class={`font-semibold ${TONE_CLASSES[cell()].text}`}>
                    {CELLS[cell()].title}
                  </strong>
                  .
                </span>
              </>
            )}
          </Match>
        </Switch>
      </div>
    </div>
  );
}
