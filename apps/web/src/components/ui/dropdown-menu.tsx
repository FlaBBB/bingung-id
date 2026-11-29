import * as DropdownMenuPrimitive from "@kobalte/core/dropdown-menu";
import { type ComponentProps, splitProps } from "solid-js";
import { cn } from "~/lib/cn";

/**
 * Vendored shadcn-solid dropdown-menu (MIT), backed by Kobalte. Kobalte is used here
 * because roving focus, typeahead, escape-to-close and collision-aware positioning are
 * genuinely non-trivial; everything visual is re-skinned onto the landing tokens.
 */
export const DropdownMenu = DropdownMenuPrimitive.Root;
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;
export const DropdownMenuSeparator = (props: ComponentProps<"div">) => (
  <DropdownMenuPrimitive.Separator class={cn("-mx-1 my-1 h-px bg-line", props.class)} />
);

export function DropdownMenuContent(
  props: ComponentProps<typeof DropdownMenuPrimitive.Content>,
) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        data-slot="dropdown-menu-content"
        class={cn(
          "z-50 min-w-48 overflow-hidden rounded-xl border border-line bg-surface p-1 text-sm text-ink shadow-lg shadow-ink/5",
          local.class,
        )}
        {...rest}
      />
    </DropdownMenuPrimitive.Portal>
  );
}

export function DropdownMenuItem(props: ComponentProps<typeof DropdownMenuPrimitive.Item>) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <DropdownMenuPrimitive.Item
      data-slot="dropdown-menu-item"
      class={cn(
        "flex cursor-default select-none items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-none",
        "data-[highlighted]:bg-brand-soft data-[highlighted]:text-brand-ink data-[disabled]:opacity-50",
        "[&_svg]:size-4 [&_svg]:shrink-0",
        local.class,
      )}
      {...rest}
    />
  );
}

export function DropdownMenuLabel(props: ComponentProps<"div">) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <div
      data-slot="dropdown-menu-label"
      class={cn("px-2 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted", local.class)}
      {...rest}
    />
  );
}
