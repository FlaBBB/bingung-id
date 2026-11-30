import { Show, type JSX } from "solid-js";
import Reveal from "./motion/Reveal";
import SplitTitle from "./motion/SplitTitle";

export const SECTION_CLASS = "mx-auto w-full max-w-6xl px-5 md:px-8 py-20 md:py-28";
export const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/** A link inside running text (sign in / create an account), not a button. */
export const LINK_INLINE = `rounded-sm font-medium text-ink underline decoration-brand decoration-2 underline-offset-4 hover:text-brand-ink ${FOCUS_RING}`;

// One button system: fixed heights + leading-none keep labels optically centred,
// and size lives in one place so callers never stack conflicting paddings.
const BUTTON_BASE = `inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium leading-none transition-colors ${FOCUS_RING}`;
const SIZE_MD = "h-12 px-6 text-base";
const SIZE_SM = "h-10 px-4 text-sm";
const PRIMARY = "bg-ink text-white hover:bg-brand";
const SECONDARY = "border border-line bg-surface text-ink hover:border-ink";

export const BUTTON_PRIMARY = `${BUTTON_BASE} ${SIZE_MD} ${PRIMARY}`;
export const BUTTON_SECONDARY = `${BUTTON_BASE} ${SIZE_MD} ${SECONDARY}`;
export const BUTTON_PRIMARY_SM = `${BUTTON_BASE} ${SIZE_SM} ${PRIMARY}`;
export const BUTTON_SECONDARY_SM = `${BUTTON_BASE} ${SIZE_SM} ${SECONDARY}`;

export default function SectionIntro(props: {
  eyebrow: string;
  title: string;
  /** Substring of `title` that gets an animated lime highlighter. */
  mark?: string;
  children?: JSX.Element;
}) {
  return (
    <div class="max-w-3xl">
      <Reveal y={16}>
        <p class="flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-brand">
          <span aria-hidden="true" class="h-px w-6 bg-brand" />
          {props.eyebrow}
        </p>
      </Reveal>
      <SplitTitle
        text={props.title}
        mark={props.mark}
        class="mt-3 font-display text-4xl font-bold tracking-tight text-balance md:text-5xl"
      />
      <Show when={props.children}>
        <Reveal delay={0.25}>
          <p class="mt-5 text-lg text-muted">{props.children}</p>
        </Reveal>
      </Show>
    </div>
  );
}
