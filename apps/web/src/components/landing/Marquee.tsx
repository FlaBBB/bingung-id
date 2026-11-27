import { For } from "solid-js";
import { MISCONCEPTION_TICKER } from "./content";

const ROWS = [
  { items: MISCONCEPTION_TICKER, cls: "bg-ink text-white -rotate-[0.6deg]", reverse: false, dot: "text-lime" },
  {
    items: [...MISCONCEPTION_TICKER].reverse(),
    cls: "bg-lime text-ink rotate-[0.6deg] mt-4",
    reverse: true,
    dot: "text-brand",
  },
];

/**
 * Two counter-scrolling bands of common intro-programming misconceptions. Pure CSS
 * (styles.css `.marquee-track`): pauses on hover, stops under reduced motion.
 */
export default function Marquee() {
  return (
    <div
      class="relative overflow-hidden py-6"
      role="region"
      aria-label="Examples of misconceptions bingung.id looks for"
    >
      <p class="sr-only">{MISCONCEPTION_TICKER.join(", ")}</p>
      <For each={ROWS}>
        {(row) => (
          <div aria-hidden="true" class={`marquee -mx-4 py-3 ${row.cls}`}>
            <div
              class="marquee-track flex w-max"
              classList={{ "marquee-reverse": row.reverse }}
              style={{ "--marquee-duration": "48s" }}
            >
              <For each={[0, 1]}>
                {() => (
                  <ul class="flex shrink-0 items-center">
                    <For each={row.items}>
                      {(item) => (
                        <li class="flex items-center whitespace-nowrap font-display text-lg font-bold md:text-xl">
                          <span class="px-6">{item}</span>
                          <span class={row.dot}>?</span>
                        </li>
                      )}
                    </For>
                  </ul>
                )}
              </For>
            </div>
          </div>
        )}
      </For>
    </div>
  );
}
