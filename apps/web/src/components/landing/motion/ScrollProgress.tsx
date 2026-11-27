import { animate, scroll } from "motion";
import { onCleanup, onMount } from "solid-js";

/** Thin brand bar under the header that fills as the page scrolls. */
export default function ScrollProgress() {
  let bar!: HTMLDivElement;
  onMount(() => {
    onCleanup(scroll(animate(bar, { scaleX: [0, 1] }, { ease: "linear" })));
  });
  return (
    <div
      ref={bar}
      aria-hidden="true"
      class="absolute inset-x-0 -bottom-px h-0.5 origin-left bg-gradient-to-r from-brand via-brand to-lime"
      style={{ transform: "scaleX(0)" }}
    />
  );
}
