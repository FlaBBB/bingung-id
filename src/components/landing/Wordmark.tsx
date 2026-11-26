import LogoMark from "./LogoMark";

/** Logo lockup: bubble mark + "bingung.id". Put inside an element with `group` to animate the dot. */
export default function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark className="size-8" animated />
      <span className="font-display text-xl font-bold leading-none text-ink">
        bingung<span className="text-brand">.id</span>
      </span>
    </span>
  );
}
