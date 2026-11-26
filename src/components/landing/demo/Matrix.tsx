import { ArrowDownRight } from "lucide-react";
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
export default function Matrix({
  cells,
  current,
}: {
  cells: readonly (CellId | null)[];
  current: number | null;
}) {
  const activeCell = current === null ? null : cells[current];
  const pending = current !== null && activeCell === null;

  return (
    <div className="min-w-0 rounded-3xl border border-line bg-bg p-4 md:p-7 lg:sticky lg:top-24">
      <h3 className="font-display text-xl font-bold tracking-tight text-ink">
        {current === null ? "Your answers on the map" : "Where your answer lands"}
      </h3>
      <div className="mt-5 grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] gap-2 sm:gap-3">
        <span />
        <span className="text-center text-sm font-semibold text-muted">Sure</span>
        <span className="text-center text-sm font-semibold text-muted">Unsure</span>
        {ROWS.map((row) => (
          <div key={row.label} className="contents">
            <span className="rotate-180 self-center text-sm font-semibold text-muted [writing-mode:vertical-rl] sm:rotate-0 sm:[writing-mode:horizontal-tb]">
              {row.label}
            </span>
            {row.cells.map((id) => {
              const tone = TONE_CLASSES[CELLS[id].tone];
              const active = activeCell === id;
              const dimmed = activeCell !== null && !active;
              const here = cells.flatMap((c, q) => (c === id ? [q] : []));
              return (
                <div
                  key={id}
                  data-cell={id}
                  className={`flex min-w-0 flex-col rounded-2xl p-3 transition duration-300 motion-reduce:transition-none sm:p-4 ${tone.soft} ${
                    active ? `scale-[1.03] shadow-lg ring-2 ${tone.ring}` : ""
                  } ${dimmed ? "opacity-40" : ""}`}
                >
                  <p
                    className={`font-display text-sm font-bold leading-tight break-words hyphens-auto sm:text-lg ${tone.text}`}
                  >
                    {CELLS[id].title}
                  </p>
                  <p className="mt-1 text-xs text-ink hyphens-auto sm:text-sm">{CELLS[id].body}</p>
                  <div className="mt-auto flex min-h-7 flex-wrap gap-1.5 pt-3">
                    {here.map((q) => (
                      <Marker key={q} q={q} emphasis={current === null || q === current} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="mt-4 flex min-h-12 items-center gap-3 rounded-2xl border border-dashed border-line px-3 py-2 text-sm text-muted">
        {pending ? (
          <>
            <Marker q={current} emphasis />
            <span>Check your answer to drop it on the map.</span>
          </>
        ) : current !== null && activeCell !== null ? (
          <>
            <ArrowDownRight size={18} aria-hidden className={TONE_CLASSES[activeCell].text} />
            <span>
              Q{current + 1} landed in{" "}
              <strong className={`font-semibold ${TONE_CLASSES[activeCell].text}`}>
                {CELLS[activeCell].title}
              </strong>
              .
            </span>
          </>
        ) : (
          <span>Each answer is placed by whether it was right and how sure you were.</span>
        )}
      </div>
    </div>
  );
}
