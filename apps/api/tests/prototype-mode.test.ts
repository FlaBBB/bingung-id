import { describe, expect, test } from "bun:test";
import { app } from "@/index.ts";
import { prototypeEnabled } from "@/lib/prototype-mode.ts";

/**
 * `/app` is a local workbench: it is served by a developer's process and is not a page on the
 * deployment. These are the two ways that rule is read — the predicate, and the routes that must
 * answer 404 when it is false.
 *
 * The gate is checked before any file is read, so the 404 tests do not depend on `apps/web/dist`
 * being built in this checkout.
 */

describe("where the workbench exists", () => {
	test("a local process serves it; a production build does not", () => {
		expect(prototypeEnabled({})).toBe(true);
		expect(prototypeEnabled({ NODE_ENV: "development" })).toBe(true);
		expect(prototypeEnabled({ NODE_ENV: "test" })).toBe(true);
		expect(prototypeEnabled({ NODE_ENV: "production" })).toBe(false);
	});

	test("PROTOTYPE overrides the environment, and an unreadable value is ignored", () => {
		expect(prototypeEnabled({ NODE_ENV: "production", PROTOTYPE: "on" })).toBe(true);
		expect(prototypeEnabled({ NODE_ENV: "development", PROTOTYPE: "off" })).toBe(false);
		expect(prototypeEnabled({ NODE_ENV: "development", PROTOTYPE: "  OFF " })).toBe(false);
		// A typo must not silently open the workbench on a deployed build.
		expect(prototypeEnabled({ NODE_ENV: "production", PROTOTYPE: "maybe" })).toBe(false);
	});

	test("a deployed build answers 404 for the page and for the routes behind it", async () => {
		const previous = process.env.PROTOTYPE;
		process.env.PROTOTYPE = "off";
		try {
			const page = await app.handle(new Request("http://localhost:3000/app"));
			expect(page.status).toBe(404);

			const nested = await app.handle(new Request("http://localhost:3000/app/anything"));
			expect(nested.status).toBe(404);

			const list = await app.handle(new Request("http://localhost:3000/api/runs"));
			expect(list.status).toBe(404);

			const one = await app.handle(new Request("http://localhost:3000/api/runs/anything"));
			expect(one.status).toBe(404);
		} finally {
			if (previous === undefined) delete process.env.PROTOTYPE;
			else process.env.PROTOTYPE = previous;
		}
	});
});
