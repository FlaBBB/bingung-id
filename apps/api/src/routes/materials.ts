import { randomUUID } from "node:crypto";
import { Elysia, t } from "elysia";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import { material } from "@/lib/db/schema.ts";
import { authPlugin } from "@/routes/auth-plugin.ts";
import { SOURCE_KINDS, type SourceKind } from "@/lib/sources.ts";

/**
 * Material a learner attached: the sources and the text the server read out of them.
 *
 * Reading is the expensive half. Transcription bills per audio second and a page without a text
 * layer costs a vision call, so a recording must be read once even when the learner comes back to
 * it — after a closed tab, or to map a second topic from the same lecture. The row is written before
 * a build starts, which is what makes an abandoned build cost only the build.
 *
 * Every route is behind `{ auth: true }` and scoped by `user_id`; a miss answers 404 rather than 403
 * so a reply cannot confirm that another account's material exists.
 */

// The attached-text ceiling. Larger than the drafting window on purpose: material is stored whole,
// and what a single build maps is a separate decision.
const MAX_MATERIAL_CHARS = Number(process.env.MAX_MATERIAL_CHARS ?? 400_000);

// One list, from `lib/sources.ts`: a kind the material table accepts but the drafting route refuses
// would be stored and then unbuildable.
type SourceKindLiteral = { [K in SourceKind]: ReturnType<typeof t.Literal<K>> }[SourceKind];

const sourceBody = t.Object({
	kind: t.Union(SOURCE_KINDS.map((kind) => t.Literal(kind)) as [SourceKindLiteral, ...SourceKindLiteral[]]),
	label: t.String({ minLength: 1, maxLength: 300 }),
	text: t.String({ maxLength: MAX_MATERIAL_CHARS }),
	/** What read it: pages, model-read pages, audio length and language, or "edited". */
	note: t.Optional(t.String({ maxLength: 300 })),
});

const saveBody = t.Object({
	title: t.Optional(t.String({ minLength: 1, maxLength: 140 })),
	sources: t.Array(sourceBody, { minItems: 1, maxItems: 40 }),
});

type Source = typeof sourceBody.static;

/** The joined text a build reads, in the order the learner attached the sources. */
export function joinSources(sources: { text: string }[]): string {
	return sources
		.map((source) => source.text.trim())
		.filter(Boolean)
		.join("\n\n");
}

/** A label for the list: the only source by name, or a count when there are several. */
function titleOf(sources: Source[], given?: string): string {
	const named = given?.trim();
	if (named) return named;
	if (sources.length === 1) {
		const only = sources[0]!;
		return only.label.length > 100 ? `${only.label.slice(0, 97)}…` : only.label;
	}
	return `${sources.length} sources`;
}

async function owned(userId: string, id: string) {
	const [row] = await db
		.select()
		.from(material)
		.where(and(eq(material.id, id), eq(material.userId, userId)))
		.limit(1);
	return row ?? null;
}

/** What a list row needs; the sources and text stay on the detail route. */
const listColumns = {
	id: material.id,
	title: material.title,
	sourceCount: material.sourceCount,
	chars: material.chars,
	createdAt: material.createdAt,
	updatedAt: material.updatedAt,
};

export const materialsRoutes = new Elysia({ name: "materials" })
	.use(authPlugin)

	/** Store what was read. Called once per run, before the build. */
	.post(
		"/api/materials",
		async ({ body, set, user }) => {
			const text = joinSources(body.sources);
			if (text.length < 40) {
				set.status = 400;
				return { error: "There is not enough text to map yet." };
			}
			if (text.length > MAX_MATERIAL_CHARS) {
				set.status = 413;
				return { error: `This material is over the ${MAX_MATERIAL_CHARS.toLocaleString()} character limit.` };
			}

			const id = randomUUID();
			const now = new Date();
			await db.insert(material).values({
				id,
				userId: user.id,
				title: titleOf(body.sources, body.title),
				sources: JSON.stringify(body.sources),
				text,
				sourceCount: body.sources.length,
				chars: text.length,
				createdAt: now,
				updatedAt: now,
			});
			return { id, chars: text.length, title: titleOf(body.sources, body.title) };
		},
		{ auth: true, body: saveBody },
	)

	/** Newest first, this account only. */
	.get(
		"/api/materials",
		async ({ user }) => {
			const rows = await db
				.select(listColumns)
				.from(material)
				.where(eq(material.userId, user.id))
				.orderBy(desc(material.createdAt));
			return { materials: rows };
		},
		{ auth: true },
	)

	/** One material with its sources, for reopening or mapping another topic from it. */
	.get(
		"/api/materials/:id",
		async ({ params, set, user }) => {
			const row = await owned(user.id, params.id);
			if (!row) {
				set.status = 404;
				return { error: "material not found" };
			}
			let sources: unknown = [];
			try {
				sources = JSON.parse(row.sources);
			} catch {
				sources = [];
			}
			// Explicit fields: the raw JSON column is an implementation detail of this table.
			return {
				id: row.id,
				title: row.title,
				sourceCount: row.sourceCount,
				chars: row.chars,
				/** The joined text a build reads, so a rebuild does not have to re-read the sources. */
				text: row.text,
				createdAt: row.createdAt,
				updatedAt: row.updatedAt,
				sources,
			};
		},
		{ auth: true, params: t.Object({ id: t.String() }) },
	)

	/** Drop it. A map that referenced it keeps its own copy of the text. */
	.delete(
		"/api/materials/:id",
		async ({ params, user }) => {
			const removed = await db
				.delete(material)
				.where(and(eq(material.id, params.id), eq(material.userId, user.id)))
				.returning({ id: material.id });
			return { deleted: removed.length };
		},
		{ auth: true, params: t.Object({ id: t.String() }) },
	);
