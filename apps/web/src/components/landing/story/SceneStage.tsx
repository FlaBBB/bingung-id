import { animate } from "motion";
import {
  createEffect,
  createSignal,
  For,
  on,
  onCleanup,
  onMount,
  Show,
  untrack,
  type Accessor,
  type Component,
  type ParentProps,
} from "solid-js";
import LaptopFrame from "../devices/LaptopFrame";
import PhoneFrame from "../devices/PhoneFrame";
import { EASE_OUT } from "../motion/Reveal";
import { createReducedMotion } from "../motion/reducedMotion";
import {
  ApproveScreen,
  DraftScreen,
  FeedbackScreen,
  fromTo,
  LiveScreen,
  MapScreen,
  poseStyle,
  PretestScreen,
  UploadScreen,
  type Pose,
} from "./screens";

/** Design size of the stage; FitScale scales it to the column width. */
export const STAGE_WIDTH = 520;
export const STAGE_HEIGHT = 440;

type Scene = { url: string; glow: string; Laptop: Component; Phone: Component | null };

// One entry per STEPS item: lecturer screen on the laptop, optional student screen on the phone.
const SCENES: readonly Scene[] = [
  { url: "bingung.id/dosen/upload", glow: "bg-brand/25", Laptop: UploadScreen, Phone: null },
  { url: "bingung.id/dosen/drafts", glow: "bg-lime/60", Laptop: DraftScreen, Phone: null },
  { url: "bingung.id/dosen/review", glow: "bg-mastery/25", Laptop: ApproveScreen, Phone: null },
  { url: "bingung.id/dosen/live", glow: "bg-lucky/25", Laptop: LiveScreen, Phone: PretestScreen },
  { url: "bingung.id/dosen/map", glow: "bg-miscon/20", Laptop: MapScreen, Phone: FeedbackScreen },
];

type PhonePose = "hidden" | "hero" | "corner";

const PHONE_POSES: Record<PhonePose, Pose> = {
  hidden: { opacity: 0, y: 90, scale: 0.9, rotate: 0 },
  hero: { opacity: 1, y: 0, scale: 1, rotate: -3 },
  corner: { opacity: 1, y: 0, scale: 0.62, rotate: 2 },
};
const PHONE_SPRING = { type: "spring", stiffness: 170, damping: 22 } as const;

const LAPTOP_POSES = { hero: { x: -16, scale: 0.97 }, rest: { x: 0, scale: 1 } } satisfies Record<string, Pose>;
const LAPTOP_SPRING = { type: "spring", stiffness: 160, damping: 22 } as const;

