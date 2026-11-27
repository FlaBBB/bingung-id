import ArrowRight from "lucide-solid/icons/arrow-right";
import RotateCcw from "lucide-solid/icons/rotate-ccw";
import { animate } from "motion";
import { onMount, Show } from "solid-js";
import Confetti from "../motion/Confetti";
import Enter from "../motion/Enter";
import { prefersReducedMotion } from "../motion/reducedMotion";
import { CELLS, type CellId, type QuestionOption } from "../content";
import { BUTTON_PRIMARY, FOCUS_RING } from "../SectionIntro";
import { TONE_CLASSES, withInlineCode } from "./shared";

/** Feedback for a checked answer. Rendered inside the Demo's persistent live region. */
export default function ResultPanel(props: {
  cell: CellId;
  option: QuestionOption;
  /** Changes on every check, so the confetti refires. */
  burst: number;
  isLast: boolean;
  onNext: () => void;
  onRetry: () => void;
}) {
  const reduced = prefersReducedMotion();
  let badge!: HTMLSpanElement;
  onMount(() => {
    if (reduced) return;
    animate(
      badge,
      { scale: [0.6, 1], opacity: [0, 1] },
      { type: "spring", stiffness: 500, damping: 20, delay: 0.1 },
    );
  });

  return (
    <Enter
      from={{ opacity: 0, y: 16, scale: 0.98 }}
      to={{ opacity: 1, y: 0, scale: 1 }}
      duration={0.4}
      class="relative rounded-3xl border border-line bg-bg p-5 md:p-7"
    >
      <Show keyed when={props.option.correct ? props.burst : undefined}>
        {(burst) => <Confetti seed={burst} />}
      </Show>
      <span
        ref={badge}
        // Hidden until the delayed spring starts, as framer's `initial` would.
        style={reduced ? undefined : { opacity: 0, transform: "scale(0.6)" }}
        class={`inline-flex rounded-full px-3 py-1 text-sm font-semibold ${TONE_CLASSES[props.cell].soft} ${TONE_CLASSES[props.cell].text}`}
      >
        {CELLS[props.cell].title}
      </span>
      <p class="mt-4 text-lg text-ink">{withInlineCode(props.option.feedback)}</p>
      <Show when={props.cell === "miscon"}>
        <p class="mt-3 border-l-4 border-miscon pl-3 text-muted">
          This is what bingung.id flags first: you were sure, so it isn't a guess. It's a belief
          to fix.
        </p>
      </Show>
      <div class="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="button" onClick={() => props.onNext()} class={`${BUTTON_PRIMARY} group`}>
          {props.isLast ? "See my summary" : "Next question"}
          <ArrowRight
            size={18}
            aria-hidden="true"
            class="transition-transform group-hover:translate-x-1"
          />
        </button>
        <button
          type="button"
          onClick={() => props.onRetry()}
          class={`inline-flex items-center gap-1.5 rounded font-medium text-brand underline underline-offset-4 hover:text-brand-ink ${FOCUS_RING}`}
        >
          <RotateCcw size={16} aria-hidden="true" />
          Try another answer
        </button>
      </div>
    </Enter>
  );
}
