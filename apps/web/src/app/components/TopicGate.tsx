import { For, Show, createSignal } from "solid-js";
import Sparkles from "lucide-solid/icons/sparkles";
import type { TopicAnalysisReply, TopicChoice, TopicSummary } from "@/lib/ingest";

/**
 * The topic gate question: the material mixes subjects, so which ones should the map cover?
 *
 * Design decisions that are not cosmetic:
 *  - Every topic is a switch, on or off, with the AI recommendation pre-selected. A learner who does
 *    not know what to pick presses "Use the recommendation" and continues; one who does can change it.
 *  - A topic that is off shows *why* in the recommendation's words ("rekursi dan normalisasi basis
 *    data adalah topik berbeda"), never a bare disabled row: the question has to teach the choice.
 *  - The build button states what will be mapped ("Map 2 topics"), so the learner never wonders
 *    whether the off topics are gone or just hidden.
 *  - At least one topic must stay on: a build with no subject is not a build.
 */

type Props = {
	analysis: TopicAnalysisReply;
	busy: boolean;
	/** What the server will do with the choice; also summarised on the button. */
	onConfirm: (choice: TopicChoice) => void;
	onCancel: () => void;
};

export default function TopicGate(props: Props) {
	const initial = () => {
		const recommended = props.analysis.recommendation.topicIds;
		return new Set(recommended.length > 0 ? recommended : props.analysis.topics.map((topic) => topic.id));
	};
	const [selected, setSelected] = createSignal<Set<string>>(initial());

	const isOn = (topic: TopicSummary) => selected().has(topic.id);
	const count = () => props.analysis.topics.filter(isOn).length;

	function toggle(topic: TopicSummary) {
		const next = new Set(selected());
		if (next.has(topic.id)) {
			// The last one cannot be switched off: there has to be something to map.
			if (next.size === 1) return;
			next.delete(topic.id);
		} else {
			next.add(topic.id);
		}
		setSelected(next);
	}

	function useRecommendation() {
		const recommended = props.analysis.recommendation.topicIds;
		setSelected(new Set(recommended.length > 0 ? recommended : props.analysis.topics.map((topic) => topic.id)));
	}

	function confirm() {
		const ids = props.analysis.topics.filter(isOn).map((topic) => topic.id);
		props.onConfirm({ topicIds: ids, topicTitles: props.analysis.topics.filter((t) => ids.includes(t.id)).map((t) => t.title) });
	}

	const mismatch = () => {
		const sep = props.analysis.separation;
		if (!sep) return null;
		const a = props.analysis.topics.find((topic) => topic.id === sep.a);
		const b = props.analysis.topics.find((topic) => topic.id === sep.b);
		return a && b ? { a, b, why: sep.why, relation: sep.relation } : null;
	};

	const sourceLabel = (ids: string[]) => (ids.length > 0 ? ids.join(", ") : "—");

	return (
		<div class="border border-primary/40 bg-primary/5">
			<div class="flex items-start gap-2 border-b border-primary/20 px-4 py-3">
				<Sparkles size={15} stroke-width={2} class="mt-0.5 shrink-0 text-primary" />
				<div class="text-sm">
					<p class="font-heading font-semibold">This material covers more than one topic</p>
					<Show when={mismatch()}>
						{(m) => (
							<p class="mt-1 text-[11px] leading-relaxed text-muted-foreground">
								<span class="font-medium text-foreground">{m().a.title}</span> and{" "}
								<span class="font-medium text-foreground">{m().b.title}</span>{" "}
								{m().relation === "unrelated" ? "are not related" : "belong to different sessions"}
								{m().why ? ` — ${m().why}` : "."} Choose what you want the map to cover.
							</p>
						)}
					</Show>
				</div>
			</div>

			<ul class="divide-y divide-border">
				<For each={props.analysis.topics}>
					{(topic) => (
						<li>
							<label
								class="flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors hover:bg-accent/50"
								classList={{ "opacity-60": !isOn(topic) }}
							>
								{/* A real checkbox, styled as a switch: keyboard and screen readers work for free. */}
								<input
									type="checkbox"
									role="switch"
									checked={isOn(topic)}
									onChange={() => toggle(topic)}
									class="mt-0.5 size-4 shrink-0 accent-[oklch(0.525_0.223_3.958)]"
									aria-label={`Map topic: ${topic.title}`}
								/>
								<span class="min-w-0 flex-1">
									<span class="flex flex-wrap items-baseline gap-2">
										<span class="text-sm font-medium">{topic.title}</span>
										<span class="font-mono text-[10px] tabular-nums text-muted-foreground">
											{Math.round(topic.weight * 100)}% · {sourceLabel(topic.sources)}
										</span>
										<Show when={topic.recommended}>
											<span class="border border-primary/40 px-1 font-mono text-[9px] uppercase tracking-wider text-primary">
												AI pick
											</span>
										</Show>
									</span>
									<Show when={topic.summary}>
										<span class="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
											{topic.summary}
										</span>
									</Show>
									<Show when={!isOn(topic) && topic.reason}>
										<span class="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
											Left out: {topic.reason}
										</span>
									</Show>
								</span>
							</label>
						</li>
					)}
				</For>
			</ul>

			<div class="border-t border-primary/20 px-4 py-3">
				<Show when={props.analysis.recommendation.label}>
					<p class="mb-3 text-[11px] leading-relaxed text-muted-foreground">
						<span class="font-medium text-foreground">AI recommendation:</span>{" "}
						{props.analysis.recommendation.label}
						<Show when={props.analysis.recommendation.reason}>
							{" — "}
							{props.analysis.recommendation.reason}
						</Show>
					</p>
				</Show>

				<div class="flex flex-wrap items-center gap-2">
					<button
						type="button"
						onClick={confirm}
						disabled={props.busy || count() === 0}
						class="h-9 bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
					>
						{props.busy
							? "Building map…"
							: `Map ${count()} topic${count() === 1 ? "" : "s"}${props.analysis.topics.length > count() ? ` (leaves out ${props.analysis.topics.length - count()})` : ""}`}
					</button>
					<button
						type="button"
						onClick={useRecommendation}
						disabled={props.busy}
						class="h-9 border border-border px-3 text-sm hover:bg-accent disabled:opacity-50"
					>
						Use the recommendation
					</button>
					<button
						type="button"
						onClick={() => props.onCancel()}
						disabled={props.busy}
						class="h-9 px-3 text-sm text-muted-foreground hover:text-foreground disabled:opacity-50"
					>
						Back
					</button>
				</div>
			</div>
		</div>
	);
}
