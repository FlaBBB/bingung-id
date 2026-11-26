"use client";

import { Play } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { FOCUS_RING } from "../SectionIntro";

/**
 * Native video player with a big play button on top. The button starts playback and then disappears;
 * native controls stay available (and keyboard-reachable) the whole time.
 */
export default function VideoPlayer({
  src,
  poster,
  title,
  captions,
}: {
  src: string;
  poster: string | null;
  title: string;
  captions: string | null;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  function play() {
    setStarted(true);
    void videoRef.current?.play().catch(() => setStarted(false));
  }

  return (
    <div className="relative aspect-video overflow-hidden rounded-3xl border border-line bg-ink shadow-2xl shadow-brand/15">
      <video
        ref={videoRef}
        className="size-full object-cover"
        controls
        playsInline
        preload="metadata"
        poster={poster ?? undefined}
        aria-label={title}
        onPlay={() => setStarted(true)}
      >
        <source src={src} />
        {captions ? <track kind="captions" src={captions} srcLang="en" label="English" default /> : null}
      </video>
      <AnimatePresence>
        {started ? null : (
          <motion.div
            key="overlay"
            className="pointer-events-none absolute inset-0 grid place-items-center bg-ink/25"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.3 } }}
          >
            <motion.button
              type="button"
              onClick={play}
              aria-label={`Play ${title}`}
              className={`pointer-events-auto relative grid size-16 place-items-center rounded-full bg-brand text-white shadow-xl shadow-brand/40 sm:size-20 md:size-24 ${FOCUS_RING}`}
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.94 }}
              exit={{ scale: 0.6 }}
            >
              <span
                aria-hidden
                className="absolute inset-0 rounded-full bg-brand/60 animate-ping motion-reduce:animate-none"
              />
              <Play aria-hidden className="relative ml-1 size-6 fill-current sm:size-8 md:size-10" />
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
