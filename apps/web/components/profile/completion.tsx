'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  BriefcaseBusiness,
  Check,
  Coffee,
  Heart,
  Plus,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import {
  completionPercent,
  type ProfileCompletion,
  type ProfilePartId,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Skeleton, cn } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useEngine } from '@/lib/engine';
import { MY_PROFILE_EVENT } from '@/lib/profile';
import { Confetti } from '../celebrations/effects';
import { TickMark, forgetTick } from './blue-tick';
import { PercentRing } from './percent-ring';
import { useProfileViewer } from './profile-viewer';
import { useProfileDraft } from './use-draft';

// One answer for every place that shows it: the card, the profile and the congratulations.
let current: { me: string; data: ProfileCompletion } | null = null;
const listeners = new Set<() => void>();
const set = (v: typeof current) => {
  current = v;
  for (const f of listeners) f();
};
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

/** Your Work, Social and Spare time parts, up to date with your profile and avatar. */
export function useCompletion() {
  const { session, getAccessToken } = useAuth();
  const { engine } = useEngine();
  const id = session!.user.userId;
  const me = `${session!.tenant.tenantId}:${id}`;
  const now = React.useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  const load = React.useCallback(async () => {
    const token = await getAccessToken().catch(() => null);
    if (!token) return;
    const data = await apiRequest<ProfileCompletion>('GET', '/v1/me/profile/completion', {
      token,
    }).catch(() => null);
    if (!data) return;
    if (current?.me === me && current.data.complete !== data.complete) forgetTick(id);
    set({ me, data });
  }, [getAccessToken, me, id]);
  React.useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener(MY_PROFILE_EVENT, again);
    const off = engine.onChange((e) => {
      if (e.type === 'reconnected' || (e.type === 'directory' && e.userId === id)) again();
    });
    return () => {
      window.removeEventListener(MY_PROFILE_EVENT, again);
      off();
    };
  }, [engine, load, id]);
  const celebrated = React.useCallback(async () => {
    if (current?.me === me) set({ me, data: { ...current.data, celebrate: false } });
    await apiRequest('POST', '/v1/me/profile/completion/celebrated', {
      token: await getAccessToken(),
    }).catch(() => undefined);
  }, [getAccessToken, me]);
  return { data: now?.me === me ? now.data : null, celebrated };
}

const ICON: Record<ProfilePartId, LucideIcon> = {
  work: BriefcaseBusiness,
  social: Heart,
  spare: Coffee,
};
const TONE: Record<ProfilePartId, string> = {
  work: '#0f766e',
  social: '#e0562f',
  spare: '#d97706',
};

/**
 * How far your profile is, and the way on: the guided steps, what is still open (one tap each),
 * and a draft that waits. With everything done it says so once, quietly.
 */
