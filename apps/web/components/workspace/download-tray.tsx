'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Download, ExternalLink, X } from 'lucide-react';
import { cn } from '@sampledge/ui';
import { clearFinishedDownloads, useDownloads } from '@/lib/downloads';
import { formatBytes } from '@/lib/uploads';
import { holdAppUpdate } from '@/lib/app-update';

/** Bottom-right card listing downloads in progress, with percentage, speed and Cancel. */
export function DownloadTray() {
  const jobs = useDownloads();
  const running = jobs.filter((j) => j.state === 'running');
  // A new web build waits until downloads finish (lib/app-update.ts).
  React.useEffect(() => {
    holdAppUpdate('downloads', running.length > 0);
    return () => holdAppUpdate('downloads', false);
  }, [running.length]);
  // Finished ones linger a few seconds, then the card closes by itself.
  React.useEffect(() => {
    if (!jobs.length || running.length) return;
    const t = setTimeout(clearFinishedDownloads, 5000);
    return () => clearTimeout(t);
  }, [jobs, running.length]);
  return (
    <AnimatePresence>
      {jobs.length ? (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          aria-label="Downloads"
          data-testid="download-tray"
          className="fixed bottom-20 right-4 z-[60] w-[min(340px,calc(100vw-32px))] md:bottom-auto md:top-20 overflow-hidden rounded-xl border border-border bg-surface-raised shadow-xl md:bottom-4"
        >
          <header className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Download className="size-4 text-accent" aria-hidden />
            <h2 className="flex-1 text-label text-text">
              {running.length ? `Downloading ${running.length}` : 'Downloads'}
            </h2>
            <button
              type="button"
              onClick={() => {
                for (const j of running) j.cancel();
                clearFinishedDownloads();
              }}
              aria-label="Close downloads"
              className="rounded-sm p-1 text-text-subtle hover:bg-surface-raised hover:text-text"
            >
              <X className="size-4" />
            </button>
          </header>
          <ul className="max-h-60 overflow-y-auto p-1.5">
            {jobs.map((j) => {
              const pct = j.total ? Math.min(100, Math.round((j.loaded / j.total) * 100)) : 0;
              return (
                <li key={j.id} className="rounded-md px-2 py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-label font-normal text-text">
                      {j.fileName}
                    </span>
                    {j.state === 'running' ? (
                      <button
                        type="button"
                        onClick={j.cancel}
                        className="shrink-0 text-meta text-text-muted hover:text-danger"
                      >
                        Cancel
                      </button>
                    ) : j.state === 'done' ? (
                      <Check className="size-4 shrink-0 text-success" aria-label="Done" />
                    ) : j.state === 'browser' ? (
                      <ExternalLink
                        className="size-4 shrink-0 text-text-muted"
                        aria-label="In your browser's downloads"
                      />
                    ) : null}
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface-sunken">
                    <div
                      className={cn(
                        'h-full rounded-full transition-[width] duration-200',
                        j.state === 'failed' || j.state === 'cancelled'
                          ? 'bg-danger'
                          : j.state === 'running'
                            ? 'bg-accent'
                            : 'bg-success',
                      )}
                      style={{ width: `${j.state === 'running' ? Math.max(3, pct) : 100}%` }}
                    />
                  </div>
                  <p className="mt-0.5 text-meta text-text-subtle">
                    {j.state === 'running'
                      ? `${pct}% · ${formatBytes(j.loaded)} of ${formatBytes(j.total)}${
                          j.speed ? ` · ${formatBytes(j.speed)}/s` : ''
                        }`
                      : j.state === 'done'
                        ? `Saved · ${formatBytes(j.total)}`
                        : j.state === 'browser'
                          ? 'Large file: continuing in your browser’s downloads (can pause and resume)'
                          : j.state === 'cancelled'
                            ? 'Cancelled'
                            : 'Couldn’t download. Check your connection and try again.'}
                  </p>
                </li>
              );
            })}
          </ul>
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}
