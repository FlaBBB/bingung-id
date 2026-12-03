import { For, Show } from "solid-js";
import FileText from "lucide-solid/icons/file-text";
import Image from "lucide-solid/icons/image";
import Mic from "lucide-solid/icons/mic";
import Presentation from "lucide-solid/icons/presentation";
import X from "lucide-solid/icons/x";
import { formatDuration, type MaterialEntry, type MaterialKind } from "@/lib/ingest";

/**
 * The material attached to the request: one list, several kinds, several of each kind.
 *
 * The list is the request builder's source of truth. A learner may attach three slide decks and a
 * recording; this panel is where they see what will be sent, remove a mistake, and read where each
 * text came from. The per-kind counts are shown because the request is judged by what it contains,
 * not by how many buttons were pressed.
 */

type Props = {
	entries: MaterialEntry[];
	/** Total characters that will be sent, against the server's cap. */
	total: number;
	cap: number;
	busy: boolean;
	onRemove: (id: string) => void;
	onEdit: (entry: MaterialEntry) => void;
};

const ICON: Record<MaterialKind, typeof Mic> = {
	audio: Mic,
	pdf: Presentation,
	docx: FileText,
	pptx: Presentation,
	image: Image,
	text: FileText,
};

export default function MaterialList(props: Props) {
	const counts = () => {
		const map: Record<MaterialKind, number> = { audio: 0, pdf: 0, text: 0, image: 0, docx: 0, pptx: 0 };
		for (const entry of props.entries) map[entry.kind] += 1;
		return map;
	};

	/** "2 pdfs · 1 audio · 1 photo": the request is described by what it holds, not by which button was used. */
	const summary = () => {
		const plural: Record<MaterialKind, string> = {
			audio: "audio",
			pdf: "pdfs",
			text: "notes",
			image: "photos",
			docx: "docx",
			pptx: "pptx",
		};
		return (Object.keys(counts()) as MaterialKind[])
			.filter((kind) => counts()[kind] > 0)
			.map((kind) => `${counts()[kind]} ${plural[kind]}`)
			.join(" · ");
	};

	return (
		<Show when={props.entries.length > 0}>
			<div class="border border-border bg-card">
				<div class="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-2">
					<h2 class="font-heading text-sm font-semibold">
						Attached material
						<span class="ml-2 font-mono text-[10px] font-normal uppercase tracking-wider text-muted-foreground">
							{summary()}
						</span>
					</h2>
					<span
						class="font-mono text-[10px] tabular-nums"
						classList={{
							"text-destructive": props.total > props.cap,
							"text-muted-foreground": props.total <= props.cap,
						}}
					>
						{props.total.toLocaleString("en")} / {props.cap.toLocaleString("en")} chars
					</span>
				</div>

				<ul class="divide-y divide-border">
					<For each={props.entries}>
						{(entry, index) => {
							const Icon = ICON[entry.kind];
							return (
								<li class="flex items-start gap-3 px-4 py-2.5">
									<Icon size={14} stroke-width={2} class="mt-0.5 shrink-0 text-muted-foreground" />
									<button
										type="button"
										onClick={() => props.onEdit(entry)}
										class="min-w-0 flex-1 text-left"
										title="Load this text into the editor to correct it"
									>
										<span class="flex flex-wrap items-baseline gap-2">
											<span class="font-mono text-[10px] text-muted-foreground">s{index() + 1}</span>
											<span class="truncate text-sm">{entry.label}</span>
											<span class="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
												{entry.kind}
											</span>
											<Show when={entry.note.edited}>
												<span class="border border-border px-1 font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
													edited
												</span>
											</Show>
										</span>
										<span class="mt-0.5 block text-[11px] text-muted-foreground">
											{provenance(entry)}
										</span>
									</button>
									<button
										type="button"
										onClick={() => props.onRemove(entry.id)}
										disabled={props.busy}
										class="mt-0.5 p-1 text-muted-foreground hover:text-destructive disabled:opacity-40"
										aria-label={`Remove ${entry.label}`}
										title="Remove from this request"
									>
										<X size={14} stroke-width={2} />
									</button>
								</li>
							);
						}}
					</For>
				</ul>
			</div>
		</Show>
	);
}

/** One line saying what produced this text, so a model-read page is never passed off as the source. */
function provenance(entry: MaterialEntry): string {
	const chars = `${entry.text.length.toLocaleString("en")} chars`;
	const note = entry.note;
	if (note.source === "pdf") {
		const scanned = note.scannedPages ?? 0;
		const pages = note.pages?.length ?? 0;
		const parts = [`${pages} page${pages === 1 ? "" : "s"}`, chars];
		parts.push(scanned > 0 ? `${scanned} read by the model` : "from the text layer");
		if ((note.imagesRead ?? 0) > 0) parts.push(`${note.imagesRead} picture(s) read`);
		if ((note.emptyPages ?? 0) > 0) parts.push(`${note.emptyPages} empty`);
		const skipped = (note.skippedPages ?? 0) + (note.imagesSkipped ?? 0);
		if (skipped > 0) parts.push(`${skipped} not read (limit)`);
		return parts.join(" · ");
	}
	if (note.source === "audio") {
		const parts = [note.durationSec ? formatDuration(note.durationSec) : "audio", chars];
		if (note.language) parts.push(`language ${note.language}`);
		return parts.join(" · ");
	}
	if (note.source === "image") {
		return `photo · ${chars} · read by the model`;
	}
	if (note.source === "docx" || note.source === "pptx") {
		const what = note.source === "pptx" ? `${note.slides ?? 0} slides` : "word document";
		const parts = [what, chars, "from the file — no model call"];
		if ((note.pictures ?? 0) > 0) parts.push(`${note.pictures} picture(s) not read`);
		return parts.join(" · ");
	}
	if (note.source === "text-file") return `file · ${chars}`;
	return `pasted text · ${chars}`;
}
