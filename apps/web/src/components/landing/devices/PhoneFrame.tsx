import type { ParentProps } from "solid-js";

/**
 * Code-drawn phone used for product mockups. Children fill the screen.
 * Animate the contents, not the frame.
 */
export default function PhoneFrame(props: ParentProps<{ class?: string; screenClass?: string }>) {
  return (
    <div
      class={`relative aspect-[9/19] w-full rounded-[2.6rem] bg-ink p-2.5 shadow-2xl shadow-ink/25 ring-1 ring-ink/10 ${props.class ?? ""}`}
    >
      <div class={`relative h-full w-full overflow-hidden rounded-[2.1rem] ${props.screenClass ?? "bg-bg"}`}>
        <div class="absolute left-1/2 top-2 z-20 h-5 w-20 -translate-x-1/2 rounded-full bg-ink" />
        <div class="flex h-8 items-end justify-between px-6 pb-0.5 text-[10px] font-semibold text-ink">
          <span>9:41</span>
          <span class="flex items-center gap-1">
            <span class="h-2 w-3 rounded-[2px] border border-ink/70" />
          </span>
        </div>
        <div class="relative h-[calc(100%-2rem)]">{props.children}</div>
      </div>
    </div>
  );
}
