import { animate, type AnimationOptions, type DOMKeyframesDefinition } from "motion";
import { createEffect, onCleanup, type ParentProps } from "solid-js";
import { createReducedMotion } from "../motion/reducedMotion";

/* Shared palette + character parts (ClarityMoment reuses them so the student stays consistent). */
export const C = {
  ink: "#14131a",
  brand: "#6c4dff",
  brandDeep: "#5235e8",
  brandSoft: "#f1edff",
  lime: "#d4f53c",
  line: "#e7e5de",
  skin: "#eab58e",
  skinShade: "#d89a6f",
  hair: "#2a2030",
  blush: "#f08f7e",
  desk: "#e4ddd0",
  deskShade: "#cfc6b5",
  lid: "#2a2738",
  miscon: "#e5484d",
  misconSoft: "#ffeceb",
  mastery: "#12a150",
};

/**
 * A `<g>` that loops `keyframes` forever, transforms pivoting on the group's own centre.
 * Static while the OS asks for reduced motion.
 */
export function Loop(props: ParentProps<{ keyframes: DOMKeyframesDefinition; options: AnimationOptions }>) {
  let el!: SVGGElement;
  const reduced = createReducedMotion();
  createEffect(() => {
    if (reduced()) return;
    const controls = animate(el, props.keyframes, { ...props.options, repeat: Infinity });
    onCleanup(() => {
      controls.stop();
      el.style.removeProperty("transform");
      el.style.removeProperty("opacity");
    });
  });
  // Motion sets transform-box but not the origin on SVG, so pin the centre pivot here.
  return (
    <g ref={el} style={{ "transform-box": "fill-box", "transform-origin": "50% 50%" }}>
      {props.children}
    </g>
  );
}

/** A font-free "?" drawn as a stroke, centred on (0,0), about 26 units tall at scale 1. */
export function QuestionGlyph(props: { x: number; y: number; s?: number; color: string }) {
  return (
    <g transform={`translate(${props.x} ${props.y}) scale(${props.s ?? 1})`}>
      <path
        d="M-6.5 -7.5C-6.5 -13 -2.5 -15.5 1 -15.5C5.5 -15.5 8.5 -12.5 8.5 -8.5C8.5 -3 1.5 -2.5 1.5 3"
        fill="none"
        stroke={props.color}
        stroke-width={4.2}
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <circle cx={1.5} cy={10.5} r={2.7} fill={props.color} />
    </g>
  );
}

/** Soft organic backdrop blob. */
export function Backdrop() {
  return (
    <>
      <path
        d="M62 128C58 62 140 30 214 36C296 42 362 86 352 168C344 236 278 268 196 266C112 264 66 204 62 128Z"
        fill={C.brandSoft}
      />
      <circle cx={70} cy={232} r={5} fill={C.lime} />
      <circle cx={352} cy={64} r={4} fill={C.brand} opacity={0.35} />
    </>
  );
}

/** Desk, hoodie torso, neck and head (no face, no arms). */
export function StudentBase() {
  return (
    <>
      {/* torso */}
      <path d="M146 244C146 196 166 172 210 172C254 172 274 196 274 244Z" fill={C.brand} />
      <path d="M186 176C196 186 224 186 234 176C228 172 220 170 210 170C200 170 192 172 186 176Z" fill={C.brandDeep} />
      <rect x={201} y={150} width={18} height={26} rx={8} fill={C.skinShade} />
      <path d="M202 182L200 200M218 182L220 200" stroke={C.brandSoft} stroke-width={2.5} stroke-linecap="round" />
      <circle cx={200} cy={201} r={2.4} fill={C.brandSoft} />
      <circle cx={220} cy={201} r={2.4} fill={C.brandSoft} />
      {/* head */}
      <circle cx={177} cy={124} r={7.5} fill={C.skinShade} />
      <circle cx={243} cy={124} r={7.5} fill={C.skinShade} />
      <ellipse cx={210} cy={120} rx={33} ry={36} fill={C.skin} />
      {/* hair: full top with a two-strand side-swept fringe */}
      <path
        d="M174 126C166 94 184 70 212 70C242 70 258 92 247 126C246 114 242 106 236 99C230 104 220 105 207 103C213 99 217 95 218 90C208 97 193 102 180 102C177 108 175 117 174 126Z"
        fill={C.hair}
      />
      <path d="M192 82Q208 74 226 80" stroke="#4a3d56" stroke-width={3} stroke-linecap="round" fill="none" />
      <path d="M210 127Q213 131 209 133" stroke={C.skinShade} stroke-width={2.2} stroke-linecap="round" fill="none" />
      <ellipse cx={190} cy={134} rx={6} ry={3.5} fill={C.blush} opacity={0.45} />
      <ellipse cx={230} cy={134} rx={6} ry={3.5} fill={C.blush} opacity={0.45} />
    </>
  );
}

