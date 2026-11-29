import { type JSX } from "solid-js";
import Wordmark from "~/components/landing/Wordmark";
import { FOCUS_RING } from "~/components/landing/SectionIntro";
import { cn } from "~/lib/cn";

/**
 * Shared frame for `/sign-in` and `/sign-up`: one centred column on the landing background,
 * so the brand reads as continuous with the marketing page without loading its bundle.
 */
export default function AuthLayout(props: {
	title: string;
	description: string;
	/** The form itself. */
	children: JSX.Element;
	/** Cross-link to the other auth page. */
	footer: JSX.Element;
}) {
	return (
		<div class="flex min-h-dvh flex-col bg-bg">
			<header class="mx-auto flex h-16 w-full max-w-6xl items-center px-5 md:px-8">
				<a href="/" aria-label="bingung.id, back to the landing page" class={cn("group rounded-lg", FOCUS_RING)}>
					<Wordmark />
				</a>
			</header>

			<main class="flex flex-1 items-start justify-center px-5 pb-20 md:items-center md:pb-16">
				<div class="w-full max-w-sm">
					<h1 class="font-display text-3xl font-bold tracking-tight text-ink text-balance">{props.title}</h1>
					<p class="mt-2 text-sm leading-relaxed text-muted">{props.description}</p>
					<div class="mt-6">{props.children}</div>
					<p class="mt-6 text-sm text-muted">{props.footer}</p>
				</div>
			</main>
		</div>
	);
}

/** One-line error under a field or above a submit button. */
export function FormError(props: { children?: JSX.Element }) {
	return (
		<p role="alert" aria-live="polite" class="text-sm leading-snug text-miscon">
			{props.children}
		</p>
	);
}
