import { uuidv7 } from './ids.js';
import type { LiveComment, LiveSetup } from './live.js';
import type { LiveCommentMedia } from './live-social.js';
import type { LiveCommunityRoom, LiveEventPage } from './live-events.js';

/** VibeLive on weak and missing connections (docs/vibelive.md), the same on web and phone. */

/** How a viewer takes the picture: as good as the connection allows, small, or not at all. */
export const LIVE_SAVING = [
  { id: 'auto', label: 'Automatic', hint: 'The best picture your connection can carry' },
  { id: 'saver', label: 'Data saver', hint: 'A small picture that uses little data' },
  { id: 'sound', label: 'Sound only', hint: 'No picture, for very weak connections' },
] as const;
export type LiveSaving = (typeof LIVE_SAVING)[number]['id'];
export const isLiveSaving = (v: unknown): v is LiveSaving => LIVE_SAVING.some((s) => s.id === v);

export const LIVE_WEAK_MS = 8_000;
export const LIVE_PICTURE_AGAIN_MS = 20_000;

/**
 * On "Automatic", a connection that stays weak keeps the sound and drops the picture; the picture
 * is tried again after a while, less often each time it doesn't last.
 */
export class LivePictureGuard {
  private weakSince: number | null = null;
  private offUntil: number | null = null;
  private onSince = 0;
  private wait = LIVE_PICTURE_AGAIN_MS;

  /** Called about every second. True: sound only for now. */
  step(weak: boolean, now: number): boolean {
    if (this.offUntil !== null) {
      if (weak || now < this.offUntil) return true;
      this.offUntil = null;
      this.onSince = now;
      this.weakSince = null;
      return false;
    }
    if (!weak) {
      this.weakSince = null;
      if (now - this.onSince > 60_000) this.wait = LIVE_PICTURE_AGAIN_MS;
      return false;
    }
    this.weakSince ??= now;
    if (now - this.weakSince < LIVE_WEAK_MS) return false;
    this.offUntil = now + this.wait;
    this.wait = Math.min(this.wait * 2, 120_000);
    return true;
  }
}

/** A comment written here that the server doesn't have yet. */
export interface WaitingComment {
  clientCommentId: string;
  text: string;
  replyTo: LiveComment | null;
  media: LiveCommentMedia | null;
  /** Why the server said no; it isn't tried again. */
  refused: string | null;
}

const late = Symbol('late');
const within = <T>(p: Promise<T>, ms: number): Promise<T | typeof late> => {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([
    p,
    new Promise<typeof late>((r) => {
      t = setTimeout(() => r(late), ms);
    }),
  ]).finally(() => clearTimeout(t));
};

/**
 * Comments written while the connection is gone or slow: kept in order and sent when it is back.
 * The server knows each by its id, so trying again never posts one twice.
 */
export class LiveCommentOutbox {
  waiting: readonly WaitingComment[] = [];
  private busy = false;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly o: {
      send(c: WaitingComment): Promise<LiveComment>;
      sent(c: LiveComment): void;
      changed(waiting: readonly WaitingComment[]): void;
      /**
       * The server's no, in words; null when it wasn't reached and it is worth trying again. `now`:
       * the writer is waiting, so "slow mode, 20 seconds" is said instead of waited for.
       */
      refusal(e: unknown, now: boolean): string | null;
      patienceMs?: number;
      againMs?: number;
    },
  ) {}

  /** Throws only when the server says no at once, so the text can stay in the field. */
  async say(
    text: string,
    replyTo: LiveComment | null,
    media: LiveCommentMedia | null = null,
  ): Promise<void> {
    const c: WaitingComment = { clientCommentId: uuidv7(), text, replyTo, media, refused: null };
    if (!this.waiting.some((w) => !w.refused)) {
      const sending = this.o.send(c);
      try {
        const got = await within(sending, this.o.patienceMs ?? 3_000);
        if (got !== late) return this.o.sent(got);
        sending.catch(() => undefined);
      } catch (e) {
        if (this.o.refusal(e, true) !== null) throw e;
      }
    }
    if (this.closed) return;
    this.set([...this.waiting, c]);
    this.later();
  }

  /** Try now: the connection is back. */
  async flush(): Promise<void> {
    if (this.busy || this.closed) return;
    this.busy = true;
    try {
      for (;;) {
        const c = this.waiting.find((w) => !w.refused);
        if (!c || this.closed) return;
        try {
          const got = await within(this.o.send(c), 15_000);
          if (got === late) return;
          this.drop(c.clientCommentId);
          if (!this.closed) this.o.sent(got);
        } catch (e) {
          const refused = this.o.refusal(e, false);
          if (refused === null) return;
          this.set(
            this.waiting.map((w) =>
              w.clientCommentId === c.clientCommentId ? { ...w, refused } : w,
            ),
          );
        }
      }
    } finally {
      this.busy = false;
      this.later();
    }
  }

  drop(clientCommentId: string): void {
    this.set(this.waiting.filter((w) => w.clientCommentId !== clientCommentId));
  }

  close(): void {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private later() {
    if (this.timer || this.closed || !this.waiting.some((w) => !w.refused)) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.o.againMs ?? 3_000);
  }
  private set(waiting: readonly WaitingComment[]) {
    this.waiting = waiting;
    if (!this.closed) this.o.changed(waiting);
  }
}

/** Lists that stay readable without a connection. Who is on air right now is not one of them. */
export const LIVE_KEPT = /^\/(events|rooms|mine|replays|setup|analytics)(\/|\?|$)/;
/**
 * What to keep of an answer, by path. A list also keeps each plan and room in it, so they open
 * without a connection even when they were never opened before.
 */
export function liveKept(path: string, data: unknown): [path: string, value: unknown][] {
  if (!LIVE_KEPT.test(path)) return [];
  // An open broadcast is only true right now.
  if (path === '/setup') return [[path, { ...(data as LiveSetup), current: null }]];
  const { items, rooms } = data as Partial<LiveEventPage & { rooms: LiveCommunityRoom[] }>;
  return [
    [path, data],
    ...(/^\/events(\?|$)/.test(path) ? (items ?? []) : []).map((e): [string, unknown] => [
      `/events/${e.eventId}`,
      e,
    ]),
    ...(path === '/rooms' ? (rooms ?? []) : []).map((r): [string, unknown] => [
      `/rooms/${r.roomId}`,
      r,
    ]),
  ];
}
export const liveKeptKey = (path: string) => `live:${path}`;
