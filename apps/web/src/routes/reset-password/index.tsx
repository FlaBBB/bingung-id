import { A, useNavigate, useSearchParams } from "@solidjs/router";
import { Show, createSignal } from "solid-js";
import AuthLayout, { FormError } from "~/components/layout/AuthLayout";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { authClient } from "~/lib/auth-client";

/**
 * `/reset-password?token=…` — the page the reset link lands on. The token is single-use
 * and expires after an hour (`resetPasswordTokenExpiresIn` in the API's auth config).
 *
 * An expired or already-used token reaches this page as `?error=INVALID_TOKEN`, which the
 * API adds when it refuses the redirect.
 */
export default function ResetPassword() {
	const navigate = useNavigate();
	const [params] = useSearchParams();
	const token = () => (typeof params.token === "string" ? params.token : null);

	const [pending, setPending] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const value = token();
		if (!value) return;
		const form = event.currentTarget as HTMLFormElement;
		const data = new FormData(form);
		const newPassword = String(data.get("next") ?? "");
		const confirm = String(data.get("confirm") ?? "");

		setError(null);
		if (newPassword !== confirm) {
			setError("The two passwords do not match.");
			return;
		}

		setPending(true);
		const result = await authClient.resetPassword({ newPassword, token: value });
		setPending(false);

		if (result.error) {
			setError(
				result.error.code === "INVALID_TOKEN"
					? "That link has expired or was already used. Request a new one."
					: (result.error.message ?? "Could not set the password. Try again."),
			);
			return;
		}
		navigate("/sign-in", { replace: true });
	}

	return (
		<AuthLayout
			title="Set a new password"
			description="The link works once. Every other session is signed out when it is used."
			footer={
				<>
					<A href="/forgot-password" class="font-medium text-brand-ink underline-offset-4 hover:underline">
						Request a new link
					</A>
				</>
			}
		>
			<Show
				when={token()}
				fallback={
					<p class="rounded-lg border border-line bg-surface p-3 text-sm leading-relaxed text-muted">
						This page needs a reset link. Open the one that was created for your account, or{" "}
						<A href="/forgot-password" class="font-medium text-brand-ink underline-offset-4 hover:underline">
							request another
						</A>
						.
					</p>
				}
			>
				<form onSubmit={submit} class="flex flex-col gap-4">
					<div class="flex flex-col gap-1.5">
						<Label for="next">New password</Label>
						<Input id="next" name="next" type="password" autocomplete="new-password" required minLength={8} />
					</div>
					<div class="flex flex-col gap-1.5">
						<Label for="confirm">Repeat the new password</Label>
						<Input
							id="confirm"
							name="confirm"
							type="password"
							autocomplete="new-password"
							required
							minLength={8}
						/>
					</div>

					<Show when={error()}>{(message) => <FormError>{message()}</FormError>}</Show>

					<Button type="submit" variant="brand" size="lg" disabled={pending()} class="mt-1 w-full">
						{pending() ? "Saving…" : "Set password"}
					</Button>
				</form>
			</Show>
		</AuthLayout>
	);
}
