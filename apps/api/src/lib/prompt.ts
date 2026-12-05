/**
 * Extraction prompts. Versioned: bump PROMPT_VERSION whenever the text changes.
 *
 * Two stages, not one: the literature on automated concept-map extraction finds
 * that decomposing the task (concepts first, relations restricted to those
 * concepts) beats a single end-to-end prompt, and that relation extraction is
 * the weakest link (Galletti, Blin & Ilkou, LDK 2025).
 *
 * extract-4 follows docs/research/concept-map-quality.md: a focus question and a
 * root concept (Novak & Cañas), intermediate concepts so the map has levels instead
 * of a hub ("spoke", Kinchin 2000), links that say HOW two concepts relate (the
 * Tier A/B/C stoplists), at least one cross-link, and propositions that a novice
 * could plausibly get wrong, because the map is a Kit-Build diagnostic instrument.
 *
 * extract-5 adds the semantic rules the eval judge kept failing extract-4 on: the
 * concept that owns a property is the subject, the lecturer's modality survives
 * ("syarat" is "mensyaratkan", not "mempercepat"), an example belongs to the right
 * category, both sides of every contrast the lecturer warns about are kept, and each
 * specific idea carries its defining mechanism.
 *
 * extract-11 accepts several sources: material is rendered as labelled SOURCE blocks instead of one
 * transcript, and a learner's topic choice arrives as a FOCUS block that narrows what to map.
 *
 * extract-12 merges the two lineages. The prototype branch kept tuning its own copy of this file
 * (sizing with hard bounds the rubric can read, the parking lot in the relation stage, a repair-stage
 * prompt for terminology) while the product branch was four versions behind on extract-7. Merged, the
 * prompt and the rubric ask for the same size: a 60-word note is asked for 6 to 8 concepts, not for
 * 7 to 9 while the rubric rejects fewer than 8.
 *
 * extract-13 gives the terminology stage the page, not the teaser. The web step used to pass search
 * snippets ("a site mentions O(log N)") and nothing that states it, so a term could not be settled
 * against an outside source even when the search had found one. The harness now reads the top hits
 * and the prompt shows the page text; when no page can be read, the snippet stands in as before.
 *
 * extract-18 keeps the object out of the linking phrase. Audited run 57240d38 (SQL deck) delivered
 * five propositions shaped "INNER JOIN --menampilkan hanya baris yang cocok di kedua tabel--> JOIN":
 * the link carried the definition and the arrow ran back into the category, so the kit shipped a
 * sentence as a connector and the pair was connected twice. The link is now the verb alone, its
 * object becomes a concept, and a definition may not point back at the category it belongs to.
 *
 * extract-17 reads a long PDF in pages instead of refusing it. A 36-page deck hit the 20-page cap and
 * was reported as a failure with nothing read; the read action now takes a page window and a partial
 * read comes back as content with the rest named, so the model chooses whether to ask for more.
 *
 * extract-16 raises the fan-out a concept may have from four to six. extract-15's spine rule asks the
 * root to open one proposition per kind, and a category with four kinds plus what it measures opens
 * five or six: the rubric rejected the very shape the prompt had just asked for.
 *
 * extract-15 makes the lecture's own enumeration the map's spine. Measured on the Big O lecture: every
 * attempt connected each complexity class to its effect ("O(1) membuat jumlah tahapan") and none made
 * it a kind of "Big O notation", although the lecture says "ada empat yang paling sering". The
 * relation prompt now names that exact wrong shape; the rubric flags the unparented family.
 *
 * extract-14 lets the evidence stage run a loop instead of one call. The model chooses what to look
 * up next — search, read one of the results, or finish — inside a budget the harness owns, because
 * one fixed search cannot know which term needs a second source and which is already settled.
 *
 * Every relation must carry a verbatim evidence span. A relation the transcript
 * does not contain is a hallucination, and the server drops it before the map
 * is built.
 */

export const PROMPT_VERSION = "extract-18";

/**
 * What the learner chose to map, when the gate asked.
 *
 * It is prompt material, not a filter: the model is told which topics to cover and which were
 * deliberately left out, and the rubric judges the map against the focused size.
 */
