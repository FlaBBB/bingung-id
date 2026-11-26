import HeaderNav from "./HeaderNav";
import Magnetic from "./motion/Magnetic";
import ScrollProgress from "./motion/ScrollProgress";
import { BUTTON_PRIMARY, FOCUS_RING } from "./SectionIntro";
import Wordmark from "./Wordmark";

export default function Header() {
  return (
    <header className="sticky top-0 z-50 border-b border-line/70 bg-bg/80 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
        <a
          href="#top"
          aria-label="bingung.id, back to top"
          className={`group rounded-lg ${FOCUS_RING}`}
        >
          <Wordmark />
        </a>
        <HeaderNav />
        <Magnetic strength={0.25}>
          <a href="#demo" className={`${BUTTON_PRIMARY} px-4 py-2 text-sm`}>
            Try a question
          </a>
        </Magnetic>
      </div>
      <ScrollProgress />
    </header>
  );
}
