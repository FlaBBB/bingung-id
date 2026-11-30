import HeaderNav from "./HeaderNav";
import Magnetic from "./motion/Magnetic";
import ScrollProgress from "./motion/ScrollProgress";
import { BUTTON_PRIMARY_SM, FOCUS_RING } from "./SectionIntro";
import Wordmark from "./Wordmark";

export default function Header() {
  return (
    <header class="sticky top-0 z-50 border-b border-line/70 bg-bg/80 backdrop-blur">
      <div class="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
        <a href="#top" aria-label="bingung.id, back to top" class={`group rounded-lg ${FOCUS_RING}`}>
          <Wordmark />
        </a>
        <HeaderNav />
        <div class="flex shrink-0 items-center gap-3">
          <a
            href="/sign-in"
            class={`rounded-lg whitespace-nowrap text-sm font-medium text-muted transition-colors hover:text-ink ${FOCUS_RING}`}
          >
            Sign in
          </a>
          <Magnetic strength={0.25}>
            <a href="#demo" class={BUTTON_PRIMARY_SM}>
              Try a question
            </a>
          </Magnetic>
        </div>
      </div>
      <ScrollProgress />
    </header>
  );
}