export type BuildFocus = { topics: string[]; ignored?: string[] };

export function renderBuildFocus(focus: BuildFocus | undefined): string {
	if (!focus || focus.topics.length === 0) return "";
	const kept = focus.topics.join("; ");
	const dropped = (focus.ignored ?? []).filter((topic) => topic.trim() !== "");
	return `FOCUS (the learner chose this): map ${kept}.${
		dropped.length > 0 ? `\nDo NOT map: ${dropped.join("; ")}.` : ""
	}\nThe whole map must stay inside the focused subject; material about other topics is context, not content.`;
}

/**
 * Concept and proposition targets scale with the lecture: a 2-minute clip is not a semester.
 *
 * The ranges are numeric, not prose, because the rubric reads the same numbers. For a map to be
 * satisfiable, the proposition range must overlap [concepts-1, 2.2 x concepts]: fewer edges than
 * concepts-1 cannot connect the graph, and the hub ratio leaves no room for a few edges to carry
 * many concepts. A 266-word lecture aimed at "7 to 9 concepts / 7 to 10 propositions" handed the
 * model a target where almost every answer failed a HARD check, on every attempt.
 */
export type SizeTarget = {
	/** Soft target asked of the model. */
	concepts: readonly [number, number];
	propositions: readonly [number, number];
	/** Hard bounds. The rubric rejects outside these; the model is told the same numbers. */
	minConcepts: number;
	maxConcepts: number;
};

export function sizeTargets(transcript: string): SizeTarget {
	const words = transcript.trim().split(/\s+/).length;
	if (words < 400) return { concepts: [6, 8], propositions: [6, 10], minConcepts: 5, maxConcepts: 9 };
	if (words < 1500) return { concepts: [8, 12], propositions: [9, 16], minConcepts: 6, maxConcepts: 14 };
	return { concepts: [10, 15], propositions: [12, 20], minConcepts: 8, maxConcepts: 20 };
}

/** Human-readable form of a SizeTarget for the prompts ("6 to 8"). */
export const describeRange = ([min, max]: readonly [number, number]) => `${min} to ${max}`;

/** Characters of material the reconcile stage reads: it only needs context for the terms. */
const RECONCILE_CHARS = 24_000;

/**
 * Shares a character budget across several sources instead of taking it from whichever came first.
 * Each source gets an equal share of the budget (bounded by its own length), so a long recording
 * cannot hide the slides that define the same terms.
 */
export function shareBudget(parts: string[], budget: number): string {
	const perPart = Math.max(1, Math.floor(budget / Math.max(1, parts.length)));
	return parts.map((part) => (part.length <= perPart ? part : part.slice(0, perPart))).join("\n\n");
}

/**
 * The material section of every drafting prompt.
 *
 * `material` is the transcript, or the labelled SOURCE blocks when a request carried several. The
 * focus block sits immediately before it so the instruction is the last thing read before the text.
 * The label changes from "TRANSCRIPT" to "MATERIAL" deliberately: with several sources the model
 * must not assume one continuous speaker.
 */
function materialSection(material: string, focus: string | undefined, withColon = true): string {
	const label = material.includes("\nSOURCE s") ? "MATERIAL" : "TRANSCRIPT";
	const focusBlock = focus ? `${focus}\n\n` : "";
	return `${focusBlock}${label}${withColon ? ":" : ""}\n"""\n${material}\n"""`;
}

