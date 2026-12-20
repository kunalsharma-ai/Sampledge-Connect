'use client';
import { AnimatePresence, motion } from 'motion/react';
import { RefreshCw, X } from 'lucide-react';
import { Button } from '@sampledge/ui';
import { useAppUpdate } from '@/lib/app-update';

/**
 * "New version" card: the server was updated while SampConnect was open on screen. Reload keeps
 * the same screen and chat (the address holds them). Hidden windows reload by themselves.
 */
export function AppUpdate() {
  const u = useAppUpdate();
  return (
    <AnimatePresence>
      {u.show ? (
        <motion.div
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          className="fixed left-1/2 top-3 z-[90] w-[min(520px,calc(100vw-2rem))] -translate-x-1/2"
          role="status"
          data-testid="app-update"
        >
          <div className="relative flex items-center gap-3 overflow-hidden rounded-2xl border border-[#F5B83D]/50 bg-surface p-3 shadow-2xl">
            <span
              aria-hidden
              className="absolute inset-0 bg-[linear-gradient(135deg,rgba(18,130,92,0.14),rgba(245,184,61,0.10))]"
            />
            <span className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#12825C,#0E6B4B)] text-white shadow">
              <RefreshCw className="size-4" />
            </span>
            <div className="relative min-w-0 flex-1">
              <p className="text-label text-text">A new version of SampConnect is ready</p>
              <p className="text-meta text-text-muted">
                Reload to get the latest features. You stay on this screen.
              </p>
            </div>
            <Button size="sm" className="relative" onClick={u.reload}>
              Reload
            </Button>
            <button
              type="button"
              aria-label="Later"
              title="Later"
              onClick={u.later}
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
