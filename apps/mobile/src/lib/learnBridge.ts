import type { NetworkMethod } from '../sync/transport';

/**
 * Requests the Learning Hub page may make through the app (docs/learning-hub.md → The phone). The
 * page never gets a token; the app makes the request, and only for the hub's own addresses.
 */
export interface LearnAsk {
  id: number;
  method: NetworkMethod;
  path: string;
  body?: unknown;
}
const METHODS = ['GET', 'POST', 'PATCH', 'DELETE'];
export function readLearnAsk(text: string): LearnAsk | null {
  try {
    const a = JSON.parse(text) as LearnAsk;
    return Number.isInteger(a?.id) &&
      METHODS.includes(a.method) &&
      typeof a.path === 'string' &&
      /^\/v1\/learning\/[\w/:%.~-]*(\?[\w=&%.~-]*)?$/.test(a.path) &&
      // No way out of /v1/learning/, also not written as %2e.
      !/\.\.|%2e|%2f%2f|\/\//i.test(a.path)
      ? { id: a.id, method: a.method, path: a.path, body: a.body }
      : null;
  } catch {
    return null;
  }
}
/** The script that hands the answer to the page. */
export const learnAnswer = (id: number, ok: boolean, data: unknown) =>
  `window.dispatchEvent(new CustomEvent('learn:answer',{detail:${JSON.stringify({
    id,
    ok,
    data: data ?? null,
  })
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029')}}));true;`;