export function buildConceptPrompt(
	material: string,
	problems: string[] = [],
	sizing: string = material,
	focus?: BuildFocus,
): string {
	const size = sizeTargets(sizing);
	const repair =
		problems.length > 0
			? `\n\nREPAIR: your previous answer was rejected for:\n- ${problems.join("\n- ")}\nReturn a corrected answer that fixes exactly these problems.`
			: "";

	return `You prepare the CONCEPTS of a teaching concept map (Novak & Cañas) for the lecture transcript below.
Students will later rebuild the map from these concepts, so they must be the ideas the lecturer actually teaches.

Return STRICT JSON only, no markdown fence, no commentary:
{ "focusQuestion": "...", "root": "c1", "concepts": [ { "key": "c1", "label": "..." } ] }

Rules:
- "focusQuestion": one question in the transcript's language that the whole lecture answers, preferably a
  "Bagaimana …?" / "How …?" question about a mechanism or change (e.g. "Bagaimana Big O notation menggambarkan
  pertumbuhan jumlah langkah ketika input bertambah?").
- "root": the key of the MOST GENERAL concept, the one the focus question is about.
- ${describeRange(size.concepts)} concepts (never fewer than ${size.minConcepts} or more than ${size.maxConcepts}). Include the root, a few INTERMEDIATE concepts that group the details (a category,
  a mechanism, a quantity such as "ukuran input"), and the specific details/examples the lecturer explains.
  Intermediate concepts are what let the map have levels instead of a star around one hub.
- A concept is a noun phrase of 1-3 words copied from the transcript (same spelling, Indonesian stays
  Indonesian). Never a verb on its own, never an adjective on its own, never a sentence, no trailing punctuation.
- Keep technical notation exactly as written in the transcript: O(1), O(log N), O(N²), n.
- Labels are unique and one idea appears only once: never both "Big O" and "Big O notation".
- Skip things mentioned only in passing (greetings, the channel, tools, people's names) and meta talk.
- When the lecturer contrasts two ideas or warns that students mix them up ("beda", "jangan tertukar",
  "banyak yang salah", "vs"), include BOTH sides as concepts (e.g. stack and queue, TCP and UDP).
- When the lecture lists kinds of something ("ada empat …", "jenisnya …", "contohnya …"), include every kind
  the lecturer names and the category they belong to — the category is usually the root. The map is read as
  "these are kinds of that", so the category and its kinds must both survive.
- When the lecture defines a kind by what it returns or matches ("menampilkan hanya baris yang cocok di kedua
  tabel"), include the object of that definition as a concept too ("baris yang cocok", "kedua tabel"). Without
  it the definition has nowhere to go and the relation stage can only hang it back on the category. Each
  kind's object is usually different (INNER keeps matching rows, LEFT keeps every left row), so do not give
  five kinds one shared object.
${repair}

${materialSection(material, renderBuildFocus(focus))}`;
}

/**
 * Second stage: RECONCILE before drafting further.
 *
 * The material is not authority. A transcript comes from ASR and misspells the lecturer's own
 * terms ("ON" for O(N), "O1" for O(1), "O n" and "O log N" for O(log N)); a PDF can be a slide
 * summary with the same error. So the harness first decides what each term *means*, using
 * outside knowledge (web results when available, the model's own domain knowledge otherwise),
 * and only then writes the map from the reconciled terminology.
 *
 * The model must not silently "fix" things it is unsure about: every rewrite carries a
 * confidence and a reason, and the caller only applies the ones above threshold. A wrong silent
 * correction teaches a misconception just as well as a wrong copied label.
 */
export function buildReconcilePrompt(
	transcript: string,
	terms: { key: string; label: string }[],
	webEvidence: string | null,
): string {
	return buildReconcilePromptFor({ material: transcript }, terms, webEvidence);
}

/**
 * Reconcile reads only the terms and a bounded slice of the material, so with several sources the
 * slice is shared rather than taken from whichever source sorted first.
 */
