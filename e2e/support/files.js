// In-memory files for `setInputFiles`. Nothing is read from disk.

// 1x1 transparent PNG.
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

export const PNG_BUFFER = Buffer.from(PNG_BASE64, 'base64');

export function fakePng(name = 'medidor.png') {
  return { name, mimeType: 'image/png', buffer: PNG_BUFFER };
}

export function fakeTextFile(name = 'notas.txt') {
  return { name, mimeType: 'text/plain', buffer: Buffer.from('not an image') };
}

/** An "image" bigger than the 5MB per-photo limit of the meter calculator. */
export function fakeOversizedPng(name = 'gigante.png') {
  return { name, mimeType: 'image/png', buffer: Buffer.concat([PNG_BUFFER, Buffer.alloc(5 * 1024 * 1024)]) };
}

/** A PDF (starts with the `%PDF-` signature) of about `megabytes` MB, for the contract of SPEC 17. */
export function fakePdf(name = 'contrato.pdf', megabytes = 1.5) {
  const header = Buffer.from('%PDF-1.4\n');
  return { name, mimeType: 'application/pdf', buffer: Buffer.concat([header, Buffer.alloc(Math.round(megabytes * 1024 * 1024) - header.length)]) };
}

/**
 * A real, minimal PDF of `pages` blank A4 pages (valid xref), that pdf.js can open: the receipt viewer of SPEC 19
 * draws one canvas per page.
 */
export function realPdf(pages = 2) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, index) => `${index + 3} 0 R`).join(' ')}] /Count ${pages} >>`,
    ...Array.from({ length: pages }, () => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>'),
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}
