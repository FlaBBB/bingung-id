import { describe, expect, test } from "bun:test";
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
			[{ title: "T", snippet: "snippet only", url: "https://example.test/" }],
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
