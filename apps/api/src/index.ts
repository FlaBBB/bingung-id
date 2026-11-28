import { Elysia } from "elysia";
import { prototypeRoutes } from "./routes/prototype";
import { webRoutes } from "./web";

// One process serves the JSON API under /api and the built Solid app (apps/web/dist) for
// everything else. API route groups are mounted before the static catch-all.
export const app = new Elysia().use(prototypeRoutes).use(webRoutes);

/** Imported by the web app for Eden Treaty types once it calls the API. */
export type App = typeof app;

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 3000);
  // Not HOSTNAME: the shell exports it as the machine name on Linux, so the server bound
  // to that address only and 127.0.0.1 could not reach it.
  const hostname = process.env.HOST ?? "0.0.0.0";
  app.listen({ port, hostname });
  console.log(`bingung.id listening on http://${hostname === "0.0.0.0" ? "localhost" : hostname}:${port}`);
  if (!process.env.LLM_API_KEY) {
    console.warn("LLM_API_KEY is not set: /api/extract and /api/items answer 503 (offline demo still works).");
  }
}
