import { For, Show, createSignal } from "solid-js";

/**
 * The gate: the material covers more than one subject, so ask which one to map.
 *
 * Every topic is a switch, and the model's recommendation arrives already selected, so a learner
 * who does not know what to pick is one click from continuing. A topic the learner drops states
 * why in the model's own words — "rekursi menjelaskan caranya, Big O biayanya" — because "remove"
 * without a reason is a guess, not a decision.
 */

export type GateTopic = {
	id: string;
	title: string;
	summary: string;
	recommended: boolean;
	reason: string;
	weight: number;
};

export type GateAnalysis = {
	topics: GateTopic[];
	recommendation: { topicIds: string[]; label: string; reason: string };
	separation: { a: string; b: string; relation: string; why: string } | null;
};

export default function TopicGate(props: {
	analysis: GateAnalysis;
	busy: boolean;
	onCancel: () => void;
	onConfirm: (titles: string[]) => void;
}) {
	const [selected, setSelected] = createSignal<string[]>(props.analysis.recommendation.topicIds);

	const toggle = (id: string) => {
		setSelected((current) =>
			current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
		);
	};

	const kept = () => props.analysis.topics.filter((topic) => selected().includes(topic.id));

	return (
		<section class="rounded-xl border border-line bg-surface p-5">
			<h3 class="font-display text-lg font-semibold text-ink">Which topic should the map cover?</h3>
			<p class="mt-1 text-sm leading-relaxed text-muted">
				This material covers more than one subject. A concept map of one session cannot hold all of
				them, so pick what you want to be tested on. You can map the rest afterwards.
			</p>

			<Show when={props.analysis.separation}>
				{(sep) => (
					<p class="mt-3 rounded-lg border border-line bg-ink/[0.03] px-3 py-2 text-xs leading-relaxed text-muted">
						{sep().why}
					</p>
				)}
			</Show>

			<ul class="mt-4 flex flex-col gap-2">
				<For each={props.analysis.topics}>
					{(topic) => {
						const on = () => selected().includes(topic.id);
						return (
							<li>
								<button
									type="button"
									onClick={() => toggle(topic.id)}
									aria-pressed={on()}
									class="flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-left transition"
									classList={{
										"border-primary bg-primary/[0.06]": on(),
										"border-line bg-transparent hover:border-ink/20": !on(),
									}}
								>
									<span
										class="mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition"
										classList={{ "bg-primary": on(), "bg-ink/15": !on() }}
										aria-hidden="true"
									>
										<span
											class="h-4 w-4 rounded-full bg-white shadow-sm transition-transform"
											classList={{ "translate-x-4": on(), "translate-x-0": !on() }}
										/>
									</span>
									<span class="min-w-0">
										<span class="flex flex-wrap items-baseline gap-2">
											<span class="text-sm font-medium text-ink">{topic.title}</span>
											<Show when={topic.recommended}>
												<span class="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-primary">
													Recommended
												</span>
											</Show>
											<span class="text-[11px] text-muted">
												{Math.round(topic.weight * 100)}% of the material
											</span>
										</span>
										<span class="mt-1 block text-xs leading-relaxed text-muted">{topic.summary}</span>
										<Show when={!topic.recommended && topic.reason}>
											<span class="mt-1 block text-[11px] leading-relaxed text-muted">
												{topic.reason}
											</span>
										</Show>
									</span>
								</button>
							</li>
						);
					}}
				</For>
			</ul>

			<div class="mt-4 flex flex-wrap items-center gap-3">
				<button
					type="button"
					disabled={props.busy || selected().length === 0}
					onClick={() => props.onConfirm(kept().map((topic) => topic.title))}
					class="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white transition hover:bg-ink/90 disabled:opacity-40"
				>
					{props.busy
						? "Building…"
						: `Map ${kept().length} topic${kept().length === 1 ? "" : "s"}`}
				</button>
				<button
					type="button"
					onClick={() => setSelected(props.analysis.recommendation.topicIds)}
					class="rounded-lg border border-line px-3 py-2 text-sm text-ink transition hover:border-ink/20"
				>
					{`Use the recommendation: ${props.analysis.recommendation.label}`}
				</button>
				<button
					type="button"
					onClick={props.onCancel}
					class="ml-auto text-sm text-muted underline underline-offset-4 hover:text-ink"
				>
					Map everything anyway
				</button>
			</div>
		</section>
	);
}
