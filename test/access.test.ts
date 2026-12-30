import assert from 'node:assert/strict';
import { request, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import express from 'express';
import { guard, readAccess, type Access } from '../server/access';

/** Sends one request, with any Host and Origin, and returns the status. */
async function ask(access: Access, headers: Record<string, string>, method = 'GET', path = '/'): Promise<number> {
  const app = express();
  app.use(guard(access));
  app.use((_req, res) => void res.json({}));
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await new Promise<number>((resolve, reject) => {
      const req = request(
        { port: (server.address() as AddressInfo).port, host: '127.0.0.1', method, path, headers },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        }
      );
      req.on('error', reject);
      req.end();
    });
  } finally {
    server.close();
  }
}

const basic = (text: string) => `Basic ${Buffer.from(text).toString('base64')}`;

describe('who may use the app', () => {
  it('listens on this computer only by default', () => {
    assert.deepEqual(readAccess({}), { host: '127.0.0.1' });
    assert.deepEqual(readAccess({ TYPEWRIGHT_HOST: ' ', TYPEWRIGHT_PASSWORD: '' }), { host: '127.0.0.1' });
    assert.deepEqual(readAccess({ TYPEWRIGHT_DOCKER: '1' }), { host: '0.0.0.0' });
  });

  it('does not start for other devices without a password', () => {
    assert.throws(() => readAccess({ TYPEWRIGHT_HOST: '0.0.0.0' }), /TYPEWRIGHT_PASSWORD/);
    assert.throws(() => readAccess({ TYPEWRIGHT_HOST: '192.168.1.5', TYPEWRIGHT_DOCKER: '1' }), /TYPEWRIGHT_PASSWORD/);
    assert.deepEqual(readAccess({ TYPEWRIGHT_HOST: '0.0.0.0', TYPEWRIGHT_PASSWORD: 'x' }), { host: '0.0.0.0', password: 'x' });
  });

  it('answers only to the names of this computer', async () => {
    const access = readAccess({});
    for (const host of ['localhost:5000', 'LOCALHOST', '127.0.0.1:5000', '[::1]:5000']) {
      assert.equal(await ask(access, { host }), 200, host);
    }
    for (const host of ['example.com', '192.168.1.5:5000', 'localhost.example.com', '127.0.0.1.example.com', '%']) {
      assert.equal(await ask(access, { host }), 403, host);
    }
  });

  it('refuses changes sent by other sites', async () => {
    const access = readAccess({});
    const host = 'localhost:5000';
    assert.equal(await ask(access, { host, origin: 'http://localhost:5000' }, 'POST'), 200);
    assert.equal(await ask(access, { host }, 'POST'), 200, 'tools such as curl send no origin');
    for (const origin of ['https://example.com', 'http://localhost:3000', 'null']) {
      assert.equal(await ask(access, { host, origin }, 'POST'), 403, origin);
      assert.equal(await ask(access, { host, origin }, 'DELETE'), 403, origin);
    }
  });

  it('asks other devices for the password', async () => {
    const access = readAccess({ TYPEWRIGHT_HOST: '0.0.0.0', TYPEWRIGHT_PASSWORD: 'päss:word' });
    const host = '192.168.1.5:5000';
    assert.equal(await ask(access, { host }), 401);
    assert.equal(await ask(access, { host, authorization: basic('me:wrong') }), 401);
    assert.equal(await ask(access, { host, authorization: 'Basic' }), 401);
    assert.equal(await ask(access, { host, authorization: basic('me:päss:word') }), 200);
    assert.equal(await ask(access, { host, authorization: basic(':päss:word') }), 200);
    assert.equal(await ask(access, { host }, 'GET', '/api/health'), 200);
    assert.equal(await ask(access, { host, origin: 'https://example.com', authorization: basic(':päss:word') }, 'POST'), 403);
  });
});
