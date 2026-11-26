import { Circle, CircleCheck, CircleDashed } from "lucide-react";
import { PROGRESS } from "./content";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

const COLUMNS = [
  { ...PROGRESS.done, icon: CircleCheck, tone: "text-mastery" },
  { ...PROGRESS.next, icon: CircleDashed, tone: "text-lucky" },
  { ...PROGRESS.later, icon: Circle, tone: "text-muted" },
];

export default function Progress() {
  return (
    <section id="progress" className={SECTION_CLASS}>
      <SectionIntro eyebrow="Honest progress" title="What's built, and what isn't yet.">
        Updated {PROGRESS.updated}
      </SectionIntro>
      <div className="mt-12 grid gap-5 md:grid-cols-3">
        {COLUMNS.map(({ label, items, icon: Icon, tone }) => (
          <div key={label} className="rounded-3xl border border-line bg-bg p-6">
            <h3 className={`flex items-center gap-2 font-display text-xl font-bold ${tone}`}>
              <Icon size={22} aria-hidden />
              {label}
            </h3>
            <ul className="mt-5 space-y-3">
              {items.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-ink">
                  <Icon size={16} className={`mt-1 shrink-0 ${tone}`} aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-8 text-lg text-muted">
        The app itself is not usable yet. Every screen above is a design preview.
      </p>
    </section>
  );
}
