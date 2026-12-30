import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { finalizeBlocks, normalizeCode, normalizeProse, parseFile } from '../server/import';
import { epub, pdf, sample } from './samples';

/** Imports a file the way the app does, and keeps what matters: "kind: text". */
async function read(buffer: Buffer, name: string) {
  const book = await parseFile(buffer, name);
  const blocks = finalizeBlocks(book, { chunkSize: 240, normalizePunctuation: true });
  return { book, blocks, lines: blocks.map((b) => `${b.kind}: ${b.text}`) };
}

describe('importing files', () => {
  it('reads Markdown', async () => {
    const { book, blocks, lines } = await read(sample('book.md'), 'my_first-book.md');
    assert.equal(book.title, 'my first book');
    assert.deepEqual(lines, [
      'heading: Watering',
      'prose: Water the plants -- early.',
      'heading: Code',
      'prose: Run npm start first.',
      'code: if (dry) {\n  water();\n}',
    ]);
    assert.equal(blocks[4].lang, 'js');
    assert.equal(blocks[4].section, 'Code');
  });

  it('reads HTML', async () => {
    const { book, blocks, lines } = await read(sample('book.html'), 'book.html');
    assert.equal(book.title, 'Plants & Water');
    assert.deepEqual(lines, [
      'heading: Watering',
      'prose: Water the plants early.',
      'code: if (list.Count < 2)\n{\n    Water();\n}',
      'prose: First item',
      'prose: Second item',
    ]);
    assert.equal(blocks[2].lang, 'csharp');
    assert.equal(book.notes.length, 1, 'says that images are not imported');
  });

  it('reads plain text, without the Project Gutenberg parts', async () => {
    const { book, lines } = await read(sample('book.txt'), 'book.txt');
    assert.equal(book.title, 'The Garden');
    assert.equal(book.author, 'OwnerA');
    assert.equal(lines.length, 3);
    assert.match(lines[0], /^prose: "Early," he said\. The gar/);
    assert.match(lines[0], /den was dry\.\.\.$/);
    assert.equal(lines[1], 'code: if (dry) {\n  water();\n}');
    assert.equal(lines[2], 'prose: The end.');
  });

  it('reads EPUB in the order of the book, with figures and captions', async () => {
    const { book, blocks, lines } = await read(await epub(), 'book.epub');
    assert.equal(book.title, 'Plants & Water');
    assert.equal(book.author, 'OwnerA');
    assert.equal(book.coverKey, 'OEBPS/img/front.png');
    assert.deepEqual(lines, [
      'heading: Watering',
      'prose: Water the plants early in the morning, before it is hot.',
      'image: The plan',
      'heading: Code',
      'code: if (dry)\n    Water();',
      'prose: This paragraph comes after the listing in the book.',
    ]);
    assert.equal(blocks[2].label, 'Figure 1.1 The garden');
    assert.equal(blocks[2].imageKey, 'OEBPS/img/garden plan.png');
    assert.equal(book.images.get('OEBPS/img/garden plan.png')?.width, 800);
    assert.equal(blocks[4].label, 'Listing 2.1 Watering');
  });

  it('reads PDF', async () => {
    const { book, lines } = await read(
      pdf(['1.1 Watering plants', 'Water the plants early', 'in the morning.', 'const dry = true;']),
      'book.pdf'
    );
    assert.equal(book.title, 'Plants and Water');
    assert.equal(book.author, 'OwnerA');
    assert.deepEqual(lines, [
      'heading: 1.1 Watering plants',
      'prose: Water the plants early in the morning.',
      'code: const dry = true;',
    ]);
  });

  it('explains files it cannot read', async () => {
    await assert.rejects(parseFile(pdf([]), 'scan.pdf'), /probably a scan/);
    await assert.rejects(parseFile(Buffer.from('  \n'), 'empty.txt'), /no typeable text/);
    await assert.rejects(parseFile(Buffer.from('<p></p>'), 'empty.html'), /No readable text/);
    await assert.rejects(parseFile(Buffer.from('x'), 'book.docx'), /Unsupported file type "\.docx"/);
    await assert.rejects(parseFile(Buffer.from('not a zip'), 'book.epub'));
  });
});

describe('making text typeable', () => {
  it('replaces characters that keyboards do not have in prose', () => {
    assert.equal(normalizeProse('\u201CIt\u2019s\u201D \u2014 \uFB01ne\u2026\u00A0ok\u200B', true), '"It\'s" -- fine... ok');
    assert.equal(normalizeProse('gar-\nden\n  path', true), 'garden path');
  });

  it('leaves punctuation in prose alone when the setting is off', () => {
    assert.equal(normalizeProse('\u201Cquoted\u201D \u2026', false), '\u201Cquoted\u201D \u2026');
  });

  it('keeps the shape of code', () => {
    assert.equal(normalizeCode('\r\n\tif (a)  \r\n\t\tb(\u2018x\u2019);\r\n\r\n'), "if (a)\n    b('x');");
  });
});
