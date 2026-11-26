import { Check, Minus } from "lucide-react";
import { COMPARE } from "./content";
import SampleTag from "./SampleTag";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

export default function Compare() {
  return (
    <section id="compare" className={SECTION_CLASS}>
      <SectionIntro
        eyebrow="Why not just a quiz?"
        title="Kahoot tells you the score. bingung.id tells you why."
      />
      <div className="mt-12 grid gap-5 md:grid-cols-2">
        <div className="flex flex-col rounded-3xl border border-line bg-bg p-7">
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
          <p className="mt-auto pt-8 font-display text-3xl font-bold text-muted">Score: 7/10</p>
        </div>
        <div className="flex flex-col rounded-3xl border border-brand bg-surface p-7 ring-1 ring-brand">
          <h3 className="font-display text-2xl font-bold">
            bingung<span className="text-brand">.id</span>
          </h3>
          <ul className="mt-6 space-y-3">
            {COMPARE.bingung.map((item) => (
              <li key={item} className="flex items-center gap-3 text-ink">
                <Check size={18} className="shrink-0 text-mastery" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
          <p className="mt-auto pt-8 font-display text-2xl font-bold text-ink">
            Recursion: <span className="text-miscon">confident but wrong.</span> Missing base
            case.
          </p>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-muted">
        <SampleTag>Sample data</SampleTag>
        <span>Based on our understanding of these tools&apos; standard reports.</span>
      </div>
    </section>
  );
}