export function buildReconcilePromptFor(
	material: { material: string; ifSources?: string[] },
	terms: { key: string; label: string }[],
	webEvidence: string | null,
): string {
	const transcript = material.ifSources ? shareBudget(material.ifSources, RECONCILE_CHARS) : material.material.slice(0, RECONCILE_CHARS);
	const list = terms.map((term) => `- ${term.key}: ${term.label}`).join("\n");
	const web = webEvidence
		? `\nOutside sources the harness read (title, URL, page text or excerpt):\n${webEvidence}\n`
		: "\nNo outside web results are available: use your own knowledge of this subject.\n";

	return `You are checking the TERMINOLOGY of a teaching concept map before it is built.
The source material below was typed, transcribed from audio (automatic speech recognition), or
converted from a PDF. Transcriptions mis-hear technical terms, PDFs carry slide abbreviations, so
a term that appears in the source is NOT proof that it is written correctly.

Terms the extractor took from the source:
${list}
${web}
Read the transcript carefully and decide, for each term, what the lecturer actually means and how
that concept is normally written in this subject. Correct only what you are confident about: a
mis-heard name, a missing symbol, a wrong capitalisation of a well-known notation. Do NOT invent
new concepts, do NOT change the meaning of a term, and do NOT "improve" a term that is already a
valid way of writing it in this lecture.

Return STRICT JSON only, no markdown fence, no commentary:
{ "terms": [ { "key": "c4", "canonical": "O(N)", "confidence": 0.95, "reason": "ASR wrote ON; Big O notation writes O(N)", "basis": "knowledge" } ], "unresolved": ["c12"] }

Rules:
- One entry per term you want to rewrite. A term you leave out stays exactly as it is.
- "confidence": 0 to 1. Use at least 0.85 only when you are sure; below that the harness ignores it
  anyway, so an honest low number costs nothing.
- "basis": "web" when an outside source above states it, "knowledge" when it comes from your own
  knowledge of the subject.
- "canonical": 1-4 words, the form a textbook would print. Keep the lecturer's language (Indonesian
  stays Indonesian) and keep the concept distinct from the others.
- "unresolved": keys whose spelling you suspect is wrong but cannot decide.

TRANSCRIPT:
${transcript}`;
}

