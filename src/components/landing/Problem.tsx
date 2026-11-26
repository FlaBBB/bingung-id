import { ArrowUpRight } from "lucide-react";
import { STATS } from "./content";
import ConfusedStudent from "./illustrations/ConfusedStudent";
import CountUp from "./motion/CountUp";
import Reveal from "./motion/Reveal";
import SectionIntro, { FOCUS_RING, SECTION_CLASS } from "./SectionIntro";
import StatWaffle from "./StatWaffle";

export default function Problem() {
  return (
    <section id="problem" className={SECTION_CLASS}>
      <div className="grid items-center gap-10 md:grid-cols-[1.2fr_1fr]">
        <SectionIntro eyebrow="The problem" title="A score tells you what. Not why." mark="why.">
          Lecturers usually find out what students misunderstood from quiz scores, after the
          class has moved on. Students who are confused often stay quiet, and only notice the
          gap at the exam.
        </SectionIntro>
        <Reveal delay={0.15} className="mx-auto w-full max-w-sm md:max-w-md">
          <ConfusedStudent className="w-full" />
        </Reveal>
      </div>
      <div className="mt-12 grid gap-5 md:grid-cols-2">
        {STATS.map((s, i) => (
          <Reveal key={s.source} delay={i * 0.12} className="h-full">
            <div className="group flex h-full flex-col rounded-3xl border border-line bg-bg p-7 transition-[border-color,box-shadow,translate] duration-300 hover:-translate-y-1 hover:border-brand/40 hover:shadow-xl hover:shadow-brand/10 md:p-8">
              <div className="flex items-start justify-between gap-6">
                <p className="font-display text-6xl font-extrabold text-brand md:text-7xl">
                  <CountUp value={s.value} suffix={s.suffix} />
                </p>
                <StatWaffle value={s.value} />
              </div>
              <p className="mt-4 text-lg text-ink">{s.label}</p>
              <p className="mt-auto pt-6">
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-start gap-1 rounded text-sm text-muted underline underline-offset-4 hover:text-ink ${FOCUS_RING}`}
                >
                  Source: {s.source}
                  <ArrowUpRight
                    size={14}
                    aria-hidden
                    className="mt-0.5 shrink-0 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                  />
                </a>
              </p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
