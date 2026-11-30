import { Elysia } from "elysia";
import { auth } from "@/lib/auth.ts";

/**
 * The `{ auth: true }` macro every guarded route group uses: resolve the session from the
 * cookie and answer 401 when there is none, so the handler sees `user` and `session`.
 *
 * It lives in its own plugin because Elysia types a macro only for the instance that
 * declares it. A route group that merely *runs* under an app which used this plugin works
 * at runtime but fails `tsc`; each group therefore `.use(authPlugin)` itself.
 */
export const authPlugin = new Elysia({ name: "auth-guard" }).macro({
	auth: {
		async resolve({ request, status }) {
			const resolved = await auth.api.getSession({ headers: request.headers });
			if (!resolved) return status(401, { error: "Sign in to continue. The offline demo on the prototype screen needs no account." });
			return { user: resolved.user, session: resolved.session };
		},
	},
});
