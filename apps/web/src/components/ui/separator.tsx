import { type JSX, splitProps } from "solid-js";
import { cn } from "~/lib/cn";

/**
 * Vendored shadcn-solid separator (MIT). Decorative by default, so screen readers skip
 * it; pass `decorative={false}` when the line is the only thing separating two groups.
 */
export function Separator(props: {
  class?: string;
  orientation?: "horizontal" | "vertical";
  decorative?: boolean;
}) {
  const [local, rest] = splitProps(props, ["class", "orientation", "decorative"]);
  return (
    <div
      data-slot="separator"
      role={local.decorative === false ? "separator" : "presentation"}
      aria-orientation={local.orientation === "vertical" ? "vertical" : undefined}
      class={cn(
        "shrink-0 bg-line",
        local.orientation === "vertical" ? "h-full w-px" : "h-px w-full",
        local.class,
      )}
      {...rest}
    />
  );
}

/** Vendored shadcn-solid skeleton (MIT). Static on purpose: a pulsing placeholder under
 * `prefers-reduced-motion` is noise, and the auth guard shows it for one request. */
export function Skeleton(props: JSX.HTMLAttributes<HTMLDivElement> & { class?: string }) {
  const [local, rest] = splitProps(props, ["class"]);
  return <div data-slot="skeleton" aria-hidden="true" class={cn("rounded-md bg-line/60", local.class)} {...rest} />;
}
