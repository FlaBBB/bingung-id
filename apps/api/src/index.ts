import { Elysia } from "elysia";
import { webRoutes } from "./web";

// One process serves the JSON API under /api and the built Solid app (apps/web/dist) for
// everything else. Add API route groups next to /api/health; see docs/api-contract.md.
export const app = new Elysia()
  // Liveness probe for the container healthcheck (deploy/docker-compose.prod.yml).
  .get("/api/health", () => ({ ok: true }))
  .use(webRoutes);

/** Imported by the web app for Eden Treaty types once it calls the API. */
export type App = typeof app;

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 3000);
  app.listen({ port, hostname: process.env.HOSTNAME ?? "0.0.0.0" });
  console.log(`bingung.id listening on http://localhost:${port}`);
}
