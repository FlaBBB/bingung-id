/**
 * `/app` is a local workbench, not a public page.
 *
 * It exists to look at what the harness produces — material in, a concept map, its question pairs and
 * the process that made them. That is a tool for the people building it: a run carries the lecture's
 * full text, its trace and every draft the model returned, and none of it belongs to a visitor. So
 * the workbench is served only by a local process, and a deployed build answers 404 — the public
 * product is the landing page and the account flow at `/maps`.
 *
 * Local also means no sign-in. A test harness that asks you to create an account before it will show
 * you a map is testing the sign-in page; the whole point of this one is to open `/app` and press a
 * button. Requests without a session are attributed to one fixed local identity (the run table keeps
 * a foreign key to `user`), and the run list is read across every account, because on one developer's
 * machine the interesting question is "what did the last builds do", not "who owns this row".
 *
 * "Local" is `NODE_ENV !== "production"`: that is what `bun run dev` and `bun run start` already are,
 * and the Docker image sets `NODE_ENV=production`. `PROTOTYPE=on|off` overrides it, so a demo build
 * can be opened deliberately, and a laptop running the production image can keep it closed.
 */

import { db } from "@/lib/db/index.ts";
import { user } from "@/lib/db/schema.ts";

/** The account every signed-out workbench request is stored under. */
export const LOCAL_USER_ID = "local-workbench";

/** `true` when this process may serve `/app` and its routes. Read per request, not at boot. */
export function prototypeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
	const flag = env.PROTOTYPE?.trim().toLowerCase();
	if (flag === "on" || flag === "off") return flag === "on";
	return env.NODE_ENV !== "production";
}

const LOCAL_USER = {
	id: LOCAL_USER_ID,
	name: "Local workbench",
	email: "local-workbench@bingung.invalid",
	emailVerified: false,
	image: null,
	role: "student",
} as const;

/** Same shape Better Auth resolves, so a route reads `user.id` without caring which one it got. */
export type LocalUser = {
	id: string;
	name: string;
	email: string;
	emailVerified: boolean;
	image: string | null;
	role: string;
	createdAt: string;
	updatedAt: string;
};

/** Inserted once per process, on the first signed-out workbench request. */
let ensured: Promise<void> | null = null;

function ensureLocalUser(): Promise<void> {
	ensured ??= (async () => {
		const now = new Date().toISOString();
		await db
			.insert(user)
			.values({ ...LOCAL_USER, createdAt: now, updatedAt: now })
			.onConflictDoNothing();
	})().catch((error) => {
		// A failed insert must not poison every later request: retry on the next one.
		ensured = null;
		throw error;
	});
	return ensured;
}

/** The identity a workbench request runs as when nobody is signed in. */
export async function localUser(): Promise<LocalUser> {
	await ensureLocalUser();
	const now = new Date().toISOString();
	return { ...LOCAL_USER, createdAt: now, updatedAt: now };
}
