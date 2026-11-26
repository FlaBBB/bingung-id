import type { ReactNode } from "react";
import Reveal from "./motion/Reveal";

export const SECTION_CLASS = "mx-auto w-full max-w-6xl px-5 md:px-8 py-20 md:py-28";
export const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
export const BUTTON_PRIMARY = `inline-flex items-center justify-center gap-2 rounded-full bg-ink text-white hover:bg-brand transition-colors px-5 py-3 font-medium ${FOCUS_RING}`;
export const BUTTON_SECONDARY = `inline-flex items-center justify-center gap-2 rounded-full border border-line bg-surface hover:border-ink transition-colors px-5 py-3 font-medium text-ink ${FOCUS_RING}`;

export default function SectionIntro({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="max-w-3xl">
      <Reveal y={16}>
        <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-brand">
          <span aria-hidden className="h-px w-6 bg-brand" />
          {eyebrow}
        </p>
      </Reveal>
      <Reveal delay={0.08}>
        <h2 className="mt-3 font-display text-4xl md:text-5xl font-bold tracking-tight text-balance">
          {title}
        </h2>
      </Reveal>
      {children ? (
        <Reveal delay={0.16}>
          <p className="mt-5 text-lg text-muted">{children}</p>
        </Reveal>
      ) : null}
    </div>
  );
}
