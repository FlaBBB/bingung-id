import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

export default defineConfig({
	plugins: [solid(), tailwindcss()],
	resolve: {
		alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
	},
	server: {
		port: 3100,
		proxy: {
			// API lives in the Elysia server; the browser only ever talks to one origin.
			"/api": { target: "http://localhost:3101", changeOrigin: true },
		},
	},
	build: { target: "esnext", cssMinify: true },
});
