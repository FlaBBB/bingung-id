"use client";

import { motion, useScroll, useSpring } from "motion/react";

/** Thin brand bar under the header that fills as the page scrolls. */
export default function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 24, restDelta: 0.001 });
  return (
    <motion.div
      aria-hidden
      className="absolute inset-x-0 -bottom-px h-0.5 origin-left bg-gradient-to-r from-brand via-brand to-lime"
      style={{ scaleX }}
    />
  );
}
