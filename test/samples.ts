import JSZip from 'jszip';
import fs from 'node:fs';
import path from 'node:path';

export function sample(name: string): Buffer {
  return fs.readFileSync(path.join(import.meta.dirname, 'samples', name));
}

/** A PNG header with a size, padded so it doesn't count as a small decoration. */
export function pngOf(width: number, height: number): Buffer {
  const png = Buffer.alloc(8 * 1024);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(height, 20);
  return png;
}

/** An EPUB with two chapters, listed in the opposite order of their file names, a cover and a figure. */
export async function epub(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip');
  zip.file(
    'META-INF/container.xml',
    '<container><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>'
  );
  zip.file(
    'OEBPS/book.opf',
    `<package>
      <metadata>
        <dc:title>Plants &amp; Water</dc:title><dc:creator>OwnerA</dc:creator>
        <meta name="cover" content="cover"/>
      </metadata>
      <manifest>
        <item id="one" href="z-first.xhtml" media-type="application/xhtml+xml"/>
        <item id="two" href="a-second.xhtml" media-type="application/xhtml+xml"/>
        <item id="cover" href="img/front.png" media-type="image/png"/>
        <item id="plan" href="img/garden%20plan.png" media-type="image/png"/>
      </manifest>
      <spine><itemref idref="one"/><itemref idref="two"/></spine>
    </package>`
  );
  zip.file(
    'OEBPS/z-first.xhtml',
    `<html><body><h1>Watering</h1><p>Water the plants early in the morning, before it is hot.</p>
     <img src="img/garden%20plan.png" alt="The plan"/><h5>Figure 1.1 The garden</h5></body></html>`
  );
  zip.file(
    'OEBPS/a-second.xhtml',
    `<html><body><h1>Code</h1><h5>Listing 2.1 Watering</h5><pre>if (dry)\n    Water();</pre>
     <p>This paragraph comes after the listing in the book.</p></body></html>`
  );
  zip.file('OEBPS/img/front.png', pngOf(600, 900));
  zip.file('OEBPS/img/garden plan.png', pngOf(800, 400));
  return zip.generateAsync({ type: 'nodebuffer' });
}

/** A PDF with one page and these lines. An empty line leaves a gap. Without lines it is like a scan. */
export function pdf(lines: string[]): Buffer {
  const text = lines.map((line) => `(${line.replace(/[()\\]/g, '\\$&')}) Tj T*`).join('\n');
  const content = `BT /F1 12 Tf 14 TL 72 720 Td\n${text}\nET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Title (Plants and Water) /Author (OwnerA) >>',
  ];

  let out = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(at).padStart(10, '0')} 00000 n \n`;
  });
  const table = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${table}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
