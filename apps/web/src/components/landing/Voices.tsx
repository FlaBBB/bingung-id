import Camera from "lucide-solid/icons/camera";
import { For, Show } from "solid-js";
import { MEDIA, type MediaInterview } from "./content";
import Reveal from "./motion/Reveal";
import Tilt from "./motion/Tilt";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

/**
 * Per-card look, by index. Literal class names so Tailwind can see them.
 * `place` scatters the cards: zig-zag on mobile, staggered heights on desktop.
 */
const CARD_STYLES = [
  {
    // Rotation lives on its own element so it straightens on hover while Tilt adds the 3D lean.
    frame: "-rotate-2",
    place: "justify-self-start",
    tape: "-rotate-6 bg-lime/80",
    slot: "bg-brand-soft text-brand",
  },
  {
    frame: "rotate-[1.5deg]",
    place: "justify-self-end md:mt-10",
    tape: "rotate-3 bg-brand/30",
    slot: "bg-notyet-soft text-notyet",
  },
  {
    frame: "-rotate-1",
    place: "justify-self-start md:mt-4",
    tape: "-rotate-2 bg-lucky/30",
    slot: "bg-lucky-soft text-lucky",
  },
] as const;

function PhotoPlaceholder(props: { tone: string }) {
  return (
    <div class={`absolute inset-0 grid place-items-center ${props.tone}`}>
      <div
        aria-hidden="true"
        class="absolute inset-0 bg-[radial-gradient(circle,currentColor_1px,transparent_1.5px)] bg-[size:18px_18px] opacity-20"
      />
      <div aria-hidden="true" class="absolute inset-3 rounded-xl border-2 border-dashed border-current opacity-30" />
      <div class="relative flex flex-col items-center gap-3 px-6 text-center">
        <span aria-hidden="true" class="grid size-14 place-items-center rounded-full bg-surface shadow-sm">
          <Camera class="size-6" />
        </span>
        <p class="text-sm font-medium text-muted">Interview photo coming soon</p>
      </div>
    </div>
  );
}

function VoiceCard(props: { item: MediaInterview; index: number }) {
  const style = () => CARD_STYLES[props.index % CARD_STYLES.length];
  return (
    <figure
      class={`relative rounded-3xl border border-line bg-surface p-3 pb-5 shadow-lg shadow-ink/5 transition-[rotate,box-shadow] duration-300 group-hover:rotate-0 group-hover:shadow-2xl group-hover:shadow-ink/10 motion-reduce:transition-none ${style().frame}`}
    >
      <span
        aria-hidden="true"
        class={`absolute -top-3 left-1/2 z-10 h-6 w-20 -translate-x-1/2 rounded-sm ${style().tape}`}
      />
      <div class="relative aspect-4/5 overflow-hidden rounded-2xl">
        <Show when={props.item.photo} fallback={<PhotoPlaceholder tone={style().slot} />}>
          {(photo) => (
            <img
              src={photo()}
              alt={props.item.alt ?? ""}
              loading="lazy"
              decoding="async"
              class="absolute inset-0 size-full object-cover"
            />
          )}
        </Show>
      </div>

      <Show
        when={props.item.quote}
        fallback={
          <Show
            when={props.item.who}
            fallback={
              <div class="relative mx-1 mt-5 rounded-2xl border border-dashed border-line bg-bg px-4 py-3">
                <span
                  aria-hidden="true"
                  class="absolute -top-1.5 left-6 size-3 rotate-45 border-l border-t border-dashed border-line bg-bg"
                />
                <p class="flex items-center gap-2 text-sm text-muted">
                  <span aria-hidden="true" class="flex gap-1">
                    <span class="size-1.5 rounded-full bg-muted/50 animate-pulse motion-reduce:animate-none" />
                    <span class="size-1.5 rounded-full bg-muted/50 animate-pulse [animation-delay:150ms] motion-reduce:animate-none" />
                    <span class="size-1.5 rounded-full bg-muted/50 animate-pulse [animation-delay:300ms] motion-reduce:animate-none" />
                  </span>
                  Quote coming soon
                </p>
              </div>
            }
          >
            {(who) => <figcaption class="mx-1 mt-5 text-sm leading-relaxed text-ink">{who()}</figcaption>}
          </Show>
        }
      >
        {(quote) => (
          <>
            <blockquote class="relative mx-1 mt-5 rounded-2xl bg-brand-soft px-4 py-3 text-ink">
              <span aria-hidden="true" class="absolute -top-1.5 left-6 size-3 rotate-45 bg-brand-soft" />
              <p class="relative leading-relaxed">“{quote()}”</p>
            </blockquote>
            <Show when={props.item.who}>
              {(who) => <figcaption class="mx-1 mt-3 text-sm font-medium text-muted">{who()}</figcaption>}
            </Show>
          </>
        )}
      </Show>
    </figure>
  );
}

/** One column for a single card, two or three as the material allows. Literal classes for Tailwind. */
const GRID = {
  1: "md:grid-cols-1",
  2: "md:grid-cols-2",
  3: "md:grid-cols-3",
} as const;

export default function Voices() {
  const interviews = MEDIA.interviews;
  const columns = () => GRID[Math.min(interviews.length, 3) as 1 | 2 | 3];
  return (
    <section id="voices" class={SECTION_CLASS}>
      <SectionIntro eyebrow="From our interviews" title="We asked students first." mark="students">
        Stills from the sessions where we asked first-year students what confuses them.
      </SectionIntro>
      <Show when={interviews.length > 0}>
        <ul class={`mt-14 grid gap-8 px-1 md:gap-8 md:px-0 ${columns()}`}>
          <For each={interviews}>
            {(item, i) => (
              <li
                class={`w-[86%] max-w-80 md:w-auto md:max-w-none md:justify-self-stretch ${CARD_STYLES[i() % CARD_STYLES.length].place}`}
              >
                <Reveal delay={i() * 0.1} class="h-full">
                  <Tilt max={8} class="group h-full">
                    <VoiceCard item={item} index={i()} />
                  </Tilt>
                </Reveal>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </section>
  );
}
