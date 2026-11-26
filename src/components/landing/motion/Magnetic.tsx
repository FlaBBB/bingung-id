"use client";

import { motion, useMotionValue, useSpring } from "motion/react";
import { useReducedMotion } from "./useReducedMotion";
import type { PointerEvent, ReactNode } from "react";

const SPRING = { stiffness: 220, damping: 15, mass: 0.4 };

/** Pulls its child a little toward a fine pointer, then springs back on leave. */
export default function Magnetic({
  children,
  strength = 0.35,
  className = "inline-flex",
}: {
  children: ReactNode;
  strength?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const x = useSpring(useMotionValue(0), SPRING);
  const y = useSpring(useMotionValue(0), SPRING);

  function onMove(e: PointerEvent<HTMLSpanElement>) {
    if (reduce || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - (r.left + r.width / 2)) * strength);
    y.set((e.clientY - (r.top + r.height / 2)) * strength);
  }

  function onLeave() {
    x.set(0);
    y.set(0);
  }

  return (
    <motion.span className={className} style={{ x, y }} onPointerMove={onMove} onPointerLeave={onLeave}>
      {children}
    </motion.span>
  );
}
