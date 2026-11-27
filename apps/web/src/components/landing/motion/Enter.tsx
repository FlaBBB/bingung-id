import { animate, type DOMKeyframesDefinition } from "motion";
import { onMount, splitProps, type JSX } from "solid-js";
import { EASE_OUT } from "./Reveal";
import { prefersReducedMotion } from "./reducedMotion";

/**
 * A div that animates in when it mounts (the Solid stand-in for framer's
 * `<AnimatePresence>` enter). Re-key it with `<Show keyed>` to replay on content change.
 * Exits are instant. Default: fade + small rise.
 */
export default function Enter(
  props: JSX.HTMLAttributes<HTMLDivElement> & {
    from?: DOMKeyframesDefinition;
    to?: DOMKeyframesDefinition;
    duration?: number;
    delay?: number;
  },
) {
  const [own, rest] = splitProps(props, ["from", "to", "duration", "delay", "ref"]);
  let el!: HTMLDivElement;
  onMount(() => {
    if (prefersReducedMotion()) return;
    const from = own.from ?? { opacity: 0, y: 10 };
    const to = own.to ?? { opacity: 1, y: 0 };
    const keyframes: Record<string, unknown> = {};
    for (const key of Object.keys(to)) {
      keyframes[key] = [(from as Record<string, unknown>)[key], (to as Record<string, unknown>)[key]];
    }
    animate(el, keyframes as DOMKeyframesDefinition, {
      duration: own.duration ?? 0.35,
      delay: own.delay ?? 0,
      ease: EASE_OUT,
    });
  });
  return <div ref={el} {...rest} />;
}
