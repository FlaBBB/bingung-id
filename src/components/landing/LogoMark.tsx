// Brand mark: a speech bubble with a question mark ("confused shouldn't mean silent").
// Same geometry as src/app/icon.svg and public/brand/*.svg; keep them in sync.
export const LOGO_PATHS = {
  bubble:
    "M14 6h36a10 10 0 0 1 10 10v22a10 10 0 0 1-10 10H30l-13 10v-10h-3A10 10 0 0 1 4 38V16A10 10 0 0 1 14 6z",
  hook: "M25.5 21.5a6.5 6.5 0 1 1 9.6 5.7c-2.2 1.2-3.1 2.6-3.1 5",
  dot: { cx: 32, cy: 40, r: 3.4 },
} as const;

/** The bubble mark. `animated` makes the dot hop on parent `group` hover. */
export default function LogoMark({
  className = "size-8",
  animated = false,
}: {
  className?: string;
  animated?: boolean;
}) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden focusable="false">
      <path d={LOGO_PATHS.bubble} fill="#6c4dff" />
      <path
        d={LOGO_PATHS.hook}
        stroke="#fff"
        strokeWidth={5}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        {...LOGO_PATHS.dot}
        fill="#d4f53c"
        className={
          animated
            ? "origin-[32px_40px] transition-transform duration-300 ease-out group-hover:-translate-y-1.5 group-hover:scale-125 motion-reduce:transition-none"
            : undefined
        }
      />
    </svg>
  );
}
