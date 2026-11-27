import { For, Show } from "solid-js";
import { TEAM } from "./content";
import Reveal from "./motion/Reveal";
import Tilt from "./motion/Tilt";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

const AVATAR_TONES = [
  "bg-brand-soft text-brand-ink",
  "bg-mastery-soft text-mastery",
  "bg-lucky-soft text-lucky",
  "bg-notyet-soft text-notyet",
];

function initials(name: string) {
  const parts = name.split(/\s+/);
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function Team() {
  return (
    <section id="team" class={SECTION_CLASS}>
      <SectionIntro eyebrow="The team" title={TEAM.name}>
        {TEAM.campus} · STACK 2026 by GDGoC ITB
      </SectionIntro>
      <ul class="mt-12 grid grid-cols-2 gap-4 md:grid-cols-4">
        <For each={TEAM.members}>
          {(m, i) => (
            <li>
              <Reveal delay={i() * 0.08} class="h-full">
                <Tilt max={10} class="h-full">
                  <div class="group h-full rounded-3xl border border-line bg-surface p-5 transition-shadow duration-300 hover:shadow-xl hover:shadow-ink/5">
                    <span
                      aria-hidden="true"
                      class={`grid size-14 place-items-center rounded-full font-display text-lg font-bold transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110 motion-reduce:transition-none ${AVATAR_TONES[i() % AVATAR_TONES.length]}`}
                    >
                      {initials(m.name)}
                    </span>
                    <p class="mt-4 font-semibold text-ink">{m.name}</p>
                    <Show when={m.role}>
                      <p class="mt-1 text-sm text-muted">{m.role}</p>
                    </Show>
                  </div>
                </Tilt>
              </Reveal>
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}
