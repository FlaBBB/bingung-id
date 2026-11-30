import { createMemo, createSignal, For, Show } from "solid-js";
import { isTestScore } from "@/lib/items";
import type { CandidateAnswer, Confidence, TestItem, TestScore } from "@/lib/types";
import { Button } from "~/components/ui/button";
import { FOCUS_RING } from "~/components/landing/SectionIntro";
import { cn } from "~/lib/cn";
import type { Flow } from "~/lib/flow";

/**
 * Steps 02 and 04 — the pre- and post-test (the same component, one parallel form).
 *
 * The confidence rating is the point of the pair: a wrong answer someone was sure about is a
 * misconception to fix, a wrong answer someone guessed is a gap to fill. That is why the
 * submit button stays disabled until both parts are answered — a missing rating would put the
 * answer in the wrong cell and the result screen would then explain the wrong thing.
 */

type Draft = { optionId?: string; confidence?: Confidence };

export default function TestStep(props: { flow: Flow; form: "pre" | "post" }) {
	const items = () => props.flow.items() ?? [];
	const already = () => (props.form === "pre" ? props.flow.preTest() : props.flow.postTest());

	const [drafts, setDrafts] = createSignal<Record<string, Draft>>({});
	const [busy, setBusy] = createSignal(false);
	const [problem, setProblem] = createSignal<string | null>(null);

	const draftOf = (id: string): Draft => drafts()[id] ?? {};

	const answered = createMemo(
		() => items().filter((item) => draftOf(item.id).optionId && draftOf(item.id).confidence).length,
	);

	const allAnswered = () => items().length > 0 && answered() === items().length;

	function choose(itemId: string, patch: Draft) {
		setDrafts((current) => ({ ...current, [itemId]: { ...current[itemId], ...patch } }));
		setProblem(null);
	}

	async function submit() {
		if (!allAnswered()) {
			setProblem("Answer every question and rate your confidence before submitting.");
			return;
		}
		const answers: CandidateAnswer[] = items().flatMap((item) => {
			const draft = draftOf(item.id);
			if (!draft.optionId || !draft.confidence) return [];
			return [{ itemId: item.id, optionId: draft.optionId, confidence: draft.confidence }];
		});

		setBusy(true);
		setProblem(null);
		try {
			const response = await fetch("/api/score/test", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ items: items(), form: props.form, answers }),
			});
			const body: unknown = await response.json().catch(() => null);
			if (!response.ok) {
				throw new Error(
					body !== null && typeof body === "object" && "error" in body && typeof body.error === "string"
						? body.error
						: `the server answered ${response.status}`,
				);
			}
			if (!isTestScore(body)) throw new Error("the score reply was malformed");
			const score = { ...body, form: props.form } satisfies TestScore;

			if (props.form === "pre") await props.flow.finishPre(score);
			else await props.flow.finishPost(score);
		} catch (cause) {
			setProblem(cause instanceof Error ? cause.message : "scoring failed");
		} finally {
			setBusy(false);
		}
	}

	const isPre = () => props.form === "pre";

	return (
		<div class="flex flex-col gap-5">
			<section class="rounded-xl border border-line bg-surface p-5">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<h2 class="font-display text-lg font-semibold text-ink">
						{isPre() ? "Before you study" : "After rebuilding the map"}
					</h2>
					<span class="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand-ink">
						{answered()} of {items().length} answered
					</span>
				</div>
				<p class="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
					{isPre()
						? "Answer from memory, then say how sure you are. A wrong answer you were sure about is a misconception; a wrong answer you guessed is a gap. The two are not the same."
						: "The same topics, asked a different way. The confidence buttons work the same: they decide whether a wrong answer counts as a remaining misconception or as something you never knew."}
				</p>
				<p class="mt-3 text-xs text-muted">
					Questions are drafted by AI and have not been verified by a lecturer.
				</p>
			</section>

			<Show when={already()}>
				{(score) => (
					<section class="rounded-xl border border-mastery/25 bg-mastery-soft p-5">
						<p class="text-sm font-medium text-ink">
							The {isPre() ? "pre-test" : "post-test"} is already submitted: {score().correct} of{" "}
							{score().total} correct.
						</p>
						<p class="mt-1 text-sm text-muted">
							{isPre()
								? "Carry on to the map step; the pre-test is kept as it was."
								: "Your result is ready."}
						</p>
						<div class="mt-3">
							<Button
								class="rounded-full"
								onClick={() => props.flow.setStep(isPre() ? 2 : 4)}
							>
								{isPre() ? "Go to the map" : "See the result"}
							</Button>
						</div>
					</section>
				)}
			</Show>

			<For each={items()}>
				{(item, index) => (
					<ItemCard
						item={item}
						index={index()}
						form={props.form}
						draft={draftOf(item.id)}
						disabled={busy() || already() !== null}
						onChoose={(patch) => choose(item.id, patch)}
					/>
				)}
			</For>

			<Show when={problem()}>
				{(message) => (
					<div
						role="alert"
						class="rounded-lg border border-miscon/25 bg-miscon-soft px-3.5 py-2.5 text-sm text-miscon"
					>
						{message()}
					</div>
				)}
			</Show>

			<Show when={already() === null}>
				<div class="sticky bottom-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface/95 px-4 py-3 backdrop-blur">
					<p class="text-sm text-muted">
						<Show
							when={allAnswered()}
							fallback={`${items().length - answered()} still to answer`}
						>
							Ready to submit.
						</Show>
					</p>
					<Button
						size="lg"
						class="ml-auto rounded-full"
						disabled={!allAnswered() || busy()}
						onClick={() => void submit()}
					>
						{busy() ? "Scoring…" : isPre() ? "Submit pre-test" : "Submit post-test"}
					</Button>
				</div>
			</Show>
		</div>
	);
}

