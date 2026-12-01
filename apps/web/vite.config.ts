import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

export default defineConfig({
  plugins: [solid(), tailwindcss()],
  resolve: {
    alias: {
      "~": fileURLToPath(new URL("./src", import.meta.url)),
      // The prototype (/app) keeps its original `@/…` imports rooted at src/app.
      "@": fileURLToPath(new URL("./src/app", import.meta.url)),
    },
  },
  // Separate caches let several dev servers run side by side (e.g. one per worktree).
  cacheDir: process.env.VITE_CACHE_DIR ?? "node_modules/.vite",
  // One .env.local at the repo root serves both apps (Vite only exposes VITE_* to the client).
  envDir: fileURLToPath(new URL("../..", import.meta.url)),
  server: {
    // Elysia (apps/api, `bun run dev`) owns /api in development too. The port is 3000 by default;
    // VITE_API_TARGET lets a checkout run its API elsewhere (another branch, a worktree, or a
    // machine where 3000 is already taken) without editing this file.
    proxy: { "/api": process.env.VITE_API_TARGET ?? "http://localhost:3000" },
  },
  build: { target: "es2022" },
});
