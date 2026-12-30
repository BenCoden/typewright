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

  it('reads Markdown after a code block, and text right below a heading', async () => {
    const text = [
      '# Title', 'Right below.', '## Next', '', 'Before.', '~~~~md', '```js', 'inside', '```', '~~~~',
      'After the code.', '', '```{.python}', 'x = 1', '```', '', 'The end.', '```', 'never closed', '', '# comment',
    ].join('\n');
    const { lines, blocks } = await read(Buffer.from(text), 'book.md');
    assert.deepEqual(lines, [
      'heading: Title',
      'prose: Right below.',
      'heading: Next',
      'prose: Before.',
      'code: ```js\ninside\n```',
      'prose: After the code.',
      'code: x = 1',
      'prose: The end.',
      'code: never closed\n\n# comment',
    ]);
    assert.equal(blocks[4].lang, 'md');
  });

  it('removes Markdown marks, but not the same characters in names and sums', async () => {
    const cases: Array<[string, string]> = [
      ['**bold**, *it*, ***both*** and __bold__, _it_.', 'bold, it, both and bold, it.'],
      ['**bold with *more* inside**', 'bold with more inside'],
      ['__bold with _more_ inside__', 'bold with more inside'],
      ['_open and _my_name_', '_open and my_name'],
      ['Set snake_case_name and _my_name_ here', 'Set snake_case_name and my_name here'],
      ['Then 2 * 3 * 4 is 24', 'Then 2 * 3 * 4 is 24'],
      ['Call `do_it_now` and `a*b*c`', 'Call do_it_now and a*b*c'],
      ['See [the *docs*](https://example.com/a_b_c) now', 'See the docs now'],
      ['* one\n* two', 'one two'],
      ['```not a fence``` here', 'not a fence here'],
    ];
    for (const [markdown, text] of cases) {
      const { lines } = await read(Buffer.from(markdown), 'book.md');
      assert.deepEqual(lines, [`prose: ${text}`]);
    }
  });

  it('stays fast on a long paragraph of marks that never close', async () => {
    const start = performance.now();
    const { lines } = await read(Buffer.from('__a '.repeat(25_000)), 'book.md');
    assert.equal(lines.length, 1);
    assert.ok(performance.now() - start < 2000);
  });

  it('reads the language of code in HTML', async () => {
    for (const html of ['<pre class="language-go"><code>x</code></pre>', '<pre><code class="hljs language-go">x</code></pre>']) {
      const { blocks } = await read(Buffer.from(`${html}<p>Text</p>`.replace('>x<', '>x := 1<')), 'book.html');
      assert.equal(blocks[0].lang, 'go');
    }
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
