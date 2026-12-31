import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Express tries every route one after the other, and the API has well over a thousand: with many
 * people at once that took more time than checking who they are. This hands it only the routes
 * that share the first part of the address after `/api/v1/`, in the order they were added
 * (docs/speed.md → Server). Middleware always runs, and whatever doesn't look usual gets the
 * whole list.
 */
interface Layer {
  route?: unknown;
  rawPath?: unknown;
}
type Handle = (req: IncomingMessage, res: ServerResponse, done: (e?: unknown) => void) => unknown;
export interface RouterLike {
  stack: Layer[];
  handle: Handle;
}

/** 'users' of `/api/v1/users/:id`; null when the route could stand under any name. */
function nameOf(path: unknown, prefix: string): string | null {
  if (typeof path !== 'string' || !path.toLowerCase().startsWith(prefix)) return null;
  const name = path.slice(prefix.length).split('/')[0]!;
  return /^[a-z0-9_.-]+$/i.test(name) ? name.toLowerCase() : null;
}

export function indexRoutes(router: RouterLike, prefix: string): void {
  const whole = router.handle;
  let size = -1;
  let anywhere: Layer[] = [];
  let by = new Map<string, Layer[]>();
  const sort = (all: Layer[]) => {
    size = all.length;
    by = new Map();
    const name = new Map(all.map((l) => [l, l.route ? nameOf(l.rawPath, prefix) : null]));
    anywhere = all.filter((l) => name.get(l) === null);
    for (const n of new Set(name.values()))
      if (n !== null)
        by.set(
          n,
          all.filter((l) => name.get(l) === null || name.get(l) === n),
        );
  };
  router.handle = function (this: RouterLike, req, res, done) {
    const all = this.stack;
    if (all.length !== size) sort(all);
    const url = req.url ?? '';
    if (url.slice(0, prefix.length).toLowerCase() !== prefix)
      return whole.call(this, req, res, done);
    const name = /^[^/?#]*/.exec(url.slice(prefix.length))![0].toLowerCase();
    // The router reads its list once, before anything else runs.
    this.stack = by.get(name) ?? anywhere;
    try {
      return whole.call(this, req, res, done);
    } finally {
      this.stack = all;
    }
  };
}