const SWAP = {
  initial: { opacity: 0, y: 14, filter: "blur(6px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -10, filter: "blur(6px)" },
  transition: { duration: 0.32, ease: EASE_OUT },
} satisfies Record<string, unknown>;

/**
 * framer's `<AnimatePresence mode="wait">`: when `key` changes, the current screen plays the
 * SWAP exit, then `shown` switches to the latest key (whose SwapIn plays the entrance).
 */
function createWaitSwap<T>(key: Accessor<T>, reduce: Accessor<boolean>) {
  const [shown, setShown] = createSignal<T>(untrack(key));
  let current: HTMLDivElement | undefined;
  let exiting = false;

  createEffect(
    on(
      key,
      (next) => {
        if (exiting) return; // the latest key is picked up when the exit finishes
        if (!current || reduce()) {
          setShown(() => next);
          return;
        }
        exiting = true;
        const leaving = current;
        void animate(leaving, SWAP.exit, SWAP.transition).then(() => {
          exiting = false;
          const latest = untrack(key);
          if (latest !== untrack(shown)) setShown(() => latest);
          else animate(leaving, SWAP.animate, SWAP.transition); // came back mid-exit: re-enter
        });
      },
      { defer: true },
    ),
  );

  return { shown, register: (el: HTMLDivElement | undefined) => (current = el) };
}

/** One swapped screen: plays the SWAP entrance on mount (skipped under reduced motion). */
function SwapIn(props: ParentProps<{ reduce: boolean; register: (el: HTMLDivElement | undefined) => void }>) {
  let el!: HTMLDivElement;
  const reduce = untrack(() => props.reduce);
  onMount(() => {
    props.register(el);
    if (!reduce) animate(el, fromTo(SWAP.initial, SWAP.animate), SWAP.transition);
  });
  onCleanup(() => props.register(undefined));
  return (
    <div ref={el} class="absolute inset-0" style={reduce ? undefined : poseStyle(SWAP.initial)}>
      {props.children}
    </div>
  );
}

/**
 * Decorative product mockup for one "How it works" step, drawn at STAGE_WIDTH × STAGE_HEIGHT.
 * Changing `step` swaps the laptop screen and moves the phone in or out.
 */
export default function SceneStage(props: { step: number }) {
  const reduce = createReducedMotion();
  const scene = () => SCENES[props.step];
  const pose = (): PhonePose => (scene().Phone === null ? "hidden" : props.step === 3 ? "hero" : "corner");
  const initialPose = untrack(pose);
  const initialReduce = untrack(reduce);

  const glows: HTMLDivElement[] = [];
  let laptop!: HTMLDivElement;
  let phone!: HTMLDivElement;

  // Glow crossfade: the new colour fades in while the old one fades out (0.8s each).
  createEffect(
    on(
      () => props.step,
      (step, prev) => {
        const options = { duration: reduce() ? 0 : 0.8 };
        animate(glows[step], { opacity: 1 }, options);
        if (prev !== undefined && prev !== step) animate(glows[prev], { opacity: 0 }, options);
      },
    ),
  );

  createEffect(
    on(
      () => pose() === "hero",
      (hero) => animate(laptop, hero ? LAPTOP_POSES.hero : LAPTOP_POSES.rest, reduce() ? { duration: 0 } : LAPTOP_SPRING),
      { defer: true },
    ),
  );

  // The phone enters from "hidden" on mount (unless reduced), then springs between poses.
  createEffect(
    on(pose, (next, prev) => {
      if (prev === undefined) {
        if (!initialReduce && next !== "hidden") animate(phone, fromTo(PHONE_POSES.hidden, PHONE_POSES[next]), PHONE_SPRING);
        return;
      }
      animate(phone, PHONE_POSES[next], reduce() ? { duration: 0 } : PHONE_SPRING);
    }),
  );

  const laptopSwap = createWaitSwap(() => scene().Laptop, reduce);
  const phoneSwap = createWaitSwap(() => scene().Phone, reduce);

  return (
    <div aria-hidden="true" class="pointer-events-none relative h-full w-full select-none">
      <For each={SCENES}>
        {(s, i) => (
          <div
            ref={(el) => (glows[i()] = el)}
            class={`absolute left-1/2 top-1/2 size-[400px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl ${s.glow}`}
            style={{ opacity: 0 }}
          />
        )}
      </For>

      <div
        ref={laptop}
        class="absolute left-[20px] top-[36px] w-[480px]"
        style={poseStyle(initialPose === "hero" ? LAPTOP_POSES.hero : {})}
      >
        <LaptopFrame url={scene().url}>
          <div class="relative h-[290px] overflow-hidden">
            <Show keyed when={laptopSwap.shown()}>
              {(Screen) => (
                <SwapIn reduce={reduce()} register={laptopSwap.register}>
                  <Screen />
                </SwapIn>
              )}
            </Show>
          </div>
        </LaptopFrame>
      </div>

      <div
        ref={phone}
        class="absolute right-[12px] top-[10px] w-[200px] origin-bottom-right"
        style={poseStyle(PHONE_POSES[initialReduce ? initialPose : "hidden"])}
      >
        <PhoneFrame>
          <Show keyed when={phoneSwap.shown() ?? undefined}>
            {(Screen) => (
              <SwapIn reduce={reduce()} register={phoneSwap.register}>
                <Screen />
              </SwapIn>
            )}
          </Show>
        </PhoneFrame>
      </div>
    </div>
  );
}
