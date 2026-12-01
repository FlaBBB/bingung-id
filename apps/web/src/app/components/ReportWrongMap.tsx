import { Show, createSignal } from "solid-js";
import { isRecord } from "@/lib/guards";
import { apiUrl } from "@/lib/api-base";

/**
 * "Report a wrong map" — required wherever a score is shown. Writes one JSON
 * line on the server so a bad AI reference map is on record instead of being
 * silently trusted.
 */
type Props = {
	context: Record<string, unknown>;
};

export default function ReportWrongMap(props: Props) {
	const [open, setOpen] = createSignal(false);
	const [detail, setDetail] = createSignal("");
	const [busy, setBusy] = createSignal(false);
	const [receipt, setReceipt] = createSignal<string | null>(null);
	const [error, setError] = createSignal<string | null>(null);

	async function send() {
		setBusy(true);
		setError(null);
		try {
			const res = await fetch(apiUrl("/report"), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ kind: "wrong_map", detail: detail(), context: props.context }),
			});
			const json: unknown = await res.json().catch(() => null);
			const id = isRecord(json) && typeof json.id === "string" ? json.id : null;
			if (!res.ok || !id) {
				const message = isRecord(json) && typeof json.error === "string" ? json.error : `request failed (${res.status})`;
				throw new Error(message);
			}
			setReceipt(id);
			setOpen(false);
			setDetail("");
		} catch (e) {
			setError(e instanceof Error ? e.message : "report failed");
		} finally {
			setBusy(false);
		}
	}

	return (
		<div class="text-[11px]">
			<Show
				when={!receipt()}
				fallback={
					<p class="text-muted-foreground">
						Report stored as <span class="font-mono text-foreground">{receipt()}</span>. Thank you — a
						wrong reference map is exactly what this button is for.
					</p>
				}
			>
				<Show
					when={open()}
					fallback={
						<button
							type="button"
							onClick={() => setOpen(true)}
							class="border border-border px-2 py-0.5 text-muted-foreground hover:border-destructive hover:text-destructive"
						>
							Report a wrong map
						</button>
					}
				>
					<div class="space-y-2 border border-border bg-card p-2">
						<label class="block text-muted-foreground" for="report-detail">
							What looks wrong? (optional)
						</label>
						<textarea
							id="report-detail"
							value={detail()}
							onInput={(e) => setDetail(e.currentTarget.value)}
							rows={2}
							maxLength={2000}
							class="w-full resize-y border border-input bg-background px-2 py-1 text-xs"
							placeholder="e.g. this relation was never stated in the lecture"
						/>
						<div class="flex gap-2">
							<button
								type="button"
								onClick={() => void send()}
								disabled={busy()}
								class="border border-destructive/50 px-2 py-0.5 text-destructive disabled:opacity-50"
							>
								{busy() ? "Sending…" : "Send report"}
							</button>
							<button
								type="button"
								onClick={() => setOpen(false)}
								class="border border-border px-2 py-0.5"
							>
								Cancel
							</button>
						</div>
						<Show when={error()}>
							<p class="text-destructive">{error()}</p>
						</Show>
					</div>
				</Show>
			</Show>
		</div>
	);
}
