/**
 * Image → text. The domain half of the photo ingest path.
 *
 * The photo of a whiteboard, a screenshot of a slide, a picture of a diagram: the material a student
 * actually has when they did not download anything. It is read by the same vision capability the PDF
 * reader uses for a page without a text layer (`DocumentProvider.readPage`), so there is no second
 * model path — only a second door into the first one.
 *
 * What is accepted is decided from the bytes, not from the browser's declared type: a screenshot
 * saved with the wrong extension is still a screenshot, and an iPhone HEIC is still a format the
 * vision model cannot take.
 *
 * The pipeline rule (agent-prd §5) still holds after the read: an image is text once, and every
 * relation drafted from it must quote that text. A model that invents a whiteboard diagram is a
 * fabricated map with extra steps.
 */

/** Formats every vision model on the provider contract can decode. */
export const ACCEPTED_IMAGES: { mime: string; label: string }[] = [
	{ mime: "image/png", label: "PNG" },
	{ mime: "image/jpeg", label: "JPEG" },
	{ mime: "image/webp", label: "WebP" },
	{ mime: "image/gif", label: "GIF" },
];

export const IMAGE_ACCEPT = ACCEPTED_IMAGES.map((entry) => entry.mime).join(",");
export const IMAGE_LABELS = ACCEPTED_IMAGES.map((entry) => entry.label);

export function isAcceptedImage(mimeType: string): boolean {
	const mime = mimeType.toLowerCase().split(";")[0]!.trim();
	return ACCEPTED_IMAGES.some((entry) => entry.mime === mime);
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
	if (bytes.byteLength < offset + signature.length) return false;
	return signature.every((byte, index) => bytes[offset + index] === byte);
}

/** ASCII at an offset, for the container types whose header is text ("RIFF", "ftypavif"). */
function ascii(bytes: Uint8Array, offset: number, length: number): string {
	if (bytes.byteLength < offset + length) return "";
	return new TextDecoder("latin1").decode(bytes.subarray(offset, offset + length));
}

/**
 * The image format the bytes actually are, or null when it is not an image this server reads.
 *
 * `declared` breaks no tie today; it is kept so a caller can say "the browser already named a format
 * I accept" without this function silently disagreeing with it. HEIC and AVIF are recognised so they
 * can be refused with their own sentence rather than "not an image".
 */
export function imageMime(bytes: Uint8Array, declared = ""): string | null {
	if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
	if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
	if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
	// WebP is a RIFF container: "RIFF" + 4 size bytes + "WEBP".
	if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "image/webp";
	// ISO BMFF: HEIC/AVIF share the `ftyp` box with MP4 and M4A; only avif/heif stay pictures.
	const brand = ascii(bytes, 4, 8);
	if (brand.startsWith("ftyp")) {
		const major = brand.slice(4);
		if (major === "avif" || major === "avis") return "image/avif";
		if (major === "heic" || major === "heix" || major === "mif1") return "image/heic";
	}
	return isAcceptedImage(declared) ? declared.toLowerCase().split(";")[0]!.trim() : null;
}

/**
 * Why an image cannot be read, in a sentence a student can act on at the page, or null.
 *
 * HEIC gets its own message: it is the default photo format on an iPhone, so the honest answer is
 * "share it as JPEG", not "unsupported format".
 */
export function imageProblem(bytes: Uint8Array, declared = ""): { status: number; error: string; hint?: string } | null {
	const mime = imageMime(bytes, declared);
	if (mime === "image/heic") {
		return {
			status: 415,
			error: "This is an iPhone HEIC photo, which the vision model cannot read.",
			hint: "Share it as JPEG: iPhone → Share → Save as JPEG, or screenshot it.",
		};
	}
	if (mime === "image/avif") {
		return {
			status: 415,
			error: "This is an AVIF image, which the vision model cannot read.",
			hint: "Export it as PNG or JPEG.",
		};
	}
	if (mime === null) {
		return {
			status: 415,
			error: "That file is not an image this server can read.",
			hint: `Send one of: ${IMAGE_LABELS.join(", ")}.`,
		};
	}
	return null;
}
