"use client";

import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { useState } from "react";
import { FOCUS_RING } from "./SectionIntro";

const NAV = [
  { id: "how", label: "How it works" },
  { id: "video", label: "Video" },
  { id: "demo", label: "Try it" },
  { id: "lecturers", label: "For lecturers" },
  { id: "progress", label: "Progress" },
];

/** Header links with a pill that slides to the section currently under the header. */
export default function HeaderNav() {
  const { scrollY } = useScroll();
  const [active, setActive] = useState<string | null>(null);

  useMotionValueEvent(scrollY, "change", () => {
    const line = window.innerHeight * 0.35;
    let current: string | null = null;
    for (const item of NAV) {
      const el = document.getElementById(item.id);
      if (el && el.getBoundingClientRect().top <= line) current = item.id;
    }
    // Past the end of Progress (Team/footer) nothing is highlighted.
    const last = document.getElementById("progress");
    if (current === "progress" && last && last.getBoundingClientRect().bottom < line) current = null;
    setActive(current);
  });

  return (
    <nav aria-label="Sections" className="hidden md:block">
      <ul className="flex items-center gap-1">
        {NAV.map((item) => {
          const on = active === item.id;
          return (
            <li key={item.id} className="relative">
              {on ? (
                <motion.span
                  layoutId="nav-pill"
                  className="absolute inset-0 rounded-full bg-brand-soft"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                />
              ) : null}
              <a
                href={`#${item.id}`}
                aria-current={on ? "location" : undefined}
                className={`relative block rounded-full px-3.5 py-1.5 text-sm transition-colors ${
                  on ? "text-brand-ink" : "text-muted hover:text-ink"
                } ${FOCUS_RING}`}
              >
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
