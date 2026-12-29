'use client';
import * as React from 'react';
import { Ban, Gamepad2, Gift, Info, ShieldCheck, Sparkles, Trophy, Wallet } from 'lucide-react';
import {
  GAME_POINTS_LABEL,
  GAME_REWARDS_TEXT,
  GAME_REWARDS_TITLE,
  NON_REDEEMABLE_LABEL,
  REWARDS_POLICY_TEXT,
  REWARDS_POLICY_TITLE,
  REWARDS_POLICY_VERSION,
  SURVEY_REWARDS_LABEL,
  SURVEY_REWARDS_NOTE,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useStreaksApi } from '@/lib/streaks';

/**
 * The rewards policy on screen (docs/streaks.md → Not redeemable): one card, one small label for
 * beside every balance, and one welcome the first time somebody opens games or rewards. The same
 * everywhere, in the SampConnect app and in the panels. The words are in the contracts.
 */
type About = 'games' | 'all';
const WORDS = {
  games: { title: GAME_REWARDS_TITLE, text: GAME_REWARDS_TEXT },
  all: { title: REWARDS_POLICY_TITLE, text: REWARDS_POLICY_TEXT },
} as const;

export function RewardsPolicyCard({
  about = 'all',
  titleAs: Title = 'h2',
  className,
}: {
  about?: About;
  titleAs?: 'h2' | 'h3' | 'p';
  className?: string;
}) {
  const w = WORDS[about];
  return (
    <section
      data-testid="rewards-policy"
      className={cn(
        'relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#312E81] via-[#6D28D9] to-[#BE185D] p-5 text-white shadow-lg',
        className,
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-14 size-44 rounded-full bg-white/10"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute -bottom-16 right-24 size-32 rounded-full bg-white/10"
      />
      <div className="relative flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-[#FDE68A] to-[#F59E0B] text-[#78350F] shadow-[inset_0_2px_0_rgba(255,255,255,.6),0_6px_14px_rgba(0,0,0,.25)]">
            {about === 'games' ? <Gamepad2 className="size-6" /> : <Trophy className="size-6" />}
          </span>
          <Title className="min-w-0 self-center text-title font-black leading-snug">
            {w.title}
          </Title>
        </div>
        <p className="max-w-4xl text-body leading-relaxed text-white">{w.text}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Side
            icon={<Ban />}
            label={about === 'games' ? GAME_POINTS_LABEL : NON_REDEEMABLE_LABEL}
            text="Games, streaks, challenges, badges and learning. Used inside SampConnect only."
          />
          <Side
            icon={<Wallet />}
            label={SURVEY_REWARDS_LABEL}
            text={`From completed surveys, kept separately on your panel. ${SURVEY_REWARDS_NOTE}.`}
          />
        </div>
      </div>
    </section>
  );
}

function Side({ icon, label, text }: { icon: React.ReactNode; label: string; text: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-2xl bg-black/20 p-3 ring-1 ring-white/20 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0">
      {icon}
      <span className="min-w-0">
        <b className="block text-label">{label}</b>
        <span className="block text-meta">{text}</span>
      </span>
    </div>
  );
}

/** The permanent label beside a balance. Pressing it opens the whole policy. */
export function NonRedeemable({
  about = 'games',
  onColour = false,
  className,
}: {
  about?: About;
  /** On a coloured header, where the page's own text colours can't be read. */
  onColour?: boolean;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button
        type="button"
        data-testid="non-redeemable"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={cn(
          'inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-start text-meta font-bold leading-tight',
          onColour
            ? 'bg-black/30 text-white ring-1 ring-white/40 hover:bg-black/40'
            : 'border border-border bg-surface text-text hover:border-accent',
          className,
        )}
      >
        <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
        {about === 'games' ? GAME_POINTS_LABEL : NON_REDEEMABLE_LABEL}
        <Info className="size-3.5 shrink-0 opacity-80" aria-hidden />
      </button>
      {open ? <PolicyDialog about={about} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function PolicyDialog({
  about,
  onClose,
  first = false,
}: {
  about: About;
  onClose: () => void;
  first?: boolean;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={first ? 'Before you start' : 'About your points'}
        className="max-w-xl"
        data-testid="rewards-policy-dialog"
      >
        <RewardsPolicyCard about={about} titleAs="h3" />
        <ul className="mt-4 grid gap-2 text-label text-text sm:grid-cols-2">
          <Fact icon={<Sparkles />}>Unlock looks and streak freezes in the app</Fact>
          <Fact icon={<Trophy />}>Climb levels and leaderboards</Fact>
          <Fact icon={<Ban />}>No cash, no withdrawal, no transfer</Fact>
          <Fact icon={<Gift />}>No gift cards, no survey rewards</Fact>
        </ul>
        <Button className="mt-5 w-full" onClick={onClose} data-testid="rewards-policy-ok">
          I understand
        </Button>
      </DialogContent>
    </Dialog>
  );
}

const Fact = ({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) => (
  <li className="flex items-center gap-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-accent">
    {icon}
    <span>{children}</span>
  </li>
);

/**
 * The whole notice, once per person: the first time they open games, Brain Arena or rewards on any
 * device. It is remembered with their streak settings, and on this device in case that can't be saved.
 */
export function RewardsPolicyFirst({ about = 'all' }: { about?: About }) {
  const api = useStreaksApi();
  const user = useAuth().session?.user.userId;
  const [show, setShow] = React.useState(false);
  const key = `sc.rewards-policy.${user}`;
  React.useEffect(() => {
    if (!user || read(key) === REWARDS_POLICY_VERSION) return;
    let live = true;
    void api
      .me()
      .then((d) => {
        if (d.prefs.rewardsPolicy === REWARDS_POLICY_VERSION) write(key);
        else if (live) setShow(true);
      })
      // Not known: better shown once more than never.
      .catch(() => live && setShow(true));
    return () => {
      live = false;
    };
  }, [api, key, user]);
  if (!show) return null;
  return (
    <PolicyDialog
      first
      about={about}
      onClose={() => {
        setShow(false);
        write(key);
        void api.setPrefs({ rewardsPolicy: REWARDS_POLICY_VERSION }).catch(() => undefined);
      }}
    />
  );
}

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string) => {
  try {
    localStorage.setItem(k, REWARDS_POLICY_VERSION);
  } catch {
    /* storage blocked: the server remembers it */
  }
};
