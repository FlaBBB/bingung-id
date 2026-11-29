import { Elysia } from "elysia";
import { auth } from "@/lib/auth.ts";
import { authPlugin } from "@/routes/auth-plugin.ts";

/**
 * Better Auth's own endpoints (`/api/auth/sign-up/email`, `/api/auth/sign-in/email`,
 * `/api/auth/get-session`, `/api/auth/sign-out`, …) plus the `auth` macro the other
 * route groups guard themselves with.
 *
 * The handler is registered on an explicit wildcard for every method rather than
 * `.mount()`. Two reasons: `webRoutes` is a `get("/*")` catch-all mounted after this
 * group, and Elysia 1.4 ranks `.all(...)` below any method-specific route, so an
 * `all()` registration loses GET to that catch-all (`/api/auth/get-session` would
 * 404). `tests/auth.test.ts` proves `/api/auth/ok` reaches the handler.
 */
const handler = ({ request }: { request: Request }) => auth.handler(request);

export const authRoutes = new Elysia({ name: "auth" })
	.use(authPlugin)
	.get("/api/auth/*", handler)
	.post("/api/auth/*", handler)
	.put("/api/auth/*", handler)
	.patch("/api/auth/*", handler)
	.delete("/api/auth/*", handler)
	.options("/api/auth/*", handler);
