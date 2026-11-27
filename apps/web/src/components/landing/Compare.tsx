import Check from "lucide-solid/icons/check";
import Minus from "lucide-solid/icons/minus";
import { For } from "solid-js";
import CompareMorph from "./CompareMorph";
import { COMPARE } from "./content";
import Reveal from "./motion/Reveal";
import SampleTag from "./SampleTag";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

export default function Compare() {
  return (
    <section id="compare" class={SECTION_CLASS}>
      <SectionIntro
        eyebrow="Why not just a quiz?"
        title="Kahoot tells you the score. bingung.id tells you why."
        mark="why."
      />
      <div class="mt-12 grid gap-5 md:grid-cols-2">
        <Reveal class="h-full">
          <div class="flex h-full flex-col rounded-3xl border border-line bg-bg p-7">
            <h3 class="font-display text-2xl font-bold">Typical quiz tools</h3>
            <p class="mt-1 text-muted">Kahoot, Quizizz, campus quiz platforms</p>
            <ul class="mt-6 space-y-3">
              <For each={COMPARE.quiz}>
                {(item) => (
                  <li class="flex items-center gap-3 text-ink">
                    <Minus size={18} class="shrink-0 text-muted" aria-hidden="true" />
                    {item}
                  </li>
                )}
              </For>
            </ul>
          </div>
        </Reveal>
        <Reveal delay={0.12} class="h-full">
          <div class="relative flex h-full flex-col overflow-hidden rounded-3xl border border-brand bg-surface p-7 ring-1 ring-brand">
            <div
              aria-hidden="true"
              class="absolute -right-16 -top-16 size-48 rounded-full bg-brand/10 blur-2xl"
            />
            <h3 class="relative font-display text-2xl font-bold">
              bingung<span class="text-brand">.id</span>
            </h3>
            <ul class="relative mt-6 space-y-3">
              <For each={COMPARE.bingung}>
                {(item, i) => (
                  <Reveal delay={0.25 + i() * 0.08} y={8}>
                    <li class="flex items-center gap-3 text-ink">
                      <span class="grid size-5 shrink-0 place-items-center rounded-full bg-mastery-soft text-mastery">
                        <Check size={13} strokeWidth={3} aria-hidden="true" />
                      </span>
                      {item}
                    </li>
                  </Reveal>
                )}
              </For>
            </ul>
          </div>
        </Reveal>
      </div>
      <Reveal class="mt-5">
        <CompareMorph />
      </Reveal>
      <div class="mt-6 flex flex-wrap items-center gap-3 text-sm text-muted">
        <SampleTag>Sample data</SampleTag>
        <span>Based on our understanding of these tools' standard reports.</span>
      </div>
    </section>
  );
}
