import { Elysia } from "elysia";
import { auth } from "@/lib/auth.ts";
import { localUser, prototypeEnabled } from "@/lib/prototype-mode.ts";

/** The shape a guarded handler reads: Better Auth's session, or the fixed local identity. */
type Session = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;
type SessionUser = Session["user"];

/** The local row satisfies the fields a handler uses; the cast keeps one resolve shape for Elysia. */
async function localIdentity(): Promise<SessionUser> {
	return (await localUser()) as unknown as SessionUser;
}

/**
 * Guards for the local workbench (`/app`).
 *
 * `workbench` is the whole route family behind `/app`: on a local process it answers as the signed-in
 * account when there is one and as the fixed local identity otherwise, and on a deployed build it
 * answers `404` — the page does not exist there, so neither do its routes. `404` rather than `403`
 * because a different status would still admit that the surface exists.
 *
 * `localAuth` is for routes the product also uses in production (`/api/topics`, `/api/uploads`): a
 * session is required as before, except on a local process, where a missing session becomes the local
 * identity. Production therefore keeps the same 401 it had; only a developer's machine skips sign-in.
 */
export const localPlugin = new Elysia({ name: "local-guard" }).macro({
	workbench: {
		async resolve({ request, status }) {
			if (!prototypeEnabled()) return status(404, { error: "not_found" });
			const resolved = await auth.api.getSession({ headers: request.headers });
			if (resolved) return { user: resolved.user, session: resolved.session };
			return { user: await localIdentity(), session: null as Session["session"] | null };
		},
	},
	localAuth: {
		async resolve({ request, status }) {
			const resolved = await auth.api.getSession({ headers: request.headers });
			if (resolved) return { user: resolved.user, session: resolved.session };
			if (!prototypeEnabled()) return status(401, { error: "Sign in to continue." });
			return { user: await localIdentity(), session: null as Session["session"] | null };
		},
	},
});
