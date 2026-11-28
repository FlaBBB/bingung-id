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
 * extract-6 fixes the word choice of link labels (notes: catatan-perbaikan-concept-map.md).
 * extract-5 links were grammatical but read like translated English: "faktorial
 * mengilustrasikan rekursi", "iterasi menggantikan rekursi", "call stack bertambah seiring
 * recursive case". A link is now chosen by reading the proposition out loud as a sentence a
 * lecturer would say, from a short reusable vocabulary; literal translations of the English
 * verb are named and banned, six rejected/accepted pairs are shown, and quality.ts rejects
 * the banned labels so the repair loop can ask again.
 *
 * Every relation must carry a verbatim evidence span. A relation the transcript
 * does not contain is a hallucination, and the server drops it before the map
 * is built.
 */

export const PROMPT_VERSION = "extract-6";

/** Concept and proposition targets scale with the lecture: a 2-minute clip is not a semester. */
export function sizeTargets(transcript: string) {
	const words = transcript.trim().split(/\s+/).length;
	if (words < 400) return { concepts: "7 to 9", propositions: "7 to 10" };
	if (words < 1500) return { concepts: "8 to 12", propositions: "9 to 14" };
	return { concepts: "10 to 15", propositions: "12 to 18" };
}

export function buildConceptPrompt(transcript: string, problems: string[] = []): string {
	const size = sizeTargets(transcript);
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
  "Bagaimana …?" / "How …?" question about a mechanism or change (e.g. "Bagaimana Big O notation menjelaskan
  pertumbuhan jumlah langkah ketika input bertambah?").
- "root": the key of the MOST GENERAL concept, the one the focus question is about.
- ${size.concepts} concepts. Include the root, a few INTERMEDIATE concepts that group the details (a category,
  a mechanism, a quantity such as "ukuran input"), and the specific details/examples the lecturer explains.
  Intermediate concepts are what let the map have levels instead of a star around one hub.
- A concept is a noun phrase of 1-3 words in the lecturer's own words (same spelling, Indonesian stays
  Indonesian). Never a verb on its own, never an adjective on its own, never a sentence, no trailing punctuation.
- Keep the qualifier a claim needs: if what is exponential is the recursive form, the concept is
  "Fibonacci rekursif", not "Fibonacci"; if a rule holds only for the iterative form, name that form. A concept
  that is too general makes every proposition about it false, and the relation stage cannot fix it.
- Keep technical notation exactly as written in the transcript: O(1), O(log N), O(N²), n.
- Labels are unique and one idea appears only once: never both "Big O" and "Big O notation".
- Skip things mentioned only in passing (greetings, the channel, tools, people's names) and meta talk.
- When the lecturer contrasts two ideas or warns that students mix them up ("beda", "jangan tertukar",
  "banyak yang salah", "vs"), include BOTH sides as concepts (e.g. stack and queue, TCP and UDP).
- When the lecture lists kinds of something, include every kind the lecturer explains and the category they
  belong to.${repair}

TRANSCRIPT:
"""
${transcript}
"""`;
}

export function buildRelationPrompt(
	transcript: string,
	stage: { concepts: { key: string; label: string }[]; root?: string; focusQuestion?: string },
	problems: string[] = [],
): string {
	const size = sizeTargets(transcript);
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
{ "propositions": [ { "concept": "c1", "link": "...", "to": "c2", "evidence": "..." } ] }

Focus question: ${stage.focusQuestion ?? "(none)"}
Root (most general concept): ${root ? `${root.key}: ${root.label}` : "(none)"}
Concepts (use ONLY these keys, every key at least once):
${list}

Rules:
- ${size.propositions} propositions.
- Read every proposition as a sentence "<concept> <link> <to>". It must be grammatical, true, and what the
  lecturer says. Direction matters: the subject comes first.
- STRUCTURE: start from the root, go to the intermediate concepts, then to the details (general → specific).
  No concept may take part in more than 4 propositions as "to", and no concept may start more than 4.
  Never attach many concepts to one shared target; relate them through an intermediate concept instead.
  Add at least one cross-link: a proposition the lecturer states between two different branches.
  Kinds of the same category hang from the same parent: if the root or an intermediate concept opens one kind,
  it opens all of them (or they hang from an intermediate category concept). Every example connects to the
  general idea it belongs to, so no pair of concepts floats on its own.
  At most one proposition per pair of concepts.
- LINK — read it out loud first. "<concept> <link> <to>" must be a sentence a lecturer would actually say in
  class, in the transcript's language. If it sounds like a word-for-word translation from English, it is wrong.
  - 1-3 words. Never more.
  - Prefer this vocabulary: short, common, and reusable is exactly what the kit needs.
      definition or kind: adalah, merupakan, jenis dari, bagian dari
      example: adalah contoh, contohnya   (the example is the subject: "faktorial adalah contoh rekursi")
      composition: terdiri dari, memiliki, berisi
      requirement: membutuhkan, memerlukan, bergantung pada
      action: memanggil, menyimpan, mengembalikan, menambah, menghentikan, mewarisi
      cause or effect: menyebabkan, mencegah, menghasilkan
      comparison or alternative: dapat diganti dengan, lebih cepat dari, berbeda dengan
      purpose: digunakan untuk, mempercepat
    Use another phrase only when none of these states the relation.
  - Never use: mengilustrasikan, menggambarkan, mendemonstrasikan (an example IS "adalah contoh" of the general
    idea; the idea does not get illustrated by it), menggantikan ("dapat diganti dengan", with the concept that
    gets replaced first), bertambah seiring, seiring dengan (name what actually changes), terkait, berkaitan
    dengan, berhubungan dengan, tentang, mengenai, melibatkan, dan, dengan.
  - Use at most 2 of: memiliki, mempunyai, adalah, merupakan, termasuk, menggunakan, menjelaskan, menghasilkan,
    mengikuti, menerapkan, menunjukkan — only when it is literally the relation.
  - Never a bare intransitive verb ("meningkat", "tumbuh", "bertambah", "berkurang", "naik", "turun"): add the
    complement that makes it a sentence ("tumbuh kuadratik terhadap", "berkurang setengahnya").
  - The link must not contain a concept label, and no link label may be used more than twice. Two examples may
    share "adalah contoh"; two unrelated relations may not share one label.
- Rewrites of the mistakes this kind of lecture invites (left rejected, right accepted). They show the shape of
  a link, not content: do not add a proposition about them unless this transcript states it.
    "faktorial mengilustrasikan rekursi"              → "faktorial adalah contoh rekursi"
    "iterasi menggantikan rekursi"                    → "rekursi dapat diganti dengan iterasi"
    "call stack bertambah seiring recursive case"     → "recursive case menambah call stack"
    "base case menghentikan recursive case"           → "base case menghentikan rekursi"
    "Fibonacci menyebabkan kompleksitas eksponensial" → "Fibonacci rekursif menyebabkan kompleksitas eksponensial"
    "memoisasi menghindari perhitungan ulang"         → "memoisasi mempercepat Fibonacci rekursif"
- If the lecture explains a process or a change (growth, a loop, recursion, sorting, searching), include at least
  two propositions that state the change ("membagi dua", "tumbuh linear terhadap", "tidak bergantung pada").
- MEANING (check every proposition before you answer):
  - The subject is the concept the claim is about: "stack bekerja secara LIFO", not "LIFO dimiliki stack".
  - The subject is the one that acts: "recursive case menambah call stack", not "call stack bertambah seiring
    recursive case". A passive is allowed only when it is genuinely the sentence the lecturer would say.
  - An example points at the general idea it belongs to: "faktorial adalah contoh rekursi", never the reverse.
  - Never widen a claim. If the lecturer's statement holds only for one variant, connect the concept for that
    variant; if no concept is specific enough, connect the claim to the mechanism that owns it.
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

TRANSCRIPT:
"""
${transcript}
"""`;
}
