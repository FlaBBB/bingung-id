import { animate } from "motion";
import { createEffect, createSignal, For, on, onCleanup, onMount } from "solid-js";
import { prefersReducedMotion } from "./motion/reducedMotion";
import { FOCUS_RING } from "./SectionIntro";

const NAV = [
  { id: "how", label: "How it works" },
  { id: "video", label: "Video" },
  { id: "demo", label: "Try it" },
  { id: "lecturers", label: "For lecturers" },
  { id: "progress", label: "Progress" },
];

const SPRING = { type: "spring", stiffness: 380, damping: 32 } as const;

/** Header links with a pill that slides to the section currently under the header. */
export default function HeaderNav() {
  let pill!: HTMLSpanElement;
  const items: Record<string, HTMLLIElement> = {};
  const [active, setActive] = createSignal<string | null>(null);

  onMount(() => {
    const update = () => {
      const line = window.innerHeight * 0.35;
      let current: string | null = null;
      for (const item of NAV) {
        const el = document.getElementById(item.id);
        if (el && el.getBoundingClientRect().top <= line) current = item.id;
      }
      // Past the end of Progress (closing CTA/Team/footer) nothing is highlighted.
      const last = document.getElementById("progress");
      if (current === "progress" && last && last.getBoundingClientRect().bottom < line) current = null;
      setActive(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    onCleanup(() => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    });
  });

  // One pill for all links: jump into place when it first appears, then glide between links.
  createEffect(
    on(active, (id, prev) => {
      if (!id) return;
      const link = items[id];
      const box = { x: link.offsetLeft, width: link.offsetWidth };
      if (!prev || prefersReducedMotion()) {
        pill.style.transform = `translateX(${box.x}px)`;
        pill.style.width = `${box.width}px`;
        return;
      }
      animate(pill, { x: box.x, width: box.width }, SPRING);
    }),
  );

  return (
    <nav aria-label="Sections" class="hidden md:block">
      <ul class="relative flex items-center gap-1">
        <span
          ref={pill}
          aria-hidden="true"
          class="absolute inset-y-0 left-0 rounded-full bg-brand-soft transition-opacity duration-200"
          classList={{ "opacity-0": !active() }}
        />
        <For each={NAV}>
          {(item) => (
            <li ref={(el) => (items[item.id] = el)} class="relative">
              <a
                href={`#${item.id}`}
                aria-current={active() === item.id ? "location" : undefined}
                class={`relative block rounded-full px-3.5 py-1.5 text-sm transition-colors ${FOCUS_RING}`}
                classList={{
                  "text-brand-ink": active() === item.id,
                  "text-muted hover:text-ink": active() !== item.id,
                }}
              >
                {item.label}
              </a>
            </li>
          )}
        </For>
      </ul>
    </nav>
  );
}
