import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	decodeEntities,
	fetchEvidence,
	fetchPage,
	formatEvidence,
	htmlToText,
	isPrivateAddress,
	titleOf,
} from "@/lib/web.ts";

/**
 * The reconcile stage decides what a term means from an outside source. A search snippet names a
 * page; only the page says what it claims. These are the parts that decide whether the harness got
 * the page or the teaser, and whether asking for a page can be turned against the server.
 */
describe("page text", () => {
	const article = `<html><head><title>Big O (artikel)</title><style>.x{color:red}</style></head>
		<body><nav>menu</nav><article><h1>Big O</h1><p>O(log N) berarti&nbsp;setengah data.</p>
		<script>alert('nope')</script><p>&amp; selesai</p></article></body></html>`;

	test("keeps the prose and drops scripts, styles and markup", () => {
		const text = htmlToText(article);
		expect(text).toContain("O(log N) berarti setengah data.");
		expect(text).toContain("& selesai");
		expect(text).not.toContain("alert");
		expect(text).not.toContain("color:red");
		expect(text).not.toContain("<p>");
	});

	test("the page's own title comes first, then its heading", () => {
		expect(titleOf(article)).toBe("Big O (artikel)");
		expect(titleOf("<h1>Hanya heading</h1>")).toBe("Hanya heading");
	});

	test("entities are decoded, unknown ones are left as written", () => {
		expect(decodeEntities("A &amp; B &lt;x&gt; &#39;q&#39; &unknown;")).toBe("A & B <x> 'q' &unknown;");
	});
});

describe("fetching a page", () => {
	test("private and loopback addresses are refused before any request", async () => {
		for (const url of [
			"http://127.0.0.1:3200/api/health",
			"http://10.0.0.5/",
			"http://192.168.1.2/",
			"http://169.254.169.254/latest/meta-data/",
			"http://172.20.0.1/",
		]) {
			await expect(fetchPage(url)).rejects.toThrow(/private/);
		}
	});

	test("a name that resolves to loopback is refused too", async () => {
		await expect(fetchPage("http://localhost:9/")).rejects.toThrow();
	});

	test("a protocol that is not http(s) is refused", async () => {
		await expect(fetchPage("file:///etc/passwd")).rejects.toThrow(/refused a file: URL/);
	});

	test("the ranges that matter are recognised", () => {
		expect(isPrivateAddress("127.0.0.1")).toBe(true);
		expect(isPrivateAddress("10.1.2.3")).toBe(true);
		expect(isPrivateAddress("172.20.0.1")).toBe(true);
		expect(isPrivateAddress("172.32.0.1")).toBe(false);
		expect(isPrivateAddress("8.8.8.8")).toBe(false);
		expect(isPrivateAddress("::1")).toBe(true);
		expect(isPrivateAddress("fd00::1")).toBe(true);
		expect(isPrivateAddress("::ffff:127.0.0.1")).toBe(true);
	});

	test("WEB_FETCH=off reads nothing and keeps the snippets", async () => {
		const evidence = await fetchEvidence(
			[{ title: "T", snippet: "snippet only", url: "https://example.com/" }],
			{ env: { WEB_FETCH: "off" } as NodeJS.ProcessEnv },
		);
		expect(evidence.pages).toEqual([]);
		expect(evidence.failures).toEqual([]);
	});
});

describe("evidence for the prompt", () => {
	test("the page text is used when a page was read", () => {
		const text = formatEvidence({
			hits: [{ title: "Big O", snippet: "teaser", url: "https://x.test/a" }],
			pages: [{ url: "https://x.test/a", title: "Big O", text: "O(log N) membagi dua data tiap langkah.", chars: 38, truncated: false }],
			failures: [],
		});
		expect(text).toContain("https://x.test/a");
		expect(text).toContain("membagi dua data");
	});

	test("a snippet stands in when no page could be read", () => {
		const text = formatEvidence({ hits: [{ title: "Big O", snippet: "hanya cuplikan" }], pages: [], failures: [] });
		expect(text).toContain("hanya cuplikan");
	});
});

