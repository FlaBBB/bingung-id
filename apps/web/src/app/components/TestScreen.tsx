import { For, Show, createMemo, createSignal } from "solid-js";
import { isRecord } from "@/lib/guards";
import { isTestItem, isTestScore, ITEMS_DISCLAIMER } from "@/lib/items";
import { store } from "@/lib/store";
import type { CandidateAnswer, Confidence, TestItem } from "@/lib/types";
import { apiUrl } from "@/lib/api-base";

/**
 * Pre-test and post-test. The same item set is used for both forms: each item
 * carries a parallel post question measuring the same idea, so comparing the
 * two is a real pre/post comparison rather than the same question twice.
 *
 * Answers are sent to the server for scoring; the client never decides what is
 * correct, and the correct option is not revealed here — feedback belongs to
 * the result screen, after the map step.
 */

type Props = { form: "pre" | "post" };

type Draft = { optionId?: string; confidence?: Confidence };

export default function TestScreen(props: Props) {
	const [busy, setBusy] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const [drafts, setDrafts] = createSignal<Record<string, Draft>>({});

	const items = createMemo(() => store.items() ?? []);
	const submitted = createMemo(() => (props.form === "pre" ? store.preTest() : store.postTest()));
	const answered = createMemo(
		() => items().filter((item) => drafts()[item.id]?.optionId && drafts()[item.id]?.confidence).length,
	);
	const isPre = () => props.form === "pre";

	function draftOf(itemId: string): Draft {
		return drafts()[itemId] ?? {};
	}

	function updateDraft(itemId: string, patch: Draft) {
		setDrafts((prev) => ({ ...prev, [itemId]: { ...prev[itemId], ...patch } }));
	}

	async function generate() {
		const extraction = store.extraction();
		if (!extraction) return;
		setBusy(true);
		setError(null);
		try {
			const concepts = extraction.map.nodes
				.filter((node) => node.type === "concept")
				.map((node) => node.label);
			const res = await fetch(apiUrl("/items"), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ transcript: extraction.transcript, concepts }),
			});
			const json: unknown = await res.json().catch(() => null);

			if (!res.ok) {
				const message = isRecord(json) && typeof json.error === "string" ? json.error : `request failed (${res.status})`;
				throw new Error(message);
			}
			if (!isRecord(json) || !Array.isArray(json.items)) {
				const problems =
					isRecord(json) && Array.isArray(json.problems)
						? json.problems.filter((problem): problem is string => typeof problem === "string")
						: [];
				throw new Error(`Items rejected: ${problems.join("; ") || "no usable items returned"}`);
			}

			const usable = json.items.filter(isTestItem);
			if (usable.length !== json.items.length) {
				throw new Error("Items rejected: the reply contained malformed items");
			}
			store.setItems(usable);
			store.setItemsOrigin("ai");
			setDrafts({});
		} catch (e) {
			setError(e instanceof Error ? e.message : "item generation failed");
		} finally {
			setBusy(false);
		}
	}

	async function submit() {
		const list = items();
		const answers: CandidateAnswer[] = list.flatMap((item) => {
			const draft = draftOf(item.id);
			if (!draft.optionId || !draft.confidence) return [];
			return [{ itemId: item.id, optionId: draft.optionId, confidence: draft.confidence }];
		});
		if (answers.length !== list.length) {
			setError("Answer every item and rate your confidence before submitting.");
			return;
		}

		setBusy(true);
		setError(null);
		try {
			const res = await fetch(apiUrl("/score/test"), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ items: list, form: props.form, answers }),
			});
			const json: unknown = await res.json().catch(() => null);
			if (!res.ok || !isTestScore(json)) {
				const message = isRecord(json) && typeof json.error === "string" ? json.error : `request failed (${res.status})`;
				throw new Error(message);
			}

			if (isPre()) {
				store.setPreTest(json);
				store.setStep(2);
			} else {
				store.setPostTest(json);
				store.setStep(4);
			}
		} catch (e) {
			setError(e instanceof Error ? e.message : "scoring failed");
		} finally {
			setBusy(false);
		}
	}

	function formOf(item: TestItem) {
		return isPre() ? item.pre : item.post;
	}

	return (
		<div class="mx-auto max-w-3xl px-4 py-8">
			<header class="mb-5">
				<h1 class="text-2xl font-semibold tracking-tight">
					{isPre() ? "Pre-test" : "Post-test"}
				</h1>
				<p class="mt-1 max-w-2xl text-sm text-muted-foreground">
					{isPre()
						? "Five questions, about ten minutes. Answer from memory, then say how sure you are — a wrong answer you were sure about is a misconception; a wrong answer you were unsure about is just a gap. The two are not the same thing."
						: "The same five topics, asked a different way. The confidence buttons work the same: they decide whether a wrong answer counts as a persisting misconception or as something you never knew."}
				</p>
				<p class="mt-2 inline-block border border-warning/40 bg-warning/10 px-2 py-1 text-[10px]">
					{store.itemsOrigin() === "fixture"
						? "Sample items written by the team for the offline demo — not AI-drafted."
						: ITEMS_DISCLAIMER}
				</p>
			</header>

			<Show when={store.extraction()} fallback={fallbackPanel("Add material on step 01 first.", "Go to source", 0)}>
				<Show when={error()}>
					{(message) => (
						<div class="mb-3 border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
							{message()}
						</div>
					)}
				</Show>

				<Show
					when={items().length > 0}
					fallback={
						<div class="border border-border bg-card p-4">
							<Show
								when={!submitted()}
								fallback={
									<div class="flex flex-wrap items-center justify-between gap-2">
										<p class="text-sm">
											The {isPre() ? "pre-test" : "post-test"} is already submitted. Items are stored,
											so you can continue without drafting them again.
										</p>
										<button
											type="button"
											onClick={() => store.setStep(isPre() ? 2 : 4)}
											class="h-9 bg-primary px-4 text-sm font-medium text-primary-foreground"
										>
											{isPre() ? "Go to the board →" : "See the result →"}
										</button>
									</div>
								}
							>
								<p class="text-sm">
									Draft five item pairs from the lecture. Every distractor gets a misconception
									label, which is what makes a wrong answer diagnostic instead of a red cross.
								</p>
								<button
									type="button"
									onClick={() => void generate()}
									disabled={busy()}
									class="mt-3 h-9 bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
								>
									{busy() ? "Drafting items…" : "Draft the items"}
								</button>
							</Show>
						</div>
					}
				>
					<div class="space-y-3">
						<For each={items()}>
							{(item, index) => (
								<fieldset class="border border-border bg-card p-4">
									<legend class="px-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
										{String(index() + 1).padStart(2, "0")} · {item.topic}
									</legend>
									<p class="text-sm font-medium">{formOf(item).stem}</p>

									<div class="mt-2 space-y-1">
										<For each={formOf(item).options}>
											{(option) => (
												<label class="flex cursor-pointer items-start gap-2 border border-border/60 px-2 py-1.5 text-xs hover:bg-accent">
													<input
														type="radio"
														name={`${props.form}-${item.id}`}
														value={option.id}
														checked={draftOf(item.id).optionId === option.id}
														onChange={() => updateDraft(item.id, { optionId: option.id })}
														class="mt-0.5 accent-[var(--color-primary)]"
													/>
													<span>{option.text}</span>
												</label>
											)}
										</For>
									</div>

									<div class="mt-2 flex flex-wrap items-center gap-2">
										<span class="text-[11px] text-muted-foreground">How sure are you?</span>
										<button
											type="button"
											aria-label={`${item.topic}: I'm sure`}
											aria-pressed={draftOf(item.id).confidence === "confident"}
											onClick={() => updateDraft(item.id, { confidence: "confident" })}
											class="border px-2 py-0.5 text-[11px]"
											classList={{
												"border-primary bg-primary/10 text-primary": draftOf(item.id).confidence === "confident",
												"border-border text-muted-foreground hover:bg-accent": draftOf(item.id).confidence !== "confident",
											}}
										>
											I'm sure
										</button>
										<button
											type="button"
											aria-label={`${item.topic}: not sure`}
											aria-pressed={draftOf(item.id).confidence === "unsure"}
											onClick={() => updateDraft(item.id, { confidence: "unsure" })}
											class="border px-2 py-0.5 text-[11px]"
											classList={{
												"border-warning/60 bg-warning/10 text-foreground": draftOf(item.id).confidence === "unsure",
												"border-border text-muted-foreground hover:bg-accent": draftOf(item.id).confidence !== "unsure",
											}}
										>
											Not sure
										</button>
									</div>
								</fieldset>
							)}
						</For>
					</div>

					<div class="mt-4 flex flex-wrap items-center gap-3">
						<button
							type="button"
							onClick={() => void submit()}
							disabled={busy() || answered() !== items().length}
							class="h-9 bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
						>
							{busy() ? "Scoring…" : isPre() ? "Submit pre-test" : "Submit post-test"}
						</button>
						<span class="font-mono text-[11px] text-muted-foreground">
							{answered()}/{items().length} answered
						</span>
						<button
							type="button"
							onClick={() => void generate()}
							disabled={busy()}
							class="ml-auto h-8 border border-border px-2 text-[11px] text-muted-foreground hover:bg-accent disabled:opacity-40"
						>
							Re-draft items
						</button>
					</div>
				</Show>
			</Show>
		</div>
	);
}

function fallbackPanel(message: string, label: string, step: number) {
	return (
		<div class="border border-border bg-card p-4">
			<p class="text-sm text-muted-foreground">{message}</p>
			<button
				type="button"
				onClick={() => store.setStep(step)}
				class="mt-3 h-9 border border-border px-3 text-sm hover:bg-accent"
			>
				{label}
			</button>
		</div>
	);
}
