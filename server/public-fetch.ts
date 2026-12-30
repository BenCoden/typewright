import http from 'node:http';
import https from 'node:https';
import { pipeline, Readable } from 'node:stream';
import zlib from 'node:zlib';
import { fixedLookup, publicAddresses } from '../renderer/public-address.mjs';

/**
 * Like `fetch`, but only for public addresses, and without following redirects.
 *
 * It connects to the addresses that were checked. `fetch` would look the name up again,
 * and the second answer could be a different one. The name itself stays in the request, so
 * certificates and the Host header work as usual.
 */
export async function publicFetch(
  url: URL,
  { headers, signal, findAddresses = publicAddresses }: {
    headers: Record<string, string>;
    signal: AbortSignal;
    findAddresses?: (hostname: string) => Promise<string[]>;
  },
): Promise<Response> {
  const lookup = fixedLookup(await findAddresses(url.hostname));
  const { request } = url.protocol === 'https:' ? https : http;

  const answer = await new Promise<http.IncomingMessage>((resolve, reject) => {
    request(url, { lookup, signal, headers: { ...headers, 'Accept-Encoding': 'gzip, deflate, br' } })
      .on('response', resolve)
      .on('error', reject)
      .end();
  });

  const status = answer.statusCode ?? 0;
  const init = {
    status,
    statusText: answer.statusMessage,
    headers: Object.entries(answer.headersDistinct).flatMap(([name, values]) =>
      (values ?? []).map((value): [string, string] => [name, value]),
    ),
  };
  // Only a success is read. This also closes the connection of a redirect or an error.
  if (status < 200 || status >= 300 || status === 204 || status === 205) {
    answer.destroy();
    return new Response(null, init);
  }
  return new Response(Readable.toWeb(decoded(answer)) as ReadableStream, init);
}

function decoded(answer: http.IncomingMessage): Readable {
  const encoding = answer.headers['content-encoding']?.toLowerCase();
  const decoder =
    encoding === 'gzip' || encoding === 'x-gzip' || encoding === 'deflate' ? zlib.createUnzip()
    : encoding === 'br' ? zlib.createBrotliDecompress()
    : null;
  // The callback is required. An error reaches the reader through the decoder.
  return decoder ? pipeline(answer, decoder, () => {}) : answer;
}
