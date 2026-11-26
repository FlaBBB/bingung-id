"use client";

import { LayoutGroup, motion } from "motion/react";
import { useState } from "react";
import { CELLS, COMPARE_SAMPLE, cellFor, type CellId } from "./content";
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

const SPRING = { type: "spring", stiffness: 260, damping: 28 } as const;

/** The same ten answers, morphing between a quiz score and a bingung.id topic report. */
export default function CompareMorph() {
  const [view, setView] = useState<View>("bingung");

  return (
    <div className="rounded-3xl border border-line bg-surface p-5 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-display text-xl font-bold">Same 10 answers. Two reports.</p>
          <p className="mt-1 text-sm text-muted">Flip between them and watch the answers regroup.</p>
        </div>
        <div className="relative flex rounded-full border border-line bg-bg p-1" role="group" aria-label="Report view">
          {(
            [
              { id: "quiz", label: "Quiz score" },
              { id: "bingung", label: "bingung.id" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={view === t.id}
              onClick={() => setView(t.id)}
              className={`relative rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                view === t.id ? "text-white" : "text-muted hover:text-ink"
              } ${FOCUS_RING}`}
            >
              {view === t.id ? (
                <motion.span
                  layoutId="compare-toggle"
                  className={`absolute inset-0 rounded-full ${t.id === "quiz" ? "bg-ink" : "bg-brand"}`}
                  transition={SPRING}
                />
              ) : null}
              <span className="relative">{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8 min-h-[17rem]" aria-live="polite">
        <LayoutGroup>
          {view === "quiz" ? (
            <div className="flex flex-col items-start gap-6">
              <motion.p
                key="score"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="font-display text-6xl font-extrabold text-ink md:text-7xl"
              >
                {SCORE}/10
              </motion.p>
              <div className="flex flex-wrap gap-2">
                {COMPARE_SAMPLE.map((a, i) => (
                  <motion.span
                    key={i}
                    layoutId={`ans-${i}`}
                    transition={SPRING}
                    className={`grid size-10 place-items-center rounded-xl text-xs font-semibold text-white ${
                      a.correct ? "bg-mastery" : "bg-miscon"
                    }`}
                  >
                    Q{i + 1}
                  </motion.span>
                ))}
              </div>
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.2 }}
                className="text-muted"
              >
                Three wrong. Which topics? Was it a guess or a belief? The score can&apos;t say.
              </motion.p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {GROUPS.map((g) => {
                const miscon = g.idx.find((i) => COMPARE_SAMPLE[i].misconception);
                return (
                  <motion.div
                    key={g.topic}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className={`rounded-2xl border p-4 ${
                      miscon !== undefined ? "border-miscon/40 bg-miscon-soft" : "border-line bg-bg"
                    }`}
                  >
                    <p className="font-semibold text-ink">{g.topic}</p>
                    <div className="mt-3 flex gap-2">
                      {g.idx.map((i) => {
                        const a = COMPARE_SAMPLE[i];
                        const cell = cellFor(a.correct, a.sure);
                        return (
                          <motion.span
                            key={i}
                            layoutId={`ans-${i}`}
                            transition={SPRING}
                            title={CELLS[cell].title}
                            className={`grid size-10 place-items-center rounded-xl text-xs font-semibold text-white ${CELL_BG[cell]}`}
                          >
                            Q{i + 1}
                          </motion.span>
                        );
                      })}
                    </div>
                    <p className="mt-3 text-sm text-muted">
                      {g.idx.map((i) => CELLS[cellFor(COMPARE_SAMPLE[i].correct, COMPARE_SAMPLE[i].sure)].title).filter((v, k, arr) => arr.indexOf(v) === k).join(" · ")}
                    </p>
                    {miscon !== undefined ? (
                      <p className="mt-2 text-sm font-semibold text-miscon">
                        Confident but wrong: {COMPARE_SAMPLE[miscon].misconception}
                      </p>
                    ) : null}
                  </motion.div>
                );
              })}
            </div>
          )}
        </LayoutGroup>
      </div>

      <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted" aria-label="Legend">
        {(view === "quiz"
          ? [
              { label: "Correct", cls: "bg-mastery" },
              { label: "Wrong", cls: "bg-miscon" },
            ]
          : (Object.keys(CELLS) as CellId[]).map((c) => ({ label: CELLS[c].title, cls: CELL_BG[c] }))
        ).map((l) => (
          <li key={l.label} className="flex items-center gap-1.5">
            <span className={`size-2.5 rounded-sm ${l.cls}`} />
            {l.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
