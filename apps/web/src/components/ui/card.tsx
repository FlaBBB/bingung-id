import { type JSX, splitProps } from "solid-js";
import { cn } from "~/lib/cn";

/** Vendored shadcn-solid card (MIT), re-skinned: `rounded-xl border border-line bg-surface`. */
export function Card(props: JSX.HTMLAttributes<HTMLDivElement> & { class?: string }) {
  const [local, rest] = splitProps(props, ["class"]);
  return <div data-slot="card" class={cn("rounded-xl border border-line bg-surface", local.class)} {...rest} />;
}

export function CardHeader(props: JSX.HTMLAttributes<HTMLDivElement> & { class?: string }) {
  const [local, rest] = splitProps(props, ["class"]);
  return <div data-slot="card-header" class={cn("flex flex-col gap-1 p-5 pb-3", local.class)} {...rest} />;
}

export function CardTitle(props: JSX.HTMLAttributes<HTMLHeadingElement> & { class?: string }) {
  const [local, rest] = splitProps(props, ["class"]);
  return (
    <h2
      data-slot="card-title"
      class={cn("font-display text-base font-semibold leading-none tracking-tight text-ink", local.class)}
      {...rest}
    />
  );
}

export function CardDescription(props: JSX.HTMLAttributes<HTMLParagraphElement> & { class?: string }) {
  const [local, rest] = splitProps(props, ["class"]);
  return <p data-slot="card-description" class={cn("text-sm text-muted", local.class)} {...rest} />;
}

export function CardContent(props: JSX.HTMLAttributes<HTMLDivElement> & { class?: string }) {
  const [local, rest] = splitProps(props, ["class"]);
  return <div data-slot="card-content" class={cn("p-5 pt-0", local.class)} {...rest} />;
}

export function CardFooter(props: JSX.HTMLAttributes<HTMLDivElement> & { class?: string }) {
  const [local, rest] = splitProps(props, ["class"]);
  return <div data-slot="card-footer" class={cn("flex items-center gap-2 p-5 pt-0", local.class)} {...rest} />;
}
