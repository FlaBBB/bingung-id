import { beforeEach, describe, expect, test } from "bun:test";
import { readRunOwner, runClaimState, writeRunClaim, writeRunDeclined } from "~/lib/run-claim";

/**
 * The claim record decides whether a finished run in this browser is offered to an
 * account. These are the states that matter: nobody has decided, this account decided,
 * another account decided, and "not mine". The regression they guard is the old silent
 * auto-claim, which posted whatever was in localStorage into whoever signed in next.
 *
 * Bun has no `localStorage`, so the tests install a minimal one; the module reads it at
 * call time, never at import time.
 */

class MemoryStorage {
	private readonly items = new Map<string, string>();
	getItem(key: string): string | null {
		return this.items.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.items.set(key, value);
	}
	removeItem(key: string): void {
		this.items.delete(key);
	}
	clear(): void {
		this.items.clear();
	}
}

beforeEach(() => {
	Object.defineProperty(globalThis, "localStorage", {
		value: new MemoryStorage(),
		configurable: true,
		writable: true,
	});
});

describe("run claim state", () => {
	test("a run nobody has decided about is unclaimed", () => {
		expect(readRunOwner()).toBeNull();
		expect(runClaimState(readRunOwner(), "run-1", "user-a")).toBe("unclaimed");
	});

	test("the account that added the run sees it as its own", () => {
		writeRunClaim("run-1", "user-a");
		expect(runClaimState(readRunOwner(), "run-1", "user-a")).toBe("mine");
	});

	test("another account on the same browser must not claim it", () => {
		writeRunClaim("run-1", "user-a");
		expect(runClaimState(readRunOwner(), "run-1", "user-b")).toBe("someone-else");
	});

	test("a new run is asked about again", () => {
		writeRunClaim("run-1", "user-a");
		expect(runClaimState(readRunOwner(), "run-2", "user-a")).toBe("unclaimed");
		expect(runClaimState(readRunOwner(), "run-2", "user-b")).toBe("unclaimed");
	});

	test('"not mine" is remembered for that run and only that run', () => {
		writeRunDeclined("run-1");
		expect(runClaimState(readRunOwner(), "run-1", "user-a")).toBe("declined");
		expect(runClaimState(readRunOwner(), "run-1", "user-b")).toBe("declined");
		expect(runClaimState(readRunOwner(), "run-2", "user-a")).toBe("unclaimed");
	});

	test("the record the old auto-claim wrote still reads as ownership", () => {
		// Exactly what the previous build stored; it must not be re-asked or lost.
		localStorage.setItem("bingung.v2.runOwner", JSON.stringify({ clientRunId: "run-1", userId: "user-a" }));
		expect(runClaimState(readRunOwner(), "run-1", "user-a")).toBe("mine");
		expect(runClaimState(readRunOwner(), "run-1", "user-b")).toBe("someone-else");
	});

	test("garbage in storage reads as unclaimed instead of throwing", () => {
		for (const value of ["{", "null", "[]", '{"clientRunId":5}', '{"userId":"user-a"}']) {
			localStorage.setItem("bingung.v2.runOwner", value);
			expect(readRunOwner()).toBeNull();
			expect(runClaimState(readRunOwner(), "run-1", "user-a")).toBe("unclaimed");
		}
	});

	test("a blocked localStorage leaves the state unclaimed rather than crashing", () => {
		Object.defineProperty(globalThis, "localStorage", {
			value: {
				getItem: () => {
					throw new Error("blocked");
				},
				setItem: () => {
					throw new Error("blocked");
				},
			},
			configurable: true,
			writable: true,
		});
		expect(() => writeRunClaim("run-1", "user-a")).not.toThrow();
		expect(() => writeRunDeclined("run-1")).not.toThrow();
		expect(readRunOwner()).toBeNull();
		expect(runClaimState(readRunOwner(), "run-1", "user-a")).toBe("unclaimed");
	});
});
