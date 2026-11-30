import { A } from "@solidjs/router";
import { Show, createSignal } from "solid-js";
import AuthLayout, { FormError } from "~/components/layout/AuthLayout";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { authClient } from "~/lib/auth-client";

/**
 * `/forgot-password` — asks Better Auth for a reset token.
 *
 * There is no mail server on this deployment, so the link is written to the API's log
 * (see `sendResetPassword` in `apps/api/src/lib/auth.ts`). The page says that outright
 * instead of promising an email that will never arrive.
 */
export default function ForgotPassword() {
	const [pending, setPending] = createSignal(false);
	const [sent, setSent] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const email = String(new FormData(form).get("email") ?? "").trim();

		setPending(true);
		setError(null);
		const result = await authClient.requestPasswordReset({
			email,
			// The API redirects the link to this page with `?token=` attached.
			redirectTo: `${location.origin}/reset-password`,
		});
		setPending(false);

		if (result.error) {
			setError(result.error.message ?? "Could not start the reset. Try again.");
			return;
		}
		setSent(true);
	}

	return (
		<AuthLayout
			title="Reset your password"
			description="We create a one-hour link for the account's email address."
			footer={
				<>
					Remembered it?{" "}
					<A href="/sign-in" class="font-medium text-brand-ink underline-offset-4 hover:underline">
						Back to sign in
					</A>
				</>
			}
		>
			<Show
				when={!sent()}
				fallback={
					<div class="flex flex-col gap-3">
						<p role="status" class="text-sm leading-relaxed text-ink">
							If that address has an account, a reset link is now valid for one hour.
						</p>
						<p class="rounded-lg border border-line bg-surface p-3 text-sm leading-relaxed text-muted">
							This deployment has no mail server, so nothing is emailed: the link is printed in the
							API server log. Ask the person running it, or find the{" "}
							<code class="rounded bg-bg px-1 py-0.5 font-mono text-xs">[auth] password reset link</code>{" "}
							line.
						</p>
					</div>
				}
			>
				<form onSubmit={submit} class="flex flex-col gap-4">
					<div class="flex flex-col gap-1.5">
						<Label for="email">Email</Label>
						<Input
							id="email"
							name="email"
							type="email"
							autocomplete="email"
							required
							placeholder="you@student.itb.ac.id"
						/>
					</div>

					<Show when={error()}>{(message) => <FormError>{message()}</FormError>}</Show>

					<Button type="submit" variant="brand" size="lg" disabled={pending()} class="mt-1 w-full">
						{pending() ? "Creating the link…" : "Create a reset link"}
					</Button>
				</form>
			</Show>
		</AuthLayout>
	);
}
