import { Check, Minus } from "lucide-react";
import CompareMorph from "./CompareMorph";
import { COMPARE } from "./content";
import Reveal from "./motion/Reveal";
import SampleTag from "./SampleTag";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

export default function Compare() {
  return (
    <section id="compare" className={SECTION_CLASS}>
      <SectionIntro
        eyebrow="Why not just a quiz?"
        title="Kahoot tells you the score. bingung.id tells you why."
        mark="why."
      />
      <div className="mt-12 grid gap-5 md:grid-cols-2">
        <Reveal className="h-full">
          <div className="flex h-full flex-col rounded-3xl border border-line bg-bg p-7">
            <h3 className="font-display text-2xl font-bold">Typical quiz tools</h3>
            <p className="mt-1 text-muted">Kahoot, Quizizz, campus quiz platforms</p>
            <ul className="mt-6 space-y-3">
              {COMPARE.quiz.map((item) => (
                <li key={item} className="flex items-center gap-3 text-ink">
                  <Minus size={18} className="shrink-0 text-muted" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
        <Reveal delay={0.12} className="h-full">
          <div className="relative flex h-full flex-col overflow-hidden rounded-3xl border border-brand bg-surface p-7 ring-1 ring-brand">
            <div aria-hidden className="absolute -right-16 -top-16 size-48 rounded-full bg-brand/10 blur-2xl" />
            <h3 className="relative font-display text-2xl font-bold">
              bingung<span className="text-brand">.id</span>
            </h3>
            <ul className="relative mt-6 space-y-3">
              {COMPARE.bingung.map((item, i) => (
                <Reveal key={item} delay={0.25 + i * 0.08} y={8}>
                  <li className="flex items-center gap-3 text-ink">
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-mastery-soft text-mastery">
                      <Check size={13} strokeWidth={3} aria-hidden />
                    </span>
                    {item}
                  </li>
                </Reveal>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>
      <Reveal className="mt-5">
        <CompareMorph />
      </Reveal>
      <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-muted">
        <SampleTag>Sample data</SampleTag>
        <span>Based on our understanding of these tools&apos; standard reports.</span>
      </div>
    </section>
  );
}
