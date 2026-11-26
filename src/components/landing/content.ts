// Single source for all landing-page copy and sample data.
// Honesty rule (STACK 2026): every illustration/sample number shown from here must be labelled
// on the page, and PROGRESS may only claim what is actually done (see docs/status.md).
import {
  Map as MapIcon,
  ShieldCheck,
  Sparkles,
  Timer,
  Upload,
  type LucideIcon,
} from "lucide-react";

export type Stat = {
  value: string;
  label: string;
  source: string;
  href: string;
};

export const STATS: readonly Stat[] = [
  {
    value: "28%",
    label: "average failure rate in intro programming (CS1) courses worldwide",
    source: "Bennedsen & Caspersen, ACM Inroads 10(2), 2019",
    href: "https://dl.acm.org/doi/10.1145/3324888",
  },
  {
    value: "61%",
    label: "of 326 CS1 students never went to a single office-hours session",
    source:
      "Zahn, Battestilli & Heckman, ASEE 2022 (NC State, online semesters 2020–21)",
    href: "https://peer.asee.org/41526",
  },
];

export type Step = { title: string; body: string; icon: LucideIcon };

export const STEPS: readonly Step[] = [
  {
    icon: Upload,
    title: "Lecturer uploads class material",
    body: "Slides, notes or a handout for this week's topic.",
  },
  {
    icon: Sparkles,
    title: "AI drafts the questions",
    body: "Multiple-choice questions where every wrong option maps to one known misconception.",
  },
  {
    icon: ShieldCheck,
    title: "Lecturer approves each one",
    body: "Nothing reaches students without a human check. AI drafts; it never grades.",
  },
  {
    icon: Timer,
    title: "10-minute pre-test, with confidence",
    body: "Students answer and say how sure they are, so a lucky guess never looks like mastery.",
  },
  {
    icon: MapIcon,
    title: "Topic map + private feedback",
    body: "The lecturer sees an anonymous map of weak topics in the same session. Each student privately sees the misconception behind their own mistake. A post-test later measures gain per topic.",
  },
];

export type OptionId = "a" | "b" | "c" | "d";

export type QuestionOption = {
  id: OptionId;
  label: string;
  correct: boolean;
  feedback: string;
};

export const QUESTION = {
  language: "Python",
  code: `def hitung(n):
    return n + hitung(n - 1)
print(hitung(3))`,
  prompt: "What does this print?",
  options: [
    {
      id: "a",
      label: "6",
      correct: false,
      feedback:
        "You expected the recursion to stop at 0 by itself. There is no base case, so hitung(0) calls hitung(-1), then hitung(-2)… until Python gives up. Fix: add `if n == 0: return 0`.",
    },
    {
      id: "b",
      label: "3",
      correct: false,
      feedback:
        "You read it as returning n once. `return n + hitung(n - 1)` always calls itself again before it can return anything.",
    },
    {
      id: "c",
      label: "RecursionError",
      correct: true,
      feedback:
        "Right: with no base case the calls never end, so Python stops at its recursion limit and raises RecursionError.",
    },
    {
      id: "d",
      label: "0",
      correct: false,
      feedback:
        "You assumed a function with no stop condition ends with 0. Python has no default stop; the calls continue until the recursion limit.",
    },
  ] satisfies QuestionOption[],
};

export type CellId = "mastery" | "lucky" | "miscon" | "notyet";

export const CELLS: Record<CellId, { title: string; body: string; tone: CellId }> = {
  mastery: { title: "Mastery", body: "Correct and sure. Move on.", tone: "mastery" },
  lucky: {
    title: "Lucky guess",
    body: "Correct but unsure. Worth checking again.",
    tone: "lucky",
  },
  miscon: {
    title: "Misconception",
    body: "Wrong and sure. This is the one to fix first.",
    tone: "miscon",
  },
  notyet: {
    title: "Not known yet",
    body: "Wrong and unsure. Just needs teaching.",
    tone: "notyet",
  },
};

export type TopicRow = { topic: string; correct: number; misconception?: string };

/** Sample data, weakest first. Never present as real class results. */
export const TOPICS: readonly TopicRow[] = [
  { topic: "Recursion", correct: 38, misconception: "no base case" },
  { topic: "Loops", correct: 55, misconception: "off-by-one" },
  { topic: "Functions", correct: 64, misconception: "print vs return" },
  { topic: "Arrays", correct: 72 },
  { topic: "Conditions", correct: 81 },
  { topic: "Variables", correct: 88 },
];

export const COMPARE = {
  quiz: ["Total score", "Accuracy per question"],
  bingung: [
    "Results grouped by topic",
    "Each wrong answer linked to a misconception",
    "How confident each student was",
    "A private explanation for every student",
  ],
} as const;

export const PROGRESS = {
  done: {
    label: "Done",
    items: [
      "Research & misconception list",
      "Student survey",
      "This website, with automatic deploys",
    ],
  },
  next: {
    label: "Building now",
    items: [
      "AI question drafting + lecturer approval",
      "Pre-test with confidence rating",
      "Lecturer topic map",
      "Post-test & gain per topic",
    ],
  },
  later: {
    label: "After the semifinal",
    items: ["Concept-map rebuilding practice", "Peer suggestions"],
  },
  updated: "26 Nov 2026",
} as const;

export type Member = { name: string; role?: string };

export const TEAM: { name: string; campus: string; members: readonly Member[] } = {
  name: "Paguyuban Lara Ati",
  campus: "Politeknik Negeri Malang",
  members: [
    { name: "Moch. Naufal Ardian Ramadhan", role: "Team lead" },
    { name: "Aqsa Herry Prastyo" },
    { name: "Fikri Muhammad Abdillah" },
    { name: "Haikal Maghsin" },
  ],
};
