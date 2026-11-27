import Info from "lucide-solid/icons/info";
import type { ParentProps } from "solid-js";

/** Required label on every illustration or sample number (STACK 2026 honesty rule). */
export default function SampleTag(props: ParentProps) {
  return (
    <span class="inline-flex items-center gap-1 rounded-full bg-line/60 px-2.5 py-1 text-xs font-medium text-muted">
      <Info size={12} aria-hidden="true" />
      {props.children}
    </span>
  );
}