/** Laptop seen from the back (bingung.id mark on the lid), the resting left hand and the desk. */
export function DeskAndLaptop() {
  return (
    <>
      <rect x={40} y={244} width={330} height={14} rx={7} fill={C.desk} />
      <rect x={58} y={256} width={294} height={6} rx={3} fill={C.deskShade} />
      <rect x={74} y={258} width={10} height={36} rx={4} fill={C.deskShade} />
      <rect x={326} y={258} width={10} height={36} rx={4} fill={C.deskShade} />
      {/* resting hand */}
      <path d="M150 214C144 224 142 236 150 242" stroke={C.brand} stroke-width={20} stroke-linecap="round" fill="none" />
      <ellipse cx={151} cy={240} rx={11} ry={7} fill={C.skin} />
      {/* laptop */}
      <rect x={156} y={184} width={112} height={58} rx={9} fill={C.lid} />
      <rect x={146} y={240} width={132} height={6} rx={3} fill="#bdb8cc" />
      <path d="M203 203H219A5 5 0 0 1 224 208V217A5 5 0 0 1 219 222H210L205 226V222H203A5 5 0 0 1 198 217V208A5 5 0 0 1 203 203Z" fill={C.brand} />
      <QuestionGlyph x={210.5} y={214} s={0.36} color="#ffffff" />
      <circle cx={225} cy={203} r={2.6} fill={C.lime} />
    </>
  );
}

/** Speech-style bubble holding a "?". */
function Bubble(props: { x: number; y: number; r: number; fill: string; glyph: string; tail: "left" | "right" }) {
  const tx = () => (props.tail === "left" ? props.x - props.r * 0.55 : props.x + props.r * 0.55);
  const dir = () => (props.tail === "left" ? -1 : 1);
  return (
    <g>
      <path
        d={`M${tx() - 5 * dir()} ${props.y + props.r * 0.7}L${tx() + 4 * dir()} ${props.y + props.r + 7}L${tx() + 8 * dir()} ${props.y + props.r * 0.6}Z`}
        fill={props.fill}
      />
      <circle cx={props.x} cy={props.y} r={props.r} fill={props.fill} />
      <QuestionGlyph x={props.x - 0.6} y={props.y - 0.5} s={props.r / 26} color={props.glyph} />
    </g>
  );
}

function Float(props: ParentProps<{ delay: number; dist?: number }>) {
  return (
    <Loop
      keyframes={{ y: [0, -(props.dist ?? 6), 0] }}
      options={{ duration: 3.4, delay: props.delay, ease: "easeInOut" }}
    >
      {props.children}
    </Loop>
  );
}

/** Eyes with a periodic blink (static when reduced). */
function Eyes(props: ParentProps) {
  return (
    <Loop
      keyframes={{ scaleY: [1, 1, 0.1, 1] }}
      options={{ duration: 4.6, times: [0, 0.93, 0.965, 1], ease: "easeInOut" }}
    >
      {props.children}
    </Loop>
  );
}

