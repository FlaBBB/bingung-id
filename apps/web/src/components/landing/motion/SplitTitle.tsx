import { animate, inView, stagger } from "motion";
import { createMemo, For, onCleanup, onMount, Show } from "solid-js";
import { EASE_OUT } from "./Reveal";
import { prefersReducedMotion } from "./reducedMotion";

const STAGGER = 0.06;

type Segment = { words: string[]; marked: boolean };

/** Splits `text` into runs, flagging the words inside `mark`. */
function segments(text: string, mark?: string): Segment[] {
  const start = mark ? text.indexOf(mark) : -1;
  const end = start >= 0 && mark ? start + mark.length : -1;
  const out: Segment[] = [];
  let pos = 0;
  for (const word of text.split(" ")) {
    const marked = start >= 0 && pos >= start && pos + word.length <= end;
    const last = out[out.length - 1];
    if (last && last.marked === marked) last.words.push(word);
    else out.push({ words: [word], marked });
    pos += word.length + 1;
  }
  return out;
}

/**
 * h2 whose words slide up out of a mask when scrolled into view; the `mark` run then gets
 * a lime highlighter drawn behind it. Screen readers get the plain title via aria-label.
 */
export default function SplitTitle(props: { text: string; mark?: string; class?: string }) {
  let h2!: HTMLHeadingElement;
  const reduced = prefersReducedMotion();
  const wordStyle = reduced ? undefined : { transform: "translateY(110%)" };
  const markStyle = reduced ? undefined : { transform: "scaleX(0)" };
  const segs = createMemo(() => segments(props.text, props.mark));

  onMount(() => {
    if (reduced) return;
    const stop = inView(
      h2,
      () => {
        const words = h2.querySelectorAll<HTMLElement>("[data-word]");
        animate(words, { y: ["110%", "0%"] }, { duration: 0.8, ease: EASE_OUT, delay: stagger(STAGGER) });
        const mark = h2.querySelector<HTMLElement>("[data-mark]");
        if (mark) {
          animate(
            mark,
            { scaleX: [0, 1] },
            { duration: 0.6, ease: [0.65, 0, 0.35, 1], delay: words.length * STAGGER + 0.35 },
          );
        }
        stop(); // once
      },
      { amount: 0.5 },
    );
    onCleanup(stop);
  });

  const words = (seg: Segment) => (
    <For each={seg.words}>
      {(w, k) => (
        <>
          <span class="-mb-[0.1em] inline-block overflow-hidden pb-[0.1em] align-bottom">
            <span data-word class="inline-block" style={wordStyle}>
              {w}
            </span>
          </span>
          {k() < seg.words.length - 1 ? " " : null}
        </>
      )}
    </For>
  );

  return (
    <h2 ref={h2} class={props.class} aria-label={props.text}>
      <span aria-hidden="true">
        <For each={segs()}>
          {(seg, s) => (
            <>
              <Show when={seg.marked} fallback={words(seg)}>
                <span class="relative isolate inline-block">
                  {words(seg)}
                  <span
                    data-mark
                    class="absolute inset-x-[-0.08em] bottom-[0.08em] -z-10 h-[0.42em] origin-left -rotate-1 rounded-sm bg-lime"
                    style={markStyle}
                  />
                </span>
              </Show>
              {s() < segs().length - 1 ? " " : null}
            </>
          )}
        </For>
      </span>
    </h2>
  );
}
