import { A, useLocation, useNavigate } from "@solidjs/router";
import ChevronDown from "lucide-solid/icons/chevron-down";
import LayoutDashboard from "lucide-solid/icons/layout-dashboard";
import LogOut from "lucide-solid/icons/log-out";
import Menu from "lucide-solid/icons/menu";
import Plus from "lucide-solid/icons/plus";
import SettingsIcon from "lucide-solid/icons/settings";
import Users from "lucide-solid/icons/users";
import X from "lucide-solid/icons/x";
import { type Component, type JSX, For, Show, createSignal } from "solid-js";
import Wordmark from "~/components/landing/Wordmark";
import PrototypeLink from "~/components/layout/PrototypeLink";
import { Avatar } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "~/components/ui/sheet";
import { authClient, type User } from "~/lib/auth-client";
import { cn } from "~/lib/cn";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

const NAV: { href: string; label: string; icon: Component<{ class?: string }> }[] = [
	{ href: "/dashboard", label: "Overview", icon: LayoutDashboard },
	{ href: "/classes", label: "Classes", icon: Users },
	{ href: "/app", label: "New session", icon: Plus },
	{ href: "/settings", label: "Settings", icon: SettingsIcon },
];

function roleLabel(role: User["role"]): string {
	return role === "lecturer" ? "Lecturer" : "Student";
}

/**
 * The dashboard frame: a fixed rail from `md` up, and the same navigation inside a sheet
 * below it. `/app` is a real anchor, not a router link — the prototype is a separate
 * bundle with its own entry, so client-side routing cannot cross into it.
 */
export default function DashboardShell(props: { children: JSX.Element }) {
	const location = useLocation();
	const navigate = useNavigate();
	const session = authClient.useSession();
	const [menuOpen, setMenuOpen] = createSignal(false);

	const user = () => session().data?.user;
	const name = () => user()?.name ?? "Your account";
	const role = () => user()?.role ?? "student";
	/** The header names the section: each nav entry is its own page. */
	const pageTitle = () => NAV.find((item) => item.href === location.pathname)?.label ?? "Dashboard";

	async function signOut() {
		const { error } = await authClient.signOut();
		if (error) return;
		navigate("/sign-in", { replace: true });
	}

	const navLinks = (onNavigate?: () => void) => (
		<nav class="flex flex-col gap-1" aria-label="Dashboard">
			<For each={NAV}>
				{(item) => {
					const active = () => location.pathname === item.href;
					const inner = (
						<>
							<item.icon class="size-4 shrink-0" />
							<span>{item.label}</span>
						</>
					);
					return item.href === "/app" ? (
						<PrototypeLink
							onClick={onNavigate}
							class={cn(
								"flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-brand-soft hover:text-brand-ink",
								FOCUS,
							)}
						>
							{inner}
						</PrototypeLink>
					) : (
						<A
							href={item.href}
							onClick={onNavigate}
							aria-current={active() ? "page" : undefined}
							class={cn(
								"flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
								active() ? "bg-brand-soft text-brand-ink" : "text-muted hover:bg-brand-soft hover:text-brand-ink",
								FOCUS,
							)}
						>
							{inner}
						</A>
					);
				}}
			</For>
		</nav>
	);

	const userCard = (compact: boolean) => (
		<div class="flex items-center gap-2.5">
			<Avatar name={name()} />
			<div class="min-w-0 flex-1">
				<p class="truncate text-sm font-medium text-ink">{name()}</p>
				<p class="truncate text-xs text-muted">{user()?.email ?? ""}</p>
			</div>
			<Show when={compact}>
				<button
					type="button"
					onClick={signOut}
					aria-label="Sign out"
					class={cn("rounded-lg p-2 text-muted transition-colors hover:bg-miscon-soft hover:text-miscon", FOCUS)}
				>
					<LogOut class="size-4" />
				</button>
			</Show>
			<Show when={!compact}>
				<DropdownMenu>
					<DropdownMenuTrigger
						class={cn(
							"rounded-lg p-1.5 text-muted transition-colors hover:bg-bg hover:text-ink data-expanded:bg-bg",
							FOCUS,
						)}
						aria-label="Account menu"
					>
						<ChevronDown class="size-4" />
					</DropdownMenuTrigger>
					<DropdownMenuContent>
						<DropdownMenuLabel>{roleLabel(role())} account</DropdownMenuLabel>
						<DropdownMenuItem onSelect={signOut}>
							<LogOut class="size-4" />
							Sign out
						</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem onSelect={() => navigate("/app")}>
							<Plus class="size-4" />
							Start a session
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</Show>
		</div>
	);

	return (
		<div class="min-h-dvh bg-bg">
			<aside class="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface md:flex">
				<div class="flex h-16 items-center px-5">
					<a href="/" aria-label="bingung.id, back to the landing page" class={cn("group rounded-lg", FOCUS)}>
						<Wordmark />
					</a>
				</div>
				<div class="flex-1 overflow-y-auto px-3 py-2">{navLinks()}</div>
				<div class="border-t border-line p-3">
					<Badge variant={role() === "lecturer" ? "brand" : "mastery"} class="mb-2">
						{roleLabel(role())}
					</Badge>
					{userCard(false)}
				</div>
			</aside>

			<div class="md:pl-64">
				<header class="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-bg/85 px-5 backdrop-blur md:px-8">
					<Sheet open={menuOpen()} onOpenChange={setMenuOpen}>
						<SheetTrigger
							class={cn("rounded-lg p-2 text-ink transition-colors hover:bg-brand-soft md:hidden", FOCUS)}
							aria-label="Open navigation"
						>
							<Menu class="size-5" />
						</SheetTrigger>
						<SheetContent>
							<div class="flex h-16 items-center justify-between border-b border-line px-4">
								<span class="group inline-flex">
									<Wordmark />
								</span>
								<SheetClose
									class={cn("rounded-lg p-2 text-muted transition-colors hover:bg-bg hover:text-ink", FOCUS)}
									aria-label="Close navigation"
								>
									<X class="size-4" />
								</SheetClose>
							</div>
							<div class="flex-1 overflow-y-auto px-3 py-2">{navLinks(() => setMenuOpen(false))}</div>
							<div class="border-t border-line p-3">{userCard(true)}</div>
						</SheetContent>
					</Sheet>

					<p class="font-display text-base font-semibold text-ink">{pageTitle()}</p>

					<div class="ml-auto flex items-center gap-2">
						<PrototypeLink
							class={cn(
								"inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-medium text-white transition-colors hover:bg-brand",
								FOCUS,
							)}
						>
							New session
						</PrototypeLink>
					</div>
				</header>

				<main class="mx-auto w-full max-w-5xl px-5 py-8 md:px-8 md:py-10">{props.children}</main>
			</div>
		</div>
	);
}
