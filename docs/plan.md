# bingung.id — Build Plan

Condensed from the team's design draft so the repo is self-contained.
Source of truth for decisions: this file + `status.md`. If they disagree with a slide, the repo wins.

---

## 1. Core idea

> Turn an explanation (lecture recording or uploaded material) into a concept map, then use that map as a **measuring instrument** — students reassemble it, the system compares, and the result shows where understanding leaks and why.

Difference from plain Kit-Build: the same map serves twice — as study material and as a diagnostic instrument. Original Kit-Build uses a hand-built lecturer map; here the map is born from the explanation itself, and its trust level rises once a lecturer approves it.

## 2. Three diagnostic signals

Every answer lands in one of four cells:

| | Confident | Not confident |
|---|---|---|
| **Correct** | Mastery | Lucky guess — worth checking |
| **Wrong** | **MISCONCEPTION** — top priority | Doesn't know yet — just repeat |

Every map proposition lands in one of four:

| | In student map | Not in student map |
|---|---|---|
| **In goal map** | Correct proposition | **Missing** — concept never formed |
| **Not in goal map** | **Excessive** — wrong relation | — |

`excessive` deliberately **does not reduce** the score in original Kit-Build (to encourage exploration). bingung.id treats it as the **most valuable misconception signal** — this philosophical difference must be stated explicitly in the proposal.

## 3. Primary flow (L1)

```
M1  open app → upload material OR record lecturer explanation
M2  AI: transcript (if audio) + concept & relation extraction
    → draft map + draft pre/post questions + misconception tags
M3  student reviews draft — fix clearly-wrong LABELS only, structure locked
    banner: "AI reference map, not verified by a lecturer"
M4  system generates KIT from the reference map
M5  PRE-TEST (10 min) — 10–15 MC items, each wrong option tagged to a misconception,
    confidence rating per answer
M6  student studies the material
M7  STRUCTURE CHECK — rebuild map from kit (drag-drop nodes + links)
    system compares → correct / missing / excessive; confidence per part
M8  TARGETED FEEDBACK — pre-test: wrong option → specific misconception explanation
    map: missing/excessive → correct relation explanation
    split: wrong+confident = misconception; wrong+unsure = not yet known
M9  REASSEMBLE (iteration 2+, max 3×) — stop at score ≥ 0.8 or 3 iterations
M10 POST-TEST (parallel items, same misconceptions, different numbers/context)
M11 PERSONAL RESULT — pre/post score, map-score delta iter 1→2,
    resolved vs persisting misconceptions, label "AI reference, not lecturer-verified"
```

## 4. L2 additions

```
K1 lecturer creates class → join code
K2 student joins with code
K3 lecturer uploads material/recording → AI draft
K4 lecturer REVIEWS & APPROVES map + questions → becomes GOAL MAP
K5 lecturer opens session → students run M5–M10 inside the class
K6 CLASS TOPIC MAP (anonymous) — per topic: % correct, dominant misconception,
   confident-but-wrong share, share of missing propositions
K7 recommendation: which topic to repeat, with which misconception
```

What changes when L2 is active: reference map = approved goal map (scores may be called correct/incorrect, the unverified label disappears, normalized gain becomes legitimate). Flow M5–M10 is **identical** — that is the core design decision.

## 5. Metrics

| Metric | Definition | Whose | Layer |
|---|---|---|---|
| Pre/post test score | % correct | student | L1 + L2 |
| Map score | matching propositions / total reference propositions | student | L1 + L2 |
| Map-score delta iter 1 → 2 | in-session improvement | student | **L1 (primary)** |
| Misconception resolution rate | % misconceptions closed from pre to post | student | L1 + L2 |
| Confident-but-wrong share | % wrong answers given with confidence | student | L1 + L2 |
| Normalized gain per topic | (post − pre) / (max − pre) | lecturer | **L2 only** |
| Time to identify weak topics | minutes until the lecturer knows which topic leaked | lecturer | L2 only |

Normalized gain is L2-only because it is only valid when the pre-test genuinely precedes exposure. In L1 the student usually already heard the lecture, so L1 measures *current state*, not *gain*.

## 6. Constraints accepted in L1 (no lecturer)

- Never call map score "correct/incorrect" — call it *similarity to the AI reference map*.
- Every score carries the label: *"reference map not verified by a lecturer"*.
- Students cannot change reference-map structure (labels only) — otherwise diagnosis becomes fake.
- Normalized gain is not computed.
- Add a "report a wrong map" affordance (answer to open question 2 below).

## 7. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Bad classroom audio (20–30 students, one mic) | garbled transcript → wrong map | manual paste fallback; start from written material |
| Unstable AI output (differs per run) | map unusable as reference | freeze the map after generation, never auto-regenerate |
| Wrong misconception tags | wrong diagnosis | L1 label; L2 lecturer review |
| AI reference map wrong but used for scoring (L1) | student "wrong" while actually right | explicit UI label; "similarity" wording; report button |
| Student edits reference map to match their belief | fake diagnosis | structure locked, labels only |
| Student guesses → wrong tags | dirty data | confidence rating filters wrong+unsure out of misconceptions |
| L2 not finished in time | half the value proposition missing | L2 built in parallel by a separate track, CRUD + aggregation only |
| Lecturer won't review | L2 unused | one-screen review, bulk approve |
| Class time too short | unrealistic | measure in pilot; move map step to homework |
| Invalid gain claim | judges attack validity | pre-test before exposure; no gain at all in L1 |

## 8. Open questions — decide in `status.md` decision log

1. Map from recording, or from written material? (recording matches the vision but is fragile — which first?)
2. If a lecturer approves a wrong AI map, the whole scoring is wrong. Cross-check mechanism, or is the "lecturer-verified" label enough?
3. Structure check in class or as homework?
4. Confidence: pre-test only, or also while assembling the map?
5. Iteration stop threshold — 0.8? 3 iterations? Student decides?
6. Student submits an empty map — count everything as missing, or as "not attempted"?
7. Does this still fit Case 1? Yes, but the abstract needs one explicit sentence linking it to *Learning and academic experiences*.
8. Is L2 chased for semifinal (30 Nov) or Final Day?
9. If L1 works and L2 doesn't, what is demoed to the judges? The demo plan must be honest about L2 status.

## 9. Out of scope

Full video analysis, automatic "the lecturer is now explaining concept X" detection, campus SSO, native mobile app, student-to-student peer review of maps.
