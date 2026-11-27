import EyeOff from "lucide-solid/icons/eye-off";
import ListOrdered from "lucide-solid/icons/list-ordered";
import Target from "lucide-solid/icons/target";
import { For } from "solid-js";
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
    <section id="lecturers" class={SECTION_CLASS}>
      <SectionIntro
        eyebrow="For lecturers"
        title="See which topic leaked, while class is still on."
        mark="leaked,"
      />
      <ul class="mt-10 grid gap-4 md:mt-12 md:grid-cols-3 md:gap-6">
        <For each={POINTS}>
          {(point, i) => {
            const Icon = point.icon;
            return (
              <li>
                <Reveal
                  delay={i() * 0.12}
                  class="flex h-full items-start gap-4 rounded-3xl border border-line bg-surface p-5"
                >
                  <span class="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <p class="pt-1.5 text-ink">{point.text}</p>
                </Reveal>
              </li>
            );
          }}
        </For>
      </ul>
      <Reveal delay={0.15} class="mx-auto mt-12 max-w-5xl md:mt-16">
        <LaptopFrame url="bingung.id/class/if-1a/week-6">
          <TopicDashboard />
        </LaptopFrame>
        <div class="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-center">
          <SampleTag>Design preview · sample data, not real class results</SampleTag>
          <p class="text-sm text-muted">Pick a topic to see why it leaked.</p>
        </div>
      </Reveal>
    </section>
  );
}
