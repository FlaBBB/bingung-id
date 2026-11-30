import ArrowRight from "lucide-solid/icons/arrow-right";
import { For, type JSX } from "solid-js";
import HeroVisual from "./HeroVisual";
import Magnetic from "./motion/Magnetic";
import SampleTag from "./SampleTag";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, LINK_INLINE, SECTION_CLASS } from "./SectionIntro";

// Hero text animates with CSS (styles.css `.hero-*`), so it starts on first paint and the OS
// reduce-motion setting turns it off.
const WORDS = ["Confused", "shouldn't", "mean"];

function delay(ms: number): JSX.CSSProperties {
  return { "animation-delay": `${ms}ms` };
}

export default function Hero() {
  return (
    <section id="top" class="relative isolate overflow-hidden">
      <div aria-hidden="true" class="hero-grid absolute inset-0 -z-10" />
      <div
        class={`${SECTION_CLASS} grid items-center gap-12 pt-14 md:grid-cols-[1.1fr_1fr] md:pt-20`}
      >
        <div>
          <p
            class="hero-rise inline-flex rounded-full bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-ink sm:text-sm"
            style={delay(0)}
          >
            STACK 2026 · Case 1: Smarter Campus and Learning
          </p>
          <h1 class="mt-6 font-display text-5xl font-extrabold leading-[0.95] tracking-tight md:text-7xl">
            <For each={WORDS}>
              {(w, i) => (
                <>
                  <span class="inline-block overflow-hidden pb-[0.08em] align-bottom">
                    <span class="hero-word inline-block" style={delay(120 + i() * 90)}>
                      {w}
                    </span>
                  </span>{" "}
                </>
              )}
            </For>
            <span class="relative isolate inline-block whitespace-nowrap">
              <span class="inline-block overflow-hidden pb-[0.08em] align-bottom">
                <span class="hero-word inline-block" style={delay(120 + WORDS.length * 90)}>
                  silent.
                </span>
              </span>
              <span
                aria-hidden="true"
                class="hero-mark absolute inset-x-0 bottom-2 -z-10 h-4 -rotate-1 rounded-sm bg-lime md:h-6"
                style={delay(750)}
              />
            </span>
          </h1>
          <p class="hero-rise mt-6 max-w-xl text-lg text-muted" style={delay(550)}>
            bingung.id turns a 10-minute test into a map of{" "}
            <span class="hero-ink font-medium text-ink" style={delay(1100)}>
              where
            </span>{" "}
            programming understanding breaks down, and{" "}
            <span class="hero-ink font-medium text-ink" style={delay(1350)}>
              why
            </span>
            . Built for lecturers and first-year IT students.
          </p>
          <div class="hero-rise mt-8 grid gap-3 sm:flex sm:flex-wrap" style={delay(700)}>
            <Magnetic class="flex sm:inline-flex">
              <a href="#demo" class={`${BUTTON_PRIMARY} group w-full sm:w-auto`}>
                Try a sample question
                <ArrowRight
                  size={18}
                  aria-hidden="true"
                  class="transition-transform group-hover:translate-x-1"
                />
              </a>
            </Magnetic>
            <Magnetic class="flex sm:inline-flex">
              <a href="#how" class={`${BUTTON_SECONDARY} w-full sm:w-auto`}>
                How it works
              </a>
            </Magnetic>
          </div>
          <p class="hero-rise mt-4 text-sm text-muted" style={delay(780)}>
            Already have an account?{" "}
            <a href="/sign-in" class={LINK_INLINE}>
              Sign in
            </a>{" "}
            to see your sessions.
          </p>
        </div>

        <div class="flex flex-col items-center gap-4">
          <HeroVisual />
          <SampleTag>Design preview · sample data</SampleTag>
        </div>
      </div>
    </section>
  );
}
