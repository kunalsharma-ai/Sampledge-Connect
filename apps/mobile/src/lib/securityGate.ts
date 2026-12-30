import { isSecurityBlock, type LinkOpening, type SecurityNotice } from '@sampledge/contracts';

/**
 * What the server's security gate said about a file or link you sent (docs/security.md).
 * components/security shows it over the whole app. The decision is always the server's: the
 * phone only shows it, and passes on "send anyway" for the mildest warnings.
 */
interface Shown {
  notice: SecurityNotice;
  /** Low risk: called with the person's answer. */
  answer?: (sendAnyway: boolean) => void;
}
interface State {
  shown: Shown | null;
  /** A link to another website the person wants to open. */
  leaving: { url: string; says: string | null; messageId?: string } | null;
  /** What MADP decided about links. Until it is known, every link asks: the careful side. */
  opening: LinkOpening;
}
let state: State = {
  shown: null,
  leaving: null,
  opening: { warn: true, reports: true, trusted: [] },
};
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};
const show = (shown: Shown | null, answered = false) => {
  const before = state.shown;
  set({ shown });
  // A question that is closed or replaced was not agreed to.
  before?.answer?.(answered);
};

export const securityGate = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  show: (notice: SecurityNotice) => show({ notice }),
  /** True when the person wants to send it anyway. */
  ask: (notice: SecurityNotice) => new Promise<boolean>((answer) => show({ notice, answer })),
  answer: (sendAnyway: boolean) => show(null, sendAnyway),
  close: () => show(null),
  /** Closes "verification pending" when that file's check has finished. */
  finished(item: string) {
    if (state.shown?.notice.level === 'pending' && state.shown.notice.item === item) show(null);
  },
  leave: (leaving: State['leaving']) => set({ leaving }),
  settings: (opening: LinkOpening) => set({ opening }),
};

export const securityNoticeOf = (details: unknown): SecurityNotice | null =>
  isSecurityBlock(details) ? details.security : null;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** How long a screen waits for a file's check before it says "try again later". */
const SCAN_PATIENCE_MS = 10 * 60_000;

/**
 * One request and the gate's questions around it, so every screen that sends something has them:
 * a mild warning is asked here and the request repeated when the person agrees; an unfinished
 * check is waited for. Queued messages don't pass here: they go through the outbox.
 */
export async function throughGate<T>(
  run: () => Promise<T>,
  acknowledge: (token: string) => Promise<unknown>,
): Promise<T> {
  const since = Date.now();
  let waitingFor: string | null = null;
  try {
    for (;;) {
      try {
        return await run();
      } catch (e) {
        const err = e as { details?: unknown; retryAfterMs?: number };
        const notice = securityNoticeOf(err.details);
        if (!notice) throw e;
        if (notice.level === 'pending') {
          if (Date.now() - since > SCAN_PATIENCE_MS) throw e;
          if (!waitingFor) securityGate.show(notice);
          waitingFor = notice.item;
          await wait(err.retryAfterMs ?? 5000);
        } else if (notice.ackToken) {
          if (!(await securityGate.ask(notice))) throw e;
          await acknowledge(notice.ackToken);
        } else {
          securityGate.show(notice);
          throw e;
        }
      }
    }
  } finally {
    if (waitingFor) securityGate.finished(waitingFor);
  }
}
