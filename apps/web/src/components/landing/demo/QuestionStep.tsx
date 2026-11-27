import Check from "lucide-solid/icons/check";
import X from "lucide-solid/icons/x";
import { animate } from "motion";
import { For, onMount, Show } from "solid-js";
import type { OptionId, Question } from "../content";
import { prefersReducedMotion } from "../motion/reducedMotion";
import { BUTTON_PRIMARY } from "../SectionIntro";
import { CHOICE_LABEL, tapScale, type Draft } from "./shared";

const CONFIDENCE = [
  { value: true, label: "I'm sure" },
  { value: false, label: "Just guessing" },
] as const;

/** Tick or cross that pops into the chosen option once it is checked. */
function Verdict(props: { correct: boolean }) {
  const reduced = prefersReducedMotion();
  let el!: HTMLSpanElement;
  onMount(() => {
    if (reduced) return;
    animate(
      el,
      { scale: [0, 1], rotate: [-45, 0] },
      { type: "spring", stiffness: 500, damping: 22 },
    );
  });
  return (
    <span
      ref={el}
      style={reduced ? undefined : { transform: "scale(0) rotate(-45deg)" }}
      class={`ml-auto grid size-6 shrink-0 place-items-center rounded-full text-white ${
        props.correct ? "bg-mastery" : "bg-miscon"
      }`}
    >
      <Show when={props.correct} fallback={<X size={14} stroke-width={3} aria-hidden="true" />}>
        <Check size={14} stroke-width={3} aria-hidden="true" />
      </Show>
      <span class="sr-only">{props.correct ? "correct" : "wrong"}</span>
    </span>
  );
}

/** One demo question: code, answer radios, confidence radios and the check button. */
export default function QuestionStep(props: {
  question: Question;
  index: number;
  draft: Draft;
  /** Receives the heading once it is in the document (the Demo moves focus to it). */
  headingRef: (el: HTMLHeadingElement) => void;
  onAnswer: (id: OptionId) => void;
  onSure: (sure: boolean) => void;
  onCheck: () => void;
}) {
  const ready = () => props.draft.choice !== null && props.draft.sure !== null;
  let heading!: HTMLHeadingElement;
  onMount(() => props.headingRef(heading));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready()) props.onCheck();
      }}
    >
      <div class="relative">
        <span class="absolute right-3 top-3 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white">
          {props.question.language}
        </span>
        <pre class="overflow-x-auto rounded-2xl bg-ink p-5 pr-20 font-mono text-sm text-white md:text-base">
          <code>{props.question.code}</code>
        </pre>
      </div>
      <h3
        ref={heading}
        data-step={props.index}
        tabIndex={-1}
        class="mt-5 text-lg font-semibold text-ink outline-none"
      >
        <span class="sr-only">
          Question {props.index + 1}, {props.question.topic}:{" "}
        </span>
        {props.question.prompt}
      </h3>

      <fieldset class="mt-3">
        <legend class="sr-only">Answer</legend>
        <div class="grid gap-3 sm:grid-cols-2">
          <For each={props.question.options}>
            {(o) => (
              <label ref={tapScale(0.98)} class={`${CHOICE_LABEL} min-w-0 font-mono`}>
                <input
                  type="radio"
                  name={`answer-${props.index}`}
                  value={o.id}
                  checked={props.draft.choice === o.id}
                  onChange={() => props.onAnswer(o.id)}
                  class="peer sr-only"
                />
                <span class="grid size-6 shrink-0 place-items-center rounded-full border border-line bg-surface font-sans text-xs font-semibold uppercase text-muted">
                  {o.id}
                </span>
                <span class="min-w-0 break-words">{o.label}</span>
                <Show when={props.draft.checked && props.draft.choice === o.id}>
                  <Verdict correct={o.correct} />
                </Show>
              </label>
            )}
          </For>
        </div>
      </fieldset>

      <fieldset class="mt-6">
        <legend class="font-semibold text-ink">How sure are you?</legend>
        <div class="mt-3 flex flex-wrap gap-3">
          <For each={CONFIDENCE}>
            {(c) => (
              <label
                ref={tapScale(0.96)}
                class={`${CHOICE_LABEL} rounded-full py-2 text-sm font-medium`}
              >
                <input
                  type="radio"
                  name={`confidence-${props.index}`}
                  value={String(c.value)}
                  checked={props.draft.sure === c.value}
                  onChange={() => props.onSure(c.value)}
                  class="peer sr-only"
                />
                {c.label}
              </label>
            )}
          </For>
        </div>
      </fieldset>

      <button
        type="submit"
        disabled={!ready()}
        class={`${BUTTON_PRIMARY} mt-7 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-ink`}
      >
        Check my answer
      </button>
    </form>
  );
}
