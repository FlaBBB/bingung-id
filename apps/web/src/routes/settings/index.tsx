import { A } from "@solidjs/router";
import KeyRound from "lucide-solid/icons/key-round";
import { Show, createSignal } from "solid-js";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { authClient } from "~/lib/auth-client";
import { FormError } from "~/components/layout/AuthLayout";

/**
 * `/settings` — the account's own controls. Slice 1 of this page is the password; the
 * data section (delete runs, delete account) lives below it.
 *
 * Nothing here is optimistic: the server answers, then the page says what happened.
 */

function passwordMessage(error: { code?: string; message?: string }): string {
	switch (error.code) {
		case "INVALID_PASSWORD":
			return "That current password is wrong.";
		case "PASSWORD_TOO_SHORT":
			return "Use at least 8 characters for the new password.";
		case "CREDENTIAL_ACCOUNT_NOT_FOUND":
			return "This account has no password to change.";
		default:
			return error.message ?? "Could not change the password. Try again.";
	}
}

export default function Settings() {
	const session = authClient.useSession();
	const [pending, setPending] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const [done, setDone] = createSignal(false);

	async function changePassword(event: SubmitEvent) {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const data = new FormData(form);
		const currentPassword = String(data.get("current") ?? "");
		const newPassword = String(data.get("next") ?? "");
		const confirm = String(data.get("confirm") ?? "");

		setError(null);
		setDone(false);
		if (newPassword !== confirm) {
			setError("The two new passwords do not match.");
			return;
		}
		if (newPassword === currentPassword) {
			setError("The new password is the same as the current one.");
			return;
		}

		setPending(true);
		// Every other session dies with the old password: a change is also a lock-out.
		const result = await authClient.changePassword({
			currentPassword,
			newPassword,
			revokeOtherSessions: true,
		});
		setPending(false);

		if (result.error) {
			setError(passwordMessage(result.error));
			return;
		}
		form.reset();
		setDone(true);
	}

	return (
		<div class="flex flex-col gap-6">
			<div>
				<h1 class="font-display text-2xl font-bold tracking-tight text-ink">Settings</h1>
				<p class="mt-1 text-sm text-muted">Your account, and what this server keeps about it.</p>
			</div>

			<Card>
				<CardHeader>
					<CardTitle class="flex items-center gap-2">
						<KeyRound class="size-4 text-muted" />
						Password
					</CardTitle>
					<CardDescription>
						Signed in as {session().data?.user.email ?? "your account"}. Changing the password signs
						out every other device.
					</CardDescription>
				</CardHeader>
				<CardContent>
					<form onSubmit={changePassword} class="flex max-w-sm flex-col gap-4">
						<div class="flex flex-col gap-1.5">
							<Label for="current">Current password</Label>
							<Input
								id="current"
								name="current"
								type="password"
								autocomplete="current-password"
								required
							/>
						</div>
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
						<Show when={done()}>
							<p role="status" aria-live="polite" class="text-sm text-mastery">
								Password changed. Other devices were signed out.
							</p>
						</Show>

						<Button type="submit" variant="brand" disabled={pending()} class="self-start">
							{pending() ? "Saving…" : "Change password"}
						</Button>
					</form>
				</CardContent>
			</Card>

			<p class="text-sm text-muted">
				Forgot the current one?{" "}
				<A href="/forgot-password" class="font-medium text-brand-ink underline-offset-4 hover:underline">
					Request a reset link
				</A>
				.
			</p>
		</div>
	);
}
