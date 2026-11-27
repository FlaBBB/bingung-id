# Agent notes

Stack: Bun workspaces monorepo. `apps/api` is Elysia on Bun; `apps/web` is a SolidJS 1.9 SPA on Vite with Tailwind v4, serving the landing page at `/` and the prototype at `/app` (`apps/web/src/app`, `@/…` imports). Prototype API routes live in `apps/api/src/routes/prototype.ts`. Read `docs/agent-prd.md` before touching extraction or prompts. See README "Tech stack" and "Getting started".

- Package manager and runtime: Bun (`packageManager` in the root `package.json`). Use `bun install` / `bun run <script>`; never add npm/pnpm/yarn lockfiles.
- Checks CI runs: `bun run lint && bun run typecheck && bun run build`.
- Frontend is Solid, not React: no props destructuring, `class` not `className`, `<For>`/`<Show>` for lists/conditions, kebab-case style keys. Icons: per-icon imports `lucide-solid/icons/<name>`.
- Animations use the vanilla `motion` API through the primitives in `apps/web/src/components/landing/motion/` (Reveal, SplitTitle, Enter, flip, …). Anything that loops or changes markup must respect reduced motion.
- Tailwind v4 dev quirk: classes in .tsx files created after `vite` started may be missing until the dev server restarts.
- Honesty rules (STACK 2026): every illustration or sample number on screen carries a `SampleTag`; `docs/status.md` is the source of truth for what is built.
