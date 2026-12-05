/**
 * One file field out of a multipart body.
 *
 * Shared by `/api/ingest/*` and `/api/uploads`, so both answer a missing field the same way. Read with
 * the platform `Request.formData()`, not an Elysia body schema: it is a genuine web-standard multipart
 * parse, keeps `File` metadata (name and MIME type) that the body schema flattens, and has no
 * dependency on the runtime adapter.
 *
 * The parsed form travels back with the file because a request body can only be read once: a second
 * `formData()` on the same request returns an empty form, which would silently drop the side fields.
 */

export type UploadedFile = { data: Uint8Array; name: string; type: string };

/** undici's FormData, not the DOM one: the two declarations disagree while behaving identically. */
export type ParsedForm = Awaited<ReturnType<Request["formData"]>>;

export type UploadedForm = { file: UploadedFile; form: ParsedForm };

export async function readUploadForm(request: Request, field: string): Promise<UploadedForm | { error: string }> {
	// Let TS infer from `request.formData()`: it is undici's FormData, not the DOM one, and the two
	// declarations disagree on the iterator types while behaving identically at runtime.
	let form: ParsedForm;
	try {
		form = await request.formData();
	} catch {
		return { error: "Send the file as multipart/form-data." };
	}
	const value = form.get(field);
	if (!(value instanceof Blob)) return { error: `Missing file field "${field}".` };
	const name = value instanceof File && value.name ? value.name : field;
	const data = new Uint8Array(await value.arrayBuffer());
	return { file: { data, name, type: value.type }, form };
}

/** A plain text form field beside the file, trimmed, or undefined when absent or blank. */
export function textField(form: ParsedForm, name: string): string | undefined {
	const value = form.get(name);
	return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}
