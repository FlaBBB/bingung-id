import { Camera } from "lucide-react";
import Image from "next/image";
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

function PhotoPlaceholder({ tone }: { tone: string }) {
  return (
    <div className={`absolute inset-0 grid place-items-center ${tone}`}>
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle,currentColor_1px,transparent_1.5px)] bg-[size:18px_18px] opacity-20"
      />
      <div aria-hidden className="absolute inset-3 rounded-xl border-2 border-dashed border-current opacity-30" />
      <div className="relative flex flex-col items-center gap-3 px-6 text-center">
        <span aria-hidden className="grid size-14 place-items-center rounded-full bg-surface shadow-sm">
          <Camera className="size-6" />
        </span>
        <p className="text-sm font-medium text-muted">Interview photo coming soon</p>
      </div>
    </div>
  );
}

function VoiceCard({ item, index }: { item: MediaInterview; index: number }) {
  const style = CARD_STYLES[index % CARD_STYLES.length];
  return (
    <figure
      className={`relative rounded-3xl border border-line bg-surface p-3 pb-5 shadow-lg shadow-ink/5 transition-[rotate,box-shadow] duration-300 group-hover:rotate-0 group-hover:shadow-2xl group-hover:shadow-ink/10 motion-reduce:transition-none ${style.frame}`}
    >
      <span
        aria-hidden
        className={`absolute -top-3 left-1/2 z-10 h-6 w-20 -translate-x-1/2 rounded-sm ${style.tape}`}
      />
      <div className="relative aspect-4/5 overflow-hidden rounded-2xl">
        {item.photo ? (
          <Image
            src={item.photo}
            alt={item.alt ?? ""}
            fill
            sizes="(min-width: 1152px) 340px, (min-width: 768px) 30vw, 320px"
            className="object-cover"
          />
        ) : (
          <PhotoPlaceholder tone={style.slot} />
        )}
      </div>

      {item.quote ? (
        <blockquote className="relative mx-1 mt-5 rounded-2xl bg-brand-soft px-4 py-3 text-ink">
          <span aria-hidden className="absolute -top-1.5 left-6 size-3 rotate-45 bg-brand-soft" />
          <p className="relative leading-relaxed">&ldquo;{item.quote}&rdquo;</p>
        </blockquote>
      ) : (
        <div className="relative mx-1 mt-5 rounded-2xl border border-dashed border-line bg-bg px-4 py-3">
          <span
            aria-hidden
            className="absolute -top-1.5 left-6 size-3 rotate-45 border-l border-t border-dashed border-line bg-bg"
          />
          <p className="flex items-center gap-2 text-sm text-muted">
            <span aria-hidden className="flex gap-1">
              <span className="size-1.5 rounded-full bg-muted/50 animate-pulse motion-reduce:animate-none" />
              <span className="size-1.5 rounded-full bg-muted/50 animate-pulse [animation-delay:150ms] motion-reduce:animate-none" />
              <span className="size-1.5 rounded-full bg-muted/50 animate-pulse [animation-delay:300ms] motion-reduce:animate-none" />
            </span>
            Quote coming soon
          </p>
        </div>
      )}

      {item.who ? (
        <figcaption className="mx-1 mt-3 text-sm font-medium text-muted">{item.who}</figcaption>
      ) : null}
    </figure>
  );
}

export default function Voices() {
  return (
    <section id="voices" className={SECTION_CLASS}>
      <SectionIntro eyebrow="From our interviews" title="We asked students first." mark="students">
        Photos and quotes from the first-year students we interviewed.
      </SectionIntro>
      <ul className="mt-14 grid gap-8 px-1 md:grid-cols-3 md:gap-8 md:px-0">
        {MEDIA.interviews.map((item, i) => (
          <li
            key={i}
            className={`w-[86%] max-w-80 md:w-auto md:max-w-none md:justify-self-stretch ${CARD_STYLES[i % CARD_STYLES.length].place}`}
          >
            <Reveal delay={i * 0.1} className="h-full">
              <Tilt max={8} className="group h-full">
                <VoiceCard item={item} index={i} />
              </Tilt>
            </Reveal>
          </li>
        ))}
      </ul>
    </section>
  );
}
