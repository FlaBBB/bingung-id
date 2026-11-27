import { createSignal, onCleanup, type Accessor } from "solid-js";

const QUERY = "(prefers-reduced-motion: reduce)";

/** Snapshot of the OS "reduce motion" setting, for one-off decisions (e.g. inside onMount). */
export function prefersReducedMotion(): boolean {
  return window.matchMedia(QUERY).matches;
}

/**
 * Reactive "reduce motion" setting. Components that change markup or start timers/loops based
 * on it must show their static end state when it is true.
 */
export function createReducedMotion(): Accessor<boolean> {
  const media = window.matchMedia(QUERY);
  const [reduced, setReduced] = createSignal(media.matches);
  const onChange = () => setReduced(media.matches);
  media.addEventListener("change", onChange);
  onCleanup(() => media.removeEventListener("change", onChange));
  return reduced;
}
