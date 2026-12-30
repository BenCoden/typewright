import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Who may use the app. Everything in it can be read and deleted without an
 * account, so by default that is only this computer. Opening it to other
 * devices needs an address to listen on and a password.
 */
export interface Access {
  /** The address to listen on. */
  host: string;
  /** Asked for when other devices are allowed. Undefined when they are not. */
  password?: string;
}

const THIS_COMPUTER = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function readAccess(env: NodeJS.ProcessEnv): Access {
  const host = env.TYPEWRIGHT_HOST?.trim() || '127.0.0.1';
  const password = env.TYPEWRIGHT_PASSWORD || undefined;

  // In the container the app has to listen on every address. docker-compose.yml
  // decides which of them can be reached from outside.
  const listenOn = env.TYPEWRIGHT_DOCKER === '1' ? '0.0.0.0' : host;
  if (THIS_COMPUTER.has(host)) return { host: listenOn };

  if (!password) {
    throw new Error(
      `TYPEWRIGHT_HOST is ${host}, which lets other devices in. Set TYPEWRIGHT_PASSWORD too, because anyone who can open Typewright can read and delete your library.`
    );
  }
  return { host: listenOn, password };
}

export function guard(access: Access) {
  return (req: Request, res: Response, next: NextFunction) => {
    const host = req.headers.host ?? '';

    /*
     * A page on the internet can't read this app, but it can send a form to it.
     * Browsers say which page a change comes from, so only this app's own pages
     * may make one.
     */
    const origin = req.headers.origin;
    if (origin && !['GET', 'HEAD'].includes(req.method) && URL.parse(origin)?.host !== host) {
      return res.status(403).json({ message: 'That request came from another site.' });
    }

    if (!access.password) {
      /*
       * A web page can also point its own name at this computer, and would then
       * count as the same site. The name in the request gives that away.
       */
      if (THIS_COMPUTER.has(URL.parse(`http://${host}`)?.hostname ?? '')) return next();
      return res
        .status(403)
        .json({ message: 'Typewright only answers on this computer. The README explains how to allow other devices.' });
    }

    // The health check runs inside the container and has no password.
    if (req.path === '/api/health') return next();

    const [scheme, encoded = ''] = (req.headers.authorization ?? '').split(' ');
    const given = Buffer.from(encoded, 'base64').toString('utf8');
    if (scheme.toLowerCase() === 'basic' && same(given.slice(given.indexOf(':') + 1), access.password)) return next();
    res.setHeader('WWW-Authenticate', 'Basic realm="Typewright", charset="UTF-8"');
    return res.status(401).json({ message: 'Password needed.' });
  };
}

/** Takes the same time for every wrong password. */
function same(a: string, b: string): boolean {
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(a), digest(b));
}
