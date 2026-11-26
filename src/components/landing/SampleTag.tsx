import { Info } from "lucide-react";
import type { ReactNode } from "react";

/** Required label on every illustration or sample number (STACK 2026 honesty rule). */
export default function SampleTag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-line/60 px-2.5 py-1 text-xs font-medium text-muted">
      <Info size={12} aria-hidden />
      {children}
    </span>
  );
}
