'use client';
import { AvatarNameBadge } from '@/components/avatar/status';
import * as React from 'react';
import { isConnect } from '@/lib/connect';
import { AlarmClock, CakeSlice, ChevronLeft, ChevronRight, PartyPopper } from 'lucide-react';
import {
  BIRTHDAY_THEMES,
  birthdayLabel,
  monthName,
  type BirthdayPerson,
  type CelebrationActivity,
  type UpcomingBirthdays,
} from '@sampledge/contracts';
import { Avatar, Button, StateView, cn, useToast, PersonLink } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import {
  useCelebrationActions,
  useCelebrationState,
  useCelebrations,
  wishedOnThisDevice,
  whenText,
} from '@/lib/celebrations';
import { Switch } from '../network/profile';
import { FeatureHelp } from '../feature-help';
import { AchievementBadge, AchievementsTimeline } from './achievements';
import { BirthdayPage } from './birthday-page';
import { BirthdayFrame } from './effects';
import { SectionIcon } from '../section/section-identity';
import { SectionAmbientArt } from '../section/section-ambient';

type Tab = 'overview' | 'birthdays' | 'achievements' | 'settings';

function Stat({
  value,
  label,
  emoji,
  tone,
}: {
  value: React.ReactNode;
  label: string;
  emoji: string;
  tone: string;
}) {
  return (
    <div className={cn('relative overflow-hidden rounded-2xl p-4 text-white shadow-md', tone)}>
      <span aria-hidden className="absolute -right-2 -top-2 text-5xl opacity-30">
        {emoji}
      </span>
      <p className="font-display text-[2rem] font-extrabold leading-none">{value}</p>
      <p className="mt-1 text-meta font-semibold opacity-90">{label}</p>
    </div>
  );
}

