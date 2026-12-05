import { Elysia } from "elysia";
import { authRoutes } from "./routes/auth";
import { classRoutes } from "./routes/class";
import { ingestRoutes } from "./routes/ingest";
import { mapsRoutes } from "./routes/maps";
import { materialsRoutes } from "./routes/materials";
import { progressRoutes } from "./routes/progress";
import { prototypeRoutes } from "./routes/prototype";
import { uploadRoutes } from "./routes/uploads";
import { webRoutes } from "./web";

// One process serves the JSON API under /api and the built Solid app (apps/web/dist) for
// everything else. API route groups are mounted before the static catch-all, which must
// stay last: it answers every path, so anything registered after it is unreachable.
export const app = new Elysia()
	.use(authRoutes)
	.use(prototypeRoutes)
	.use(uploadRoutes)
	.use(ingestRoutes)
	.use(materialsRoutes)
	.use(mapsRoutes)
	.use(progressRoutes)
	.use(classRoutes)
	.use(webRoutes);

/** Imported by the web app for Eden Treaty types once it calls the API. */
export type App = typeof app;

if (import.meta.main) {
	const port = Number(process.env.PORT ?? 3000);
	// Not HOSTNAME: the shell exports it as the machine name on Linux, so the server bound
	// to that address only and 127.0.0.1 could not reach it.
	const hostname = process.env.HOST ?? "0.0.0.0";
	app.listen({ port, hostname });
	console.log(`bingung.id listening on http://${hostname === "0.0.0.0" ? "localhost" : hostname}:${port}`);
	if (!process.env.LLM_API_KEY && !process.env.MISTRAL_API_KEY) {
		console.warn(
			"Neither LLM_API_KEY nor MISTRAL_API_KEY is set: /api/extract and /api/items answer 503 (offline demo still works).",
		);
	}
	if (!process.env.BETTER_AUTH_SECRET) {
		console.warn("BETTER_AUTH_SECRET is not set: sessions use a fixed development secret.");
	}
}
