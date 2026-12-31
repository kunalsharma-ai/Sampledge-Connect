'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BellRing, X } from 'lucide-react';
import { Button } from '@sampledge/ui';
import { useCallScreenOpen } from '@/lib/call-screen';
import { useWebPush } from '@/lib/web-push';

const DISMISS_KEY = 'sampconnect.pushPrompt.dismissedAt';
const ASK_AGAIN_MS = 7 * 24 * 3600_000;

/**
 * "Turn on notifications" card for browsers that haven't been asked yet. Browsers only let a
 * site ask for permission after a click, so this is the click. Comes back a week after "Not
 * now"; never shows once allowed or blocked. Not in Games and Brain Arena: it lay over the boards.
 */
export function PushPrompt() {
  const push = useWebPush();
  const inCall = useCallScreenOpen();
  const [hidden, setHidden] = React.useState(true);
  React.useEffect(() => {
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
      setHidden(Date.now() - at < ASK_AGAIN_MS);
    } catch {
      setHidden(false);
    }
  }, []);
  const show =
    !hidden &&
    !inCall &&
    push.state === 'off' &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'default';
  const later = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setHidden(true);
  };
  return (
    <AnimatePresence>
      {show ? (
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          className="[body:has(.xp)_&]:hidden [body:has([data-testid=profile-studio])_&]:hidden [body:has([data-testid=games-hub])_&]:hidden [body:has([data-testid=brain-arena])_&]:hidden [body:has([role=dialog][data-state=open])_&]:hidden fixed bottom-20 left-1/2 z-20 md:z-[75] w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 md:bottom-4"
          data-testid="push-prompt"
        >
          <div className="relative flex items-start gap-3 overflow-hidden rounded-2xl border border-[#F5B83D]/50 bg-surface p-4 shadow-2xl">
            <span
              aria-hidden
              className="absolute inset-0 -z-0 bg-[linear-gradient(135deg,rgba(18,130,92,0.14),rgba(245,184,61,0.10))]"
            />
            <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#12825C,#0E6B4B)] text-white shadow">
              <BellRing className="size-5" />
            </span>
            <div className="relative min-w-0 flex-1">
              <p className="text-label text-text">Never miss a call or message</p>
              <p className="mt-0.5 text-meta text-text-muted">
                Turn on notifications to hear calls, messages, requests, likes and comments even
                when SampConnect is closed or you’re in another app.
              </p>
              {push.error ? (
                <p role="alert" className="mt-1 text-meta text-danger">
                  {push.error}
                </p>
              ) : null}
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => void push.enable()} loading={push.busy}>
                  Turn on notifications
                </Button>
                <Button size="sm" variant="ghost" onClick={later}>
                  Not now
                </Button>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={later}
              className="relative rounded-full p-1 text-text-subtle hover:bg-surface-raised"
            >
              <X className="size-4" />
            </button>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
