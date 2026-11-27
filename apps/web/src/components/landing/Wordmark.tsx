import LogoMark from "./LogoMark";

/** Logo lockup: bubble mark + "bingung.id". Put inside an element with `group` to animate the dot. */
export default function Wordmark() {
  return (
    <span class="inline-flex items-center gap-2">
      <LogoMark class="size-8" animated />
      <span class="font-display text-xl font-bold leading-none text-ink">
        bingung<span class="text-brand">.id</span>
      </span>
    </span>
  );
}
