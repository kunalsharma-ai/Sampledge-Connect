import { gzip } from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';

const MIN_BYTES = 1024;
const TEXT = /json|^text\/|xml/i;

/**
 * Sends text answers compressed: a third to a tenth of the size, which a phone notices most
 * (docs/speed.md). Only what a route returns in one piece passes here. Streams, files and
 * downloads (Buffers) go out as they are. The gateway leaves a compressed answer alone.
 */
export function compressAnswers(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'HEAD') return next();
  const send = res.send;
  res.send = function (body?: unknown) {
    res.send = send;
    // `res.json` hands over its text here, with the type already set.
    const type = res.getHeader('content-type');
    const text = typeof body === 'string' && (type === undefined || TEXT.test(String(type)));
    if (!text || Buffer.byteLength(body) < MIN_BYTES || res.getHeader('content-encoding'))
      return send.call(res, body);
    res.vary('Accept-Encoding');
    if (!req.acceptsEncodings('gzip')) return send.call(res, body);
    if (type === undefined) res.type('html');
    gzip(body, { level: 5 }, (err, small) => {
      if (res.headersSent || res.destroyed) return;
      if (err) return void send.call(res, body);
      res.setHeader('Content-Encoding', 'gzip');
      send.call(res, small);
    });
    return res;
  };
  next();
}
