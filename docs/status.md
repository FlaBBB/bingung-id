# Status — what actually exists

Last updated: 2026-11-26.

This file is the single source of truth for "is this built?". Update it in the same commit as the feature.
The submission video and deck must match this file. If it's ⚪ here, do not show it as working.

Legend: 🟢 built & tested · 🟡 partial / mock · 🔴 not started · ⚪ out of scope

## L1 — Core flow

| Step | Item | State | Owner | Note |
|---|---|---|---|---|
| M1 | Upload written material | 🔴 | — | |
| M1 | Record / upload audio → transcript | 🔴 | — | ASR fallback to pasted text |
| M2 | AI drafts concept map + questions + misconception tags | 🔴 | — | |
| M3 | Draft preview, label-only edit, unverified banner | 🔴 | — | |
| M4 | Kit generation from reference map | 🔴 | — | |
| M5 | Pre-test + confidence rating | 🔴 | — | |
| M6 | Study material step | 🔴 | — | |
| M7 | Structure check (assemble map), correct/missing/excessive | 🔴 | — | |
| M8 | Targeted feedback per misconception | 🔴 | — | |
| M9 | Re-assemble loop (max 3×, stop at ≥ 0.8) | 🔴 | — | |
| M10 | Post-test (parallel items) | 🔴 | — | |
| M11 | Personal result + "AI reference, not lecturer-verified" label | 🔴 | — | |
| P1 | Fallback question bank when LLM fails | 🔴 | — | |

## L2 — Class

| Item | State | Owner | Note |
|---|---|---|---|
| Lecturer account + class creation + join code | 🔴 | — | |
| Lecturer uploads class material | 🔴 | — | |
| Review & approve map + questions (goal map) | 🔴 | — | |
| Open session for the class | 🔴 | — | |
| Class topic map (anonymous aggregate) | 🔴 | — | |
| Normalized gain per topic | 🔴 | — | needs pilot data |

## Infrastructure

| Item | State | Note |
|---|---|---|
| Landing page (English, animated design-preview mockups, 3-question interactive demo, interactive topic map, logo, illustrations, video + interview-photo slots) | 🟢 | nothing in it is a working product feature; mockups use sample data; video/photos show "coming soon" until `MEDIA` in `content.ts` is filled |
| CI: lint, typecheck, build on push/PR | 🟢 | `.github/workflows/deploy.yml` |
| CD: Docker image → VPS, healthcheck + rollback | 🟢 | `deploy/`; see README "Deployment" |
| Public URL https://bingung-id.noopal.my.id | 🟢 | Caddy → 127.0.0.1:3110, Let's Encrypt cert |
| Database (Postgres) | 🔴 | lands with the Drizzle schema in `apps/api/src/lib/db/` |

## Known limitations

- No product feature is implemented yet. Only the landing page (Elysia + Solid) and its CI/CD exist.
- Reference map quality in L1 is not guaranteed. This risk is open and must be stated in the proposal.

## Decision log

| Date | Decision | Why |
|---|---|---|
| 2026-11-26 | Committed repo layout before any code | Team builds L1 and L2 on separate tracks; layout prevents merge collisions |
| 2026-11-26 | Next.js 16 + pnpm shell, deployed as a Docker image to the team VPS via GitHub Actions (same pattern as the jagadana deploy) | Every merge to `main` is live for review; forced-command SSH key limits what CI can run on the VPS |
| 2026-11-27 | Rewrote the app on Bun: Elysia backend (`apps/api`) + SolidJS 1.9 SPA (`apps/web`) in one workspace; one container serves `/api` and the built web; Drizzle chosen for the future DB | Team stack decision; one runtime for API and tooling, typed client via Eden Treaty |
