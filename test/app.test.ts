import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { epub } from './samples';

/** The real API on a real database, in a folder of its own. */
describe('the app', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'typewright-'));
  let server: Server;
  let url: string;

  before(async () => {
    process.env.TYPEWRIGHT_DATA = folder;
    delete process.env.TYPEWRIGHT_DB;
    // After the variables above, because the database opens on import.
    const { registerRoutes } = await import('../server/routes');
    const app = express();
    app.use(express.json());
    server = createServer(app);
    await registerRoutes(server, app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(() => {
    server.close();
    server.closeAllConnections();
  });

  async function call(method: string, route: string, body?: unknown) {
    const response = await fetch(url + route, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.ok(response.ok, `${method} ${route} gave ${response.status}`);
    return response;
  }
  const json = async (method: string, route: string, body?: unknown) =>
    (await call(method, route, body)).json() as Promise<any>;

  it('imports a book, keeps progress and sessions, and removes them with the book', async () => {
    const form = new FormData();
    form.append('files', new Blob([new Uint8Array(await epub())]), 'plants.epub');
    const response = await fetch(`${url}/api/import`, { method: 'POST', body: form });
    assert.equal(response.ok, true);
    const id = (await response.json()).imported[0].id as number;

    const [book] = await json('GET', '/api/books');
    assert.equal(book.title, 'Plants & Water');
    assert.equal(book.blockCount, 6);

    const blocks = await json('GET', `/api/books/${id}/blocks?from=0&count=60`);
    const figure = (blocks.blocks ?? blocks).find((b: { kind: string }) => b.kind === 'image');
    const image = await call('GET', `/api/assets/${figure.assetId ?? figure.image?.id}`);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.equal((await image.arrayBuffer()).byteLength, 8 * 1024);

    const typed = { blockIdx: 1, status: 'typed', wpm: 50, accuracyBp: 9800, durationMs: 9000, keystrokes: 60, errors: 1 };
    await call('POST', `/api/books/${id}/progress`, typed);
    await call('POST', `/api/books/${id}/progress`, { ...typed, wpm: 30, accuracyBp: 9900 });
    const progress = await json('GET', `/api/books/${id}/progress`);
    assert.equal(progress.length, 1);
    assert.equal(progress[0].wpm, 50, 'the best speed stays');
    assert.equal(progress[0].accuracyBp, 9900);

    await call('POST', '/api/sessions', {
      bookId: id, durationMs: 60_000, keystrokes: 310, correctChars: 300, scoredChars: 303, errors: 3,
      blocksCompleted: 2, proseChars: 300, proseMs: 60_000, codeChars: 0, codeMs: 0, errorsByKey: { a: 3 },
    });
    const stats = await json('GET', '/api/stats');
    assert.equal(stats.totals.sessions, 1);
    assert.equal(stats.totals.avgWpm, 60);
    assert.equal(stats.totals.accuracyBp, 9901);
    assert.deepEqual(stats.worstKeys, [{ key: 'a', count: 3 }]);

    await call('DELETE', `/api/books/${id}`);
    assert.deepEqual(await json('GET', '/api/books'), []);
    assert.equal((await json('GET', '/api/stats')).totals.sessions, 0);
    assert.deepEqual(fs.readdirSync(path.join(folder, 'assets')), []);
  });

  it('keeps settings', async () => {
    await call('PATCH', '/api/settings', { mistakeMode: 'mark' });
    assert.equal((await json('GET', '/api/settings')).mistakeMode, 'mark');
  });
});
