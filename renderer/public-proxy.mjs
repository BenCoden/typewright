import http from 'node:http';
import net from 'node:net';
import { fixedLookup, publicAddresses } from './public-address.mjs';

/**
 * A proxy that only connects to public addresses. The browser sends everything through it,
 * so it also covers redirects and whatever the scripts on a page ask for.
 */
export async function startPublicProxy(findAddresses = publicAddresses) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url);
      const lookup = fixedLookup(await findAddresses(url.hostname));
      const upstream = http.request(
        url,
        { lookup, method: req.method, headers: req.headers },
        (answer) => {
          res.writeHead(answer.statusCode, answer.headers);
          answer.pipe(res);
        },
      );
      upstream.on('error', () => res.destroy());
      res.on('close', () => upstream.destroy());
      req.pipe(upstream);
    } catch {
      res.writeHead(403).end();
    }
  });

  // https and web sockets.
  server.on('connect', async (req, client, head) => {
    client.on('error', () => client.destroy());
    try {
      const url = new URL(`http://${req.url}`);
      const lookup = fixedLookup(await findAddresses(url.hostname));
      const host = url.hostname.replace(/^\[|\]$/g, '');
      const upstream = net.connect({ host, port: Number(url.port || 80), lookup }, () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      });
      upstream.on('error', () => client.destroy());
      client.on('close', () => upstream.destroy());
    } catch {
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}
