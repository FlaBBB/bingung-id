import ShieldCheck from "lucide-solid/icons/shield-check";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";
import StepStory from "./story/StepStory";

export default function HowItWorks() {
  return (
    <section id="how" class={SECTION_CLASS}>
      <SectionIntro
        eyebrow="How it works"
        title="From class material to a map of misconceptions."
        mark="misconceptions."
      />
      <StepStory />
      <p class="mt-12 flex items-start gap-2 text-muted md:mt-8">
        <ShieldCheck size={20} class="mt-0.5 shrink-0 text-mastery" aria-hidden="true" />
        AI only drafts questions. Scores always come from your answers, never from AI.
      </p>
    </section>
  );
}
