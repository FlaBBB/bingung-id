/**
 * Class client. Types mirror `apps/api/src/routes/class.ts`; the server decides every
 * number, and the client renders `aggregate: null` as "not enough people yet" rather than
 * computing anything of its own.
 */

export type ClassSummary = {
	id: string;
	name: string;
	createdAt: string;
	members: number;
};

export type JoinedClass = ClassSummary & { lecturerName: string };

export type ClassLists = { owned: ClassSummary[]; joined: JoinedClass[] };

export type ClassTopic = {
	topic: string;
	students: number;
	runs: number;
	misconception: number;
	unknown: number;
};

/**
 * Present only when at least `threshold` students contributed. Below that the server sends
 * `null`: a mean over a handful of people can identify one of them.
 */
export type ClassAggregate = {
	runs: number;
	students: number;
	preCorrect: number;
	preTotal: number;
	postCorrect: number;
	postTotal: number;
	mastery: number;
	lucky: number;
	misconception: number;
	unknown: number;
	topics: ClassTopic[];
	hiddenTopics: number;
};

export type ClassView = {
	id: string;
	name: string;
	createdAt: string;
	role: "owner" | "member";
	/** Only the owner receives the code. */
	joinCode: string | null;
	members: number;
	contributors: number;
	threshold: number;
	aggregate: ClassAggregate | null;
};

async function readError(response: Response, fallback: string): Promise<string> {
	try {
		const body = (await response.json()) as { error?: unknown };
		return typeof body.error === "string" ? body.error : fallback;
	} catch {
		return fallback;
	}
}

export async function fetchClasses(): Promise<ClassLists> {
	const response = await fetch("/api/class", { headers: { accept: "application/json" } });
	if (!response.ok) throw new Error(`GET /api/class failed: ${response.status}`);
	const body = (await response.json()) as Partial<ClassLists>;
	return { owned: body.owned ?? [], joined: body.joined ?? [] };
}

/** Throws with the server's own sentence so the page can show it verbatim. */
export async function createClass(name: string): Promise<ClassSummary> {
	const response = await fetch("/api/class", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ name }),
	});
	if (!response.ok) throw new Error(await readError(response, "Could not create the class."));
	return (await response.json()) as ClassSummary;
}

export async function joinClass(code: string): Promise<{ id: string; name: string; alreadyJoined: boolean }> {
	const response = await fetch("/api/class/join", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ code }),
	});
	if (!response.ok) throw new Error(await readError(response, "Could not join that class."));
	return (await response.json()) as { id: string; name: string; alreadyJoined: boolean };
}

export async function fetchClass(id: string): Promise<ClassView> {
	const response = await fetch(`/api/class/${encodeURIComponent(id)}`, { headers: { accept: "application/json" } });
	if (!response.ok) throw new Error(await readError(response, "Could not load that class."));
	return (await response.json()) as ClassView;
}
