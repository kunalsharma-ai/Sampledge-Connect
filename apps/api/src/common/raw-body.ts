import type { Request } from 'express';
import { AppError } from './errors.js';

/**
 * Reads a raw request body up to `limit` bytes, for the few routes that take binary uploads
 * (caption clips, call background images). Kept per route on purpose: a global raw parser for
 * audio/* or image/* would swallow attachment uploads, which stream their body.
 *
 * What comes back has passed the security gate (docs/security.md), so a route that stores it
 * can't forget to ask. `scan: false` is only for bytes nobody else ever gets.
 */
export async function readRawBody(
  req: Request,
  limit: number,
  { scan = true }: { scan?: boolean } = {},
): Promise<Buffer> {
  const body = Buffer.isBuffer(req.body) ? req.body : await readAll(req, limit);
  if (scan && body.length) await (req.app.locals.securityGate as RawBodyGate)(req, body);
  return body;
}
/** Set once in bootstrap.ts. */
export type RawBodyGate = (req: Request, body: Buffer) => Promise<void>;

async function readAll(req: Request, limit: number): Promise<Buffer> {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) {
    req.resume();
    throw new AppError(
      'VALIDATION_FAILED',
      `The upload must be ${Math.round(limit / 1024)} KB or smaller`,
    );
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw new AppError(
        'VALIDATION_FAILED',
        `The upload must be ${Math.round(limit / 1024)} KB or smaller`,
      );
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
