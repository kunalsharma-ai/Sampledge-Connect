'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Headset,
  Info,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Button, Dialog, DialogContent, cn } from '@sampledge/ui';
import { AnimatedLogo } from '@/components/brand';
import { SectionIcon } from '../section/section-identity';
import type { ModuleDef, ModuleId } from '../workspace/modules';

/**
 * For who is new here (docs/panel-network.md → Tour and "i"): what each section is for, beside the
 * section's own screen, and a tour that walks through the open ones.
 */
interface About {
  what: string;
  can: [string, string, string];
  /** Who sees what you do there. */
  seen: string;
}
export const ABOUT: Partial<Record<ModuleId, About>> = {
  'network-home': {
    what: 'Your start page: what is new for you, and every section one tap away.',
    can: ['See new messages and requests', 'Meet people you may know', 'Say how you feel today'],
    seen: 'Only you see this page.',
  },
  'my-calendy': {
    what: 'Your own calendar for plans, reminders and events.',
    can: [
      'Add an event or a reminder',
      'Look at your day, week or month',
      'Never miss what you planned',
    ],
    seen: 'Only you see your calendar.',
  },
  journey: {
    what: 'Your goals and how far you have come.',
    can: ['Set a goal', 'Tick off your steps', 'Look back at what you did'],
    seen: 'Only you see your goals, unless you share something yourself.',
  },
  live: {
    what: 'Live events held by the official team.',
    can: ['Join when an event is on', 'React and take part', 'See what comes next'],
    seen: 'Others can see that you take part.',
  },
  vibe: {
    what: 'Your mood today, and how your connections feel.',
    can: [
      'Choose a mood in one tap',
      'Answer the question of the day',
      'Decide who sees your mood',
    ],
    seen: 'You choose: your connections, or only you.',
  },
  streaks: {
    what: 'Come back often and collect streaks, badges and rewards inside SampConnect.',
    can: ['Keep your streak going', 'Collect badges', 'See your next goal'],
    seen: 'These are not your panel points; those stay in your dashboard.',
  },
  avatar: {
    what: 'Make a picture of yourself that looks just the way you like.',
    can: [
      'Choose face, hair and clothes',
      'Save different looks',
      'Use it as your profile picture',
    ],
    seen: 'Everyone sees the avatar you use on your profile.',
  },
  publish: {
    what: 'News and updates from the official team.',
    can: ['Read what is new', 'React and vote', 'Save an update for later'],
    seen: 'Only the team can publish. Reactions are shown as numbers.',
  },
  celebrations: {
    what: 'Birthdays and special days of you and your connections.',
    can: ['See who celebrates', 'Send your wishes', 'Never forget a special day'],
    seen: 'Only your connections see what you share here.',
  },
  insights: {
    what: 'Your own numbers in SampConnect.',
    can: ['See how active you were', 'Compare your weeks', 'Find what you enjoy most'],
    seen: 'Only you see your numbers.',
  },
  communities: {
    what: 'Groups about a subject, run by the official team.',
    can: ['Join what interests you', 'Read the updates', 'React and leave at any time'],
    seen: 'Other members can see that you joined.',
  },
  games: {
    what: 'Quick games to play alone, against the computer or with others.',
    can: ['Pick a game and start', 'Invite a connection', 'Beat your best score'],
    seen: 'Scores of games with others are shown to the players.',
  },
  brain: {
    what: 'Short exercises for memory, focus and quick thinking.',
    can: ['Play the daily challenge', 'Train one skill', 'See how you improve'],
    seen: 'Your results are yours; lists of best scores show names.',
  },
  learning: {
    what: 'Small lessons you can finish in a few minutes.',
    can: ['Choose a subject', 'Learn at your own pace', 'Go on where you stopped'],
    seen: 'Only you see your progress.',
  },
  people: {
    what: 'Find people and build your own network.',
    can: [
      'Search a name or go from A to Z',
      'Send a request with Connect',
      'Accept, decline or block',
    ],
    seen: 'Everyone sees your name, photo and city. Never your e-mail, phone, surveys or answers.',
  },
  messages: {
    what: 'Chat with your connections, and with your support team at the top.',
    can: [
      'Write once a request is accepted',
      'Share pictures and files up to 1 MB',
      'Ask the support team anything',
    ],
    seen: 'Only the people in a chat can read it.',
  },
};
const support: About = {
  what: 'Your support team is always there, also without a connection.',
  can: ['Ask your question', 'Add a picture or file up to 1 MB', 'Get the answer in the same chat'],
  seen: 'Only you and the team can read it.',
};

