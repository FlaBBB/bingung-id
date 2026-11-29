import { cva, type VariantProps } from "class-variance-authority";
import { type JSX, splitProps } from "solid-js";
import { cn } from "~/lib/cn";

/**
 * Vendored from shadcn-solid (MIT) and re-skinned onto the landing tokens: the shape is
 * the shadcn `cva` recipe, the colours are this repo's (`bg-ink`, `border-line`,
 * `bg-brand`). Solid does not destructure props, so the variants are read off `props`
 * and everything else is forwarded with `splitProps`.
 *
 * A plain `<button>` rather than Kobalte's: there is no behaviour to add here, and the
 * Kobalte polymorphic generics make every call site's props harder to read.
 */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium leading-none transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-ink text-white hover:bg-brand",
        brand: "bg-brand text-white hover:bg-brand-ink",
        outline: "border border-line bg-surface text-ink hover:border-ink hover:bg-bg",
        ghost: "text-muted hover:bg-brand-soft hover:text-brand-ink",
        link: "text-brand-ink underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-8 px-3 text-xs",
        lg: "h-12 px-6 text-base",
        icon: "size-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export type ButtonProps = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "class"> &
  VariantProps<typeof buttonVariants> & { class?: string };

export function Button(props: ButtonProps) {
  const [local, rest] = splitProps(props, ["class", "variant", "size", "type"]);
  return (
    <button
      data-slot="button"
      type={local.type ?? "button"}
      class={cn(buttonVariants({ variant: local.variant, size: local.size }), local.class)}
      {...rest}
    />
  );
}

export { buttonVariants };
