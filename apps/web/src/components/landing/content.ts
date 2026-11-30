// Single source for all landing-page copy and sample data.
// Honesty rule (STACK 2026): every illustration/sample number shown from here must be labelled
// on the page, and PROGRESS may only claim what is actually done (see docs/status.md).
import type { LucideIcon } from "lucide-solid";
import MapIcon from "lucide-solid/icons/map";
import ShieldCheck from "lucide-solid/icons/shield-check";
import Sparkles from "lucide-solid/icons/sparkles";
import Timer from "lucide-solid/icons/timer";
import Upload from "lucide-solid/icons/upload";

export type Stat = {
  /** Number animated by the count-up; rendered as `${value}${suffix}`. */
  value: number;
  suffix: string;
  label: string;
  source: string;
  href: string;
};

export const STATS: readonly Stat[] = [
  {
    value: 28,
    suffix: "%",
    label: "average failure rate in intro programming (CS1) courses worldwide",
    source: "Bennedsen & Caspersen, ACM Inroads 10(2), 2019",
    href: "https://dl.acm.org/doi/10.1145/3324888",
  },
  {
    value: 61,
    suffix: "%",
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
  /** Explanation shown after checking. Text inside backticks renders as inline code. */
  feedback: string;
  /** Short misconception name for wrong options (used in summaries). */
  misconception?: string;
};

export type Question = {
  topic: string;
  language: "Python";
  code: string;
  prompt: string;
  options: QuestionOption[];
};

/** Demo questions. Sample items written by the team, not output of the real app. */
export const QUESTIONS: readonly Question[] = [
  {
    topic: "Recursion",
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
        misconception: "no base case",
        feedback:
          "You expected the recursion to stop at 0 by itself. There is no base case, so hitung(0) calls hitung(-1), then hitung(-2)… until Python gives up. Fix: add `if n == 0: return 0`.",
      },
      {
        id: "b",
        label: "3",
        correct: false,
        misconception: "returns only once",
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
        misconception: "default stop at 0",
        feedback:
          "You assumed a function with no stop condition ends with 0. Python has no default stop; the calls continue until the recursion limit.",
      },
    ],
  },
  {
    topic: "Loops",
    language: "Python",
    code: `nums = [3, 5, 7]
for i in range(1, len(nums)):
    print(nums[i])`,
    prompt: "What does this print?",
    options: [
      {
        id: "a",
        label: "3 5 7",
        correct: false,
        misconception: "index starts at 1",
        feedback:
          "You expected the loop to visit every item. Lists start at index 0, so `range(1, len(nums))` skips `nums[0]`.",
      },
      {
        id: "b",
        label: "5 7",
        correct: true,
        feedback:
          "Right: `range(1, 3)` gives i = 1 and 2, so it prints nums[1] and nums[2]: 5 and 7.",
      },
      {
        id: "c",
        label: "5 7 IndexError",
        correct: false,
        misconception: "off-by-one",
        feedback:
          "You treated the end of `range` as included. `range(1, 3)` stops before 3, so i never reaches an index that is out of bounds.",
      },
      {
        id: "d",
        label: "1 2",
        correct: false,
        misconception: "index vs value",
        feedback:
          "You printed the position, not the item. `nums[i]` is the value stored at position i.",
      },
    ],
  },
  {
    topic: "Functions",
    language: "Python",
    code: `def double(x):
    print(x * 2)

result = double(4)
print(result)`,
    prompt: "What does this print?",
    options: [
      {
        id: "a",
        label: "8 8",
        correct: false,
        misconception: "print vs return",
        feedback:
          "You treated `print` as `return`. double shows 8 but gives nothing back, so `result` is None.",
      },
      {
        id: "b",
        label: "8 None",
        correct: true,
        feedback:
          "Right: the print inside double shows 8, then double returns None because it has no `return`.",
      },
      {
        id: "c",
        label: "None",
        correct: false,
        misconception: "call skipped",
        feedback:
          "You missed that the print inside double still runs when it is called. It shows 8 first; only the value stored in `result` is None.",
      },
      {
        id: "d",
        label: "Error",
        correct: false,
        misconception: "no return crashes",
        feedback:
          "You expected a function with no `return` to crash. Python quietly returns None instead.",
      },
    ],
  },
];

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

export function cellFor(correct: boolean, sure: boolean): CellId {
  if (correct) return sure ? "mastery" : "lucky";
  return sure ? "miscon" : "notyet";
}

export type TopicRow = {
  topic: string;
  /** % correct = mastery + lucky. */
  correct: number;
  /** Share of students in each confidence cell; sums to 100. */
  split: Record<CellId, number>;
  misconception?: {
    name: string;
    /** Typical wrong belief, phrased as what students expected. */
    example: string;
    /** Suggested re-explanation for the lecturer. */
    reteach: string;
  };
};

/** Sample data for a class of SAMPLE_CLASS_SIZE, weakest first. Never present as real results. */
export const SAMPLE_CLASS_SIZE = 32;

