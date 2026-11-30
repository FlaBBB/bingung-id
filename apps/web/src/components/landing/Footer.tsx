import { LINK_INLINE } from "./SectionIntro";
import Wordmark from "./Wordmark";

export default function Footer() {
  return (
    <footer class="border-t border-line">
      <div class="mx-auto w-full max-w-6xl px-5 py-10 md:px-8">
        <div class="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div>
            <Wordmark />
            <p class="mt-3 text-muted">Confused shouldn't mean silent.</p>
            <p class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <a href="/sign-in" class={LINK_INLINE}>
                Sign in
              </a>
              <a href="/sign-up" class={LINK_INLINE}>
                Create an account
              </a>
              <a href="/app" class={LINK_INLINE}>
                Open the demo
              </a>
            </p>
          </div>
          <div class="text-sm text-muted md:text-right">
            <p>Built for STACK 2026, Case 1: Smarter Campus and Learning</p>
            <p class="mt-1">© 2026 Paguyuban Lara Ati</p>
          </div>
        </div>
        <p class="mt-8 border-t border-line pt-6 text-xs text-muted">
          Illustrations on this page use sample data.
        </p>
      </div>
    </footer>
  );
}
