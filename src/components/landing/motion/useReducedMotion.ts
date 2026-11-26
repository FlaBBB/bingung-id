"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/**
 * Hydration-safe replacement for motion's `useReducedMotion`: reports `false` while hydrating
 * (matching the server HTML), then the real OS setting. Use this whenever the answer changes
 * markup; motion's own hook reads matchMedia during the first client render and causes
 * hydration mismatches (React #418) for reduced-motion users.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
