import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db, schema } from "./db/index.ts";

/**
 * Email/password accounts only: no OAuth provider, no email verification, no reset.
 * `emailVerified` therefore stays false and no mail is ever sent — recorded as a
 * known limitation in docs/status.md.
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
	emailAndPassword: { enabled: true, minPasswordLength: 8 },
	user: {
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
		// A signed cookie cache skips a DB read on every dashboard request. Short on
		// purpose: a sign-out must take effect quickly, and 5 min is the default.
		cookieCache: { enabled: true, maxAge: 5 * 60 },
	},
});

export type Auth = typeof auth;
