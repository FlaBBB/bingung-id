import { ArrowRight } from "lucide-react";
import { Fragment, type CSSProperties } from "react";
import HeroVisual from "./HeroVisual";
import Magnetic from "./motion/Magnetic";
import SampleTag from "./SampleTag";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, SECTION_CLASS } from "./SectionIntro";

// Hero text animates with CSS (globals.css `.hero-rise`), so the headline paints without
// waiting for JS and the OS reduce-motion setting turns it off.
const WORDS = ["Confused", "shouldn't", "mean"];

function delay(ms: number): CSSProperties {
  return { animationDelay: `${ms}ms` };
}

export default function Hero() {
  return (
    <section id="top" className="relative isolate overflow-hidden">
      <div aria-hidden className="hero-grid absolute inset-0 -z-10" />
      <div
        className={`${SECTION_CLASS} grid items-center gap-12 pt-14 md:grid-cols-[1.1fr_1fr] md:pt-20`}
      >
        <div>
          <p
            className="hero-rise inline-flex rounded-full bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-ink sm:text-sm"
            style={delay(0)}
          >
            STACK 2026 · Case 1: Smarter Campus and Learning
          </p>
          <h1 className="mt-6 font-display text-5xl font-extrabold leading-[0.95] tracking-tight md:text-7xl">
            {WORDS.map((w, i) => (
              <Fragment key={w}>
                <span className="inline-block overflow-hidden pb-[0.08em] align-bottom">
                  <span className="hero-word inline-block" style={delay(120 + i * 90)}>
                    {w}
                  </span>
                </span>{" "}
              </Fragment>
            ))}
            <span className="relative isolate inline-block whitespace-nowrap">
              <span className="inline-block overflow-hidden pb-[0.08em] align-bottom">
                <span className="hero-word inline-block" style={delay(120 + WORDS.length * 90)}>
                  silent.
                </span>
              </span>
              <span
                aria-hidden
                className="hero-mark absolute inset-x-0 bottom-2 -z-10 h-4 -rotate-1 rounded-sm bg-lime md:h-6"
                style={delay(750)}
              />
            </span>
          </h1>
          <p className="hero-rise mt-6 max-w-xl text-lg text-muted" style={delay(550)}>
            bingung.id turns a 10-minute test into a map of{" "}
            <span className="hero-ink font-medium text-ink" style={delay(1100)}>
              where
            </span>{" "}
            programming understanding breaks down, and{" "}
            <span className="hero-ink font-medium text-ink" style={delay(1350)}>
              why
            </span>
            . Built for lecturers and first-year IT students.
          </p>
          <div className="hero-rise mt-8 grid gap-3 sm:flex sm:flex-wrap" style={delay(700)}>
            <Magnetic className="flex sm:inline-flex">
              <a href="#demo" className={`${BUTTON_PRIMARY} group w-full sm:w-auto`}>
                Try a sample question
                <ArrowRight
                  size={18}
                  aria-hidden
                  className="transition-transform group-hover:translate-x-1"
                />
              </a>
            </Magnetic>
            <Magnetic className="flex sm:inline-flex">
              <a href="#how" className={`${BUTTON_SECONDARY} w-full sm:w-auto`}>
                How it works
              </a>
            </Magnetic>
          </div>
        </div>

        <div className="flex flex-col items-center gap-4">
          <HeroVisual />
          <SampleTag>Design preview · sample data</SampleTag>
        </div>
      </div>
    </section>
  );
}
