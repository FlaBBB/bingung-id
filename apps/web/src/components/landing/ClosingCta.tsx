import ArrowRight from "lucide-solid/icons/arrow-right";
import ClarityMoment from "./illustrations/ClarityMoment";
import Magnetic from "./motion/Magnetic";
import Reveal from "./motion/Reveal";
import SplitTitle from "./motion/SplitTitle";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, LINK_INLINE, SECTION_CLASS } from "./SectionIntro";

export default function ClosingCta() {
  return (
    <section id="cta" class={SECTION_CLASS}>
      <div class="relative overflow-hidden rounded-[2.5rem] border border-brand/20 bg-brand-soft px-6 py-12 md:px-14 md:py-16">
        <div aria-hidden="true" class="hero-grid absolute inset-0" />
        <div class="relative grid items-center gap-10 md:grid-cols-[1.1fr_1fr]">
          <div>
            <SplitTitle
              text="Confused shouldn't mean silent."
              mark="silent."
              class="font-display text-4xl font-extrabold tracking-tight text-balance md:text-6xl"
            />
            <Reveal delay={0.3}>
              <p class="mt-5 max-w-lg text-lg text-muted">
                One wrong answer, one honest &ldquo;I'm sure&rdquo;, and you already know which
                belief to fix. An account keeps your sessions, streak and results between visits.{" "}
                <a href="/sign-in" class={LINK_INLINE}>
                  Already have one? Sign in
                </a>
                .
              </p>
            </Reveal>
            <Reveal delay={0.4} class="mt-8 grid gap-3 sm:flex sm:flex-wrap">
              <Magnetic class="flex sm:inline-flex">
                <a href="/sign-up" class={`${BUTTON_PRIMARY} group w-full sm:w-auto`}>
                  Create an account
                  <ArrowRight
                    size={18}
                    aria-hidden="true"
                    class="transition-transform group-hover:translate-x-1"
                  />
                </a>
              </Magnetic>
              <Magnetic class="flex sm:inline-flex">
                <a href="#demo" class={`${BUTTON_SECONDARY} w-full sm:w-auto`}>
                  Try a sample question
                </a>
              </Magnetic>
            </Reveal>
          </div>
          <Reveal delay={0.2}>
            <ClarityMoment class="mx-auto w-full max-w-md" />
          </Reveal>
        </div>
      </div>
    </section>
  );
}
