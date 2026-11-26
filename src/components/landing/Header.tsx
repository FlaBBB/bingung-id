import { BUTTON_PRIMARY, FOCUS_RING } from "./SectionIntro";
import Wordmark from "./Wordmark";

const NAV = [
  { href: "#how", label: "How it works" },
  { href: "#demo", label: "Try it" },
  { href: "#lecturers", label: "For lecturers" },
  { href: "#progress", label: "Progress" },
];

export default function Header() {
  return (
    <header className="sticky top-0 z-50 border-b border-line/70 bg-bg/80 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
        <a href="#top" aria-label="bingung.id, back to top" className={`rounded-lg ${FOCUS_RING}`}>
          <Wordmark />
        </a>
        <nav aria-label="Sections" className="hidden md:block">
          <ul className="flex items-center gap-7">
            {NAV.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  className={`rounded text-sm text-muted transition-colors hover:text-ink ${FOCUS_RING}`}
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <a href="#demo" className={`${BUTTON_PRIMARY} px-4 py-2 text-sm`}>
          Try a question
        </a>
      </div>
    </header>
  );
}
