import { ShieldCheck } from "lucide-react";
import { STEPS } from "./content";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

export default function HowItWorks() {
  return (
    <section id="how" className={SECTION_CLASS}>
      <SectionIntro
        eyebrow="How it works"
        title="From class material to a map of misconceptions."
      />
      <ol className="mt-12 grid gap-4 md:grid-cols-5">
        {STEPS.map((step, i) => {
          const Icon = step.icon;
          return (
            <li key={step.title} className="rounded-3xl border border-line bg-surface p-5">
              <p className="text-sm font-semibold text-muted">
                {String(i + 1).padStart(2, "0")}
              </p>
              <span className="mt-3 grid size-10 place-items-center rounded-2xl bg-brand-soft text-brand">
                <Icon size={20} aria-hidden />
              </span>
              <h3 className="mt-4 font-semibold text-ink">{step.title}</h3>
              <p className="mt-2 text-sm text-muted">{step.body}</p>
            </li>
          );
        })}
      </ol>
      <p className="mt-8 flex items-start gap-2 text-muted">
        <ShieldCheck size={20} className="mt-0.5 shrink-0 text-mastery" aria-hidden />
        AI only drafts questions. Scores always come from your answers, never from AI.
      </p>
    </section>
  );
}
