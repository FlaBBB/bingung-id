// Two apps share one build and one origin: the landing page at / and the prototype at /app.
// The entry is chosen from the URL at load time, so each page downloads only its own JS and
// CSS (the two have separate Tailwind themes); that runtime choice is why these are dynamic.
const isPrototype = location.pathname === "/app" || location.pathname.startsWith("/app/");

if (isPrototype) void import("./app/main");
else void import("./landing");
