import Wordmark from "./Wordmark";

export default function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto w-full max-w-6xl px-5 py-10 md:px-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div>
            <Wordmark />
            <p className="mt-3 text-muted">Confused shouldn&apos;t mean silent.</p>
          </div>
          <div className="text-sm text-muted md:text-right">
            <p>Built for STACK 2026, Case 1: Smarter Campus and Learning</p>
            <p className="mt-1">© 2026 Paguyuban Lara Ati</p>
          </div>
        </div>
        <p className="mt-8 border-t border-line pt-6 text-xs text-muted">
          Illustrations on this page use sample data.
        </p>
      </div>
    </footer>
  );
}
