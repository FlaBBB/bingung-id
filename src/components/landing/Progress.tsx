import { Circle, CircleCheck, CircleDashed } from "lucide-react";
import { PROGRESS } from "./content";
import Reveal from "./motion/Reveal";
import ProgressMeter from "./ProgressMeter";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

const COLUMNS = [
  { ...PROGRESS.done, icon: CircleCheck, tone: "text-mastery", spin: false },
  { ...PROGRESS.next, icon: CircleDashed, tone: "text-lucky", spin: true },
  { ...PROGRESS.later, icon: Circle, tone: "text-muted", spin: false },
];

export default function Progress() {
  return (
    <section id="progress" className={SECTION_CLASS}>
      <SectionIntro eyebrow="Honest progress" title="What's built, and what isn't yet." mark="isn't yet.">
        Updated {PROGRESS.updated}
      </SectionIntro>
      <Reveal className="mt-10">
        <ProgressMeter
          done={PROGRESS.done.items.length}
          next={PROGRESS.next.items.length}
          later={PROGRESS.later.items.length}
        />
      </Reveal>
      <div className="mt-8 grid gap-5 md:grid-cols-3">
        {COLUMNS.map(({ label, items, icon: Icon, tone, spin }, col) => (
          <Reveal key={label} delay={col * 0.12} className="h-full">
            <div className="h-full rounded-3xl border border-line bg-bg p-6">
              <h3 className={`flex items-center gap-2 font-display text-xl font-bold ${tone}`}>
                <Icon
                  size={22}
                  aria-hidden
                  className={spin ? "animate-[spin_6s_linear_infinite] motion-reduce:animate-none" : ""}
                />
                {label}
                <span className="ml-auto rounded-full bg-surface px-2.5 py-0.5 font-mono text-sm text-muted ring-1 ring-line">
                  {items.length}
                </span>
              </h3>
              <ul className="mt-5 space-y-3">
                {items.map((item, i) => (
                  <Reveal key={item} delay={0.2 + col * 0.12 + i * 0.07} y={10}>
                    <li className="flex items-start gap-2.5 text-ink">
                      <Icon size={16} className={`mt-1 shrink-0 ${tone}`} aria-hidden />
                      {item}
                    </li>
                  </Reveal>
                ))}
              </ul>
            </div>
          </Reveal>
        ))}
      </div>
      <p className="mt-8 text-lg text-muted">
        The app itself is not usable yet. Every screen above is a design preview.
      </p>
    </section>
  );
}
