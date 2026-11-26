"use client";

import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "../motion/useReducedMotion";
import LaptopFrame from "../devices/LaptopFrame";
import PhoneFrame from "../devices/PhoneFrame";
import { EASE_OUT } from "../motion/Reveal";
import {
  ApproveScreen,
  DraftScreen,
  FeedbackScreen,
  LiveScreen,
  MapScreen,
  PretestScreen,
  UploadScreen,
} from "./screens";

/** Design size of the stage; FitScale scales it to the column width. */
export const STAGE_WIDTH = 520;
export const STAGE_HEIGHT = 440;

// One entry per STEPS item: lecturer screen on the laptop, optional student screen on the phone.
const SCENES = [
  { url: "bingung.id/dosen/upload", glow: "bg-brand/25", Laptop: UploadScreen, Phone: null },
  { url: "bingung.id/dosen/drafts", glow: "bg-lime/60", Laptop: DraftScreen, Phone: null },
  { url: "bingung.id/dosen/review", glow: "bg-mastery/25", Laptop: ApproveScreen, Phone: null },
  { url: "bingung.id/dosen/live", glow: "bg-lucky/25", Laptop: LiveScreen, Phone: PretestScreen },
  { url: "bingung.id/dosen/map", glow: "bg-miscon/20", Laptop: MapScreen, Phone: FeedbackScreen },
] as const;

const PHONE_POSES = {
  hidden: { opacity: 0, y: 90, scale: 0.9, rotate: 0 },
  hero: { opacity: 1, y: 0, scale: 1, rotate: -3 },
  corner: { opacity: 1, y: 0, scale: 0.62, rotate: 2 },
};

const SWAP = {
  initial: { opacity: 0, y: 14, filter: "blur(6px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -10, filter: "blur(6px)" },
  transition: { duration: 0.32, ease: EASE_OUT },
};

/**
 * Decorative product mockup for one "How it works" step, drawn at STAGE_WIDTH × STAGE_HEIGHT.
 * Changing `step` swaps the laptop screen and moves the phone in or out.
 */
export default function SceneStage({ step }: { step: number }) {
  const reduce = useReducedMotion() ?? false;
  const scene = SCENES[step];
  const pose = scene.Phone === null ? "hidden" : step === 3 ? "hero" : "corner";
  const swapInitial = reduce ? false : SWAP.initial;

  return (
    <div aria-hidden className="pointer-events-none relative h-full w-full select-none">
      <AnimatePresence>
        <motion.div
          key={scene.glow}
          className={`absolute left-1/2 top-1/2 size-[400px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl ${scene.glow}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8 }}
        />
      </AnimatePresence>

      <motion.div
        className="absolute left-[20px] top-[36px] w-[480px]"
        animate={pose === "hero" ? { x: -16, scale: 0.97 } : { x: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 160, damping: 22 }}
      >
        <LaptopFrame url={scene.url}>
          <div className="relative h-[290px] overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                className="absolute inset-0"
                initial={swapInitial}
                animate={SWAP.animate}
                exit={SWAP.exit}
                transition={SWAP.transition}
              >
                <scene.Laptop />
              </motion.div>
            </AnimatePresence>
          </div>
        </LaptopFrame>
      </motion.div>

      <motion.div
        className="absolute right-[12px] top-[10px] w-[200px] origin-bottom-right"
        variants={PHONE_POSES}
        initial={reduce ? false : "hidden"}
        animate={pose}
        transition={{ type: "spring", stiffness: 170, damping: 22 }}
      >
        <PhoneFrame>
          <AnimatePresence mode="wait">
            {scene.Phone === null ? null : (
              <motion.div
                key={step}
                className="absolute inset-0"
                initial={swapInitial}
                animate={SWAP.animate}
                exit={SWAP.exit}
                transition={SWAP.transition}
              >
                <scene.Phone />
              </motion.div>
            )}
          </AnimatePresence>
        </PhoneFrame>
      </motion.div>
    </div>
  );
}
