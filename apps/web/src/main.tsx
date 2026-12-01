// Three apps share one build and one origin: the landing page at /, the prototype at /app,
// and the account pages (/sign-in, /sign-up, /dashboard, /classes, /settings, /maps). The entry is
// chosen from the URL at load time, so each page downloads only its own JS and CSS (they
// have separate Tailwind themes and the dashboard is the only one that loads the auth
// client); that runtime choice is why these are dynamic imports.
const path = location.pathname;
const isPrototype = path === "/app" || path.startsWith("/app/");
const isAccount =
	path === "/sign-in" ||
	path === "/sign-up" ||
	path === "/forgot-password" ||
	path === "/reset-password" ||
	path === "/dashboard" ||
	path.startsWith("/dashboard/") ||
	path === "/classes" ||
	path.startsWith("/classes/") ||
	path === "/settings" ||
	path.startsWith("/settings/") ||
	path === "/maps" ||
	path.startsWith("/maps/");

if (isPrototype) void import("./app/main");
else if (isAccount) void import("./dashboard");
else void import("./landing");