function PersonRow({ p, onOpen }: { p: BirthdayPerson; onOpen: (id: string) => void }) {
  const actions = useCelebrationActions();
  const { toast } = useToast();
  return (
    <div className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-raised">
      <button
        onClick={() => onOpen(p.userId)}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        {p.celebrating ? (
          <BirthdayFrame colors={['#ff4d8d', '#7c3aed', '#ffb020']} size={44} crown={false}>
            <Avatar
              name={p.displayName}
              who={p.userId}
              src={p.avatarUrl ? toApiUrl(p.avatarUrl) : null}
              size="md"
            />
          </BirthdayFrame>
        ) : (
          <Avatar
            name={p.displayName}
            who={p.userId}
            src={p.avatarUrl ? toApiUrl(p.avatarUrl) : null}
            size="md"
          />
        )}
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 text-label text-text">
            <span className="truncate">
              <PersonLink userId={p.userId} name={p.displayName} />
            </span>
            <AvatarNameBadge userId={p.userId} />
          </span>
          <span className="block truncate text-meta text-text-subtle">
            🎂 {birthdayLabel(p)} · {p.celebrating ? 'celebrating now' : whenText(p.daysUntil)}
            {p.remindAt ? ' · reminder set' : ''}
          </span>
        </span>
      </button>
      {p.celebrating ? (
        <Button
          size="sm"
          variant={p.wishedByMe ? 'secondary' : 'primary'}
          onClick={() => onOpen(p.userId)}
        >
          <PartyPopper /> {p.wishedByMe ? 'Wished' : 'Wish'}
        </Button>
      ) : p.daysUntil <= 7 ? (
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Remind me on ${p.displayName}’s birthday`}
          onClick={() => {
            // Reminder at 9:00 on the day, in your time zone.
            const at = new Date();
            at.setDate(at.getDate() + p.daysUntil);
            at.setHours(9, 0, 0, 0);
            if (at.getTime() < Date.now() + 120_000) at.setTime(Date.now() + 3 * 3_600_000);
            void actions.remind(p.userId, p.displayName, at.toISOString());
            toast({
              title: `We’ll remind you on ${p.displayName.split(' ')[0]}’s birthday`,
              tone: 'success',
            });
          }}
        >
          <AlarmClock />
        </Button>
      ) : null}
    </div>
  );
}

function Group({
  title,
  people,
  onOpen,
}: {
  title: string;
  people: BirthdayPerson[];
  onOpen: (id: string) => void;
}) {
  if (!people.length) return null;
  return (
    <section className="rounded-2xl border border-border bg-surface-glass p-3 shadow-sm backdrop-blur-xl">
      <h3 className="px-2 pb-1 text-overline uppercase text-text-subtle">{title}</h3>
      {people.map((p) => (
        <PersonRow key={p.userId} p={p} onOpen={onOpen} />
      ))}
    </section>
  );
}

/** A month grid with birthdays on their days. */
function MonthCalendar({
  people,
  onOpen,
}: {
  people: BirthdayPerson[];
  onOpen: (id: string) => void;
}) {
  const now = new Date();
  const [offset, setOffset] = React.useState(0);
  const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const month = d.getMonth() + 1;
  const days = new Date(d.getFullYear(), month, 0).getDate();
  const lead = (d.getDay() + 6) % 7;
  const by = new Map<number, BirthdayPerson[]>();
  for (const p of people) if (p.month === month) by.set(p.day, [...(by.get(p.day) ?? []), p]);
  return (
    <section
      className="rounded-2xl border border-border bg-surface-glass p-3 shadow-sm backdrop-blur-xl"
      aria-label="Birthday calendar"
    >
      <div className="mb-2 flex items-center">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Previous month"
          onClick={() => setOffset(offset - 1)}
        >
          <ChevronLeft />
        </Button>
        <h3 className="flex-1 text-center font-display text-label text-text">
          {monthName(month)} {d.getFullYear()}
        </h3>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Next month"
          onClick={() => setOffset(offset + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-meta text-text-subtle">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((x) => (
          <span key={x}>{x}</span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`l${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const list = by.get(i + 1) ?? [];
          const isToday = offset === 0 && i + 1 === now.getDate();
          return (
            <div
              key={i}
              className={cn(
                'flex min-h-12 flex-col items-center rounded-lg p-0.5',
                isToday && 'bg-accent-soft',
                list.length && 'bg-pink-500/10',
              )}
            >
              <span
                className={cn('text-meta', isToday ? 'font-bold text-text' : 'text-text-muted')}
              >
                {i + 1}
              </span>
              <span className="flex -space-x-1.5">
                {list.slice(0, 3).map((p) => (
                  <button key={p.userId} onClick={() => onOpen(p.userId)} title={p.displayName}>
                    <Avatar
                      name={p.displayName}
                      who={p.userId}
                      src={p.avatarUrl ? toApiUrl(p.avatarUrl) : null}
                      size="xs"
                      className="ring-1 ring-bg"
                    />
                  </button>
                ))}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function SettingsTab() {
  const { prefs, timeZone } = useCelebrationState();
  const actions = useCelebrationActions();
  const set = (patch: Record<string, unknown>) => void actions.prefs(patch);
  const Row = ({
    label,
    hint,
    checked,
    k,
  }: {
    label: string;
    hint: string;
    checked: boolean;
    k: string;
  }) => (
    <div className="flex items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-label text-text">{label}</p>
        <p className="text-meta text-text-subtle">{hint}</p>
      </div>
      <Switch checked={checked} onChange={(v) => set({ [k]: v })} label={label} />
    </div>
  );
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <section className="divide-y divide-border rounded-2xl border border-border bg-surface-glass px-4 shadow-sm">
        <Row
          k="celebrateMine"
          checked={prefs.celebrateMine}
          label="Celebrate my birthday"
          hint="Tell my connections, show my birthday badge and my wishes wall. Who sees your birthday is set in profile privacy; the year is never shown unless you choose."
        />
        <Row
          k="reminders"
          checked={prefs.reminders}
          label="Birthday reminders"
          hint="Tell me when it’s one of my connections’ birthday."
        />
        <Row
          k="dayBefore"
          checked={prefs.dayBefore}
          label="The day before too"
          hint="“Their birthday is coming up tomorrow.”"
        />
        <Row
          k="push"
          checked={prefs.push}
          label="Push notifications"
          hint="On my phone and browser as well as in the app."
        />
      </section>
      <section className="rounded-2xl border border-border bg-surface-glass p-4 shadow-sm">
        <p className="text-label text-text">Who can see the wishes on my wall</p>
        <div className="mt-2 flex gap-1">
          {(['everyone', 'connections', 'only_me'] as const).map((v) => (
            <button
              key={v}
              onClick={() => set({ wallVisibility: v })}
              aria-pressed={prefs.wallVisibility === v}
              className={cn(
                'flex-1 rounded-lg border px-2 py-2 text-meta',
                prefs.wallVisibility === v
                  ? 'border-accent bg-accent-soft text-text'
                  : 'border-border text-text-muted',
              )}
            >
              {v === 'only_me' ? 'Only me' : v === 'everyone' ? 'Everyone' : 'Connections'}
            </button>
          ))}
        </div>
        <p className="mt-4 text-label text-text">Who can post on my wall</p>
        <div className="mt-2 flex gap-1">
          {(['everyone', 'connections', 'nobody'] as const).map((v) => (
            <button
              key={v}
              onClick={() => set({ wallPosting: v })}
              aria-pressed={prefs.wallPosting === v}
              className={cn(
                'flex-1 rounded-lg border px-2 py-2 text-meta capitalize',
                prefs.wallPosting === v
                  ? 'border-accent bg-accent-soft text-text'
                  : 'border-border text-text-muted',
              )}
            >
              {v === 'nobody' ? 'Nobody' : v}
            </button>
          ))}
        </div>
        <p className="mt-4 text-label text-text">My birthday theme</p>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
          <button
            onClick={() => set({ theme: null })}
            aria-pressed={prefs.theme === null}
            className={cn(
              'rounded-lg border p-2 text-meta',
              prefs.theme === null ? 'border-accent ring-2 ring-accent/40' : 'border-border',
            )}
          >
            🎲 Surprise me
          </button>
          {BIRTHDAY_THEMES.map((t) => (
            <button
              key={t.id}
              onClick={() => set({ theme: t.id })}
              aria-pressed={prefs.theme === t.id}
              title={t.description}
              className={cn(
                'flex flex-col overflow-hidden rounded-lg border text-meta',
                prefs.theme === t.id ? 'border-accent ring-2 ring-accent/40' : 'border-border',
              )}
            >
              <span
                className="h-8"
                style={{ background: `linear-gradient(135deg, ${t.colors.join(',')})` }}
              />
              <span className="px-1 py-1 text-text">{t.name}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-meta text-text-subtle">
          Your birthday starts at midnight in {timeZone}.
        </p>
      </section>
    </div>
  );
}

/**
 * Celebrations: your achievements and badges, birthdays coming up (list and calendar), wishes
 * you received and sent, and your settings. Opening a person shows their birthday page.
 */
export function CelebrationsScreen({
  focusUserId,
  onFocusHandled,
  onMessage,
  initialTab,
}: {
  focusUserId?: string | null;
  onFocusHandled?: () => void;
  onMessage?: (userId: string) => void;
  initialTab?: 'overview' | 'birthdays' | 'achievements' | 'settings';
}) {
  const { session } = useAuth();
  const [tab, setTab] = React.useState<Tab>(initialTab ?? 'overview');
  const [person, setPerson] = React.useState<string | null>(focusUserId ?? null);
  React.useEffect(() => {
    if (focusUserId) {
      setPerson(focusUserId);
      onFocusHandled?.();
    }
  }, [focusUserId, onFocusHandled]);
  const { policy } = useCelebrationState();
  const { data: up, loading } = useCelebrations<UpcomingBirthdays>('/v1/celebrations/birthdays', [
    'birthdays',
    'wishes',
    'prefs',
  ]);
  const { data: act } = useCelebrations<CelebrationActivity>('/v1/celebrations/me/activity', [
    'wishes',
    'achievements',
    'birthdays',
  ]);
  const all = up ? [...up.today, ...up.tomorrow, ...up.soon, ...up.later] : [];
  const tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'birthdays', label: 'Birthdays' },
    ...(policy.achievementsEnabled ? [{ id: 'achievements' as const, label: 'Achievements' }] : []),
    { id: 'settings', label: 'Settings' },
  ];
  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="celebrations-screen">
      <header className="sc-screen-header relative isolate flex h-[60px] shrink-0 items-center gap-3 overflow-hidden border-b border-border bg-surface/40 px-4 backdrop-blur-xl sm:px-6">
        <SectionAmbientArt section="celebrations" />
        <SectionIcon section="celebrations" icon={CakeSlice} size={36} interactive />
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          <h1 className="whitespace-nowrap font-display text-h3 text-text">
            {isConnect() ? 'Celebration' : 'Celebrations'}
          </h1>
          <FeatureHelp id="celebrations" />
        </div>
        {!person ? (
          <nav
            className="ml-2 flex min-w-0 gap-1 overflow-x-auto scrollbar-none scroll-fade-x sm:ml-4"
            aria-label="Celebrations sections"
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? 'page' : undefined}
                className={cn(
                  'h-8 shrink-0 rounded-md px-3 text-label',
                  tab === t.id
                    ? 'bg-surface-raised text-text shadow-sm'
                    : 'text-text-muted hover:text-text',
                )}
              >
                {t.label}
              </button>
            ))}
          </nav>
        ) : null}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {person ? (
          <BirthdayPage userId={person} onBack={() => setPerson(null)} onMessage={onMessage} />
        ) : !policy.birthdaysEnabled && !policy.achievementsEnabled ? (
          <StateView
            state="empty"
            title="Celebrations are turned off"
            description="An admin turned birthdays and achievements off for this space."
          />
        ) : (
          <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6">
            {tab === 'overview' ? (
              <div className="flex flex-col gap-5">
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <Stat
                    emoji="🎂"
                    tone="bg-gradient-to-br from-pink-500 to-rose-500"
                    value={
                      act?.daysUntilBirthday == null
                        ? '–'
                        : act.daysUntilBirthday === 0
                          ? '🎉'
                          : act.daysUntilBirthday
                    }
                    label={
                      act?.birthday
                        ? act.daysUntilBirthday === 0
                          ? 'It’s your birthday!'
                          : `days to your birthday (${birthdayLabel(act.birthday)})`
                        : 'Add your birthday in your profile'
                    }
                  />
                  <Stat
                    emoji="💌"
                    tone="bg-gradient-to-br from-fuchsia-500 to-violet-600"
                    value={act?.wishesReceivedThisYear ?? 0}
                    label={`wishes received this year (${act?.wishesReceivedAllTime ?? 0} in all)`}
                  />
                  <Stat
                    emoji="🎁"
                    tone="bg-gradient-to-br from-amber-400 to-orange-500"
                    value={act?.wishesSent ?? 0}
                    label="birthday greetings sent"
                  />
                  <Stat
                    emoji="🏆"
                    tone="bg-gradient-to-br from-emerald-500 to-teal-600"
                    value={act?.badgeCount ?? 0}
                    label={`badges · ${act?.achievementCount ?? 0} achievements`}
                  />
                </div>
                <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
                  <div className="flex flex-col gap-4">
                    {up?.today.length ? (
                      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-pink-500 via-fuchsia-500 to-amber-400 p-4 text-white shadow-lg">
                        <h2 className="font-display text-h3">🎉 Birthdays today</h2>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {up.today.map((p) => (
                            <button
                              key={p.userId}
                              onClick={() => setPerson(p.userId)}
                              className="flex items-center gap-2 rounded-full bg-white/20 py-1 pl-1 pr-3 text-label backdrop-blur hover:bg-white/30"
                            >
                              <Avatar
                                name={p.displayName}
                                who={p.userId}
                                src={p.avatarUrl ? toApiUrl(p.avatarUrl) : null}
                                size="sm"
                              />
                              <AvatarNameBadge userId={p.userId} />
                              {p.displayName} {p.wishedByMe ? '✓' : '· Wish them'}
                            </button>
                          ))}
                        </div>
                      </section>
                    ) : null}
                    <Group title="Tomorrow" people={up?.tomorrow ?? []} onOpen={setPerson} />
                    <Group
                      title="Coming up this month"
                      people={up?.soon ?? []}
                      onOpen={setPerson}
                    />
                    {act?.recentWishes.length ? (
                      <section className="rounded-2xl border border-border bg-surface-glass p-4 shadow-sm">
                        <h3 className="mb-2 text-overline uppercase text-text-subtle">
                          Recent wishes for you
                        </h3>
                        <ul className="flex flex-col gap-2">
                          {act.recentWishes.slice(0, 5).map((w) => (
                            <li key={w.wishId} className="flex gap-2">
                              <Avatar
                                profileId={w.authorId}
                                name={w.authorName}
                                src={w.authorAvatarUrl ? toApiUrl(w.authorAvatarUrl) : null}
                                size="sm"
                              />
                              <p className="min-w-0 text-label font-normal text-text-muted">
                                <PersonLink
                                  userId={w.authorId}
                                  name={w.authorName}
                                  className="font-semibold text-text"
                                />{' '}
                                {w.card
                                  ? `sent you a card: ${w.card.title}`
                                  : w.text || 'sent you a private wish'}
                                <span className="text-meta text-text-subtle"> · {w.year}</span>
                              </p>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ) : null}
                    {!loading && !all.length ? (
                      <StateView
                        state="empty"
                        title="No birthdays to show yet"
                        description="When your connections add their birthday and share it with you, they appear here."
                      />
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-4">
                    {act?.recentAchievements.length ? (
                      <section className="rounded-2xl border border-border bg-surface-glass p-4 shadow-sm">
                        <h3 className="mb-3 text-overline uppercase text-text-subtle">
                          Recent milestones
                        </h3>
                        <ul className="flex flex-col gap-3">
                          {act.recentAchievements.slice(0, 5).map((a) => (
                            <li key={a.id} className="flex items-center gap-3">
                              <AchievementBadge a={a} size={38} />
                              <span className="min-w-0">
                                <span className="block truncate text-label text-text">
                                  {a.title}
                                </span>
                                <span className="block text-meta text-text-subtle">
                                  {a.description || a.date}
                                </span>
                              </span>
                            </li>
                          ))}
                        </ul>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="mt-2"
                          onClick={() => setTab('achievements')}
                        >
                          See all achievements
                        </Button>
                      </section>
                    ) : null}
                    {policy.birthdaysEnabled ? (
                      <MonthCalendar people={all} onOpen={setPerson} />
                    ) : null}
                  </div>
                </div>
              </div>
            ) : tab === 'birthdays' ? (
              <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
                <div className="flex flex-col gap-3">
                  <Group title="Today" people={up?.today ?? []} onOpen={setPerson} />
                  <Group title="Tomorrow" people={up?.tomorrow ?? []} onOpen={setPerson} />
                  <Group title="Next 30 days" people={up?.soon ?? []} onOpen={setPerson} />
                  <Group title="Later this year" people={up?.later ?? []} onOpen={setPerson} />
                  {!loading && !all.length ? (
                    <StateView state="empty" title="No birthdays yet" />
                  ) : null}
                </div>
                <MonthCalendar people={all} onOpen={setPerson} />
              </div>
            ) : tab === 'achievements' ? (
              <AchievementsTimeline userId={session!.user.userId} />
            ) : (
              <SettingsTab />
            )}
          </div>
        )}
      </div>
    </main>
  );
}

/**
 * Home card: whose birthday is today (and tomorrow), with a Wish button. Hidden when nobody
 * you can see has a birthday soon, so it never takes space on an ordinary day.
 */
export function BirthdaysTodayCard({
  onOpen,
  className,
}: {
  onOpen: (userId: string) => void;
  className?: string;
}) {
  const { policy } = useCelebrationState();
  const { data } = useCelebrations<UpcomingBirthdays>('/v1/celebrations/birthdays', [
    'birthdays',
    'wishes',
    'prefs',
  ]);
  if (!policy.birthdaysEnabled || !data) return null;
  // Once you've wished someone their card leaves (the full list stays in Celebrations).
  const today = data.today.filter((p) => !p.wishedByMe && !wishedOnThisDevice(p.userId));
  const people = [...today, ...data.tomorrow].slice(0, 4);
  if (people.length === 0) return null;
  return (
    <section
      data-testid="birthdays-today"
      className={cn(
        'relative mb-6 overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-sm',
        className,
      )}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(120deg,rgba(255,77,141,0.12),rgba(124,58,237,0.10),rgba(255,176,32,0.12))]"
      />
      <div className="relative mb-2 flex items-center gap-2">
        <span className="sc-float text-2xl" aria-hidden>
          🎂
        </span>
        <h2 className="text-label text-text">
          {today.length > 0 ? 'Birthdays today' : 'Birthdays tomorrow'}
        </h2>
        <FeatureHelp id="celebrations" size="sm" />
      </div>
      <div className="relative flex flex-col">
        {people.map((p) => (
          <PersonRow key={p.userId} p={p} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}
