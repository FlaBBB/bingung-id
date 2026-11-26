"use client";

import { motion, useInView } from "motion/react";
import { Fragment, useRef } from "react";
import { EASE_OUT } from "./Reveal";

const STAGGER = 0.06;

type Segment = { words: string[]; marked: boolean; first: number };

/** Splits `text` into runs, flagging the words inside `mark`; `first` is the run's word index. */
function segments(text: string, mark?: string): Segment[] {
  const start = mark ? text.indexOf(mark) : -1;
  const end = start >= 0 && mark ? start + mark.length : -1;
  const out: Segment[] = [];
  let pos = 0;
  text.split(" ").forEach((word, i) => {
    const marked = start >= 0 && pos >= start && pos + word.length <= end;
    const last = out[out.length - 1];
    if (last && last.marked === marked) last.words.push(word);
    else out.push({ words: [word], marked, first: i });
    pos += word.length + 1;
  });
  return out;
}

/**
 * h2 whose words slide up out of a mask when scrolled into view; the `mark` run then gets
 * a lime highlighter drawn behind it. Screen readers get the plain title via aria-label.
 */
export default function SplitTitle({
  text,
  mark,
  className,
}: {
  text: string;
  mark?: string;
  className?: string;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const segs = segments(text, mark);
  const total = text.split(" ").length;

  return (
    <h2 ref={ref} className={className} aria-label={text}>
      <span aria-hidden>
        {segs.map((seg, s) => {
          const body = seg.words.map((w, k) => (
            <Fragment key={k}>
              <span className="-mb-[0.1em] inline-block overflow-hidden pb-[0.1em] align-bottom">
                <motion.span
                  className="inline-block"
                  initial={{ y: "110%" }}
                  animate={inView ? { y: 0 } : undefined}
                  transition={{ duration: 0.8, ease: EASE_OUT, delay: (seg.first + k) * STAGGER }}
                >
                  {w}
                </motion.span>
              </span>
              {k < seg.words.length - 1 ? " " : null}
            </Fragment>
          ));
          return (
            <Fragment key={s}>
              {seg.marked ? (
                <span className="relative isolate inline-block">
                  {body}
                  <motion.span
                    className="absolute inset-x-[-0.08em] bottom-[0.08em] -z-10 h-[0.42em] origin-left -rotate-1 rounded-sm bg-lime"
                    initial={{ scaleX: 0 }}
                    animate={inView ? { scaleX: 1 } : undefined}
                    transition={{
                      duration: 0.6,
                      ease: [0.65, 0, 0.35, 1],
                      delay: total * STAGGER + 0.35,
                    }}
                  />
                </span>
              ) : (
                body
              )}
              {s < segs.length - 1 ? " " : null}
            </Fragment>
          );
        })}
      </span>
    </h2>
  );
}
