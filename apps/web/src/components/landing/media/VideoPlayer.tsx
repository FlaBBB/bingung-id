import Play from "lucide-solid/icons/play";
import { animate } from "motion";
import { createEffect, createSignal, on, onCleanup, Show } from "solid-js";
import { prefersReducedMotion } from "../motion/reducedMotion";
import { FOCUS_RING } from "../SectionIntro";

/**
 * Native video player with a big play button on top. The button starts playback and then disappears;
 * native controls stay available (and keyboard-reachable) the whole time.
 */
export default function VideoPlayer(props: {
  src: string;
  poster: string | null;
  title: string;
  captions: string | null;
}) {
  let video!: HTMLVideoElement;
  let overlayEl!: HTMLDivElement;
  let buttonEl!: HTMLButtonElement;
  const [started, setStarted] = createSignal(false);
  // Mount key of the overlay (0 = removed). A fresh key re-mounts it at full opacity if playback fails mid-exit.
  let generation = 1;
  const [overlay, setOverlay] = createSignal(generation);

  createEffect(
    on(
      started,
      (isStarted) => {
        if (!isStarted) {
          setOverlay(++generation);
          return;
        }
        // Exit: fade the overlay out and shrink the button (transforms skipped under reduced motion),
        // then unmount so the button leaves the tab order.
        const key = overlay();
        const fade = animate(overlayEl, { opacity: 0 }, { duration: 0.3 });
        const shrink = prefersReducedMotion() ? undefined : animate(buttonEl, { scale: 0.6 }, { duration: 0.3 });
        void Promise.all([fade, shrink]).then(() => {
          if (overlay() === key) setOverlay(0);
        });
        onCleanup(() => {
          fade.stop();
          shrink?.stop();
        });
      },
      { defer: true },
    ),
  );

  function play() {
    setStarted(true);
    void video.play().catch(() => setStarted(false));
  }

  return (
    <div class="relative aspect-video overflow-hidden rounded-3xl border border-line bg-ink shadow-2xl shadow-brand/15">
      <video
        ref={video}
        class="size-full object-cover"
        controls
        playsinline
        preload="metadata"
        poster={props.poster ?? undefined}
        aria-label={props.title}
        onPlay={() => setStarted(true)}
      >
        <source src={props.src} />
        <Show when={props.captions}>
          {(captions) => <track kind="captions" src={captions()} srclang="en" label="English" default />}
        </Show>
      </video>
      <Show when={overlay()} keyed>
        <div ref={overlayEl} class="pointer-events-none absolute inset-0 grid place-items-center bg-ink/25">
          <button
            ref={buttonEl}
            type="button"
            onClick={play}
            aria-label={`Play ${props.title}`}
            class={`pointer-events-auto relative grid size-16 place-items-center rounded-full bg-brand text-white shadow-xl shadow-brand/40 transition-[scale] duration-200 hover:scale-108 active:scale-94 motion-reduce:transition-none sm:size-20 md:size-24 ${FOCUS_RING}`}
          >
            <span
              aria-hidden="true"
              class="absolute inset-0 rounded-full bg-brand/60 animate-ping motion-reduce:animate-none"
            />
            <Play aria-hidden="true" class="relative ml-1 size-6 fill-current sm:size-8 md:size-10" />
          </button>
        </div>
      </Show>
    </div>
  );
}
