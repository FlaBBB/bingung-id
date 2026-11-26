"use client";

import { motion } from "motion/react";
import { useReducedMotion } from "../motion/useReducedMotion";
import type { ReactNode } from "react";
import { Backdrop, C, DeskAndLaptop, QuestionGlyph, StudentBase } from "./ConfusedStudent";

const SPARKLE = "M0 -8C1 -2 2 -1 8 0C2 1 1 2 0 8C-1 2 -2 1 -8 0C-2 -1 -1 -2 0 -8Z";

const SPARKLES = [
  { x: 348, y: 40, s: 1.1, fill: C.lime, delay: 0 },
  { x: 256, y: 34, s: 0.75, fill: C.brand, delay: 0.6 },
  { x: 356, y: 104, s: 0.65, fill: C.brand, delay: 1.2 },
  { x: 168, y: 52, s: 0.8, fill: C.lime, delay: 0.9 },
  { x: 54, y: 132, s: 0.6, fill: C.brand, delay: 1.6 },
];

/** Scales/fades a group around its own centre; static when reduced. */
function Pulse({
  children,
  reduce,
  scale,
  opacity,
  duration,
  delay = 0,
}: {
  children: ReactNode;
  reduce: boolean;
  scale: number[];
  opacity: number[];
  duration: number;
  delay?: number;
}) {
  if (reduce) return <g>{children}</g>;
  return (
    <motion.g
      style={{ transformBox: "fill-box", transformOrigin: "50% 50%" }}
      animate={{ scale, opacity }}
      transition={{ duration, delay, repeat: Infinity, ease: "easeInOut" }}
    >
      {children}
    </motion.g>
  );
}

export default function ClarityMoment({ className }: { className?: string }) {
  const reduce = useReducedMotion() ?? false;

  return (
    <svg viewBox="0 0 400 300" className={className} role="img" aria-label="Illustration: the same student smiling with a raised finger under a glowing lightbulb, a question mark turning into a check mark">
      <Backdrop />

      {/* "?" bubble turning into a check bubble */}
      <circle cx={62} cy={52} r={13} fill={C.line} />
      <QuestionGlyph x={61.4} y={51.5} s={0.5} color="#8b8898" />
      <path d="M74 40Q92 26 104 46" stroke={C.brand} strokeWidth={2.2} strokeLinecap="round" strokeDasharray="1 5" fill="none" />
      <path d="M99 44L105 48L107 41" stroke={C.brand} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <g>
        <path d="M128 100L142 112L140 96Z" fill={C.mastery} />
        <rect x={90} y={56} width={64} height={48} rx={18} fill={C.mastery} />
        <path d="M108 80L118 90L137 70" stroke="#ffffff" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </g>

      {/* topic-map card: bars filling up */}
      <rect x={30} y={154} width={112} height={78} rx={14} fill={C.brand} opacity={0.1} />
      <rect x={26} y={146} width={112} height={78} rx={14} fill="#ffffff" stroke={C.line} strokeWidth={1.5} />
      {[164, 184, 204].map((y, i) => (
        <g key={y}>
          <rect x={38} y={y} width={20} height={6} rx={3} fill="#cfcbe0" />
          <rect x={64} y={y - 0.5} width={62} height={7} rx={3.5} fill="#efede6" />
          <rect x={64} y={y - 0.5} width={[54, 46, 36][i]} height={7} rx={3.5} fill={i === 2 ? C.lime : C.mastery} />
        </g>
      ))}
      <circle cx={136} cy={148} r={11} fill={C.lime} />
      <path d="M136 153V143M131 147.5L136 142.5L141 147.5" stroke={C.ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />

      <StudentBase />

      {/* happy face: relaxed brows, smiling eyes, open smile */}
      <path d="M189 109Q196 104 204 107" stroke={C.hair} strokeWidth={3.2} strokeLinecap="round" fill="none" />
      <path d="M216 107Q223 104 231 109" stroke={C.hair} strokeWidth={3.2} strokeLinecap="round" fill="none" />
      <path d="M192 126Q198 119 204 126M216 126Q222 119 228 126" stroke={C.ink} strokeWidth={3.2} strokeLinecap="round" fill="none" />
      <path d="M199 138Q210 154 221 138Z" fill={C.ink} strokeLinejoin="round" />
      <path d="M204 144Q210 141 216 144Q210 149 204 144Z" fill="#e8706a" />

      {/* raised "aha" hand: fist with index finger up */}
      <path d="M262 196C286 200 296 176 296 138" stroke={C.brand} strokeWidth={20} strokeLinecap="round" fill="none" />
      <rect x={286} y={128} width={20} height={9} rx={4} fill={C.brandDeep} />
      <rect x={286} y={110} width={20} height={21} rx={7} fill={C.skin} />
      <rect x={290} y={90} width={5.2} height={26} rx={2.6} fill={C.skin} />
      <path d="M286 117H298" stroke={C.skinShade} strokeWidth={1.6} strokeLinecap="round" />
      <path d="M296 112V118M301 112V118" stroke={C.skinShade} strokeWidth={1.4} strokeLinecap="round" />

      <DeskAndLaptop />

      {/* lightbulb with pulsing glow and rays */}
      <Pulse reduce={reduce} scale={[0.9, 1.12, 0.9]} opacity={[0.35, 0.7, 0.35]} duration={2.6}>
        <circle cx={318} cy={56} r={34} fill={C.lime} opacity={0.45} />
      </Pulse>
      <path
        d="M318 32C305 32 296 42 296 54C296 62 300 67 304 71C307 74 308 77 308 80H328C328 77 329 74 332 71C336 67 340 62 340 54C340 42 331 32 318 32Z"
        fill={C.lime}
      />
      <path d="M306 48Q308 40 316 38" stroke="#ffffff" strokeWidth={3.2} strokeLinecap="round" fill="none" opacity={0.85} />
      <path d="M313 80V70M323 80V70M313 70Q313 61 318 61Q323 61 323 70" stroke={C.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <rect x={308} y={80} width={20} height={6} rx={2} fill="#8b8898" />
      <rect x={309} y={86} width={18} height={6} rx={2} fill="#6f6c7c" />
      <path d="M314 92H322L320 96H316Z" fill={C.ink} />
      <path
        d="M318 14V22M286 26L292 32M350 26L344 32M276 56H284M352 56H360"
        stroke={C.ink}
        strokeWidth={3}
        strokeLinecap="round"
      />

      {SPARKLES.map((p) => (
        <Pulse key={`${p.x}-${p.y}`} reduce={reduce} scale={[0.55, 1, 0.55]} opacity={[0.4, 1, 0.4]} duration={2.2} delay={p.delay}>
          <path d={SPARKLE} transform={`translate(${p.x} ${p.y}) scale(${p.s})`} fill={p.fill} />
        </Pulse>
      ))}
    </svg>
  );
}
