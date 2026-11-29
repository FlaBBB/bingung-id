import { type JSX, splitProps } from "solid-js";
import { cn } from "~/lib/cn";

/** Vendored shadcn-solid label (MIT). The caller pairs it with an `id` on the control. */
export function Label(props: JSX.LabelHTMLAttributes<HTMLLabelElement> & { class?: string }) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <label
      data-slot="label"
      class={cn("text-sm font-medium leading-none text-ink select-none", local.class)}
      {...rest}
    />
  );
}
