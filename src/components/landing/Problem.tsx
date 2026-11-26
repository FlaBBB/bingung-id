import { STATS } from "./content";
import SectionIntro, { FOCUS_RING, SECTION_CLASS } from "./SectionIntro";

export default function Problem() {
  return (
    <section id="problem" className={SECTION_CLASS}>
      <SectionIntro eyebrow="The problem" title="A score tells you what. Not why.">
        Lecturers usually find out what students misunderstood from quiz scores, after the
        class has moved on. Students who are confused often stay quiet, and only notice the
        gap at the exam.
      </SectionIntro>
      <div className="mt-12 grid gap-5 md:grid-cols-2">
        {STATS.map((s) => (
          <div key={s.value} className="flex flex-col rounded-3xl border border-line bg-bg p-7 md:p-8">
            <p className="font-display text-6xl font-extrabold text-brand">{s.value}</p>
            <p className="mt-3 text-lg text-ink">{s.label}</p>
            <p className="mt-auto pt-6">
              <a
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`rounded text-sm text-muted underline underline-offset-4 hover:text-ink ${FOCUS_RING}`}
              >
                Source: {s.source}
              </a>
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