export function buildRelationPrompt(
	material: string,
	stage: { concepts: { key: string; label: string }[]; root?: string; focusQuestion?: string },
	problems: string[] = [],
	sizing: string = material,
	focus?: BuildFocus,
): string {
	const size = sizeTargets(sizing);
	const list = stage.concepts.map((concept) => `- ${concept.key}: ${concept.label}`).join("\n");
	const root = stage.concepts.find((concept) => concept.key === stage.root);
	const repair =
		problems.length > 0
			? `\n\nREPAIR: your previous propositions were rejected for:\n- ${problems.join("\n- ")}\nFix exactly these problems and keep everything else that was right.`
			: "";

	return `You connect the CONCEPTS of one lecture into the propositions of a teaching concept map (Novak & Cañas).
Students rebuild this map from its parts (Kit-Build): they get every concept and every link label and must
reconnect them. A wrong connection is reported as a misconception, so every proposition must be a true,
specific, testable claim the lecturer makes.

Return STRICT JSON only, no markdown fence, no commentary:
{ "propositions": [ { "concept": "c1", "link": "...", "to": "c2", "evidence": "..." } ], "parked": ["c7"] }

Focus question: ${stage.focusQuestion ?? "(none)"}
Root (most general concept): ${root ? `${root.key}: ${root.label}` : "(none)"}
Concepts (use ONLY these keys). Every concept you can connect with a TRUE relation from the lecture belongs in
the propositions; a concept with no honest relation moves to "parked" (Novak & Cañas' parking lot):
${list}

Rules:
- ${describeRange(size.propositions)} propositions. Do NOT invent a relation to reach a number: a parked concept is
  left out of the map, an invented link is a misconception the learner is taught as truth.
- "parked": the keys you could not connect with a relation the lecturer states. Leave it out or empty when every
  concept has a real relation. Never park a concept only because writing the link is hard.
- Read every proposition as a sentence "<concept> <link> <to>". It must be grammatical, true, and what the
  lecturer says. Direction matters: the subject comes first.
- SPINE FIRST: when the lecture enumerates kinds or members of one idea ("ada empat …", "jenisnya …",
  "contohnya …"), the map's spine is that idea → its kinds, every kind joined with the SAME link.
  A kind connected only to its effect is a broken map: "O(1) --membuat--> jumlah tahapan" without
  "O(1) --jenis dari--> Big O notation" loses the one thing the lecture says about the four.
  Write the membership propositions first, then the defining relation of each kind.
- STRUCTURE: start from the root, go to the intermediate concepts, then to the details (general → specific).
  No concept may take part in more than 4 propositions as "to", and no concept may start more than 6
  (the category of a four-kind enumeration needs one line per kind).
  Never attach many concepts to one shared target; relate them through an intermediate concept instead.
  When the map has 9 or more concepts, add at least one cross-link: a proposition the lecturer states between two
  different branches. Below that the map is a tree by definition, and a forced cross-link is an invented edge.
  Kinds of the same category hang from the same parent: if the root or an intermediate concept opens one kind,
  it opens all of them (or they hang from an intermediate category concept). Every example connects to the
  idea it illustrates, so no pair of concepts floats on its own.
  ONE CATEGORY, ONE LINK: members of the same set share the same link label. If O(1), O(N), O(N^2) and
  O(log N) are all kinds of Big O notation, every one of them uses the same phrase ("jenis dari"); never
  mix synonyms ("jenis dari" for two and "bagian dari" for the others), because the kit treats the label
  as the measurement and a synonym looks like a different relation.
  NAME THE LINK BETWEEN A THING AND ITS EXAMPLE: a notation and the algorithm it is measured on are
  related ("binary search berjalan dalam O(log N)"), not merely siblings under the root. If the lecture
  uses an example to explain a term, say so with a relation between them.
  At most one proposition per pair of concepts, in one direction: a pair never gets a second proposition
  running back.
- LINK — read it out loud first. "<concept> <link> <to>" must be a sentence a lecturer would say in class, in
  the transcript's language. If it sounds like a word-for-word translation from English, it is wrong.
  THE LINK IS THE VERB, NOT THE CLAIM. Keep the verb in the link; everything after it is the target
  concept. "INNER JOIN --menampilkan hanya baris yang cocok di kedua tabel--> JOIN" is wrong twice:
  the link carries its own object, and the arrow runs back into the category the kind belongs to.
  Write "INNER JOIN --hanya menampilkan--> baris yang cocok" and make "baris yang cocok" a concept.
  "O(1) --membuat jumlah tahapan tetap sama--> jumlah tahapan" repeats the object in the link and in
  the node; write "O(1) --membuat--> jumlah tahapan tetap". If the lecture's definition needs a third
  idea, add it as a concept and split the proposition in two.
  Length follows the verb: 1-3 words, up to 5 when the verb needs its complement ("tumbuh kuadratik
  terhadap"), never a clause ("baris yang ...", "ketika ..."). The link is a phrase, never a full
  sentence ("jumlah tahapan menjadi tetap karena data bertambah" is two propositions).
  A DEFINITION IS NEVER A PROPOSITION BACK TO THE CATEGORY. "X --jenis dari--> Y" already says X is a
  kind of Y; do not add "X --<its definition>--> Y" — that reads as one long sentence and the pair is
  connected twice. Use a concept from the list that the definition is about ("baris yang cocok",
  "kedua tabel"); if there is none, park the definition instead of pointing it at the category, and never
  force every kind onto one shared object — a definition that is false for a kind is worse than a parked one.
  Prefer this vocabulary: short, common and reusable is exactly what the kit needs.
      definition or kind: adalah, merupakan, jenis dari, bagian dari
      example: adalah contoh, contohnya   (the example is the subject: "faktorial adalah contoh rekursi")
      composition: terdiri dari, memiliki, berisi
      requirement: membutuhkan, memerlukan, bergantung pada
      action: memanggil, menyimpan, mengembalikan, menambah, menghentikan, mewarisi, membagi dua
      cause or effect: menyebabkan, mencegah, menghasilkan, dihitung dari
      comparison or alternative: dapat diganti dengan, lebih cepat dari, berbeda dengan
      purpose: digunakan untuk, mempercepat, mengukur
  Use another phrase only when none of these states the relation.
  Never use: mengilustrasikan, menggambarkan, mendemonstrasikan (an example IS "adalah contoh" of the general
  idea), menggantikan ("dapat diganti dengan", with the concept that gets replaced first), bertambah seiring,
  seiring dengan (name what actually changes), terkait, berkaitan dengan, berhubungan dengan, tentang, mengenai,
  melibatkan, dan, dengan.
  Use at most 2 of: memiliki, mempunyai, adalah, merupakan, termasuk, menggunakan, menjelaskan, menghasilkan,
  mengikuti, menerapkan, menunjukkan — only when it is literally the relation.
  Never a bare intransitive verb ("meningkat", "tumbuh", "bertambah", "berkurang", "naik", "turun"): add the
  complement that makes it a sentence ("tumbuh kuadratik terhadap", "berkurang setengahnya").
  Never a verb whose effect the reader cannot see ("menjaga", "mengatur", "menangani", "berhubungan dengan"):
  say what it makes the other concept do.
  The link must not contain a concept label and must not carry its own object. A link label may repeat
  only for the members of one category (every kind of Y joins to Y with the same phrase); any other
  label is used at most twice. Two examples may share "adalah contoh"; two unrelated relations may not
  share one label.
- If the lecture explains a process or a change (growth, a loop, recursion, sorting, searching), state what
  actually changes: "tumbuh kuadratik terhadap", "membagi dua", "tidak bergantung pada". A link that only says
  two things move together ("bertambah seiring") names no relation.
- MEANING (check every proposition before you answer):
  - The subject is the concept the claim is about: "stack bekerja secara LIFO", not "LIFO dimiliki stack".
  - Keep the lecturer's strength: a requirement ("syarat", "harus", "wajib") is "mensyaratkan"/"wajib", never
    "mempercepat" or "membantu"; "kalau ada"/optional is never "selalu"; "atau" is never "hanya".
  - An example belongs to the category the lecturer gives it: a deadlock case is an example of deadlock, not of
    deadlock prevention; a requirement of an algorithm is not a property of its complexity class.
  - Each specific concept gets the relation that defines it (its mechanism or its rule), e.g. what each
    recursive call makes smaller, or what a hash function maps a key to.
  - Every contrast the lecturer warns about gets a proposition that states the difference itself, or one
    defining proposition on each side (e.g. "TCP menjamin urutan paket", "UDP tidak menjamin urutan paket").
- Prefer propositions a novice could get wrong, and make neighbouring ideas distinguishable
  (e.g. which search runs in O(log N) and which in O(N)).
- "evidence" MUST be copied verbatim from the transcript: the sentence or clause (8-25 words) that states this
  relation. Do not paraphrase, do not merge sentences. A sentence that merely mentions both words is not enough.
- Never use introductions, greetings, "di video ini", channel/meta talk, or summaries as evidence.${repair}

${materialSection(material, renderBuildFocus(focus))}`;
}

