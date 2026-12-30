'use client';
import * as React from 'react';
import { Copy, Send, Share2 } from 'lucide-react';
import type { JobCard } from '@sampledge/contracts';
import { Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { jobPlace, useJobsApi } from '@/lib/jobs';
import { isConnect } from '@/lib/connect-mode';
import { targetUrl } from '@/lib/notification-links';
import { PeoplePicker } from '../network/status-extras';
import { jobWith, payText } from './job-card';
import { CompanyLogo, Rings, catStyle, mainBtn, sideBtn } from './looks';

/** Opens the share window of the Jobs section (ShareJobWindow listens). */
const SHARE = 'sampconnect:share-job';
export const openShareJob = (job: JobCard) =>
  window.dispatchEvent(new CustomEvent<JobCard>(SHARE, { detail: job }));

/** The way into a job from outside: whoever opens it signs in first. */
const jobUrl = (jobId: string) =>
  new URL(
    targetUrl({
      type: 'network',
      space: 'network',
      kind: 'job_share',
      messageId: `job:${jobId}:share`,
    }),
    window.location.origin,
  ).href;

/**
 * Send a job to one's connections; in SampConnect's own app also as a link. Inside a panel there is
 * no link: a job stays between its members (docs/jobs.md → Sharing).
 */
export function ShareJobWindow() {
  const { call } = useJobsApi();
  const { toast } = useToast();
  const [job, setJob] = React.useState<JobCard | null>(null);
  const [to, setTo] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    const on = (e: Event) => {
      setTo([]);
      setJob((e as CustomEvent<JobCard>).detail);
    };
    window.addEventListener(SHARE, on);
    return () => window.removeEventListener(SHARE, on);
  }, []);
  if (!job) return null;
  const copy = () => {
    const url = jobUrl(job.jobId);
    void navigator.clipboard
      ?.writeText(url)
      .then(() => toast({ title: 'Link copied', tone: 'success', durationMs: 2500 }))
      .catch(() => toast({ title: 'Copy it by hand', description: url }));
  };
  const send = async () => {
    setBusy(true);
    try {
      const { sent } = await call<{ sent: number }>('POST', `/${job.jobId}/share`, { to });
      toast({
        title: sent === 1 ? 'Shared with 1 connection' : `Shared with ${sent} connections`,
        tone: 'success',
      });
      setJob(null);
    } catch (e) {
      toast({ title: 'Not shared', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && setJob(null)}>
      <DialogContent
        title="Share this job"
        className="w-[min(480px,calc(100vw-1.5rem))] p-4 sm:p-6"
        data-testid="share-job"
      >
        <div className="flex flex-col gap-4">
          <div
            style={catStyle(job.category)}
            className="jb-field flex items-center gap-3 rounded-[22px] p-4"
          >
            <Rings faint />
            <CompanyLogo brand={job.brand} name={jobWith(job)} />
            <div className="min-w-0">
              <p className="break-words font-display text-[18px] font-extrabold leading-snug">
                {job.title}
              </p>
              <p className="break-words text-[14.5px]">
                {jobWith(job)}, {jobPlace(job)}
              </p>
              <p className="text-[15px] font-bold">{payText(job)}</p>
            </div>
          </div>
          <PeoplePicker value={to} onChange={(v) => setTo(v.slice(0, 20))} label="Share with" />
          <button
            type="button"
            className={mainBtn}
            disabled={!to.length || busy}
            onClick={() => void send()}
            data-testid="share-job-send"
          >
            <Send aria-hidden /> {to.length > 1 ? `Send to ${to.length} people` : 'Send'}
          </button>
          {isConnect() ? null : (
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              <button
                type="button"
                className={cn(sideBtn, 'flex-1')}
                onClick={copy}
                data-testid="share-job-link"
              >
                <Copy aria-hidden /> Copy link
              </button>
              {typeof navigator !== 'undefined' && 'share' in navigator ? (
                <button
                  type="button"
                  className={cn(sideBtn, 'flex-1')}
                  onClick={() =>
                    void navigator
                      .share({ title: job.title, url: jobUrl(job.jobId) })
                      .catch((e: Error) => e.name !== 'AbortError' && copy())
                  }
                >
                  <Share2 aria-hidden /> Another app
                </button>
              ) : null}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
