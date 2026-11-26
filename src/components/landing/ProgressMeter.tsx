"use client";

import { motion, useInView } from "motion/react";
import { useRef } from "react";
import { EASE_OUT } from "./motion/Reveal";

/** Segmented bar of roadmap items: done / building / later, filling in on view. */
export default function ProgressMeter({
  done,
  next,
  later,
}: {
  done: number;
  next: number;
  later: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const total = done + next + later;
  const segments = [
    { n: done, cls: "bg-mastery", label: "done" },
    { n: next, cls: "bg-lucky/70 bg-[repeating-linear-gradient(45deg,transparent_0_6px,rgb(255_255_255/0.35)_6px_12px)]", label: "building now" },
    { n: later, cls: "bg-line", label: "later" },
  ];

  return (
    <div ref={ref}>
      <p className="text-sm text-muted">
        <span className="font-semibold text-ink">
          {done} of {total}
        </span>{" "}
        roadmap items done
      </p>
      <div
        role="img"
        aria-label={`${done} of ${total} roadmap items done, ${next} being built, ${later} later`}
        className="mt-3 flex h-3 gap-1 overflow-hidden rounded-full"
      >
        {segments.map((s, i) => (
          <motion.div
            key={s.label}
            className={`h-full rounded-full ${s.cls}`}
            initial={{ flexGrow: 0.0001 }}
            animate={{ flexGrow: inView ? s.n : 0.0001 }}
            transition={{ duration: 1, delay: 0.15 + i * 0.25, ease: EASE_OUT }}
            style={{ flexBasis: 0 }}
          />
        ))}
      </div>
    </div>
  );
}
