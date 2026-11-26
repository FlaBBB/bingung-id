import { ArrowRight } from "lucide-react";
import ClarityMoment from "./illustrations/ClarityMoment";
import Magnetic from "./motion/Magnetic";
import Reveal from "./motion/Reveal";
import SplitTitle from "./motion/SplitTitle";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, SECTION_CLASS } from "./SectionIntro";

export default function ClosingCta() {
  return (
    <section id="cta" className={SECTION_CLASS}>
      <div className="relative overflow-hidden rounded-[2.5rem] border border-brand/20 bg-brand-soft px-6 py-12 md:px-14 md:py-16">
        <div aria-hidden className="hero-grid absolute inset-0" />
        <div className="relative grid items-center gap-10 md:grid-cols-[1.1fr_1fr]">
          <div>
            <SplitTitle
              text="Confused shouldn't mean silent."
              mark="silent."
              className="font-display text-4xl font-extrabold tracking-tight text-balance md:text-6xl"
            />
            <Reveal delay={0.3}>
              <p className="mt-5 max-w-lg text-lg text-muted">
                One wrong answer, one honest &ldquo;I&apos;m sure&rdquo;, and you already know
                which belief to fix. Try it yourself in under a minute.
              </p>
            </Reveal>
            <Reveal delay={0.4} className="mt-8 grid gap-3 sm:flex sm:flex-wrap">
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
                <a href="#video" className={`${BUTTON_SECONDARY} w-full sm:w-auto`}>
                  Watch the video
                </a>
              </Magnetic>
            </Reveal>
          </div>
          <Reveal delay={0.2}>
            <ClarityMoment className="mx-auto w-full max-w-md" />
          </Reveal>
        </div>
      </div>
    </section>
  );
}
