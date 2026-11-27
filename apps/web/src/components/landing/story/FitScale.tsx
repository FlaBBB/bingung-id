import { inView } from "motion";
import { createSignal, onCleanup, onMount, Show, type ParentProps } from "solid-js";

/**
 * Lays out `children` at a fixed design size and scales it to the available width (capped at
 * `max`), so a mockup looks identical on a 390px phone and a desktop column. The box reserves its
 * height with aspect-ratio, so nothing shifts; children mount once measured and in view, which is
 * also when their entrance animations play.
 */
export default function FitScale(
  props: ParentProps<{ width: number; height: number; max?: number; class?: string }>,
) {
  let el!: HTMLDivElement;
  const [scale, setScale] = createSignal(0);
  const [seen, setSeen] = createSignal(false);
  const max = () => props.max ?? 1;

  onMount(() => {
    const observer = new ResizeObserver((entries) => {
      const available = entries[0]?.contentRect.width ?? 0;
      setScale(Math.min(max(), available / props.width));
    });
    observer.observe(el);
    const stop = inView(
      el,
      () => {
        setSeen(true);
        stop(); // once
      },
      { amount: 0.25 },
    );
    onCleanup(() => {
      observer.disconnect();
      stop();
    });
  });

  return (
    <div
      ref={el}
      class={`relative w-full ${props.class ?? ""}`}
      style={{ "max-width": `${props.width * max()}px`, "aspect-ratio": `${props.width} / ${props.height}` }}
    >
      <Show when={scale() > 0 && seen()}>
        <div
          class="absolute left-0 top-0 origin-top-left"
          style={{ width: `${props.width}px`, height: `${props.height}px`, transform: `scale(${scale()})` }}
        >
          {props.children}
        </div>
      </Show>
    </div>
  );
}
