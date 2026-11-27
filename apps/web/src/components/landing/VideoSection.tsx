import Clapperboard from "lucide-solid/icons/clapperboard";
import Play from "lucide-solid/icons/play";
import { Show } from "solid-js";
import { MEDIA } from "./content";
import VideoPlayer from "./media/VideoPlayer";
import Reveal from "./motion/Reveal";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

/** Shown until `MEDIA.video.src` is set. Clearly a "coming soon" slot, not a fake player. */
function VideoPlaceholder() {
  return (
    <div class="relative grid aspect-video place-items-center overflow-hidden rounded-3xl border border-line bg-linear-to-br from-brand-soft via-surface to-notyet-soft">
      <div
        aria-hidden="true"
        class="absolute inset-0 bg-[radial-gradient(circle,rgb(108_77_255/0.18)_1px,transparent_1.5px)] bg-[size:22px_22px] [mask-image:radial-gradient(ellipse_at_center,black_35%,transparent_80%)]"
      />
      <div aria-hidden="true" class="absolute -right-10 -top-10 size-40 rounded-full bg-lime/50 blur-3xl md:size-64" />
      <div aria-hidden="true" class="absolute -bottom-12 -left-12 size-40 rounded-full bg-brand/20 blur-3xl md:size-64" />

      <span class="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/80 px-3 py-1 text-xs font-medium text-muted backdrop-blur md:left-5 md:top-5">
        <Clapperboard aria-hidden="true" size={14} />
        Pitch video
      </span>

      <div class="relative flex flex-col items-center px-6 text-center">
        <span aria-hidden="true" class="relative grid size-12 place-items-center rounded-full bg-brand text-white shadow-xl shadow-brand/30 sm:size-16 md:size-20">
          <span class="absolute inset-0 rounded-full bg-brand/40 animate-ping motion-reduce:animate-none" />
          <Play class="relative ml-0.5 size-5 fill-current sm:size-6 md:size-8" />
        </span>
        <p class="mt-3 font-display text-xl font-bold tracking-tight text-ink sm:mt-4 md:mt-6 md:text-3xl">
          Video coming soon
        </p>
        <p class="mt-2 hidden max-w-xs text-muted sm:block md:text-base">
          Our pitch video will play right here once it's ready.
        </p>
      </div>
    </div>
  );
}

export default function VideoSection() {
  const video = MEDIA.video;
  return (
    <section id="video" class={SECTION_CLASS}>
      <SectionIntro eyebrow="Watch" title="See bingung.id in action." mark="in action.">
        Our pitch video: the problem, the idea and the plan.
      </SectionIntro>
      <Reveal delay={0.1} class="relative isolate mt-12">
        <div
          aria-hidden="true"
          class="absolute inset-0 -z-10 translate-x-2 translate-y-2 rounded-3xl bg-lime md:translate-x-4 md:translate-y-4"
        />
        <Show when={video.src} fallback={<VideoPlaceholder />}>
          {(src) => <VideoPlayer src={src()} poster={video.poster} title={video.title} captions={video.captions} />}
        </Show>
      </Reveal>
    </section>
  );
}
