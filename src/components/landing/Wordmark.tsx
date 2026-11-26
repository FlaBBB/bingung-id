export default function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        aria-hidden
        className="grid size-7 place-items-center rounded-lg bg-brand font-display font-bold text-white"
      >
        ?
      </span>
      <span className="font-display text-xl font-bold text-ink">
        bingung<span className="text-brand">.id</span>
      </span>
    </span>
  );
}
