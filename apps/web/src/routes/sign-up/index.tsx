import { A, useNavigate } from "@solidjs/router";
import { createSignal, For, Show } from "solid-js";
import AuthLayout, { FormError } from "~/components/layout/AuthLayout";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { authClient, type Role } from "~/lib/auth-client";
import { cn } from "~/lib/cn";

const ROLES: { value: Role; label: string; hint: string }[] = [
	{ value: "student", label: "Student", hint: "Track my own sessions and results." },
	{ value: "lecturer", label: "Lecturer", hint: "I run a class and want to see where it leaks." },
];

/** Server-side rejection messages, translated into what the person at the form can do. */
function messageFor(error: { code?: string; message?: string }): string {
	switch (error.code) {
		case "USER_ALREADY_EXISTS":
			return "That email already has an account. Sign in instead.";
		case "INVALID_EMAIL":
			return "That email address is not valid.";
		case "PASSWORD_TOO_SHORT":
			return "Use at least 8 characters for the password.";
		case "INVALID_ROLE":
			return "Pick student or lecturer.";
		default:
			return error.message ?? "Could not create the account. Try again.";
	}
}

export default function SignUp() {
	const navigate = useNavigate();
	const [pending, setPending] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const data = new FormData(form);
		const role: Role = data.get("role") === "lecturer" ? "lecturer" : "student";

		setPending(true);
		setError(null);
		const result = await authClient.signUp.email({
			name: String(data.get("name") ?? "").trim(),
			email: String(data.get("email") ?? "").trim(),
			password: String(data.get("password") ?? ""),
			role,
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
			title="Create your account"
			description="Your sessions and results, kept between visits."
			footer={
				<>
					Already have an account?{" "}
					<A href="/sign-in" class="font-medium text-brand-ink underline-offset-4 hover:underline">
						Sign in
					</A>
				</>
			}
		>
			<form onSubmit={submit} class="flex flex-col gap-4">
				<div class="flex flex-col gap-1.5">
					<Label for="name">Name</Label>
					<Input id="name" name="name" autocomplete="name" required maxlength={80} placeholder="Rani Putri" />
				</div>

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

				<div class="flex flex-col gap-1.5">
					<Label for="password">Password</Label>
					<Input
						id="password"
						name="password"
						type="password"
						autocomplete="new-password"
						required
						minlength={8}
						placeholder="At least 8 characters"
					/>
				</div>

				<fieldset class="flex flex-col gap-1.5">
					<legend class="mb-1.5 text-sm font-medium leading-none text-ink">I am a</legend>
					<div class="grid grid-cols-2 gap-2">
						<For each={ROLES}>
							{(role) => (
								<label
									class={cn(
										"flex cursor-pointer flex-col gap-1 rounded-lg border border-line bg-surface p-3 text-sm transition-colors",
										"has-checked:border-brand has-checked:bg-brand-soft",
										"has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
									)}
								>
									<span class="flex items-center gap-2 font-medium text-ink">
										<input
											type="radio"
											name="role"
											value={role.value}
											checked={role.value === "student"}
											class="size-3.5 accent-brand"
										/>
										{role.label}
									</span>
									<span class="text-xs leading-snug text-muted">{role.hint}</span>
								</label>
							)}
						</For>
					</div>
				</fieldset>

				<Show when={error()}>
					{(message) => <FormError>{message()}</FormError>}
				</Show>

				<Button type="submit" variant="brand" size="lg" disabled={pending()} class="mt-1 w-full">
					{pending() ? "Creating account…" : "Create account"}
				</Button>
			</form>
		</AuthLayout>
	);
}
