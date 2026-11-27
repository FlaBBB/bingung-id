import Circle from "lucide-solid/icons/circle";
import CircleCheck from "lucide-solid/icons/circle-check";
import CircleDashed from "lucide-solid/icons/circle-dashed";
import { For } from "solid-js";
import { PROGRESS } from "./content";
import Reveal from "./motion/Reveal";
import ProgressMeter from "./ProgressMeter";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

const COLUMNS = [
  { ...PROGRESS.done, icon: CircleCheck, tone: "text-mastery", spin: false },
  { ...PROGRESS.next, icon: CircleDashed, tone: "text-lucky", spin: true },
  { ...PROGRESS.later, icon: Circle, tone: "text-muted", spin: false },
];

export default function Progress() {
  return (
    <section id="progress" class={SECTION_CLASS}>
      <SectionIntro eyebrow="Honest progress" title="What's built, and what isn't yet." mark="isn't yet.">
        Updated {PROGRESS.updated}
      </SectionIntro>
      <Reveal class="mt-10">
        <ProgressMeter
          done={PROGRESS.done.items.length}
          next={PROGRESS.next.items.length}
          later={PROGRESS.later.items.length}
        />
      </Reveal>
      <div class="mt-8 grid gap-5 md:grid-cols-3">
        <For each={COLUMNS}>
          {(column, col) => {
            const Icon = column.icon;
            return (
              <Reveal delay={col() * 0.12} class="h-full">
                <div class="h-full rounded-3xl border border-line bg-bg p-6">
                  <h3 class={`flex items-center gap-2 font-display text-xl font-bold ${column.tone}`}>
                    <Icon
                      size={22}
                      aria-hidden="true"
                      class={column.spin ? "animate-[spin_6s_linear_infinite] motion-reduce:animate-none" : ""}
                    />
                    {column.label}
                    <span class="ml-auto rounded-full bg-surface px-2.5 py-0.5 font-mono text-sm text-muted ring-1 ring-line">
                      {column.items.length}
                    </span>
                  </h3>
                  <ul class="mt-5 space-y-3">
                    <For each={column.items}>
                      {(item, i) => (
                        <Reveal delay={0.2 + col() * 0.12 + i() * 0.07} y={10}>
                          <li class="flex items-start gap-2.5 text-ink">
                            <Icon size={16} class={`mt-1 shrink-0 ${column.tone}`} aria-hidden="true" />
                            {item}
                          </li>
                        </Reveal>
                      )}
                    </For>
                  </ul>
                </div>
              </Reveal>
            );
          }}
        </For>
      </div>
      <p class="mt-8 text-lg text-muted">
        The app itself is not usable yet. Every screen above is a design preview.
      </p>
    </section>
  );
}
