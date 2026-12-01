/**
 * The topic gate as a pipeline step: one cheap chat call, with an honest fallback.
 *
 * It sits between the sources and the build: sources in, a TopicAnalysis out. It never throws for a
 * model problem — a gate that cannot read its own reply must not stop a learner from building a map,
 * so it returns "one subject" and lets the build run. Only a provider failure (bad key, outage)
 * propagates, because that also stops the build anyway.
 */

import { coerceJson } from "@/lib/llm-parse.ts";
import { buildTopicPrompt } from "@/lib/prompt.ts";
import { type Source, renderSources, totalWords } from "@/lib/sources.ts";
import {
	analyseTopics,
	coherentFallback,
	parseTopicReply,
	type TopicAnalysis,
} from "@/lib/topics.ts";
import type { Tracer } from "@/lib/trace.ts";
import { isProviderError } from "@/providers/contract.ts";
import type { ChatBinding } from "@/providers/registry.ts";

/** A short transcript does not have room for two sessions; the call would only cost money. */
const MIN_WORDS_FOR_GATE = 120;

/**
 * Reads the material and decides whether the learner must choose a topic.
 *
 * `jsonEffort` is passed through so the gate honours the same drafting effort as the build; the
 * token budget is small on purpose (topics are short, and this call runs before every multi-source
 * build).
 */
export async function analyseMaterial(args: {
	sources: Source[];
	binding: ChatBinding;
	signal?: AbortSignal;
	tracer?: Tracer;
	jsonEffort?: Parameters<ChatBinding["chat"]["complete"]>[0]["effort"];
}): Promise<TopicAnalysis> {
	const { sources, binding, signal, tracer } = args;
	const model = binding.config.model;
	const provider = binding.provider;

	// One source with a handful of words is one subject by definition; asking costs a call.
	if (sources.length === 1 && totalWords(sources) < MIN_WORDS_FOR_GATE) {
		tracer?.event({ kind: "guard", name: "topics.skip", dropped: ["single short source"] });
		return coherentFallback(sources, model, provider);
	}

	try {
		const reply = await binding.chat.complete(
			{
				messages: [{ role: "user", content: buildTopicPrompt(renderSources(sources), sources.length) }],
				maxTokens: 1_500,
				temperature: 0,
				effort: args.jsonEffort,
				signal,
				tracer,
				label: "topics",
			},
			binding.config,
		);
		const parsed = parseTopicReply(coerceJson(reply.text), sources);
		return analyseTopics(parsed, sources, model, provider);
	} catch (error) {
		// A provider failure is an outage: it would fail the build too, so let it through.
		if (isProviderError(error)) throw error;
		// Anything else is a bad reply from a cheap gate: build anyway, and record why.
		tracer?.event({
			kind: "guard",
			name: "topics.fallback",
			dropped: [error instanceof Error ? error.message : String(error)],
		});
		return coherentFallback(sources, model, provider);
	}
}

/** Re-exported so the route file imports the pipeline, not the parsing helpers. */
export { focusFromAnalysis, renderFocus } from "@/lib/topics.ts";
