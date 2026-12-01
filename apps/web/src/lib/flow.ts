import { createSignal } from "solid-js";
import { EMPTY_BOARD, seedBoard, type BoardState } from "@/lib/board";
import type { ConceptMap, DraftMap, Kit, TestItem, TestScore } from "@/lib/types";
import { type MapAttempt, type MapDiagnosis, type SavedMap, patchMap } from "~/lib/maps";

/**
 * State for the authenticated five-step run at `/maps/new`.
 *
 * The prototype's `store.ts` mirrors everything into localStorage because it has no account.
 * This flow has one: the row in `concept_map` is the record, and every step patches it. So
 * the signals here are the *screen's* copy of that row, not a second source of truth — a
 * reload resumes from `GET /api/maps/:id` instead of replaying local history.
 *
 * Step order and its guards are the same as the prototype's, because the guard is what makes
 * the flow a flow: a post-test before a pre-test would mean nothing.
 */

export type Step = 0 | 1 | 2 | 3 | 4;

export const STEPS: { n: string; label: string; hint: string }[] = [
	{ n: "01", label: "Source", hint: "The material to map" },
	{ n: "02", label: "Pre-test", hint: "Five questions, before you study" },
	{ n: "03", label: "Map", hint: "Rebuild the structure yourself" },
	{ n: "04", label: "Post-test", hint: "The same topics, asked again" },
	{ n: "05", label: "Result", hint: "Where your understanding landed" },
];

export type Flow = ReturnType<typeof createFlow>;

export function createFlow() {
	const [step, setStep] = createSignal<Step>(0);
	const [mapId, setMapId] = createSignal<string | null>(null);
	const [title, setTitle] = createSignal("");
	const [transcript, setTranscript] = createSignal("");
	const [map, setMap] = createSignal<ConceptMap | null>(null);
	const [board, setBoard] = createSignal<BoardState>(EMPTY_BOARD);
	const [kit, setKit] = createSignal<Kit | null>(null);
	const [items, setItems] = createSignal<TestItem[] | null>(null);
	const [draft, setDraft] = createSignal<DraftMap | null>(null);
	const [model, setModel] = createSignal("");
	const [promptVersion, setPromptVersion] = createSignal("");
	const [preTest, setPreTest] = createSignal<TestScore | null>(null);
	const [postTest, setPostTest] = createSignal<TestScore | null>(null);
	const [attempts, setAttempts] = createSignal<MapAttempt[]>([]);
	const [diagnosis, setDiagnosis] = createSignal<MapDiagnosis | null>(null);
	/** Set while a step is saving to the server, so a button cannot double-submit. */
	const [saving, setSaving] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	const ready = () => map() !== null && kit() !== null;

	/** The guard is the flow: a step opens only when its input exists. */
	const canOpen = (index: number): boolean => {
		if (index === 0) return true;
		if (!ready()) return false;
		if (index === 1) return items() !== null;
		if (index === 2) return preTest() !== null;
		if (index === 3) return attempts().length > 0;
		if (index === 4) return postTest() !== null;
		return false;
	};

	/** How many steps are actually done, for the progress bar. */
	const completed = (): number =>
		STEPS.filter((_, index) => index < 4 && canOpen(index + 1)).length;

	function load(saved: SavedMap) {
		setMapId(saved.id);
		setTitle(saved.title);
		setTranscript(saved.source);
		setMap(saved.payload.map);
		setBoard(saved.payload.board ?? seedBoard(saved.payload.kit));
		setKit(saved.payload.kit);
		setItems(saved.payload.items);
		setDraft(saved.payload.draft);
		setModel(saved.payload.model);
		setPromptVersion(saved.payload.promptVersion);
		setPreTest(saved.payload.pre ?? null);
		setPostTest(saved.payload.post ?? null);
		setAttempts(saved.payload.attempts ?? []);
		setDiagnosis(saved.payload.diagnosis ?? null);

		// Resume where the run stopped, never past a step whose input is missing.
		const furthest = canOpen(4) ? 4 : canOpen(3) ? 3 : canOpen(2) ? 2 : preTest() ? 2 : 1;
		setStep(furthest as Step);
	}

	/** A fresh build: the server row was created, so later steps can patch it. */
	function begin(input: {
		id: string;
		title: string;
		transcript: string;
		map: ConceptMap;
		kit: Kit;
		items: TestItem[];
		draft: DraftMap | null;
		model: string;
		promptVersion: string;
	}) {
		setMapId(input.id);
		setTitle(input.title);
		setTranscript(input.transcript);
		setMap(input.map);
		setBoard(seedBoard(input.kit));
		setKit(input.kit);
		setItems(input.items);
		setDraft(input.draft);
		setModel(input.model);
		setPromptVersion(input.promptVersion);
		setPreTest(null);
		setPostTest(null);
		setAttempts([]);
		setDiagnosis(null);
		setError(null);
		setStep(1);
	}

	/** Save a step's outcome. A failed PATCH keeps the screen usable and says so. */
	async function save(patch: Parameters<typeof patchMap>[1]) {
		const id = mapId();
		if (!id) return;
		setSaving(true);
		setError(null);
		try {
			await patchMap(id, patch);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "could not save this step");
		} finally {
			setSaving(false);
		}
	}

	async function finishPre(score: TestScore) {
		setPreTest(score);
		await save({ pre: score });
		setStep(2);
	}

	async function submitAttempt(input: {
		learnerMap: ConceptMap;
		diagnosis: MapDiagnosis;
		referenceViewed?: boolean;
	}) {
		const next: MapAttempt = {
			iteration: attempts().length + 1,
			score: input.diagnosis.score,
			correct: input.diagnosis.correct,
			missing: input.diagnosis.missing,
			excessive: input.diagnosis.excessive,
			at: Date.now(),
			...(input.referenceViewed ? { referenceViewed: true } : {}),
		};
		const all = [...attempts(), next];
		setAttempts(all);
		setDiagnosis(input.diagnosis);
		await save({ attempts: all, diagnosis: input.diagnosis });
	}

	async function finishPost(score: TestScore) {
		setPostTest(score);
		await save({ post: score, status: "completed" });
		setStep(4);
	}

	function reset() {
		setStep(0);
		setMapId(null);
		setTitle("");
		setTranscript("");
		setMap(null);
		setBoard(EMPTY_BOARD);
		setKit(null);
		setItems(null);
		setDraft(null);
		setModel("");
		setPromptVersion("");
		setPreTest(null);
		setPostTest(null);
		setAttempts([]);
		setDiagnosis(null);
		setError(null);
	}

	return {
		step,
		setStep,
		mapId,
		title,
		transcript,
		setTranscript,
		map,
		board,
		setBoard,
		kit,
		items,
		setItems,
		draft,
		model,
		promptVersion,
		preTest,
		postTest,
		attempts,
		diagnosis,
		saving,
		error,
		setError,
		ready,
		canOpen,
		completed,
		load,
		begin,
		save,
		finishPre,
		submitAttempt,
		finishPost,
		reset,
	};
}