/** One question: four options, then a confidence pair. Radio inputs keep it keyboard-usable. */
function ItemCard(props: {
	item: TestItem;
	index: number;
	form: "pre" | "post";
	draft: Draft;
	disabled: boolean;
	onChoose: (patch: Draft) => void;
}) {
	const form = () => (props.form === "pre" ? props.item.pre : props.item.post);
	const group = () => `item-${props.item.id}-${props.form}`;

	return (
		<fieldset class="rounded-xl border border-line bg-surface p-5">
			<legend class="sr-only">
				Question {props.index + 1}: {props.item.topic}
			</legend>

			<div class="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-brand">
				<span class="font-mono">{String(props.index + 1).padStart(2, "0")}</span>
				<span class="size-1 rounded-full bg-brand/40" />
				<span class="text-muted">{props.item.topic}</span>
			</div>

			<p class="mt-2 text-base font-medium leading-relaxed text-ink">{form().stem}</p>

			<div class="mt-4 flex flex-col gap-2">
				<For each={form().options}>
					{(option) => {
						const selected = () => props.draft.optionId === option.id;
						return (
							<label
								class={cn(
									"flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed transition-colors",
									selected()
										? "border-brand bg-brand-soft text-ink"
										: "border-line bg-bg text-muted hover:border-brand/40 hover:text-ink",
									props.disabled && "cursor-not-allowed opacity-70",
									FOCUS_RING,
								)}
							>
								<input
									type="radio"
									name={group()}
									value={option.id}
									checked={selected()}
									disabled={props.disabled}
									onChange={() => props.onChoose({ optionId: option.id })}
									class="mt-0.5 size-4 shrink-0 accent-[var(--color-brand)]"
								/>
								<span>{option.text}</span>
							</label>
						);
					}}
				</For>
			</div>

			<div class="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
				<span class="text-xs text-muted">How sure are you?</span>
				<For
					each={[
						{ value: "confident" as Confidence, label: "I'm sure" },
						{ value: "unsure" as Confidence, label: "Not sure" },
					]}
				>
					{(choice) => {
						const active = () => props.draft.confidence === choice.value;
						return (
							<button
								type="button"
								aria-pressed={active()}
								disabled={props.disabled}
								onClick={() => props.onChoose({ confidence: choice.value })}
								class={cn(
									"rounded-full border px-3 py-1 text-xs font-medium transition-colors",
									active()
										? choice.value === "confident"
											? "border-lucky/40 bg-lucky-soft text-lucky"
											: "border-notyet/40 bg-notyet-soft text-notyet"
										: "border-line bg-surface text-muted hover:border-ink hover:text-ink",
									props.disabled && "cursor-not-allowed opacity-60",
									FOCUS_RING,
								)}
							>
								{choice.label}
							</button>
						);
					}}
				</For>
				<Show when={props.draft.optionId && !props.draft.confidence}>
					<span class="text-xs text-lucky">Rate your confidence to continue.</span>
				</Show>
			</div>
		</fieldset>
	);
}