/** Hesitant half-raised hand, swaying around the shoulder at (262, 196). */
function Arm() {
  let el!: SVGGElement;
  const reduced = createReducedMotion();
  createEffect(() => {
    if (reduced()) return;
    // Motion forces SVG transforms onto the element's own box, so drive the SVG `rotate(a cx cy)`
    // attribute directly to keep the pivot in viewBox units.
    const controls = animate(0, [0, -7, -2, -7, 0], {
      duration: 5,
      repeat: Infinity,
      ease: "easeInOut",
      onUpdate: (angle) => el.setAttribute("transform", `rotate(${angle} 262 196)`),
    });
    onCleanup(() => {
      controls.stop();
      el.removeAttribute("transform");
    });
  });
  return (
    <g ref={el}>
      <path d="M262 196C284 204 296 190 296 156" stroke={C.brand} stroke-width={20} stroke-linecap="round" fill="none" />
      <rect x={286} y={146} width={20} height={9} rx={4} fill={C.brandDeep} />
      <rect x={287} y={126} width={19} height={22} rx={7} fill={C.skin} />
      <rect x={287} y={115} width={4.6} height={18} rx={2.3} fill={C.skin} />
      <rect x={291.8} y={112} width={4.6} height={20} rx={2.3} fill={C.skin} />
      <rect x={296.6} y={113} width={4.6} height={19} rx={2.3} fill={C.skin} />
      <rect x={301.4} y={117} width={4.4} height={16} rx={2.2} fill={C.skin} />
      <rect x={281} y={128} width={5} height={14} rx={2.5} fill={C.skin} transform="rotate(-32 284 140)" />
      <path d="M292 140Q297 143 302 140" stroke={C.skinShade} stroke-width={1.6} stroke-linecap="round" fill="none" />
    </g>
  );
}

export default function ConfusedStudent(props: { class?: string }) {
  return (
    <svg
      viewBox="0 0 400 300"
      class={props.class}
      role="img"
      aria-label="Illustration: a confused student at a laptop, hesitantly half-raising a hand, with question marks floating overhead"
    >
      <Backdrop />

      {/* floating code card: abstract bars for a recursive function, the suspicious call highlighted */}
      <Float delay={0.2} dist={4}>
        <rect x={34} y={66} width={124} height={88} rx={14} fill={C.brand} opacity={0.1} />
        <rect x={30} y={58} width={124} height={88} rx={14} fill="#ffffff" stroke={C.line} stroke-width={1.5} />
        <circle cx={44} cy={72} r={3} fill={C.line} />
        <circle cx={54} cy={72} r={3} fill={C.line} />
        <circle cx={64} cy={72} r={3} fill={C.line} />
        <rect x={42} y={88} width={20} height={6} rx={3} fill={C.brand} />
        <rect x={66} y={88} width={46} height={6} rx={3} fill="#cfcbe0" />
        <rect x={54} y={104} width={28} height={6} rx={3} fill={C.brand} />
        <rect x={86} y={101} width={56} height={12} rx={6} fill={C.misconSoft} />
        <rect x={91} y={104} width={46} height={6} rx={3} fill={C.miscon} />
        <rect x={42} y={120} width={30} height={6} rx={3} fill="#cfcbe0" />
        <rect x={76} y={120} width={36} height={6} rx={3} fill="#cfcbe0" />
      </Float>

      <StudentBase />

      {/* puzzled face: one brow up, one down, wobbly mouth, a nervous sweat drop */}
      <path d="M189 111Q196 104 204 108" stroke={C.hair} stroke-width={3.2} stroke-linecap="round" fill="none" />
      <path d="M216 112L230 115" stroke={C.hair} stroke-width={3.2} stroke-linecap="round" />
      <Eyes>
        <ellipse cx={198} cy={124} rx={3.4} ry={4.4} fill={C.ink} />
        <ellipse cx={222} cy={125} rx={3.4} ry={4.4} fill={C.ink} />
      </Eyes>
      <path d="M201 145Q205 141 209 144Q213 147 218 143" stroke={C.ink} stroke-width={2.6} stroke-linecap="round" fill="none" />
      <path d="M254 96C257 101 259 104 259 107A5 5 0 0 1 249 107C249 104 251 101 254 96Z" fill="#9cc3f2" />

      <Arm />

      <DeskAndLaptop />

      <Float delay={0}>
        <Bubble x={268} y={62} r={22} fill={C.brand} glyph="#ffffff" tail="left" />
      </Float>
      <Float delay={0.9} dist={7}>
        <Bubble x={334} y={104} r={16} fill={C.lime} glyph={C.ink} tail="left" />
      </Float>
      <Float delay={1.6} dist={5}>
        <Bubble x={172} y={46} r={12} fill={C.ink} glyph={C.lime} tail="right" />
      </Float>
    </svg>
  );
}
