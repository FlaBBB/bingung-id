import { EyeOff, ListOrdered, Target } from "lucide-react";
import LaptopFrame from "./devices/LaptopFrame";
import TopicDashboard from "./lecturers/TopicDashboard";
import Reveal from "./motion/Reveal";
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

export default function Lecturers() {
  return (
    <section id="lecturers" className={SECTION_CLASS}>
      <SectionIntro
        eyebrow="For lecturers"
        title="See which topic leaked, while class is still on."
        mark="leaked,"
      />
      <ul className="mt-10 grid gap-4 md:mt-12 md:grid-cols-3 md:gap-6">
        {POINTS.map(({ icon: Icon, text }, i) => (
          <li key={text}>
            <Reveal
              delay={i * 0.12}
              className="flex h-full items-start gap-4 rounded-3xl border border-line bg-surface p-5"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
                <Icon size={20} aria-hidden />
              </span>
              <p className="pt-1.5 text-ink">{text}</p>
            </Reveal>
          </li>
        ))}
      </ul>
      <Reveal delay={0.15} className="mx-auto mt-12 max-w-5xl md:mt-16">
        <LaptopFrame url="bingung.id/class/if-1a/week-6">
          <TopicDashboard />
        </LaptopFrame>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-center">
          <SampleTag>Design preview · sample data, not real class results</SampleTag>
          <p className="text-sm text-muted">Pick a topic to see why it leaked.</p>
        </div>
      </Reveal>
    </section>
  );
}
