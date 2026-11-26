"use client";

import { motion, useInView } from "motion/react";
import { useRef } from "react";

/** 10×10 waffle chart: `value` of 100 squares fill in one after another when scrolled into view. */
export default function StatWaffle({ value }: { value: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  return (
    <div ref={ref} aria-hidden className="grid w-28 shrink-0 grid-cols-10 gap-[3px] sm:w-32">
      {Array.from({ length: 100 }, (_, i) => (
        <motion.span
          key={i}
          className="block aspect-square rounded-[3px]"
          variants={{
            off: { backgroundColor: "#e7e5de", scale: 1 },
            on: { backgroundColor: "#6c4dff", scale: [0.4, 1.15, 1] },
          }}
          initial="off"
          animate={inView && i < value ? "on" : "off"}
          transition={{ duration: 0.35, delay: 0.25 + i * 0.018 }}
        />
      ))}
    </div>
  );
}
