import { ArrowRight } from "lucide-react";
import { QUESTION, TOPICS } from "./content";
import SampleTag from "./SampleTag";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, SECTION_CLASS } from "./SectionIntro";

export default function Hero() {
  return (
    <section
      id="top"
      className={`${SECTION_CLASS} grid items-center gap-12 pt-16 md:grid-cols-[1.1fr_1fr] md:pt-24`}
    >
      <div>
        <p className="inline-flex rounded-full bg-brand-soft px-3 py-1.5 text-sm font-semibold text-brand-ink">
          STACK 2026 · Case 1: Smarter Campus and Learning
        </p>
        <h1 className="mt-6 font-display text-5xl font-extrabold leading-[0.95] tracking-tight md:text-7xl">
          Confused shouldn&apos;t mean{" "}
          <span className="relative isolate whitespace-nowrap">
            silent.
            <span
              aria-hidden
              className="absolute inset-x-0 bottom-1 -z-10 h-4 -rotate-1 rounded-sm bg-lime md:h-6"
            />
          </span>
        </h1>
        <p className="mt-6 max-w-xl text-lg text-muted">
          bingung.id turns a 10-minute test into a map of where programming understanding
          breaks down, and why. Built for lecturers and first-year IT students.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href="#demo" className={BUTTON_PRIMARY}>
            Try a sample question
            <ArrowRight size={18} aria-hidden />
          </a>
          <a href="#how" className={BUTTON_SECONDARY}>
            How it works
          </a>
        </div>
      </div>

      <div className="flex flex-col items-center gap-4">
        <div aria-hidden className="relative w-full max-w-md">
          {/* Card A: the question */}
          <div className="relative z-10 rotate-[-2deg] rounded-3xl border border-line bg-surface p-5 shadow-xl shadow-ink/5">
            <pre className="overflow-x-auto rounded-2xl bg-ink p-4 font-mono text-sm text-white">
              <code>{QUESTION.code}</code>
            </pre>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border-2 border-brand bg-brand-soft px-3 py-1 font-mono text-sm">
                6
                <span className="rounded-full bg-ink px-2 py-0.5 font-sans text-xs font-medium text-white">
                  You: sure
                </span>
              </span>
              <span className="rounded-full border-2 border-line px-3 py-1 font-mono text-sm">
                RecursionError
              </span>
            </div>
          </div>
          {/* Card B: the diagnosis */}
          <div className="relative z-20 -mt-4 ml-8 rotate-[1.5deg] rounded-3xl border border-miscon/30 bg-miscon-soft p-5 shadow-lg shadow-ink/5 md:ml-16">
            <p className="font-display text-lg font-bold text-miscon">Confident but wrong</p>
            <p className="mt-1 text-sm text-ink">Misconception: no base case</p>
          </div>
          {/* Card C: the topic map */}
          <div className="relative z-30 -mt-3 mr-6 rotate-[-1deg] rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-ink/5">
            <ul className="space-y-3">
              {TOPICS.slice(0, 3).map((t) => (
                <li key={t.topic} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3 text-sm">
                  <span className="font-medium">{t.topic}</span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-line">
                    <span className="block h-full rounded-full bg-brand" style={{ width: `${t.correct}%` }} />
                  </span>
                  <span className="text-right font-mono text-muted">{t.correct}%</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <SampleTag>Illustration · sample data</SampleTag>
      </div>
    </section>
  );
}
