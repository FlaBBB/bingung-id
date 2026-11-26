import type { ReactNode } from "react";

/**
 * Code-drawn phone used for product mockups. Children fill the screen.
 * Server-safe (no hooks); animate the contents, not the frame.
 */
export default function PhoneFrame({
  children,
  className = "",
  screenClassName = "bg-bg",
}: {
  children: ReactNode;
  className?: string;
  screenClassName?: string;
}) {
  return (
    <div
      className={`relative aspect-[9/19] w-full rounded-[2.6rem] bg-ink p-2.5 shadow-2xl shadow-ink/25 ring-1 ring-ink/10 ${className}`}
    >
      <div className={`relative h-full w-full overflow-hidden rounded-[2.1rem] ${screenClassName}`}>
        <div className="absolute left-1/2 top-2 z-20 h-5 w-20 -translate-x-1/2 rounded-full bg-ink" />
        <div className="flex h-8 items-end justify-between px-6 pb-0.5 text-[10px] font-semibold text-ink">
          <span>9:41</span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-3 rounded-[2px] border border-ink/70" />
          </span>
        </div>
        <div className="relative h-[calc(100%-2rem)]">{children}</div>
      </div>
    </div>
  );
}
