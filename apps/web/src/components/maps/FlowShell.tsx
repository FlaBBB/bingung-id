import { A } from "@solidjs/router";
import ArrowLeft from "lucide-solid/icons/arrow-left";
import Check from "lucide-solid/icons/check";
import { For, type JSX, Show } from "solid-js";
import { FOCUS_RING } from "~/components/landing/SectionIntro";
import { cn } from "~/lib/cn";
import { STEPS, type Flow } from "~/lib/flow";

/**
 * Frame for the create/reopen flow.
 *
 * The prototype puts its stepper in a top bar over a crimson theme; here the same five steps
 * sit on the account surface (paper background, display headings, rounded cards) so a learner
 * moving from `/sign-in` to `/maps` to a run never changes visual language.
 *
 * The stepper is a real tab list: every reachable step is a button, completed steps carry a
 * check, and an unreachable one is disabled with the reason in `title` rather than hidden —
 * a step that silently disappears reads as a bug.
 */
export default function FlowShell(props: {
	flow: Flow;
	children: JSX.Element;
	/** Shown under the heading, above the step content. */
	subtitle?: string;
	/** Replaces the default "New concept map" title once a run has a name. */
	heading?: string;
	/** The board owns the viewport: no page padding, no max width, its own scroll. */
	bleed?: boolean;
}) {
	const current = () => props.flow.step();
	const done = (index: number) => index < current() && props.flow.canOpen(index + 1);

	return (
		<div class={props.bleed ? "flex h-dvh flex-col bg-bg" : "min-h-dvh bg-bg"}>
			<header
				class="z-30 shrink-0 border-b border-line bg-bg/85 backdrop-blur"
				classList={{ "sticky top-0": !props.bleed }}
			>
				<div class="mx-auto w-full max-w-4xl px-5 pt-4 md:px-8">
					<div class="flex items-center gap-3">
						<A
							href="/maps"
							class={cn(
								"inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-muted transition-colors hover:text-ink",
								FOCUS_RING,
							)}
						>
							<ArrowLeft class="size-4" />
							Concept maps
						</A>
						<span class="ml-auto font-mono text-xs tabular-nums text-muted">
							Step {current() + 1} of {STEPS.length}
						</span>
					</div>

					<div class="mt-3 flex items-baseline justify-between gap-3">
						<h1 class="min-w-0 truncate font-display text-xl font-bold tracking-tight text-ink">
							{props.heading ?? (props.flow.title() || "New concept map")}
						</h1>
						<Show when={props.flow.saving()}>
							<span class="shrink-0 text-xs text-muted">Saving…</span>
						</Show>
					</div>
					<Show when={props.subtitle}>
						<p class="mt-1 text-sm text-muted">{props.subtitle}</p>
					</Show>

					<nav aria-label="Steps" class="mt-4 -mb-px flex gap-1 overflow-x-auto">
						<For each={STEPS}>
							{(entry, index) => {
								const open = () => props.flow.canOpen(index());
								const active = () => current() === index();
								return (
									<button
										type="button"
										disabled={!open()}
										aria-current={active() ? "step" : undefined}
										title={open() ? entry.hint : "Finish the previous step first"}
										onClick={() => open() && props.flow.setStep(index() as 0 | 1 | 2 | 3 | 4)}
										class={cn(
											"flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm transition-colors",
											active()
												? "border-brand font-medium text-ink"
												: open()
													? "border-transparent text-muted hover:text-ink"
													: "cursor-not-allowed border-transparent text-muted/50",
											FOCUS_RING,
										)}
									>
										<span
											class={cn(
												"flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
												active()
													? "bg-brand text-white"
													: done(index())
														? "bg-mastery-soft text-mastery"
														: "bg-line/60 text-muted",
											)}
										>
											<Show when={done(index()) && !active()} fallback={index() + 1}>
												<Check class="size-3" />
											</Show>
										</span>
										{entry.label}
									</button>
								);
							}}
						</For>
					</nav>
				</div>
			</header>

			<main
				class="mx-auto w-full max-w-4xl px-5 py-8 md:px-8 md:py-10"
				classList={{ "!m-0 min-h-0 max-w-none flex-1 !p-0": props.bleed }}
			>
				<Show when={props.flow.error()}>
					{(message) => (
						<div
							role="alert"
							class="mb-5 rounded-xl border border-miscon/25 bg-miscon-soft px-4 py-3 text-sm text-miscon"
						>
							{message()}
						</div>
					)}
				</Show>
				{props.children}
			</main>
		</div>
	);
}
