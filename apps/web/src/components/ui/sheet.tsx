import * as DialogPrimitive from "@kobalte/core/dialog";
import { type ComponentProps, splitProps } from "solid-js";
import { cn } from "~/lib/cn";

/**
 * Vendored shadcn-solid sheet (MIT): Kobalte's dialog with a side-anchored panel. Used
 * for the dashboard sidebar below `md`, where a fixed rail would eat the content width.
 * Focus trapping, scroll locking and `aria-modal` come from Kobalte.
 */
export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.CloseButton;

export function SheetContent(props: ComponentProps<typeof DialogPrimitive.Content>) {
  const [local, rest] = splitProps(props, ["class", "children"]);
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        data-slot="sheet-overlay"
        class="fixed inset-0 z-50 bg-ink/40"
      />
      <DialogPrimitive.Content
        data-slot="sheet-content"
        class={cn(
          "fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-line bg-surface shadow-xl",
          local.class,
        )}
        {...rest}
      >
        {local.children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function SheetTitle(props: ComponentProps<typeof DialogPrimitive.Title>) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <DialogPrimitive.Title
      data-slot="sheet-title"
      class={cn("font-display text-base font-semibold text-ink", local.class)}
      {...rest}
    />
  );
}

export function SheetDescription(props: ComponentProps<typeof DialogPrimitive.Description>) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <DialogPrimitive.Description
      data-slot="sheet-description"
      class={cn("text-sm text-muted", local.class)}
      {...rest}
    />
  );
}
