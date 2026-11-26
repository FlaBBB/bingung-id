import { EyeOff, ListOrdered, Target } from "lucide-react";
import { TOPICS } from "./content";
import SampleTag from "./SampleTag";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

const POINTS = [
  {
    icon: EyeOff,
    text: "Anonymous by default: you see topics, not names. Groups under 5 students are hidden.",
  },
  { icon: Target, text: "Each topic shows % correct and its dominant misconception." },
  { icon: ListOrdered, text: "Weakest topics first, so you know what to re-explain today." },
];

function barColor(correct: number) {
  if (correct < 50) return "bg-miscon";
  if (correct < 70) return "bg-lucky";
  return "bg-mastery";
}

export default function Lecturers() {
  return (
    <section id="lecturers" className={SECTION_CLASS}>
      <SectionIntro
        eyebrow="For lecturers"
        title="See which topic leaked, while class is still on."
      />
      <div className="mt-12 grid items-start gap-10 md:grid-cols-2">
        <ul className="space-y-6">
          {POINTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
                <Icon size={20} aria-hidden />
              </span>
              <p className="pt-1.5 text-lg text-ink">{text}</p>
            </li>
          ))}
        </ul>
        <div className="rounded-3xl border border-line bg-surface p-6 md:p-7">
          <p className="font-display text-xl font-bold">Topic map · Week 6 sample</p>
          <ul className="mt-6 space-y-5">
            {TOPICS.map((t) => (
              <li key={t.topic}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium text-ink">{t.topic}</span>
                  <span className="font-mono text-sm text-muted">{t.correct}%</span>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-line">
                  <div
                    className={`h-full rounded-full ${barColor(t.correct)}`}
                    style={{ width: `${t.correct}%` }}
                  />
                </div>
                {t.misconception ? (
                  <span className="mt-2 inline-flex rounded-full bg-miscon-soft px-2.5 py-0.5 text-xs font-medium text-miscon">
                    Dominant: {t.misconception}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <div className="mt-6">
            <SampleTag>Design preview · sample data, not real class results</SampleTag>
          </div>
        </div>
      </div>
    </section>
  );
}