export const TOPICS: readonly TopicRow[] = [
  {
    topic: "Recursion",
    correct: 38,
    split: { mastery: 22, lucky: 16, miscon: 41, notyet: 21 },
    misconception: {
      name: "no base case",
      example: "Expected print(hitung(3)) to show 6",
      reteach: "Trace hitung(3) by hand until a call has nothing to stop it.",
    },
  },
  {
    topic: "Loops",
    correct: 55,
    split: { mastery: 40, lucky: 15, miscon: 30, notyet: 15 },
    misconception: {
      name: "off-by-one",
      example: "Expected range(1, 3) to include 3",
      reteach: "List the values range() produces before running the loop.",
    },
  },
  {
    topic: "Functions",
    correct: 64,
    split: { mastery: 50, lucky: 14, miscon: 24, notyet: 12 },
    misconception: {
      name: "print vs return",
      example: "Expected result = double(4) to hold 8",
      reteach: "Show that a function without return gives back None.",
    },
  },
  { topic: "Arrays", correct: 72, split: { mastery: 60, lucky: 12, miscon: 10, notyet: 18 } },
  { topic: "Conditions", correct: 81, split: { mastery: 70, lucky: 11, miscon: 8, notyet: 11 } },
  { topic: "Variables", correct: 88, split: { mastery: 80, lucky: 8, miscon: 4, notyet: 8 } },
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

/** Sample data for the "How it works" scroll-story mockups. Design preview only, never real output. */
export const STORY = {
  week: "Week 6",
  file: { name: "week6-recursion.pdf", size: "2.4 MB", detail: "18 slides" },
  /** Students who have answered so far in the live pre-test mockup, out of SAMPLE_CLASS_SIZE. */
  answered: 27,
  feedback: {
    chose: "6",
    line: "There is no base case, so hitung(0) calls hitung(-1), and the calls never stop.",
    fix: "if n == 0: return 0",
  },
} as const;

/** One sample student's 10 answers, shown as a quiz report vs a bingung.id report. */
export const COMPARE_SAMPLE: readonly {
  topic: string;
  correct: boolean;
  sure: boolean;
  misconception?: string;
}[] = [
  { topic: "Variables", correct: true, sure: true },
  { topic: "Variables", correct: true, sure: true },
  { topic: "Conditions", correct: true, sure: true },
  { topic: "Conditions", correct: true, sure: false },
  { topic: "Loops", correct: true, sure: true },
  { topic: "Loops", correct: false, sure: false },
  { topic: "Functions", correct: true, sure: false },
  { topic: "Functions", correct: true, sure: true },
  { topic: "Recursion", correct: false, sure: true, misconception: "no base case" },
  { topic: "Recursion", correct: false, sure: true, misconception: "no base case" },
];

/**
 * Real media for the Video and Voices sections. A `null` slot renders a "coming soon" placeholder
 * (never fake content), so this file is the single switch between placeholder and real material.
 *
 * The pitch video and both interview photos are real: `public/media/pitch-video.mp4` (the STACK 2026
 * semifinal cut) with a poster frame, and two interview stills. The interview names in the video-call
 * screenshot are pixelated out — the participants did not agree to be named on a public page.
 *
 * To add or replace one:
 * 1. Drop the file under `public/media/` (paths below are relative to `public/`, starting with `/media/`).
 * 2. Set the matching field here, e.g. `src: "/media/pitch.mp4"`.
 */
export type MediaVideo = {
  /** Pitch video file in `public/media/`, e.g. "/media/pitch.mp4" (MP4 / H.264 plays everywhere). `null` = placeholder. */
  src: string | null;
  /** Still frame shown before playback, e.g. "/media/pitch-poster.jpg" (16:9, ~1600×900). Optional. */
  poster: string | null;
  /** Accessible name of the video player. */
  title: string;
  /** English captions in WebVTT, e.g. "/media/pitch-captions.vtt". Optional but recommended. */
  captions: string | null;
};

export type MediaInterview = {
  /** Photo in `public/media/interviews/`, e.g. "/media/interviews/1.jpg" (portrait 4:5, ~1200×1500). `null` = placeholder. */
  photo: string | null;
  /** Describes the photo for screen readers, e.g. "Two first-year students answering our questions in the campus library". Required when `photo` is set. */
  alt: string | null;
  /** A real quote from the interview, word for word (translated to English if needed). Never invent one. */
  quote: string | null;
  /** Attribution without a full name unless they agreed, e.g. "1st-year IT student". */
  who: string | null;
};

export const MEDIA: {
  video: MediaVideo;
  /** Only the interviews we actually have material for; an empty array hides the section's cards. */
  interviews: readonly MediaInterview[];
} = {
  video: {
    src: "/media/pitch-video.mp4",
    poster: "/media/pitch-poster.jpg",
    title: "bingung.id pitch video",
    captions: null,
  },
  interviews: [
    {
      photo: "/media/interviews/session.jpg",
      alt: "Video-call grid from one of our student interview sessions, with every name and face pixelated.",
      quote: null,
      who: "One of our interview sessions, run over a video call",
    },
    {
      photo: "/media/interviews/students.jpg",
      alt: "Two students at a wooden table with their laptops open during one of our in-person interviews.",
      quote: null,
      who: "One of our in-person interview sessions",
    },
  ],
};

/** Common intro-programming misconceptions shown in the ticker under the hero (examples, not data). */
export const MISCONCEPTION_TICKER: readonly string[] = [
  "no base case",
  "off-by-one",
  "print vs return",
  "= vs ==",
  "index starts at 1",
  "a = b means always equal",
  "copying a list with =",
  "a function runs when it's defined",
];