describe("a PDF found on the web", () => {
	const fixture = (name: string) => new Uint8Array(readFileSync(join(import.meta.dir, "fixtures", name)));
	const pdfResponse = (bytes: Uint8Array, headers: Record<string, string> = {}) =>
		new Response(bytes, { status: 200, headers: { "content-type": "application/pdf", ...headers } });
	const stubFetch = (response: () => Response) => {
		const original = globalThis.fetch;
		globalThis.fetch = (async () => response()) as unknown as typeof fetch;
		return () => {
			globalThis.fetch = original;
		};
	};

	test("a PDF with a text layer is read and quoted", async () => {
		const restore = stubFetch(() => pdfResponse(fixture("text-layer.pdf")));
		try {
			// No provider keys: the vision binding is unavailable, and a text-layer PDF must not need it.
			const page = await fetchPage("https://example.com/lecture.pdf", { env: {} as NodeJS.ProcessEnv });
			expect(page.text).toContain("Inheritance lets a subclass reuse methods");
			expect(page.pages).toBe(1);
			expect(page.visionPages).toBe(0);
			expect(page.title).toContain("lecture.pdf");
		} finally {
			restore();
		}
	});

	test("a scanned PDF without a vision capability is refused with a reason", async () => {
		const restore = stubFetch(() => pdfResponse(fixture("scanned.pdf")));
		try {
			await expect(fetchPage("https://example.com/scan.pdf", { env: {} as NodeJS.ProcessEnv })).rejects.toThrow(
				/no text layer/,
			);
		} finally {
			restore();
		}
	});

	test("a PDF over the byte cap is refused before it is buffered", async () => {
		const restore = stubFetch(() => pdfResponse(new Uint8Array(0), { "content-length": String(11 * 1024 * 1024) }));
		try {
			await expect(fetchPage("https://example.com/huge.pdf", { env: {} as NodeJS.ProcessEnv })).rejects.toThrow(
				/larger than 10 MB/,
			);
		} finally {
			restore();
		}
	});

	test("a long PDF is read up to the cap and says how much is left", async () => {
		const restore = stubFetch(() => pdfResponse(fixture("pages-25.pdf")));
		try {
			const page = await fetchPage("https://example.com/deck.pdf", { env: {} as NodeJS.ProcessEnv });
			expect(page.pages).toBe(20);
			expect(page.pageCount).toBe(25);
			expect(page.toPage).toBe(20);
			expect(page.text).toContain("Page 1:");
			expect(page.text).toContain("Page 20:");
			expect(page.text).not.toContain("Page 25:");
		} finally {
			restore();
		}
	});

	test("a page window reads the rest of a long PDF", async () => {
		const restore = stubFetch(() => pdfResponse(fixture("pages-25.pdf")));
		try {
			const page = await fetchPage("https://example.com/deck.pdf", {
				env: {} as NodeJS.ProcessEnv,
				pages: { from: 21, to: 25 },
			});
			expect(page.pages).toBe(5);
			expect(page.text).toContain("Page 21:");
			expect(page.text).not.toContain("Page 1:");
		} finally {
			restore();
		}
	});

	test("an HTML page is still an HTML page", async () => {
		const restore = stubFetch(
			() => new Response("<html><body><article><p>O(log N) finds a name by halving the sorted pile of cards at every step, which is why the number of checks grows so slowly.</p></article></body></html>", { headers: { "content-type": "text/html" } }),
		);
		try {
			const page = await fetchPage("https://example.com/article", { env: {} as NodeJS.ProcessEnv });
			expect(page.text).toContain("halving the sorted pile of cards");
			expect(page.pages).toBeUndefined();
		} finally {
			restore();
		}
	});
});
