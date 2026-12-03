/**
 * Regenerates the DOCX/PPTX fixtures used by `apps/api/tests/office.test.ts`.
 *
 *   bun apps/api/tests/fixtures/make-office.ts
 *
 * Three small packages, each written by assembling its parts and zipping them with `node:zlib`:
 *   handout.docx   — headings, a bullet and a two-row table, the shape of a lecturer's handout;
 *   deck.pptx      — two slides whose presentation order is deliberately *not* their file-name order;
 *   picture-only.pptx — every slide is a picture, which the Office path cannot read.
 *
 * They are written here rather than committed as opaque blobs so the fixture stays explainable: a
 * failure in the parser points at a part a reader can see.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";

const here = import.meta.dir;

type Part = { name: string; body: string | Uint8Array };

/** A minimal zip writer (deflate, no zip64): enough for an OPC package, no dependency. */
function zip(parts: Part[]): Uint8Array {
	const locals: Uint8Array[] = [];
	const centrals: Uint8Array[] = [];
	let offset = 0;
	for (const part of parts) {
		const name = new TextEncoder().encode(part.name);
		const raw = typeof part.body === "string" ? new TextEncoder().encode(part.body) : part.body;
		const data = new Uint8Array(deflateRawSync(raw));
		const crc = Bun.hash.crc32(raw) >>> 0;

		const local = new Uint8Array(30 + name.byteLength + data.byteLength);
		const lv = new DataView(local.buffer);
		lv.setUint32(0, 0x04034b50, true);
		lv.setUint16(4, 20, true); // version needed
		lv.setUint16(6, 0, true); // flags
		lv.setUint16(8, 8, true); // deflate
		lv.setUint32(14, crc, true);
		lv.setUint32(18, data.byteLength, true);
		lv.setUint32(22, raw.byteLength, true);
		lv.setUint16(26, name.byteLength, true);
		local.set(name, 30);
		local.set(data, 30 + name.byteLength);

		const central = new Uint8Array(46 + name.byteLength);
		const cv = new DataView(central.buffer);
		cv.setUint32(0, 0x02014b50, true);
		cv.setUint16(4, 20, true); // made by
		cv.setUint16(6, 20, true); // version needed
		cv.setUint16(8, 0, true);
		cv.setUint16(10, 8, true);
		cv.setUint32(16, crc, true);
		cv.setUint32(20, data.byteLength, true);
		cv.setUint32(24, raw.byteLength, true);
		cv.setUint16(28, name.byteLength, true);
		cv.setUint32(42, offset, true);
		central.set(name, 46);

		locals.push(local);
		centrals.push(central);
		offset += local.byteLength;
	}

	const size = offset + centrals.reduce((sum, c) => sum + c.byteLength, 0);
	const end = new Uint8Array(22);
	const ev = new DataView(end.buffer);
	ev.setUint32(0, 0x06054b50, true);
	ev.setUint16(8, parts.length, true);
	ev.setUint16(10, parts.length, true);
	ev.setUint32(12, size - offset, true);
	ev.setUint32(16, offset, true);

	const out = new Uint8Array(size + 22);
	let at = 0;
	for (const chunk of [...locals, ...centrals, end]) {
		out.set(chunk, at);
		at += chunk.byteLength;
	}
	return out;
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One Word paragraph: `style` names a heading, `num` makes it a list item. */
const wP = (text: string, style?: string, num = false) =>
	`<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${num ? "<w:numPr><w:ilvl w:val=\"0\"/><w:numId w:val=\"1\"/></w:numPr>" : ""}</w:pPr><w:r><w:t xml:space="preserve">${escape(text)}</w:t></w:r></w:p>`;

function handout(): Uint8Array {
	const body = [
		wP("Object-Oriented Programming — Week 3", "Title"),
		wP("Every class has a superclass", "Heading1"),
		wP("A subclass inherits public methods from its parent and may override them."),
		wP("Overriding replaces the method; overloading keeps the name and changes the parameters.", undefined, true),
		wP("Key terms", "Heading2"),
		`<w:tbl>
			<w:tr><w:tc><w:p><w:r><w:t>Term</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Meaning</w:t></w:r></w:p></w:tc></w:tr>
			<w:tr><w:tc><w:p><w:r><w:t>Inheritance</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>reuse of a superclass</w:t></w:r></w:p></w:tc></w:tr>
			<w:tr><w:tc><w:p><w:r><w:t>Polymorphism</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>one name, many forms &amp; behaviours</w:t></w:r></w:p></w:tc></w:tr>
		</w:tbl>`,
	].join("");
	return zip([
		{ name: "[Content_Types].xml", body: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
		{
			name: "word/document.xml",
			body: `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
		},
		{
			name: "docProps/core.xml",
			body: '<?xml version="1.0"?><cp:coreProperties xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>OOP Week 3 handout</dc:title></cp:coreProperties>',
		},
	]);
}

function slide(title: string | null, lines: string[], picture = false): string {
	const shapes = lines
		.map((line, index) => `<p:sp><p:nvSpPr><p:cNvPr id="${index + 10}" name="Body ${index + 10}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:txBody><a:p><a:r><a:t>${escape(line)}</a:t></a:r></a:p></p:txBody></p:sp>`)
		.join("");
	const titleShape =
		title === null
			? ""
			: `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${escape(title)}</a:t></a:r></a:p></p:txBody></p:sp>`;
	const imageShape = picture
		? `<p:pic><p:nvPicPr><p:cNvPr id="9" name="Diagram"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdImage"/></p:blipFill></p:pic>`
		: "";
	return `<?xml version="1.0" encoding="UTF-8"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:cSld><p:spTree>${imageShape}${titleShape}${shapes}</p:spTree></p:cSld></p:sld>`;
}

const slideRels = (withImage = false) =>
	`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>${withImage ? '<Relationship Id="rIdImage" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>' : ""}</Relationships>`;

const layoutXml = `<?xml version="1.0"?><p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="1" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p/></p:txBody></p:sp></p:spTree></p:cSld></p:sldLayout>`;

const onePixelPng = Uint8Array.from(
	Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
		"base64",
	),
);

function deck(): Uint8Array {
	return zip([
		{
			name: "ppt/presentation.xml",
			body: `<?xml version="1.0"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId3"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>`,
		},
		{
			name: "ppt/_rels/presentation.xml.rels",
			body: `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/></Relationships>`,
		},
		// `presentation.xml` lists slide2 first: the order must come from there, not from the file name.
		{ name: "ppt/slides/slide1.xml", body: slide("Overriding vs overloading", ["Overriding: same name, same parameters, new body", "Overloading: same name, new parameters"]) },
		{ name: "ppt/slides/slide2.xml", body: slide("Why inheritance helps", ["Reuse: the subclass says nothing twice", "A dog is an animal"]) },
		{ name: "ppt/slides/_rels/slide1.xml.rels", body: slideRels() },
		{ name: "ppt/slides/_rels/slide2.xml.rels", body: slideRels() },
		{ name: "ppt/slideLayouts/slideLayout1.xml", body: layoutXml },
	]);
}

function pictureOnly(): Uint8Array {
	return zip([
		{
			name: "ppt/presentation.xml",
			body: `<?xml version="1.0"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst></p:presentation>`,
		},
		{
			name: "ppt/_rels/presentation.xml.rels",
			body: `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>`,
		},
		{ name: "ppt/slides/slide1.xml", body: slide(null, [], true) },
		{ name: "ppt/slides/_rels/slide1.xml.rels", body: slideRels(true) },
		{ name: "ppt/media/image1.png", body: onePixelPng },
	]);
}

writeFileSync(join(here, "handout.docx"), handout());
writeFileSync(join(here, "deck.pptx"), deck());
writeFileSync(join(here, "picture-only.pptx"), pictureOnly());
console.log("wrote handout.docx, deck.pptx and picture-only.pptx");
