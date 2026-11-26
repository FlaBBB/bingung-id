# L2 — Class scope (lecturer-facing)

Build **in parallel** with L1. L2 is CRUD + aggregation layered on the same flow; it must not change M5–M10.

## Flow

```
K1 lecturer creates class → join code
K2 student joins with code
K3 lecturer uploads material / recording → AI draft map + items
K4 lecturer reviews & approves map + items → GOAL MAP (official scoring reference)
K5 lecturer opens session → students run M5–M10 inside the class
K6 class topic map (anonymous): per topic — % correct, dominant misconception,
   confident-but-wrong share, share of missing propositions
K7 recommendation: which topic to repeat, and with which misconception
```

## What changes for a class session

| | L1 | L2 (in a class with an approved map) |
|---|---|---|
| Reference map | AI draft | lecturer-approved goal map |
| Score wording | "similarity to AI reference" | correct / incorrect allowed |
| Unverified label | shown | removed |
| Normalized gain | not computed | computed per topic |

## Rules

- Lecturer sees **aggregates**, never individual answers per name.
- Suppress aggregate cells with n < 5 — a class of 20 must not let a lecturer deanonymise a student by subtraction.
- Review is one screen with bulk approve — if review is tedious, lecturers won't do it and the whole trust upgrade disappears.
- Approving a wrong AI map makes the whole scoring wrong. The open mechanism (cross-check vs label only) is question 2 in `plan.md` §8 — **decide before building K4**.

## Definition of done for L2

A lecturer can create a class, approve a draft, open a session; students join by code and complete the flow; the lecturer then sees a topic map where the "dominant misconception" for at least one topic is traceable to stored answers.
