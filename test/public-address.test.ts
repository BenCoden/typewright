import assert from 'node:assert/strict';
import diagnostics from 'node:diagnostics_channel';
import dns from 'node:dns';
import http from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { after, before, describe, it } from 'node:test';
import zlib from 'node:zlib';
import { isPublicAddress, publicAddresses } from '../renderer/public-address.mjs';
import { startPublicProxy } from '../renderer/public-proxy.mjs';
import { publicFetch } from '../server/public-fetch';
import { importUrl } from '../server/web-import';

describe('addresses an import may reach', () => {
  it('refuses this computer and its network, however the address is written', async () => {
    const hosts = [
      '127.0.0.1', '127.1', '2130706433', '0x7f.1', '0.0.0.0', '10.1.2.3', '100.64.0.1', '169.254.169.254',
      '172.16.0.1', '172.31.255.255', '192.168.1.1', '224.0.0.1', '255.255.255.255',
      '[::]', '[::1]', '[::ffff:127.0.0.1]', '[::ffff:7f00:1]', '[0:0:0:0:0:ffff:a00:1]', '[::ffff:a9fe:a9fe]',
      '[::127.0.0.1]', '[64:ff9b::127.0.0.1]', '[64:ff9b::a9fe:a9fe]', '[2002:7f00:1::]',
      '[fc00::1]', '[fd12::1]', '[fe80::1]', '[fec0::1]', '[ff02::1]', 'localhost',
    ];
    for (const host of hosts) {
      const { hostname } = new URL(`http://${host}/`);
      await assert.rejects(publicAddresses(hostname), /not reachable for import/, host);
    }
    assert.equal(isPublicAddress('fe80::1%eth0'), false);
    assert.equal(isPublicAddress('not an address'), false);
  });

  it('allows public addresses', async () => {
    const hosts = [
      '1.1.1.1', '100.63.0.1', '100.128.0.1', '172.15.0.1', '172.32.0.1', '192.167.0.1', '223.255.255.255',
      '[2606:4700:4700::1111]', '[::ffff:1.1.1.1]', '[64:ff9b::1.1.1.1]',
    ];
    for (const host of hosts) await publicAddresses(new URL(`http://${host}/`).hostname);
  });
});

describe('a server on this computer', () => {
  let visits = 0;
  const local = http.createServer((_req, res) => {
    visits += 1;
    res.end('<article><h1>Private</h1><p>Only for this computer.</p></article>');
  });
  let port: number;
  before(async () => {
    await new Promise<void>((resolve) => local.listen(0, '127.0.0.1', resolve));
    port = (local.address() as AddressInfo).port;
  });
  after(() => {
    local.close();
    local.closeAllConnections();
  });

  /** Asks the proxy for a page, or for a tunnel to a host. */
  function ask(proxy: http.Server, method: string, path: string) {
    return new Promise<number>((resolve, reject) => {
      const request = http.request({ host: '127.0.0.1', port: (proxy.address() as AddressInfo).port, method, path });
      request.on('response', (response) => resolve(response.resume().statusCode ?? 0));
      request.on('connect', (response, socket) => {
        socket.destroy();
        resolve(response.statusCode ?? 0);
      });
      request.on('error', reject).end();
    });
  }

  it('is not read by an import', async () => {
    await assert.rejects(importUrl(`http://[::ffff:127.0.0.1]:${port}/`), /not reachable for import/);
    assert.equal(visits, 0);
  });

  it('is not read when its name first gives a public address and then a local one', async (t) => {
    let lookups = 0;
    const answer = () => ({ address: (lookups += 1) === 1 ? '203.0.113.7' : '127.0.0.1', family: 4 });
    t.mock.method(dns.promises, 'lookup', async () => [answer()]);
    t.mock.method(dns, 'lookup', (_name: string, options: dns.LookupOptions, callback: Function) => {
      const { address, family } = answer();
      if (options.all) callback(null, [{ address, family }]);
      else callback(null, address, family);
    });
    // Notes where each connection goes, and stops it there: nothing leaves this computer.
    const targets: string[] = [];
    const watch = (message: unknown) => {
      const { socket } = message as { socket: Socket };
      socket.on('lookup', (_error, address) => {
        targets.push(address);
        if (address !== '127.0.0.1') socket.destroy(new Error('stopped by the test'));
      });
    };
    diagnostics.subscribe('net.client.socket', watch);
    await importUrl(`http://docs.test:${port}/`).catch(() => {});
    diagnostics.unsubscribe('net.client.socket', watch);

    assert.deepEqual(targets, ['203.0.113.7']);
    assert.equal(lookups, 1);
    assert.equal(visits, 0);
  });

  it('is not reached through a redirect', async (t) => {
    const site = http.createServer((_req, res) => {
      res.writeHead(302, { Location: `http://127.0.0.1:${port}/` }).end();
    });
    await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
    const url = new URL(`http://docs.test:${(site.address() as AddressInfo).port}/`);
    const options = { headers: {}, signal: AbortSignal.timeout(5000) };
    const response = await publicFetch(url, { ...options, findAddresses: async () => ['127.0.0.1'] });
    assert.equal(response.status, 302);
    await assert.rejects(publicFetch(new URL(response.headers.get('location')!), options), /not reachable for import/);
    assert.equal(visits, 0);
    site.close();
    site.closeAllConnections();
  });

  it('is not reached through the proxy of the renderer', async () => {
    const proxy = await startPublicProxy();
    for (const host of ['127.0.0.1', 'localhost', '[::ffff:7f00:1]']) {
      assert.equal(await ask(proxy, 'GET', `http://${host}:${port}/`), 403);
      assert.equal(await ask(proxy, 'CONNECT', `${host}:${port}`), 403);
    }
    assert.equal(visits, 0);
    proxy.close();
  });

  it('shows that the proxy passes on what is allowed', async () => {
    const proxy = await startPublicProxy(async () => ['127.0.0.1']);
    assert.equal(await ask(proxy, 'GET', `http://docs.test:${port}/`), 200);
    assert.equal(await ask(proxy, 'CONNECT', `docs.test:${port}`), 200);
    assert.equal(visits, 1);
    proxy.close();
  });
});

it('reads pages as before: the name in the request, compression, and errors', async () => {
  const text = 'Water the plants — early. '.repeat(500);
  const packed: Record<string, Buffer> = {
    gzip: zlib.gzipSync(text), deflate: zlib.deflateSync(text), br: zlib.brotliCompressSync(text), none: Buffer.from(text),
  };
  const hosts: Array<string | undefined> = [];
  const site = http.createServer((req, res) => {
    hosts.push(req.headers.host);
    const encoding = req.url!.slice(1);
    if (encoding === 'broken') return res.writeHead(200, { 'Content-Encoding': 'gzip' }).end('not gzip');
    if (!packed[encoding]) return res.writeHead(404).end('no');
    if (encoding !== 'none') res.setHeader('Content-Encoding', encoding);
    res.end(packed[encoding]);
  });
  await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
  const host = `docs.test:${(site.address() as AddressInfo).port}`;
  const get = (path: string) =>
    publicFetch(new URL(`http://${host}/${path}`), {
      headers: {}, signal: AbortSignal.timeout(5000), findAddresses: async () => ['127.0.0.1'],
    });

  for (const encoding of Object.keys(packed)) assert.equal(await (await get(encoding)).text(), text, encoding);
  assert.equal((await get('missing')).status, 404);
  await assert.rejects((await get('broken')).text());
  assert.deepEqual([...new Set(hosts)], [host]);
  site.close();
  site.closeAllConnections();
});
