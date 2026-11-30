import { A, useNavigate } from "@solidjs/router";
import KeyRound from "lucide-solid/icons/key-round";
import Trash from "lucide-solid/icons/trash";
import UserX from "lucide-solid/icons/user-x";
import { Show, createSignal, onMount } from "solid-js";
import { FormError } from "~/components/layout/AuthLayout";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { authClient } from "~/lib/auth-client";
import { deleteRuns, fetchProgress } from "~/lib/progress";

/**
 * `/settings` — the account's own controls: password, the runs it holds, and the account
 * itself.
 *
 * Nothing here is optimistic. Each destructive action asks once in place (no browser
 * `confirm()`, which a test or a screenshot cannot see), the server answers, and the page
 * says what actually happened — including how many rows it removed.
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

function deleteMessage(error: { code?: string; message?: string }): string {
	switch (error.code) {
		case "INVALID_PASSWORD":
			return "That password is wrong. Nothing was deleted.";
		case "CREDENTIAL_ACCOUNT_NOT_FOUND":
			return "This account has no password, so it cannot be deleted from here.";
		case "SESSION_EXPIRED":
			return "This session is too old to delete the account. Sign in again, then retry.";
		default:
			return error.message ?? "Could not delete the account. Try again.";
	}
}

export default function Settings() {
	const session = authClient.useSession();
	const navigate = useNavigate();

	const [pending, setPending] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const [done, setDone] = createSignal(false);

	const [runCount, setRunCount] = createSignal<number | null>(null);
	const [confirmRuns, setConfirmRuns] = createSignal(false);
	const [runsPending, setRunsPending] = createSignal(false);
	const [runsMessage, setRunsMessage] = createSignal<string | null>(null);
	const [runsError, setRunsError] = createSignal<string | null>(null);

	const [confirmAccount, setConfirmAccount] = createSignal(false);
	const [accountPending, setAccountPending] = createSignal(false);
	const [accountError, setAccountError] = createSignal<string | null>(null);

	onMount(async () => {
		try {
			const summary = await fetchProgress();
			setRunCount(summary.runs.length);
		} catch {
			// A count that failed to load is not a reason to hide the button; the delete
			// response still reports what it removed.
			setRunCount(null);
		}
	});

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

	async function removeRuns() {
		setRunsError(null);
		setRunsMessage(null);
		setRunsPending(true);
		try {
			const deleted = await deleteRuns();
			setRunCount(0);
			setConfirmRuns(false);
			setRunsMessage(
				deleted === 0
					? "There were no sessions left to delete."
					: `Deleted ${deleted} session${deleted === 1 ? "" : "s"}. Your account and password are unchanged.`,
			);
		} catch {
			setRunsError("Could not delete the sessions. Nothing was removed — try again.");
		} finally {
			setRunsPending(false);
		}
	}

	async function removeAccount(event: SubmitEvent) {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const password = String(new FormData(form).get("password") ?? "");
		setAccountError(null);
		setAccountPending(true);
		const result = await authClient.deleteUser({ password });
		setAccountPending(false);
		if (result.error) {
			setAccountError(deleteMessage(result.error));
			return;
		}
		// The server cleared the session cookie with the response; the landing page is the
		// only place left to stand.
		await navigate("/", { replace: true });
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

			<Card data-testid="delete-runs">
				<CardHeader>
					<CardTitle class="flex items-center gap-2">
						<Trash class="size-4 text-muted" />
						Your sessions
					</CardTitle>
					<CardDescription>
						<Show when={runCount() !== null} fallback={"Every finished session stored on this account."}>
							{runCount() === 0
								? "No finished session is stored on this account."
								: `${runCount()} finished session${runCount() === 1 ? "" : "s"} stored on this account.`}
						</Show>{" "}
						Deleting them removes every session, its answers and its map attempts. Your account,
						password and class memberships stay.
					</CardDescription>
				</CardHeader>
				<CardContent class="flex flex-col gap-3">
					<Show when={runsError()}>{(message) => <FormError>{message()}</FormError>}</Show>
					<Show when={runsMessage()}>
						<p role="status" aria-live="polite" class="text-sm text-mastery">
							{runsMessage()}
						</p>
					</Show>

					<Show
						when={confirmRuns()}
						fallback={
							<Button
								variant="outline"
								disabled={runsPending() || runCount() === 0}
								onClick={() => setConfirmRuns(true)}
								class="self-start"
							>
								Delete my sessions
							</Button>
						}
					>
						<p class="text-sm text-ink">
							Delete {runCount() === 1 ? "this session" : `all ${runCount() ?? ""} sessions`}? This cannot
							be undone.
						</p>
						<div class="flex flex-wrap items-center gap-2">
							<Button variant="brand" disabled={runsPending()} onClick={removeRuns}>
								{runsPending() ? "Deleting…" : "Yes, delete them"}
							</Button>
							<Button variant="ghost" disabled={runsPending()} onClick={() => setConfirmRuns(false)}>
								Cancel
							</Button>
						</div>
					</Show>
				</CardContent>
			</Card>

			<Card data-testid="delete-account" class="border-miscon/40">
				<CardHeader>
					<CardTitle class="flex items-center gap-2">
						<UserX class="size-4 text-miscon" />
						Delete account
					</CardTitle>
					<CardDescription>
						Removes the account and everything tied to it: every session (<code>lesson_run</code>), the
						model calls it used (<code>llm_usage</code>), the maps and item sets the server kept for it
						(<code>lesson_session</code>), and any class it owns or joined (<code>class</code>,{" "}
						<code>class_member</code>). Nothing is kept for later and this cannot be undone.
					</CardDescription>
				</CardHeader>
				<CardContent class="flex flex-col gap-3">
					<Show
						when={confirmAccount()}
						fallback={
							<Button variant="outline" onClick={() => setConfirmAccount(true)} class="self-start">
								Delete my account
							</Button>
						}
					>
						<form onSubmit={removeAccount} class="flex max-w-sm flex-col gap-3">
							<div class="flex flex-col gap-1.5">
								<Label for="delete-password">Password</Label>
								<Input
									id="delete-password"
									name="password"
									type="password"
									autocomplete="current-password"
									required
								/>
								<p class="text-xs text-muted">
									Confirm with the password you sign in with — the account is deleted in the same
									request.
								</p>
							</div>
							<Show when={accountError()}>{(message) => <FormError>{message()}</FormError>}</Show>
							<div class="flex flex-wrap items-center gap-2">
								<Button type="submit" variant="brand" disabled={accountPending()}>
									{accountPending() ? "Deleting…" : "Delete account for good"}
								</Button>
								<Button
									variant="ghost"
									disabled={accountPending()}
									onClick={() => {
										setConfirmAccount(false);
										setAccountError(null);
									}}
								>
									Cancel
								</Button>
							</div>
						</form>
					</Show>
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
