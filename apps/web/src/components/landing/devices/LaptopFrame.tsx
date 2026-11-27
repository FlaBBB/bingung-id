import type { ParentProps } from "solid-js";

/**
 * Code-drawn laptop used for product mockups. Children fill the screen below a browser bar.
 * Animate the contents, not the frame.
 */
export default function LaptopFrame(props: ParentProps<{ url?: string; class?: string }>) {
  return (
    <div class={`w-full ${props.class ?? ""}`}>
      <div class="rounded-t-[1.4rem] bg-ink p-2 pb-0 shadow-2xl shadow-ink/20">
        <div class="overflow-hidden rounded-t-[0.9rem] bg-surface">
          <div class="flex items-center gap-3 border-b border-line bg-bg px-4 py-2.5">
            <span class="flex gap-1.5" aria-hidden="true">
              <span class="size-2.5 rounded-full bg-miscon/70" />
              <span class="size-2.5 rounded-full bg-lucky/70" />
              <span class="size-2.5 rounded-full bg-mastery/70" />
            </span>
            <span class="mx-auto w-full max-w-xs truncate rounded-full bg-surface px-3 py-1 text-center font-mono text-[11px] text-muted ring-1 ring-line">
              {props.url ?? "bingung.id/dosen"}
            </span>
          </div>
          <div class="relative">{props.children}</div>
        </div>
      </div>
      <div
        aria-hidden="true"
        class="relative mx-auto h-3.5 w-[108%] -translate-x-[3.7%] rounded-b-2xl bg-gradient-to-b from-[#d9d7d0] to-[#bdbab2]"
      >
        <div class="absolute left-1/2 top-0 h-1.5 w-24 -translate-x-1/2 rounded-b-lg bg-[#a9a69e]" />
      </div>
    </div>
  );
}
