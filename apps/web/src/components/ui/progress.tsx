import { For, Show, splitProps } from "solid-js";
import { cn } from "~/lib/cn";

/**
 * Vendored shadcn-solid progress (MIT), reduced to what this app needs: a labelled bar
 * whose segments are counts. `segments` is a list of `{ value, class, label }`; the
 * widths are percentages of the sum, so the caller passes counts and never percentages.
 */
export type ProgressSegment = { value: number; class: string; label: string };

export function Progress(props: {
  segments: ProgressSegment[];
  class?: string;
  /** Accessible summary, e.g. "12 answers: 7 sure and right, 2 sure and wrong". */
  label: string;
}) {
  const [local, rest] = splitProps(props, ["segments", "class", "label"]);
  const total = () => local.segments.reduce((sum, segment) => sum + segment.value, 0);

  return (
    <div
      data-slot="progress"
      role="img"
      aria-label={local.label}
      class={cn("flex h-2.5 w-full overflow-hidden rounded-full bg-line/50", local.class)}
      {...rest}
    >
      <Show when={total() > 0} fallback={<span class="sr-only">No answers yet</span>}>
        <For each={local.segments.filter((segment) => segment.value > 0)}>
          {(segment) => (
            <span
              title={`${segment.label}: ${segment.value}`}
              class={segment.class}
              style={{ width: `${(segment.value / total()) * 100}%` }}
            />
          )}
        </For>
      </Show>
    </div>
  );
}
