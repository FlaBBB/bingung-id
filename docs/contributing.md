# Contribution tracks

Two independent tracks, one shared core flow. Build them in parallel; they only meet at `src/lib/scoring/` and the DB schema.

## Track A — L1 Core flow (student-facing)

Owner: _TBD_
Scope: `docs/scope-l1.md`. Steps M1–M11, no lecturer, no class.
Touches: `src/app/(app)/sesi`, `(app)/hasil`, `(app)/peta`, `components/peta`, `components/kuis`, `lib/kit`, `lib/ai`.

## Track B — L2 Class (lecturer-facing)

Owner: _TBD_
Scope: class creation, join code, material upload, review & approve, session opening, anonymous topic map.
Touches: `src/app/(app)/kelas`, `api/kelas`, `api/draft/approve`.

L2 must **not** modify the flow M5–M10. If it needs to, the change belongs in the shared core, agreed by both tracks.

## Shared (agreed before merge)

- `prisma/schema.prisma` — data model changes need both owners' sign-off.
- `src/lib/scoring/` — the four-cell classification, map score, iter delta. Written once, tested in `tests/unit/scoring`.
- `src/lib/ai/` — prompt versions are recorded in `ReferenceMap.promptVersion`. Never edit a prompt in place; add a version.
- UI primitives in `components/ui`.

## Review track (non-coding contribution)

Owner: Fikri
Traceable outputs, per the competition's rule that any member may be questioned:
- Design & UX critique of every screen before it is called done.
- QA: a written test pass for each core flow, kept in `tests/`.
- Validation plan and pilot-class coordination.
- Proposal + video copy, checked against `status.md` so nothing is claimed that isn't built.

## Merge convention

- Branch: `feat/l1-<step>`, `feat/l2-<feature>`, `docs/<topic>`.
- `docs/status.md` row changes state in the same PR as the feature.
- No feature merges with a number in the UI that isn't backed by a query.
