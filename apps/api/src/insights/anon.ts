import { createHash, randomBytes } from 'node:crypto';

/** Changes on every restart: the hash can't be linked to an IP address later. */
const SALT = randomBytes(16).toString('hex');

/** A day-scoped, salted, one-way key for an anonymous visitor (never the IP itself). */
export function anonVisitorKey(ip: string | undefined, ua: string | undefined): string {
  const day = new Date().toISOString().slice(0, 10);
  return `anon:${createHash('sha256')
    .update(`${SALT}|${day}|${ip ?? ''}|${ua ?? ''}`)
    .digest('hex')
    .slice(0, 32)}`;
}
