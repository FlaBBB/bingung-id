"use client";

import { motion } from "motion/react";
import { useReducedMotion } from "./useReducedMotion";
import { useMemo } from "react";

const COLORS = ["#6c4dff", "#d4f53c", "#12a150", "#3a7bd5", "#c27c00", "#e5484d"];

/**
 * One confetti burst from the centre of its (relatively positioned) parent.
 * Re-mount with a new `key` to fire again. Renders nothing under reduced motion.
 */
export default function Confetti({ count = 36, seed = 1 }: { count?: number; seed?: number }) {
  const reduce = useReducedMotion();
  const pieces = useMemo(() => {
    // Deterministic hash noise so the render stays pure.
    const rand = (i: number, k: number) => {
      const v = Math.sin(i * 12.9898 + k * 78.233 + seed * 37.719) * 43758.5453;
      return v - Math.floor(v);
    };
    return Array.from({ length: count }, (_, i) => {
      const angle = rand(i, 1) * Math.PI * 2;
      const dist = 90 + rand(i, 2) * 170;
      return {
        id: i,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist - 60,
        rotate: rand(i, 3) * 720 - 360,
        color: COLORS[i % COLORS.length],
        w: 6 + rand(i, 4) * 6,
        h: 8 + rand(i, 5) * 8,
        round: rand(i, 6) > 0.6,
        delay: rand(i, 7) * 0.08,
      };
    });
  }, [count, seed]);
  if (reduce) return null;

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center overflow-visible">
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          className="absolute"
          style={{
            width: p.w,
            height: p.round ? p.w : p.h,
            background: p.color,
            borderRadius: p.round ? 999 : 2,
          }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.6 }}
          animate={{ x: p.x, y: [0, p.y, p.y + 140], opacity: [1, 1, 0], rotate: p.rotate, scale: 1 }}
          transition={{ duration: 1.3, delay: p.delay, ease: [0.2, 0.7, 0.3, 1], times: [0, 0.55, 1] }}
        />
      ))}
    </div>
  );
}
