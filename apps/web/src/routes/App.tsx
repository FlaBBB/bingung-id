import { A, Navigate, Route, Router, type RouteSectionProps } from "@solidjs/router";
import { type JSX, Show } from "solid-js";
import DashboardShell from "~/components/layout/DashboardShell";
import { Skeleton } from "~/components/ui/separator";
import { authClient } from "~/lib/auth-client";
import Classes from "~/routes/classes";
import Dashboard from "~/routes/dashboard";
import ForgotPassword from "~/routes/forgot-password";
import ConceptMaps from "~/routes/maps";
import SavedMap from "~/routes/maps/[id]";
import NewMap from "~/routes/maps/new";
import ResetPassword from "~/routes/reset-password";
import Settings from "~/routes/settings";
import SignIn from "~/routes/sign-in";
import SignUp from "~/routes/sign-up";

/**
 * Router for everything behind an account: `/sign-in`, `/sign-up`, `/dashboard`.
 * It is its own bundle (see `src/main.tsx`), so the landing page and the `/app` prototype
 * never pay for the auth client or the router.
 *
 * `explicitLinks` is load-bearing: `/` and `/app` are separate documents with their own
 * entries, so the router must only intercept the `<A>` links it renders and leave every
 * plain `<a href="/…">` to the browser.
 */

/** Held for exactly one `/get-session` round trip, which is a single request. */
function SessionLoading() {
	return (
		<div class="mx-auto flex w-full max-w-5xl flex-col gap-3 px-5 py-10">
			<Skeleton class="h-7 w-56" />
			<Skeleton class="h-32 w-full" />
			<Skeleton class="h-32 w-full" />
		</div>
	);
}

function Guarded(props: { children?: JSX.Element }) {
	const session = authClient.useSession();
	return (
		<Show when={!session().isPending} fallback={<SessionLoading />}>
			<Show when={session().data} fallback={<Navigate href="/sign-in" />}>
				{props.children}
			</Show>
		</Show>
	);
}

function DashboardLayout(props: RouteSectionProps) {
	return (
		<Guarded>
			<DashboardShell>{props.children}</DashboardShell>
		</Guarded>
	);
}

function NotFound() {
	return (
		<div class="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg px-5 text-center">
			<p class="font-display text-2xl font-bold text-ink">That page does not exist.</p>
			<A href="/dashboard" class="text-sm font-medium text-brand-ink underline-offset-4 hover:underline">
				Back to your dashboard
			</A>
		</div>
	);
}

export default function App() {
	return (
		<Router explicitLinks>
			<Route path="/sign-in" component={SignIn} />
			<Route path="/sign-up" component={SignUp} />
			<Route path="/forgot-password" component={ForgotPassword} />
			<Route path="/reset-password" component={ResetPassword} />
			<Route path="/dashboard" component={DashboardLayout}>
				<Route component={Dashboard} />
			</Route>
			<Route path="/settings" component={DashboardLayout}>
				<Route component={Settings} />
			</Route>
			<Route path="/classes" component={DashboardLayout}>
				<Route component={Classes} />
			</Route>
			<Route path="/maps" component={DashboardLayout}>
				<Route component={ConceptMaps} />
			</Route>
			{/* A run owns the whole viewport: its own stepper replaces the dashboard rail. */}
			<Route path="/maps/new" component={Guarded}>
				<Route component={NewMap} />
			</Route>
			<Route path="/maps/:id" component={Guarded}>
				<Route component={SavedMap} />
			</Route>
			<Route path="*" component={NotFound} />
		</Router>
	);
}
