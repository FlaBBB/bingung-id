import { MISCONCEPTION_TICKER } from "./content";

/**
 * Two counter-scrolling bands of common intro-programming misconceptions. Pure CSS
 * (globals.css `.marquee-track`): pauses on hover, stops under reduced motion.
 */
export default function Marquee() {
  const rows = [
    { items: MISCONCEPTION_TICKER, cls: "bg-ink text-white -rotate-[0.6deg]", reverse: false, dot: "text-lime" },
    {
      items: [...MISCONCEPTION_TICKER].reverse(),
      cls: "bg-lime text-ink rotate-[0.6deg] mt-4",
      reverse: true,
      dot: "text-brand",
    },
  ];
  return (
    <div className="relative overflow-hidden py-6" role="region" aria-label="Examples of misconceptions bingung.id looks for">
      <p className="sr-only">{MISCONCEPTION_TICKER.join(", ")}</p>
      {rows.map((row) => (
        <div key={row.cls} aria-hidden className={`marquee -mx-4 py-3 ${row.cls}`}>
          <div
            className={`marquee-track flex w-max ${row.reverse ? "marquee-reverse" : ""}`}
            style={{ ["--marquee-duration" as string]: "48s" }}
          >
            {[0, 1].map((copy) => (
              <ul key={copy} className="flex shrink-0 items-center">
                {row.items.map((item) => (
                  <li key={item} className="flex items-center whitespace-nowrap font-display text-lg font-bold md:text-xl">
                    <span className="px-6">{item}</span>
                    <span className={row.dot}>?</span>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