function Points({ about }: { about: About }) {
  return (
    <>
      <p className="text-body text-text">{about.what}</p>
      <ul className="mt-3 flex flex-col gap-2">
        {about.can.map((c) => (
          <li key={c} className="flex items-start gap-2.5 text-label font-normal text-text">
            <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent text-accent-fg">
              <Check className="size-3" aria-hidden />
            </span>
            {c}
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-start gap-2 rounded-2xl bg-accent-soft p-3 text-meta text-text">
        <ShieldCheck className="size-4 shrink-0" aria-hidden /> {about.seen}
      </p>
    </>
  );
}

/** The round "i": what this section is for. */
export function AboutSection({
  module,
  onTour,
  words,
}: {
  module: ModuleDef;
  onTour?: () => void;
  /** With words beside the "i"; without, only the round button. */
  words?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const about = ABOUT[module.id];
  if (!about) return null;
  return (
    <>
      <button
        type="button"
        data-testid="about-section"
        aria-haspopup="dialog"
        aria-label={`About ${module.label}`}
        onClick={() => setOpen(true)}
        className="group flex min-h-9 min-w-0 items-center gap-2 rounded-full pe-2 text-meta font-semibold text-text-muted hover:text-text"
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#0F6B4F,#0EA5A0)] text-white ring-2 ring-[#F5B83D] transition-transform group-hover:scale-110 motion-reduce:group-hover:scale-100">
          <Info className="size-4" aria-hidden />
        </span>
        {words ? <span className="truncate">What is {module.label}?</span> : null}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={module.label} description="What this section is for">
          <div className="mb-3">
            <SectionIcon
              section={module.id}
              icon={module.icon}
              size={56}
              space="network"
              interactive
            />
          </div>
          <Points about={about} />
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            {onTour ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setOpen(false);
                  onTour();
                }}
              >
                <Compass /> Take the full tour
              </Button>
            ) : null}
            <Button onClick={() => setOpen(false)}>Got it</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** One slim line on top of every section, in the page and not over it: the "i" and the tour. */
export function GuideBar({ module, onTour }: { module: ModuleDef; onTour: () => void }) {
  if (!ABOUT[module.id]) return null;
  return (
    <div
      data-testid="guide-bar"
      className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-3 py-0.5 sm:px-5"
    >
      <AboutSection module={module} onTour={onTour} words />
      <button
        type="button"
        onClick={onTour}
        className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-2 text-meta font-semibold text-accent hover:bg-accent-soft"
      >
        <Compass className="size-4" aria-hidden /> Take a tour
      </button>
    </div>
  );
}

const TOUR_KEY = 'sampconnect.tour.';
const wasShown = (me: string) => {
  try {
    return localStorage.getItem(TOUR_KEY + me) !== null;
  } catch {
    return false;
  }
};
const remember = (me: string) => {
  try {
    localStorage.setItem(TOUR_KEY + me, '1');
  } catch {
    /* storage blocked: it is offered again */
  }
};

/** Offered in My Space until it was taken or put away. */
export function TourInvite({ me, onStart }: { me: string; onStart: () => void }) {
  const [on, setOn] = React.useState(false);
  React.useEffect(() => setOn(!wasShown(me)), [me]);
  const reduce = useReducedMotion();
  if (!on) return null;
  const done = () => {
    remember(me);
    setOn(false);
  };
  return (
    <motion.section
      aria-label="Tour"
      data-testid="tour-invite"
      initial={reduce ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative flex flex-wrap items-center gap-4 rounded-3xl border border-[#F5B83D] bg-[linear-gradient(110deg,color-mix(in_srgb,#F5B83D_22%,transparent),color-mix(in_srgb,#0EA5A0_18%,transparent))] p-4 pe-14 sm:p-5 sm:pe-16"
    >
      <motion.span
        aria-hidden
        animate={reduce ? undefined : { rotate: [0, 18, -12, 0] }}
        transition={{ duration: 3, repeat: Infinity, repeatDelay: 1.5 }}
        className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(135deg,#0F6B4F,#0EA5A0)] text-white"
      >
        <Compass className="size-7" />
      </motion.span>
      <div className="min-w-0 flex-1 basis-52">
        <h2 className="font-display text-h3 text-text">New here? Let us show you around</h2>
        <p className="text-label font-normal text-text-muted">
          A short tour of every section. Stop whenever you like.
        </p>
      </div>
      <Button
        onClick={() => {
          done();
          onStart();
        }}
      >
        <Play /> Start the tour
      </Button>
      <button
        type="button"
        aria-label="Not now"
        onClick={done}
        className="absolute end-2 top-2 grid size-10 place-items-center rounded-full text-text-muted hover:bg-surface"
      >
        <X className="size-4" aria-hidden />
      </button>
    </motion.section>
  );
}

type Step = { id: string; title: string; module?: ModuleDef; about: About };

/**
 * The tour: opens each section for real and says what it is, in a card under it. The section stays
 * in sight, and its entry in the menu is marked.
 */
export function Tour({
  me,
  modules,
  team,
  onGo,
  onClose,
}: {
  me: string;
  /** The open sections, in the order of the menu. */
  modules: ModuleDef[];
  /** The name of the support team, when there is one. */
  team: string | null;
  onGo: (id: ModuleId) => void;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();
  const steps = React.useMemo<Step[]>(
    () => [
      ...modules.flatMap((m) =>
        ABOUT[m.id] ? [{ id: m.id, title: m.label, module: m, about: ABOUT[m.id]! }] : [],
      ),
      ...(team ? [{ id: 'support', title: team, about: support }] : []),
    ],
    [modules, team],
  );
  const [at, setAt] = React.useState(-1);
  const step = steps[at];
  const go = React.useRef(onGo);
  go.current = onGo;
  const target = step?.module?.id ?? (step ? 'messages' : null);
  React.useEffect(() => {
    if (!target) return;
    if (modules.some((m) => m.id === target)) go.current(target as ModuleId);
    const marked = [...document.querySelectorAll<HTMLElement>(`[data-section-item="${target}"]`)];
    marked.forEach((el) => {
      el.dataset.tour = '';
      el.scrollIntoView({ block: 'nearest' });
    });
    return () => marked.forEach((el) => delete el.dataset.tour);
  }, [target, modules]);
  const card = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => card.current?.focus(), [at]);
  const close = (home?: boolean) => {
    remember(me);
    if (home && modules.some((m) => m.id === 'network-home')) onGo('network-home');
    onClose();
  };
  const last = at === steps.length - 1;
  return (
    <div
      ref={card}
      role="dialog"
      aria-label="Tour of SampConnect"
      data-testid="tour"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
        if (e.key === 'ArrowRight' && !last) setAt(at + 1);
        if (e.key === 'ArrowLeft' && at > 0) setAt(at - 1);
      }}
      className="relative z-10 max-h-[58dvh] shrink-0 max-md:-mt-14 overflow-y-auto border-t-2 border-[#F5B83D] bg-surface px-4 pb-20 pt-3 shadow-[0_-18px_40px_-18px_rgba(0,0,0,.45)] outline-none sm:px-6 md:pb-4"
    >
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center gap-3">
          <div
            role="progressbar"
            aria-label="Tour"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={at + 1}
            className="h-2 flex-1 overflow-hidden rounded-full bg-surface-raised"
          >
            <motion.span
              className="block h-full rounded-full bg-[linear-gradient(90deg,#0EA5A0,#F5B83D)]"
              initial={false}
              animate={{ width: `${((at + 1) / steps.length) * 100}%` }}
            />
          </div>
          <span className="text-meta text-text-muted">
            {at + 1} / {steps.length}
          </span>
          <button
            type="button"
            onClick={() => close()}
            className="min-h-10 rounded-full px-3 text-meta font-semibold text-text-muted hover:bg-surface-raised hover:text-text"
          >
            End the tour
          </button>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step?.id ?? 'hello'}
            initial={reduce ? false : { opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? undefined : { opacity: 0, x: -30 }}
            transition={{ duration: 0.2 }}
            className="mt-2 flex items-start gap-4"
          >
            {step?.module ? (
              <SectionIcon
                section={step.module.id}
                icon={step.module.icon}
                size={52}
                space="network"
                interactive
              />
            ) : step ? (
              <span className="grid size-13 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(135deg,#0F6B4F,#0EA5A0)] text-white">
                <Headset className="size-7" aria-hidden />
              </span>
            ) : (
              <AnimatedLogo mode="intro" className="size-16 shrink-0" />
            )}
            <div className="min-w-0 flex-1" aria-live="polite">
              <h2 className="font-display text-h3 text-text">
                {step ? step.title : 'Welcome to SampConnect!'}
              </h2>
              {step ? (
                <Points about={step.about} />
              ) : (
                <p className="text-body text-text-muted">
                  We open each section for you and tell you what it is for. Look around while you
                  read; nothing is changed or sent.
                </p>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
        <div className="mt-3 flex justify-end gap-2">
          {at >= 0 ? (
            <Button variant="secondary" onClick={() => setAt(at - 1)}>
              <ArrowLeft className="rtl:-scale-x-100" /> Back
            </Button>
          ) : null}
          <Button onClick={() => (last ? close(true) : setAt(at + 1))}>
            {at < 0 ? 'Let’s go' : last ? 'Finish' : 'Next'}
            {last ? <Check /> : <ArrowRight className="rtl:-scale-x-100" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
