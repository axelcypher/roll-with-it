/** A small PDF of JPEGs and thin lines, which is all that a sheet of cards needs. Millimetres from the top left corner. */
export interface Jpeg {
  data: Uint8Array;
  w: number; // in pixels
  h: number;
}
export interface PdfPage {
  images: { jpeg: Jpeg; x: number; y: number; w: number; h: number }[];
  lines: [number, number, number, number][];
}

export function pdfOf(pages: PdfPage[], paper: { w: number; h: number }): Uint8Array<ArrayBuffer> {
  const text = new TextEncoder();
  const pt = (mm: number) => ((mm * 72) / 25.4).toFixed(3);
  const parts: Uint8Array[] = [];
  const starts: number[] = [];
  let length = 0;
  const put = (v: string | Uint8Array) => {
    const bytes = typeof v === 'string' ? text.encode(v) : v;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, head: string, stream?: string | Uint8Array) => {
    starts[id] = length;
    put(`${id} 0 obj\n`);
    if (stream === undefined) put(head);
    else {
      const bytes = typeof stream === 'string' ? text.encode(stream) : stream;
      put(`<< ${head} /Length ${bytes.length} >>\nstream\n`);
      put(bytes);
      put('\nendstream');
    }
    put('\nendobj\n');
  };

  // the same card is in the file only once, however often it is printed
  const jpegs = [...new Set(pages.flatMap((p) => p.images.map((i) => i.jpeg)))];
  const imageId = new Map(jpegs.map((j, i) => [j, 3 + i]));
  const pageId = (i: number) => 3 + jpegs.length + 2 * i;

  put('%PDF-1.4\n');
  put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // tells other programs that the file is not text
  object(1, '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None /Duplex /DuplexFlipLongEdge >> >>');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`);
  for (const [j, id] of imageId)
    object(
      id,
      `/Type /XObject /Subtype /Image /Width ${j.w} /Height ${j.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,
      j.data,
    );
  pages.forEach((page, i) => {
    const used = [...new Set(page.images.map((v) => imageId.get(v.jpeg)!))];
    object(
      pageId(i),
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(paper.w)} ${pt(paper.h)}] /Contents ${pageId(i) + 1} 0 R` +
        ` /Resources << /XObject << ${used.map((id) => `/I${id} ${id} 0 R`).join(' ')} >> >> >>`,
    );
    const up = (y: number) => pt(paper.h - y); // a PDF counts from the bottom
    const draw = [
      ...page.images.map((v) => `q ${pt(v.w)} 0 0 ${pt(v.h)} ${pt(v.x)} ${up(v.y + v.h)} cm /I${imageId.get(v.jpeg)} Do Q`),
      '0.35 w',
      ...page.lines.map(([x1, y1, x2, y2]) => `${pt(x1)} ${up(y1)} m ${pt(x2)} ${up(y2)} l S`),
    ];
    object(pageId(i) + 1, '', draw.join('\n'));
  });
  const xref = length;
  const count = pageId(pages.length);
  put(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) put(`${String(starts[id]).padStart(10, '0')} 00000 n \n`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const all = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}
