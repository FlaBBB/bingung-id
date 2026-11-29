import { type JSX, splitProps } from "solid-js";
import { cn } from "~/lib/cn";

/** Vendored shadcn-solid input (MIT). Height matches Button's default so forms line up. */
export type InputProps = Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "class"> & {
  class?: string;
  /** Set by the form on a failed submit; the caller also sets `aria-invalid`. */
  invalid?: boolean;
};

export function Input(props: InputProps) {
  const [local, rest] = splitProps(props, ["class", "invalid"]);
  return (
    <input
      data-slot="input"
      aria-invalid={local.invalid ? "true" : undefined}
      class={cn(
        "h-10 w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none transition-colors",
        "placeholder:text-muted/70 focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-brand/30",
        "disabled:cursor-not-allowed disabled:opacity-50",
        local.invalid && "border-miscon focus-visible:border-miscon focus-visible:outline-miscon/30",
        local.class,
      )}
      {...rest}
    />
  );
}
