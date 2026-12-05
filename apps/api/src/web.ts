import { stat } from "node:fs/promises";
import { join, normalize, sep } from "node:path";
import { Elysia } from "elysia";
import { prototypeEnabled } from "@/lib/prototype-mode.ts";

// apps/api/src (dev) and apps/api/dist (bundled server) both sit two levels below apps/.
const DIST = normalize(process.env.WEB_DIST ?? join(import.meta.dir, "../../web/dist"));
const INDEX = join(DIST, "index.html");

async function isFile(path: string) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/** Serves one file, honouring a single `Range: bytes=a-b` request (Safari needs it for <video>). */
function sendFile(path: string, range: string | null, cache: string) {
  const file = Bun.file(path);
  const headers: Record<string, string> = {
    "Cache-Control": cache,
    "Accept-Ranges": "bytes",
    "Content-Type": file.type,
  };
  const match = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (match[1] === "" && match[2] === "")) {
    return new Response(file, { headers });
  }
  const size = file.size;
  const start = match[1] === "" ? Math.max(0, size - Number(match[2])) : Number(match[1]);
  const end = match[1] !== "" && match[2] !== "" ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end || start >= size) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  return new Response(file.slice(start, end + 1), { status: 206, headers });
}

/**
 * Static files from the Vite build, with SPA fallback: any non-API path that is not a file
 * gets index.html so client-side routes work. Hashed /assets/* are cached forever.
 * Mounted last, so real /api routes registered before it win.
 */
export const webRoutes = new Elysia({ name: "web" }).get("/*", async ({ path, request, set }) => {
  if (path === "/api" || path.startsWith("/api/")) {
    set.status = 404;
    return { error: "not_found" };
  }
  // `/app` is a local workbench (see lib/prototype-mode.ts). A deployed build must not serve it,
  // and must not fall through to the SPA: the answer is a plain 404, not the landing page.
  if ((path === "/app" || path.startsWith("/app/")) && !prototypeEnabled()) {
    set.status = 404;
    return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return sendFile(INDEX, null, "no-cache"); // malformed escape: treat as an unknown route
  }
  const target = normalize(join(DIST, decoded));
  const inside = target === DIST || target.startsWith(DIST + sep);
  if (inside && (await isFile(target))) {
    const cache = path.startsWith("/assets/")
      ? "public, max-age=31536000, immutable"
      : "public, max-age=300";
    return sendFile(target, request.headers.get("range"), cache);
  }
  return sendFile(INDEX, null, "no-cache");
});
