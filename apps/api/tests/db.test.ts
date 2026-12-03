import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "@/lib/db/migrate.ts";
import * as schema from "@/lib/db/schema.ts";

/**
 * DDL/schema drift guard. `migrate.ts` is hand-written DDL and `schema.ts` is the
 * Drizzle source of truth; nothing else compares them, so a column renamed in one
 * place and not the other would only fail at runtime. Every table is written and
 * read through Drizzle here.
 */

/** Drizzle builders are lazy thenables: awaiting the second insert is what hits the index. */
async function expectReject(builder: PromiseLike<unknown>): Promise<void> {
	let rejected = false;
	try {
		await builder;
	} catch {
		rejected = true;
	}
	expect(rejected).toBe(true);
}

function freshDb() {
	const sqlite = new Database(":memory:");
	migrate(sqlite);
	return drizzle(sqlite, { schema });
}

const now = new Date().toISOString();

describe("schema DDL matches the Drizzle schema", () => {
	test("user: role defaults to student and is read back", async () => {
		const db = freshDb();
		await db.insert(schema.user).values({
			id: "u1",
			name: "Sari",
			email: "sari@example.com",
			createdAt: now,
			updatedAt: now,
		});
		const [row] = await db.select().from(schema.user).where(eq(schema.user.id, "u1"));
		expect(row?.role).toBe("student");
		expect(row?.emailVerified).toBe(false);
	});

	test("session, account and verification round-trip", async () => {
		const db = freshDb();
		await db.insert(schema.user).values({ id: "u1", name: "Sari", email: "s@example.com", createdAt: now, updatedAt: now });
		await db.insert(schema.session).values({
			id: "s1",
			token: "token-1",
			userId: "u1",
			expiresAt: now,
			createdAt: now,
			updatedAt: now,
			ipAddress: "127.0.0.1",
			userAgent: "bun-test",
		});
		await db.insert(schema.account).values({
			id: "a1",
			accountId: "u1",
			providerId: "credential",
			userId: "u1",
			password: "hashed",
			createdAt: now,
			updatedAt: now,
		});
		await db.insert(schema.verification).values({
			id: "v1",
			identifier: "s@example.com",
			value: "code",
			expiresAt: now,
			createdAt: now,
			updatedAt: now,
		});

		expect((await db.select().from(schema.session)).length).toBe(1);
		const [account] = await db.select().from(schema.account);
		expect(account?.password).toBe("hashed");
		expect((await db.select().from(schema.verification)).length).toBe(1);
	});

	test("lesson_run: timestamps come back as Dates and the unique index rejects a duplicate", async () => {
		const db = freshDb();
		await db.insert(schema.user).values({ id: "u1", name: "Sari", email: "s@example.com", createdAt: now, updatedAt: now });
		const run = {
			userId: "u1",
			clientRunId: "run-1",
			topic: "Big O notation",
			promptVersion: "extract-6",
			preCorrect: 2,
			preTotal: 5,
			postCorrect: 4,
			postTotal: 5,
			mastery: 3,
			lucky: 1,
			misconception: 1,
			unknown: 0,
			mapAttempts: 2,
			mapScore: 0.75,
			startedAt: new Date("2026-01-01T00:00:00.000Z"),
			finishedAt: new Date("2026-01-01T00:10:00.000Z"),
			createdAt: new Date(),
		};
		await db.insert(schema.lessonRun).values(run);
		const [row] = await db.select().from(schema.lessonRun);
		expect(row?.startedAt).toBeInstanceOf(Date);
		expect(row?.mapScore).toBeCloseTo(0.75);

		await expectReject(db.insert(schema.lessonRun).values(run));
	});

	test("prototype_run stores a build and reads it back", async () => {
		const db = freshDb();
		await db.insert(schema.user).values({ id: "u1", name: "Sari", email: "s@example.com", createdAt: now, updatedAt: now });
		await db.insert(schema.prototypeRun).values({
			id: "r1",
			userId: "u1",
			createdAt: new Date("2026-12-02T03:00:00.000Z"),
			status: "ok",
			model: "test-model",
			promptVersion: "extract-14",
			attempts: 2,
			durationMs: 34_000,
			totalDurationMs: 41_000,
			material: JSON.stringify({ sources: [], workingChars: 0, truncated: false, text: "" }),
			conceptCount: 8,
			propositionCount: 7,
			itemCount: 5,
			outputs: JSON.stringify({ problems: [] }),
			failureCount: 2,
			failures: JSON.stringify([{ kind: "tool", name: "fetch:web.mit.edu", reason: "application/pdf" }]),
			trace: JSON.stringify([]),
		});
		const [row] = await db.select().from(schema.prototypeRun);
		expect(row?.conceptCount).toBe(8);
		expect(row?.createdAt).toBeInstanceOf(Date);
		expect(row?.status).toBe("ok");
		expect(row?.failureCount).toBe(2);
	});
});

describe("foreign keys", () => {
	test("deleting a user cascades to session and lesson_run", async () => {
		const sqlite = new Database(":memory:");
		migrate(sqlite);
		const db = drizzle(sqlite, { schema });
		await db.insert(schema.user).values({ id: "u1", name: "Sari", email: "s@example.com", createdAt: now, updatedAt: now });
		await db.insert(schema.session).values({
			id: "s1",
			token: "t1",
			userId: "u1",
			expiresAt: now,
			createdAt: now,
			updatedAt: now,
		});
		await db.insert(schema.lessonRun).values({
			userId: "u1",
			clientRunId: "run-1",
			topic: "Big O notation",
			promptVersion: "extract-6",
			preCorrect: 0,
			preTotal: 5,
			postCorrect: 0,
			postTotal: 5,
			mastery: 0,
			lucky: 0,
			misconception: 0,
			unknown: 0,
			mapAttempts: 0,
			createdAt: new Date(),
		});

		await db.delete(schema.user).where(eq(schema.user.id, "u1"));

		expect((await db.select().from(schema.session)).length).toBe(0);
		expect((await db.select().from(schema.lessonRun)).length).toBe(0);
	});

	test("migrate() is idempotent", () => {
		const sqlite = new Database(":memory:");
		migrate(sqlite);
		expect(() => migrate(sqlite)).not.toThrow();
	});
});