export function CompletionCard({ className }: { className?: string }) {
  const { data } = useCompletion();
  const { draft } = useProfileDraft();
  const { editProfile, completeProfile, openAvatar } = useProfileViewer();
  if (!data) return <Skeleton className={cn('h-32 w-full rounded-3xl', className)} />;
  if (!data.parts.length) return null;
  const percent = completionPercent(data.parts);
  const open = data.parts.flatMap((p) => p.missing.map((m) => ({ ...m, part: p.id })));
  return (
    <section
      aria-label="Your profile"
      data-testid="profile-completion"
      className={cn(
        '@container min-w-0 rounded-3xl border border-border bg-surface p-4 text-start shadow-sm',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {data.complete ? (
          <TickMark title={false} className="size-10" />
        ) : (
          <PercentRing percent={percent} />
        )}
        <div className="min-w-0 flex-1 basis-44">
          <h2 className="text-body font-semibold text-text">
            {draft
              ? 'Your draft is waiting'
              : data.complete
                ? 'Your profile is complete'
                : percent >= 60
                  ? 'Almost there'
                  : 'Make this profile yours'}
          </h2>
          <p className="text-meta text-text-muted">
            {draft
              ? 'You filled in something and did not publish it yet. Only you see it.'
              : data.complete
                ? 'The blue tick stands next to your name, everywhere on SampConnect.'
                : 'A few short steps, skip what you like. All done brings the blue tick.'}
          </p>
        </div>
        {draft || !data.complete ? (
          <Button
            onClick={() => completeProfile(draft?.step)}
            data-testid="complete-profile"
            className="w-full @md:w-auto"
          >
            {draft ? 'Continue' : 'Complete my profile'}
            <ArrowRight className="rtl:-scale-x-100" />
          </Button>
        ) : null}
      </div>
      {data.complete ? null : (
        <>
          <ul className="mt-3.5 grid grid-cols-3 gap-3.5">
            {data.parts.map((p) => {
              const Icon = ICON[p.id];
              const all = p.missing.length === 0;
              return (
                <li key={p.id} data-testid={`part-${p.id}`} className="min-w-0">
                  <span className="flex items-center gap-1 text-[12px] text-text @md:gap-1.5 @md:text-[12.5px]">
                    {all ? (
                      <Check
                        className="size-3.5 shrink-0 text-[#16a34a]"
                        strokeWidth={3}
                        aria-hidden
                      />
                    ) : (
                      <Icon
                        className="size-3.5 shrink-0"
                        style={{ color: TONE[p.id] }}
                        aria-hidden
                      />
                    )}
                    <span className="truncate">{p.name}</span>
                    <span className="sr-only @md:hidden">{`${p.done} of ${p.total}`}</span>
                    <span className="ms-auto hidden text-[11.5px] tabular-nums text-text-subtle @md:block">
                      {all ? <span className="sr-only">Completed</span> : `${p.done}/${p.total}`}
                    </span>
                  </span>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                    <span
                      className="block h-full rounded-full transition-[width] duration-700"
                      style={{ width: `${(p.done / p.total) * 100}%`, background: TONE[p.id] }}
                    />
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {open.slice(0, 3).map((m) => (
              <button
                key={m.label}
                type="button"
                onClick={() => (m.tab === 'avatar' ? openAvatar() : editProfile(m.tab))}
                className="flex h-9 items-center gap-1 rounded-full bg-surface-sunken px-3 text-[12.5px] text-text transition-colors hover:bg-accent-soft"
              >
                <Plus className="size-3.5" style={{ color: TONE[m.part] }} aria-hidden /> {m.label}
              </button>
            ))}
            {data.privacyChosen ? null : (
              <button
                type="button"
                onClick={() => editProfile('privacy')}
                className="flex h-9 items-center gap-1 rounded-full bg-surface-sunken px-3 text-[12.5px] text-text transition-colors hover:bg-accent-soft"
              >
                <ShieldCheck className="size-3.5 text-[#15803d]" aria-hidden /> Choose who sees what
              </button>
            )}
          </div>
        </>
      )}
      <p className="mt-2.5 text-[11.5px] leading-4 text-text-subtle">
        The tick means that a profile is complete. It is not an identity check.
      </p>
    </section>
  );
}

const COLORS = ['#1D9BF0', '#16a34a', '#f59e0b', '#db2777'] as const;

/** Once, when the last part is done. Mounted with the profile viewer, so it comes on any screen. */
export function CompletionMoment() {
  const { data, celebrated } = useCompletion();
  const reduce = useReducedMotion();
  if (!data?.celebrate) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && void celebrated()}>
      <DialogContent
        title="Congratulations!"
        description="Your SampConnect profile is now complete."
        className="w-[min(420px,calc(100vw-2rem))] overflow-hidden"
      >
        {reduce ? null : (
          <Confetti colors={COLORS} className="pointer-events-none absolute inset-0 size-full" />
        )}
        <div className="flex flex-col items-center gap-4 text-center" data-testid="tick-moment">
          <motion.span
            initial={reduce ? false : { scale: 0.3, rotate: -25, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 220, damping: 13 }}
            className="grid size-28 place-items-center rounded-full bg-[#1D9BF0]/12"
          >
            <TickMark title={false} className="size-20" />
          </motion.span>
          <p className="text-body text-text">
            You have unlocked your blue tick. It now stands next to your name.
          </p>
          <p className="text-meta text-text-subtle">
            It shows that your profile is complete. It is not an identity check.
          </p>
          <Button className="w-full" onClick={() => void celebrated()}>
            Great
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
