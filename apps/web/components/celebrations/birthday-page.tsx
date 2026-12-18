'use client';
import * as React from 'react';
import { ArrowLeft, Clock, Crown, Medal, Sparkle } from 'lucide-react';
import { birthdayLabel, birthdayTheme, type BirthdayCelebration } from '@sampledge/contracts';
import { birthdayThemeLook } from '@sampledge/design-tokens';
import { Avatar, Button, StateView, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import {
  cardSvg,
  useCelebrations,
  useCelebrationState,
  useMyBirthdayToday,
  whenText,
} from '@/lib/celebrations';
import { Balloons, BirthdayFrame, Confetti, Sparkles } from './effects';
import { WishOptions, WishesWall } from './wishes';
import { AnimatedCard } from './studio';

function useCountdown(endsAt: string) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const ms = Math.max(0, new Date(endsAt).getTime() - now);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/**
 * The celebration hero: the birthday person's photo in the turning frame, a big animated
 * greeting, the wishes counter and the badges of the day, in the year's theme.
 */
function Hero({ data, live }: { data: BirthdayCelebration; live: boolean }) {
  const theme = birthdayTheme(data.theme);
  const look = birthdayThemeLook(theme.colors);
  const first = data.person.displayName.split(' ')[0];
  const left = useCountdown(data.endsAt);
  const [firstBurst] = React.useState(() => live);
  return (
    <section
      className="relative isolate overflow-hidden rounded-[28px] px-5 py-8 shadow-xl sm:px-10 sm:py-10"
      style={{ background: look.gradient, color: look.fg }}
      data-testid="birthday-hero"
    >
      <Balloons colors={[...theme.colors, '#ffffff']} count={live ? 9 : 4} />
      <Sparkles color="#ffffff" count={22} />
      {firstBurst ? <Confetti colors={look.confetti} running={live} burst={140} /> : null}
      <div className="relative flex flex-col items-center gap-6 text-center md:flex-row md:text-left">
        <div className="sc-pop-in">
          <BirthdayFrame colors={[...theme.colors, '#ffffff']} size={148}>
            <Avatar
              profileId={data.person.userId}
              name={data.person.displayName}
              src={data.person.avatarUrl ? toApiUrl(data.person.avatarUrl) : null}
              size="lg"
              className="!size-full [&>span:first-child]:!size-full [&>span:first-child]:!text-4xl"
            />
          </BirthdayFrame>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-overline uppercase tracking-[0.25em] opacity-80">
            {live ? (data.isSelf ? 'Your special day' : 'Celebrating today') : 'Coming up'}
          </p>
          <h1
            className="sc-shine-text mt-1 font-display text-[clamp(2rem,5vw,3.6rem)] font-extrabold leading-tight"
            style={{
              backgroundImage: `linear-gradient(90deg, ${look.fg}, #fff6c9, ${look.fg}, #ffd1f0, ${look.fg})`,
            }}
          >
            {live
              ? data.isSelf
                ? `🎂 Happy Birthday, ${first}!`
                : `🎉 It’s ${first}’s birthday!`
              : `🎂 ${first}’s birthday is ${whenText(data.person.daysUntil)}`}
          </h1>
          <p className="mt-2 max-w-2xl text-body opacity-90">
            {live
              ? data.isSelf
                ? 'Today is all about celebrating you! Wishing you happiness, success, and countless new achievements.'
                : `Let’s make ${first}’s day special. Send a wish, a card or a little celebration.`
              : `${birthdayLabel(data.person)}. Get ready to celebrate!`}
          </p>
          {live ? (
            <div className="mt-4 flex flex-wrap justify-center gap-2 md:justify-start">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-meta font-semibold backdrop-blur">
                <Crown className="size-3.5" /> Birthday star
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-meta font-semibold backdrop-blur">
                <Medal className="size-3.5" /> Celebration frame
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-meta font-semibold backdrop-blur">
                <Sparkle className="size-3.5" /> {theme.name} theme
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/15 px-3 py-1 text-meta backdrop-blur">
                <Clock className="size-3.5" /> Celebration ends in {left}
              </span>
            </div>
          ) : null}
        </div>
        <div
          className="sc-float flex shrink-0 flex-col items-center rounded-3xl bg-white/20 px-6 py-4 shadow-lg backdrop-blur-md"
          aria-label={`${data.wishCount} people have wished`}
        >
          <span
            className="font-display text-[3.2rem] font-extrabold leading-none"
            data-testid="wish-count"
          >
            {data.wishCount}
          </span>
          <span className="text-meta font-semibold opacity-90">
            {data.wishCount === 1 ? 'person wished' : 'people wished'}
          </span>
          {data.wishers.length ? (
            <span className="mt-2 flex -space-x-2">
              {data.wishers.slice(0, 6).map((w) => (
                <span key={w.userId} className="inline-flex rounded-full ring-2 ring-white/80">
                  <Avatar
                    profileId={w.userId}
                    name={w.displayName}
                    src={w.avatarUrl ? toApiUrl(w.avatarUrl) : null}
                    size="sm"
                  />
                </span>
              ))}
            </span>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** Cards received, drawn big with their animation. */
function CardsStrip({ data }: { data: BirthdayCelebration }) {
  const { policy } = useCelebrationState();
  const cards = data.wishes.filter((w) => w.card && !w.hidden);
  if (!cards.length) return null;
  return (
    <section aria-label="Greeting cards">
      <h2 className="mb-2 font-display text-h3 text-text">🎴 Greeting cards</h2>
      <div className="flex snap-x gap-4 overflow-x-auto pb-2 scroll-fade-x">
        {cards.map((w) => (
          <div key={w.wishId} className="w-[220px] shrink-0 snap-start">
            <AnimatedCard
              svg={cardSvg(w.card!, w.text, w.authorName, policy)}
              animation={w.card!.animation}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

/** The whole birthday page (anyone's), or the takeover body (your own). */
export function BirthdayView({
  data,
  onMessage,
}: {
  data: BirthdayCelebration;
  onMessage?: (userId: string) => void;
}) {
  const live =
    new Date(data.startsAt).getTime() <= Date.now() && Date.now() < new Date(data.endsAt).getTime();
  return (
    <div className="flex flex-col gap-6">
      <Hero data={data} live={live} />
      {!data.isSelf ? (
        <section className="rounded-2xl border border-border bg-surface-glass p-4 shadow-md backdrop-blur-xl">
          <h2 className="mb-3 font-display text-h3 text-text">
            {data.person.wishedByMe
              ? '💌 You wished them. Send something more?'
              : '🎁 Celebrate with them'}
          </h2>
          <WishOptions
            person={data.person}
            canPost={data.canPost}
            postBlockedReason={data.postBlockedReason}
            videoEnabled={data.policy.videoWishesEnabled}
            onMessage={onMessage}
          />
        </section>
      ) : null}
      {data.policy.rewardsNote && data.isSelf ? (
        <p className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-label text-text">
          🎁 {data.policy.rewardsNote}
        </p>
      ) : null}
      <CardsStrip data={data} />
      {data.policy.wallEnabled || data.isSelf ? (
        <section>
          <h2 className="mb-3 flex items-center gap-2 font-display text-h3 text-text">
            🎉 Birthday wishes wall
            <span className="rounded-full bg-accent-soft px-2 text-meta text-text">
              {data.wishes.length}
            </span>
          </h2>
          <WishesWall data={data} />
        </section>
      ) : null}
    </div>
  );
}

/** Someone's birthday page, opened from a notification, a profile or the birthdays list. */
export function BirthdayPage({
  userId,
  onBack,
  onMessage,
}: {
  userId: string;
  onBack?: () => void;
  onMessage?: (userId: string) => void;
}) {
  const { data, loading, error } = useCelebrations<BirthdayCelebration>(
    `/v1/celebrations/birthdays/${userId}`,
    ['wishes', 'birthdays'],
    { userId },
  );
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6">
      {onBack ? (
        <Button variant="ghost" size="sm" onClick={onBack} className="mb-3">
          <ArrowLeft /> Back
        </Button>
      ) : null}
      {data ? (
        <BirthdayView data={data} onMessage={onMessage} />
      ) : (
        <StateView
          state={loading ? 'loading' : 'empty'}
          title={error ?? 'Birthday not available'}
          description="They may keep their birthday private."
        />
      )}
    </div>
  );
}

/**
 * Your Home on your birthday: shown above the normal dashboard for the celebration period
 * only (your own time zone), then it goes away by itself. Nothing in your settings changes.
 */
export function BirthdayTakeover({ className }: { className?: string }) {
  const { data } = useMyBirthdayToday();
  const { policy } = useCelebrationState();
  if (!data?.celebrating || !data.celebration || !policy.takeoverEnabled) return null;
  return (
    <div className={cn('mb-6', className)} data-testid="birthday-takeover">
      <BirthdayView data={data.celebration} />
    </div>
  );
}