/**
 * Topic gate prompt, run before the build when a request carries several sources.
 *
 * Deliberately not part of PROMPT_VERSION: it never produces a concept or a relation, so it cannot
 * change the map's scores; it only decides whether the learner is asked which part to map.
 *
 * The model is asked to name topics as a learner would, then judge how far apart each pair is. The
 * judgement is a separate field rather than a threshold on a number, because "berhubungan tapi
 * jauh" (stack vs linked list) is a distinction a similarity score cannot make: both are data
 * structures, and they belong in different lectures.
 *
 * topics-2 pins the size of a topic. Measured on the 4 820-word Big O lecture, topics-1 split one
 * session into "Big O notation dan empat kelas" / "praktik O(1) dan O(N)" / "praktik O(N^2) dan
 * O(log N)": three sections of one subject, all judged related. That is an outline, not a choice a
 * learner should ever be asked to make, so the prompt now names that exact split as the mistake.
 */
export const TOPIC_PROMPT_VERSION = "topics-2";

export function buildTopicPrompt(sourcesBlock: string, sourceCount: number): string {
	return `You decide whether the material below is about ONE subject or several.

The material was attached to one request by a student. It may be one lecture (a recording plus its
slides plus some notes), or it may mix a recap of last week, this week's lecture, and a note from a
different course. A teaching concept map of 10-20 nodes cannot represent several subjects at once,
so before it is built we need to know what a learner would want mapped.

Return STRICT JSON only, no markdown fence, no commentary:
{ "topics": [ { "title": "...", "summary": "...", "sources": ["s1"], "weight": 0.62 } ],
  "relations": [ { "a": 1, "b": 2, "relation": "related|distant|unrelated", "why": "..." } ],
  "main": [1], "label": "Topik utama", "reason": "..." }

Rules:
- 1 to 4 topics, in the language of the material. A topic is the subject of one lecture or session,
  at the size a lecturer writes on a title slide ("Rekursi dan basis kasus", "Big O notation"),
  never a chapter, a section, an example, or a single concept.
- A lecture that explains a subject and then demonstrates it in code is ONE topic. "Big O notation:
  the four classes, then O(1), O(N), O(N^2) and O(log N) in Python" is one topic; it is not
  "concept", "practice O(1)/O(N)" and "practice O(N^2)/O(log N)".
- Return ONE topic when every part serves the same subject, and leave "relations" empty then. Ask
  yourself whether a learner would want two different maps: if one map explains all of it, there is
  one topic.
- Split only when the request truly needs two maps: another session of the same course (last week's
  stack vs this week's Big O), a different course, or a subject the lecturer sets aside.
- "summary": one sentence saying what the material actually says about it.
- "sources": which source ids (${sourceCount > 1 ? "s1 through s" + sourceCount : "s1"}) contain it. A topic that only
  appears in the first and last paragraph of a source is still that source's topic.
- "weight": the share of the material about it, 0 to 1. The weights should roughly add up to 1.
- "relations": judge every pair that matters, using:
    "related"   the same subject (a lecture and its slides: Big O notation and its examples)
    "distant"   the same field but a different session, so a map of one does not explain the other
                (stack vs linked list; recursion vs Big O; inheritance vs sorting)
    "unrelated" different subjects entirely (a debugger demo inside a recursion lecture)
  "distant" exists on purpose: two topics can share a field and still belong in different lectures.
  When you are unsure between related and distant, choose related: asking a learner whose material is
  coherent is worse than missing a weak boundary.
- "why": for distant or unrelated pairs, one clause a student would understand
  ("rekursi menjelaskan cara fungsi memanggil dirinya; Big O menjelaskan biaya waktunya").
- "main": the topics that form the main subject of the request, by 1-based index. With one topic
  that is just [1]. When the material mixes topics, name the group a student would most likely want
  mapped: usually what the longest or the most detailed source covers, not the recap.
- "label": a short name for that group, in the material's language ("Topik utama: Rekursi").
- "reason": one sentence explaining the choice.

MATERIAL:
${sourcesBlock}`;
}

