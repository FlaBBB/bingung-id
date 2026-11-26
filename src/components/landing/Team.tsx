import { TEAM } from "./content";
import SectionIntro, { SECTION_CLASS } from "./SectionIntro";

const AVATAR_TONES = [
  "bg-brand-soft text-brand-ink",
  "bg-mastery-soft text-mastery",
  "bg-lucky-soft text-lucky",
  "bg-notyet-soft text-notyet",
];

function initials(name: string) {
  const parts = name.split(/\s+/);
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function Team() {
  return (
    <section id="team" className={SECTION_CLASS}>
      <SectionIntro eyebrow="The team" title={TEAM.name}>
        {TEAM.campus} · STACK 2026 by GDGoC ITB
      </SectionIntro>
      <ul className="mt-12 grid grid-cols-2 gap-4 md:grid-cols-4">
        {TEAM.members.map((m, i) => (
          <li key={m.name} className="rounded-3xl border border-line bg-surface p-5">
            <span
              aria-hidden
              className={`grid size-14 place-items-center rounded-full font-display text-lg font-bold ${AVATAR_TONES[i % AVATAR_TONES.length]}`}
            >
              {initials(m.name)}
            </span>
            <p className="mt-4 font-semibold text-ink">{m.name}</p>
            {m.role ? <p className="mt-1 text-sm text-muted">{m.role}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
