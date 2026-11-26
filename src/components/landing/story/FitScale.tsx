"use client";

import { useInView } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Lays out `children` at a fixed design size and scales it to the available width (capped at
 * `max`), so a mockup looks identical on a 390px phone and a desktop column. The box reserves its
 * height with aspect-ratio, so nothing shifts; children mount once measured and in view, which is
 * also when their entrance animations play.
 */
export default function FitScale({
  width,
  height,
  max = 1,
  className = "",
  children,
}: {
  width: number;
  height: number;
  max?: number;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const inView = useInView(ref, { once: true, amount: 0.25 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const available = entries[0]?.contentRect.width ?? 0;
      setScale(Math.min(max, available / width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [width, max]);

  return (
    <div
      ref={ref}
      className={`relative w-full ${className}`}
      style={{ maxWidth: width * max, aspectRatio: `${width} / ${height}` }}
    >
      {scale > 0 && inView ? (
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{ width, height, transform: `scale(${scale})` }}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