/* ------------------------------------------------------------------------ *
 * The evidence loop
 *
 * The single-call stage gets one search and one page, chosen before the model has read anything.
 * The loop replaces that fixed script with a choice per turn — search, read, or finish — while the
 * harness keeps what must not be negotiable: a budget, the tools that exist, and the shape of a
 * rewrite. The model never sees the answer to "is this term right"; it sees what it looked up.
 * ------------------------------------------------------------------------ */

/** One thing the loop did, as the next turn and the trace read it. */
export type EvidenceStep = { action: string; input: string; summary: string };

export type EvidenceLoopState = {
	terms: { key: string; label: string }[];
	/** A bounded slice of the material: the pages the model reads are the rest of its context. */
	material: string;
	steps: EvidenceStep[];
	turn: number;
	turnsLeft: number;
	toolsLeft: number;
};

function evidenceHistory(steps: EvidenceStep[]): string {
	if (steps.length === 0) return "(nothing yet)";
	return steps
		.map((step, index) => `${index + 1}. [${step.action}] ${step.input}${step.summary ? `\n   ${step.summary}` : ""}`)
		.join("\n");
}

function evidenceTerms(terms: { key: string; label: string }[]): string {
	return terms.map((term) => `- ${term.key}: ${term.label}`).join("\n");
}

