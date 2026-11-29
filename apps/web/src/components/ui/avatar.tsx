import { Show, splitProps } from "solid-js";
import { cn } from "~/lib/cn";

/** Vendored shadcn-solid avatar (MIT): initials only — no upload path exists, so no image. */
export function Avatar(props: { name: string; class?: string }) {
  const [local] = splitProps(props, ["name", "class"]);
  const initials = () =>
    local.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("");

  return (
    <span
      data-slot="avatar"
      class={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-ink",
        local.class,
      )}
    >
      <Show when={initials()} fallback="?">
        {initials()}
      </Show>
    </span>
  );
}
