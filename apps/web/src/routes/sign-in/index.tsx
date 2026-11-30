import { A, useNavigate } from "@solidjs/router";
import { createSignal, Show } from "solid-js";
import AuthLayout, { FormError } from "~/components/layout/AuthLayout";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { authClient } from "~/lib/auth-client";

function messageFor(error: { code?: string; message?: string; status?: number }): string {
	if (error.code === "INVALID_EMAIL_OR_PASSWORD") return "That email and password do not match an account.";
	if (error.status === 429) return "Too many attempts. Wait a minute and try again.";
	return error.message ?? "Could not sign in. Try again.";
}

export default function SignIn() {
	const navigate = useNavigate();
	const [pending, setPending] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const data = new FormData(form);

		setPending(true);
		setError(null);
		const result = await authClient.signIn.email({
			email: String(data.get("email") ?? "").trim(),
			password: String(data.get("password") ?? ""),
		});
		setPending(false);

		if (result.error) {
			setError(messageFor(result.error));
			return;
		}
		navigate("/dashboard", { replace: true });
	}

	return (
		<AuthLayout
			title="Sign in"
			description="Your sessions and results, kept between visits."
			footer={
				<>
					New here?{" "}
					<A href="/sign-up" class="font-medium text-brand-ink underline-offset-4 hover:underline">
						Create an account
					</A>
				</>
			}
		>
			<form onSubmit={submit} class="flex flex-col gap-4">
				<div class="flex flex-col gap-1.5">
					<Label for="email">Email</Label>
					<Input id="email" name="email" type="email" autocomplete="email" required placeholder="you@student.itb.ac.id" />
				</div>

				<div class="flex flex-col gap-1.5">
					<div class="flex items-baseline justify-between gap-2">
						<Label for="password">Password</Label>
						<A
							href="/forgot-password"
							class="text-xs font-medium text-muted underline-offset-4 hover:text-brand-ink hover:underline"
						>
							Forgot it?
						</A>
					</div>
					<Input
						id="password"
						name="password"
						type="password"
						autocomplete="current-password"
						required
						placeholder="Your password"
					/>
				</div>

				<Show when={error()}>{(message) => <FormError>{message()}</FormError>}</Show>

				<Button type="submit" variant="brand" size="lg" disabled={pending()} class="mt-1 w-full">
					{pending() ? "Signing in…" : "Sign in"}
				</Button>
			</form>
		</AuthLayout>
	);
}