const EVIDENCE_RULES = `Rules:
- Every reply is STRICT JSON, one action, no markdown fence, no commentary.
- "thought": one short sentence on why this action. It is recorded and shown to the learner's
  trajectory, so write it for a reader, not for yourself.
- search: one query, 2-8 words. Search the term and its field ("O(1) big o notation"), never a
  whole sentence. Two searches is usually enough; a third search on the same terms finds the same
  pages. If a result cannot be read (a PDF, a 403), pick another result instead of searching again.
- read: ONE url that appeared in a result above, and prefer one you have not read yet. You cannot
  read an address you have not seen; the harness will refuse one. Read a page before you rewrite a
  term because of it: a snippet is a hint, the page is the evidence. A result marked "pdf" is
  readable too — its text layer is quoted, and pages without one are read by a vision model, so it
  is slower; read one when it is the source that states the term.
- A long PDF is read in pages. "pages" takes one window ("1-20", "21-36", or one page). When a read
  reports that it covered only part of the document, ask for the next window if you still need it;
  do not discard the source because it is long.
- finish: one entry per term you want to rewrite
    { "key": "c2", "canonical": "kasus dasar", "confidence": 0.9, "reason": "...", "basis": "web" }
  "basis" is "web" only when a page you read states it, "knowledge" otherwise. List in "unresolved"
  the keys whose spelling you suspect is wrong but cannot decide. A term you leave out stays
  exactly as it is.
- WHAT MAY BE REWRITTEN — this is an outside source checking the lecturer's spelling, not an
  editor. Fix only what is wrong in the source: a mis-heard name, a missing symbol, a wrong
  capitalisation of a well-known notation. KEEP THE LECTURER'S LANGUAGE: an Indonesian lecture
  keeps Indonesian labels, so "jumlah tahapan" is never rewritten to "number of steps". Never
  invent a concept, never change the meaning, and never "improve" a term that is already a valid
  way of writing it in this lecture.
- "canonical": 1-4 words, the form a textbook would print, and still distinct from the other terms.
- Finish as soon as the terms you doubted are settled. A term that is already correct needs no
  action, and one page that settles your doubt is enough. Do not spend turns on terms you were
  never in doubt about.`;

export function buildEvidenceLoopPrompt(state: EvidenceLoopState): string {
	return `You are the EVIDENCE stage of a teaching concept-map harness.

A lecture was read and split into concepts. Your job is to decide, term by term, whether the
lecturer's spelling is right, using the open web. The material may be a transcript from automatic
speech recognition (it mis-hears technical terms) or a PDF from slides (it carries abbreviations),
so a term that appears in the source is not proof that it is written correctly.

Terms the extractor took from the source:
${evidenceTerms(state.terms)}

Material (a bounded slice; the pages you read are the rest of your context):
"""
${state.material}
"""

Tools, ONE per reply:
  { "action": "search", "query": "...", "thought": "..." }
  { "action": "read",   "url": "https://...", "pages": "1-20", "thought": "..." }
  { "action": "finish", "terms": [...], "unresolved": [...], "thought": "..." }

${EVIDENCE_RULES}

Turn ${state.turn}. You have ${state.turnsLeft} turn(s) and ${state.toolsLeft} tool call(s) left.
What you have done so far (oldest first):
${evidenceHistory(state.steps)}

Return the next action as STRICT JSON only.`;
}

export function buildEvidenceFinishPrompt(state: { terms: { key: string; label: string }[]; material: string; steps: EvidenceStep[] }): string {
	return `You are the EVIDENCE stage of a teaching concept-map harness, and your turn budget is spent.
No more searches or pages: answer from what you have.

Terms:
${evidenceTerms(state.terms)}

Material (a bounded slice):
"""
${state.material}
"""

What you looked up:
${evidenceHistory(state.steps)}

Return STRICT JSON only, no commentary, no fence:
{ "terms": [ { "key": "c2", "canonical": "kasus dasar", "confidence": 0.9, "reason": "...", "basis": "web" } ], "unresolved": ["c9"] }

- Only rewrite what the evidence above supports; a term you leave out stays exactly as it is.
- Fix only what is wrong in the source: a mis-heard name, a missing symbol, a wrong capitalisation
  of a well-known notation. KEEP THE LECTURER'S LANGUAGE: an Indonesian lecture keeps Indonesian
  labels, so "jumlah tahapan" is never rewritten to "number of steps". Never invent a concept,
  never change the meaning, and never "improve" a term that is already correct.
- "canonical": 1-4 words, the form a textbook would print, still distinct from the other terms.
- "basis": "web" when a page you read states it, "knowledge" otherwise.
- "confidence": 0.85+ only when you are sure; below that the harness ignores the rewrite anyway.`;
}
