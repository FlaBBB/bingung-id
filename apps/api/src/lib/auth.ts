import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db, schema } from "./db/index.ts";

/**
 * Email/password accounts only: no OAuth provider, no email verification. Password *reset*
 * exists (a forgotten password is not a dead end) but there is no mail server on this
 * deployment, so `sendResetPassword` writes the link to the server log instead of sending
 * it — the one honest delivery channel we have. `emailVerified` therefore stays false.
 * Recorded in docs/status.md.
 *
 * Roles are chosen by the user at sign-up. Anyone can pick `lecturer`; L2 makes the
 * lecturer the owner of a class, and that gap is written down, not papered over.
 * What is *not* left open is the set of values: `role` is declared as an enum for the
 * client types, and `databaseHooks.user.create.before` rejects anything outside it —
 * better-auth 1.7.28 does not validate a literal-array `type` on input, so without
 * this hook `role: "admin"` is stored verbatim.
 */

const DEV_SECRET = "bingung-id-development-secret-do-not-use-in-production";

function secret(): string {
	const configured = process.env.BETTER_AUTH_SECRET;
	if (configured) return configured;
	if (process.env.NODE_ENV === "production") {
		throw new Error("BETTER_AUTH_SECRET is not set: refusing to start with a known secret.");
	}
	return DEV_SECRET;
}

/**
 * Same-origin in production (one Bun process serves the SPA and /api). In development
 * Vite proxies /api, so the browser origin is 5173 while the API sees its own host.
 */
function trustedOrigins(): string[] {
	const origins = [
		"http://localhost:5173",
		"http://127.0.0.1:5173",
		"http://localhost:3000",
		"http://127.0.0.1:3000",
	];
	const configured = process.env.WEB_ORIGIN;
	if (configured) origins.push(...configured.split(",").map((origin) => origin.trim()).filter(Boolean));
	return origins;
}

export const ROLES = ["student", "lecturer"] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
	return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export const auth = betterAuth({
	baseURL: process.env.BETTER_AUTH_URL ?? `http://localhost:${process.env.PORT ?? 3000}`,
	basePath: "/api/auth",
	secret: secret(),
	trustedOrigins: trustedOrigins(),
	database: drizzleAdapter(db, { provider: "sqlite", schema }),
	emailAndPassword: {
		enabled: true,
		minPasswordLength: 8,
		// One hour: long enough to find the link in the log, short enough that a leaked
		// token dies the same day.
		resetPasswordTokenExpiresIn: 60 * 60,
		// A reset is how someone recovers a stolen account, so every other session must
		// die with the old password.
		revokeSessionsOnPasswordReset: true,
		sendResetPassword: async ({ user, url }) => {
			// No mailer: the link is the operator's to hand over. Never pretend it was
			// emailed — the sign-in form says exactly where it goes.
			console.info(`[auth] password reset link for ${user.email}: ${url}`);
		},
	},
	user: {
		// Deleting an account is a promise the settings page makes, so the endpoint must
		// exist. A password is required (the page sends it); the session is then deleted
		// and every `lesson_run`, `llm_usage`, `lesson_session`, `class` and `class_member`
		// row goes with it through `ON DELETE CASCADE`.
		deleteUser: { enabled: true },
		additionalFields: {
			role: {
				type: ["student", "lecturer"],
				required: true,
				defaultValue: "student",
			},
		},
	},
	databaseHooks: {
		user: {
			create: {
				before: async (user) => {
					// Undefined falls back to the declared default; anything else must be a role.
					if (user.role !== undefined && !isRole(user.role)) {
						throw new APIError("BAD_REQUEST", {
							code: "INVALID_ROLE",
							message: "role must be student or lecturer",
						});
					}
				},
			},
		},
	},
	session: {
		// No signed cookie cache. It saves one indexed SQLite read per request but keeps a
		// deleted session alive until the cache expires, and this app promises that a
		// password change or reset signs other devices out *now*. A revoked session must be
		// revoked on the next request, so the session row is the only authority.
		cookieCache: { enabled: false },
	},
});

export type Auth = typeof auth;
