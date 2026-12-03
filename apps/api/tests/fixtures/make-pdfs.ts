/**
 * Regenerates the PDF fixtures used by `apps/api/tests/ingest.test.ts`.
 *
 *   bun apps/api/tests/fixtures/make-pdfs.ts
 *
 * Three tiny, hand-built PDFs:
 *   text-layer.pdf — one page with a real text layer (standard-14 Helvetica, two lines);
 *   scanned.pdf    — one page whose only content is a full-page image (a "scan"), so the reader has
 *                    to fall back to the vision capability;
 *   pages-25.pdf   — twenty-five pages with a text layer, for the page-window tests: a document
 *                    longer than a read is allowed to take at once;
 *   slide-diagram.pdf — one page with a text layer *and* an embedded diagram picture, the shape of a
 *                    real lecture slide whose diagram the text layer cannot see.
 *
 * They are written here rather than committed as opaque blobs so the fixture stays explainable.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { createCanvas } from "@napi-rs/canvas";

const here = import.meta.dir;

/** Assembles objects into a valid PDF 1.4 file. */
function buildPdf(objects: Uint8Array[], root = 1): Uint8Array {
	const chunks: Uint8Array[] = [];
	let offset = 0;
	const push = (data: Uint8Array) => {
		chunks.push(data);
		offset += data.byteLength;
	};
	push(new TextEncoder().encode("%PDF-1.4\n"));
	const offsets: number[] = [];
	objects.forEach((body, index) => {
		offsets.push(offset);
		push(new TextEncoder().encode(`${index + 1} 0 obj\n`));
		push(body);
		push(new TextEncoder().encode("\nendobj\n"));
	});
	const xref = offset;
	const header = [`xref\n0 ${objects.length + 1}\n`, "0000000000 65535 f \n", ...offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`)];
	push(new TextEncoder().encode(header.join("")));
	push(new TextEncoder().encode(`trailer\n<< /Size ${objects.length + 1} /Root ${root} 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
	const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
	const out = new Uint8Array(total);
	let at = 0;
	for (const chunk of chunks) {
		out.set(chunk, at);
		at += chunk.byteLength;
	}
	return out;
}

const enc = (text: string) => new TextEncoder().encode(text);

/** text-layer.pdf: two lines of real text. */
function textLayerPdf(): Uint8Array {
	const content = enc(
		"BT /F1 24 Tf 60 700 Td (Inheritance lets a subclass reuse methods) Tj ET\n" +
			"BT /F1 18 Tf 60 660 Td (Overriding replaces; overloading keeps the name) Tj ET",
	);
	const objects = [
		enc("<< /Type /Catalog /Pages 2 0 R >>"),
		enc("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
		enc("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>"),
		enc("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"),
		new Uint8Array([...enc(`<< /Length ${content.byteLength} >>\nstream\n`), ...content, ...enc("\nendstream")]),
	];
	return buildPdf(objects);
}

/** scanned.pdf: one page, one RGB image, no text operators at all. */
async function scannedPdf(): Promise<Uint8Array> {
	const width = 600;
	const height = 300;
	const canvas = createCanvas(width, height);
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, width, height);
	ctx.fillStyle = "#111111";
	ctx.font = "28px sans-serif";
	ctx.fillText("Inheritance: subclass reuses methods", 30, 90);
	ctx.fillText("Overriding versus overloading", 30, 150);
	const raw = ctx.getImageData(0, 0, width, height).data;
	// PDF wants RGB, not RGBA.
	const rgb = new Uint8Array(width * height * 3);
	for (let i = 0, j = 0; i < raw.length; i += 4, j += 3) {
		rgb[j] = raw[i]!;
		rgb[j + 1] = raw[i + 1]!;
		rgb[j + 2] = raw[i + 2]!;
	}
	// FlateDecode expects a zlib-wrapped stream (Bun.deflateSync emits raw deflate, which pdf.js
	// rejects), so node:zlib builds the image bytes.
	const image = new Uint8Array(deflateSync(rgb, { level: 9 }));
	const content = enc(`q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`);
	const objects = [
		enc("<< /Type /Catalog /Pages 2 0 R >>"),
		enc("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
		enc(
			`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>`,
		),
		new Uint8Array([...enc(`<< /Length ${content.byteLength} >>\nstream\n`), ...content, ...enc("\nendstream")]),
		new Uint8Array([
			...enc(
				`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${image.byteLength} >>\nstream\n`,
			),
			...image,
			...enc("\nendstream"),
		]),
	];
	return buildPdf(objects);
}

/** pages-25.pdf: twenty-five pages, one line of real text each. */
function multiPagePdf(count = 25): Uint8Array {
	const objects: Uint8Array[] = [
		enc("<< /Type /Catalog /Pages 2 0 R >>"),
		enc(`<< /Type /Pages /Kids [${Array.from({ length: count }, (_, index) => `${4 + index * 2} 0 R`).join(" ")}] /Count ${count} >>`),
		enc("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"),
	];
	for (let index = 0; index < count; index += 1) {
		const content = enc(`BT /F1 24 Tf 60 700 Td (Page ${index + 1}: recursion needs a base case) Tj ET`);
		objects.push(
			enc(
				`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`,
			),
		);
		objects.push(new Uint8Array([...enc(`<< /Length ${content.byteLength} >>\nstream\n`), ...content, ...enc("\nendstream")]));
	}
	return buildPdf(objects);
}

/** slide-diagram.pdf: a text layer plus one embedded picture, as a real lecture slide is. */
async function slideDiagramPdf(): Promise<Uint8Array> {
	const width = 400;
	const height = 240;
	const canvas = createCanvas(width, height);
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, width, height);
	ctx.fillStyle = "#111111";
	ctx.font = "24px sans-serif";
	ctx.fillText("Animal", 40, 60);
	ctx.fillText("-> Dog", 40, 120);
	ctx.fillText("-> Cat", 40, 180);
	const raw = ctx.getImageData(0, 0, width, height).data;
	const rgb = new Uint8Array(width * height * 3);
	for (let i = 0, j = 0; i < raw.length; i += 4, j += 3) {
		rgb[j] = raw[i]!;
		rgb[j + 1] = raw[i + 1]!;
		rgb[j + 2] = raw[i + 2]!;
	}
	const image = new Uint8Array(deflateSync(rgb, { level: 9 }));
	const content = enc(
		"BT /F1 20 Tf 60 760 Td (Class hierarchy: inheritance and polymorphism) Tj ET " +
		`q ${width} 0 0 ${height} 60 400 cm /Im0 Do Q`,
	);
	const objects = [
		enc("<< /Type /Catalog /Pages 2 0 R >>"),
		enc("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
		enc(
			`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> /XObject << /Im0 6 0 R >> >> /Contents 5 0 R >>`,
		),
		enc("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"),
		new Uint8Array([...enc(`<< /Length ${content.byteLength} >>\nstream\n`), ...content, ...enc("\nendstream")]),
		new Uint8Array([
			...enc(
				`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${image.byteLength} >>\nstream\n`,
			),
			...image,
			...enc("\nendstream"),
		]),
	];
	return buildPdf(objects);
}

writeFileSync(join(here, "text-layer.pdf"), textLayerPdf());
writeFileSync(join(here, "slide-diagram.pdf"), await slideDiagramPdf());
writeFileSync(join(here, "scanned.pdf"), await scannedPdf());
writeFileSync(join(here, "pages-25.pdf"), multiPagePdf());
console.log("wrote text-layer.pdf, scanned.pdf, pages-25.pdf and slide-diagram.pdf");
