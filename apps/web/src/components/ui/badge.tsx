import { cva, type VariantProps } from "class-variance-authority";
import { type JSX, splitProps } from "solid-js";
import { cn } from "~/lib/cn";

/** Vendored shadcn-solid badge (MIT), using the four answer-cell colours as variants. */
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium leading-tight whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "border-line bg-bg text-muted",
        brand: "border-brand/20 bg-brand-soft text-brand-ink",
        mastery: "border-mastery/25 bg-mastery-soft text-mastery",
        lucky: "border-lucky/25 bg-lucky-soft text-lucky",
        miscon: "border-miscon/25 bg-miscon-soft text-miscon",
        notyet: "border-notyet/25 bg-notyet-soft text-notyet",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export type BadgeProps = JSX.HTMLAttributes<HTMLSpanElement> &
  VariantProps<typeof badgeVariants> & { class?: string };

export function Badge(props: BadgeProps) {
  const [local, rest] = splitProps(props, ["class", "variant"]);
  return <span data-slot="badge" class={cn(badgeVariants({ variant: local.variant }), local.class)} {...rest} />;
}
