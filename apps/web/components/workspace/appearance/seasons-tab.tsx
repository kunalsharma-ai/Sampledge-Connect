'use client';
import * as React from 'react';
import { Check, Play } from 'lucide-react';
import {
  DEFAULT_LAUNCH_GREETING,
  DEFAULT_SEASON_PREFS,
  calendyDate,
  offeredSeasons,
  seasonPeriod,
  type LaunchGreetingPrefs,
  type SeasonPrefs,
} from '@sampledge/contracts';
import { Button, Switch, cn, type AppearanceChoice } from '@sampledge/ui';
import { DEVICE_ZONE, dayText } from '@/lib/calendy';
import { useActiveSeason, useSeasonStore } from '@/lib/seasons';
import { SeasonScene } from '../../seasons/season-layer';
import { previewGreeting } from '../../welcome-greeting';
import { Block, Segmented } from './controls';

const short = (d: string) => dayText(d, { day: 'numeric', month: 'short' });

/** Settings → Appearance → Occasion themes and greeting (docs/occasion-themes.md). */
export function SeasonsTab({
  a,
  set,
}: {
  a: AppearanceChoice;
  set: (p: Partial<AppearanceChoice>) => void;
}) {
  const store = useSeasonStore();
  const active = useActiveSeason();
  const s: SeasonPrefs = { ...DEFAULT_SEASON_PREFS, ...a.season };
  const g: LaunchGreetingPrefs = { ...DEFAULT_LAUNCH_GREETING, ...a.launchGreeting };
  const { policy, countries } = store.rules;
  const offered = store.themes ? offeredSeasons(policy) : [];
  const today = calendyDate(new Date(), DEVICE_ZONE);
  const season = (p: Partial<SeasonPrefs>) => set({ season: { ...s, ...p } });
  const greet = (p: Partial<LaunchGreetingPrefs>) => set({ launchGreeting: { ...g, ...p } });
  const mode = s.theme === 'auto' || s.theme === 'off' ? s.theme : 'pick';
  return (
    <>
      <Block
        title="Occasion themes"
        hint="A light festive look around festivals and national days: a garland, a soft glow and a few slow pieces. It never covers or blocks anything."
      >
        {offered.length ? (
          <>
            <Segmented
              label="Occasion themes"
              testId="season-mode"
              value={mode}
              onChange={(v) =>
                season({ theme: v === 'pick' ? (active?.season.id ?? offered[0]!.id) : v })
              }
              options={[
                { id: 'auto', label: 'Automatic' },
                { id: 'pick', label: 'I choose' },
                { id: 'off', label: 'Off' },
              ]}
            />
            <p className="mt-2 text-meta text-text-muted" data-testid="season-now">
              {mode === 'off'
                ? 'No occasion themes.'
                : active
                  ? `Showing now: ${active.season.emoji} ${active.season.name}`
                  : 'Nothing right now. The next one starts by itself.'}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {offered.map((x) => {
                const on = active?.season.id === x.id;
                const period = seasonPeriod(x.id, today, policy, countries[0]);
                return (
                  <button
                    key={x.id}
                    type="button"
                    aria-pressed={s.theme === x.id}
                    data-testid={`season-${x.id}`}
                    onClick={() => season({ theme: x.id })}
                    className={cn(
                      'relative h-32 overflow-hidden rounded-xl border bg-surface p-3 text-left transition-shadow hover:shadow-md',
                      on ? 'border-accent ring-2 ring-accent/40' : 'border-border',
                    )}
                  >
                    <SeasonScene season={x} motion={on ? s.motion : 'off'} contained />
                    <span className="relative flex h-full flex-col justify-end">
                      <span aria-hidden className="text-2xl">
                        {x.emoji}
                      </span>
                      <span className="line-clamp-2 text-label leading-tight text-text">
                        {x.name}
                      </span>
                      <span className="mt-0.5 text-meta text-text-muted">
                        {period ? `${short(period.from)} to ${short(period.to)}` : 'Any time'}
                      </span>
                    </span>
                    {on ? (
                      <span className="absolute right-2 top-4 flex size-5 items-center justify-center rounded-full bg-accent text-accent-fg">
                        <Check className="size-3" />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <p className="text-label font-normal text-text-muted">
            Occasion themes are turned off on SampConnect right now.
          </p>
        )}
      </Block>
      {offered.length ? (
        <>
          <Block title="Theme animation" hint="Calm keeps the garland and the glow only.">
            <Segmented
              label="Theme animation"
              testId="season-motion"
              value={s.motion}
              onChange={(v) => season({ motion: v })}
              options={[
                { id: 'full', label: 'Full' },
                { id: 'calm', label: 'Calm' },
                { id: 'off', label: 'Still' },
              ]}
            />
          </Block>
          <Block
            title="Match app colours"
            hint="Wear the occasion’s colours while it lasts. Your own colours stay saved and come back after."
          >
            <Switch
              label="Match app colours"
              data-testid="season-colours"
              checked={s.colours}
              onChange={(on) => season({ colours: on })}
            />
          </Block>
        </>
      ) : null}
      <Block
        title="Greeting when SampConnect opens"
        hint="A short welcome animation with the logo, your name and the time of day. Festivals, birthdays and new achievements get their own. It never makes you wait: click or press any key to skip it."
      >
        <Segmented
          label="Greeting when SampConnect opens"
          testId="greeting-show"
          value={g.show}
          onChange={(v) => greet({ show: v })}
          options={[
            { id: 'open', label: 'Every time' },
            { id: 'daily', label: 'Once a day' },
            { id: 'off', label: 'Off' },
          ]}
        />
        {g.show !== 'off' ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <div className="min-w-56 flex-1">
              <Segmented
                label="Greeting animation"
                testId="greeting-motion"
                value={g.motion}
                onChange={(v) => greet({ motion: v })}
                options={[
                  { id: 'full', label: 'Animated' },
                  { id: 'calm', label: 'Simple' },
                ]}
              />
            </div>
            <Button
              variant="secondary"
              onClick={() => previewGreeting()}
              data-testid="greeting-preview"
            >
              <Play /> Show me
            </Button>
            <Button
              variant="ghost"
              onClick={() => previewGreeting('intro')}
              data-testid="greeting-preview-intro"
            >
              Show the full introduction
            </Button>
            <label className="flex w-full items-center justify-between gap-4">
              <span>
                <span className="block text-label text-text">Welcome sound</span>
                <span className="block text-meta text-text-muted">
                  A soft chime with the animation. Quiet while notifications are muted.
                </span>
              </span>
              <Switch
                checked={!!g.sound}
                onChange={(sound) => greet({ sound })}
                label="Welcome sound"
                data-testid="greeting-sound"
              />
            </label>
          </div>
        ) : null}
      </Block>
    </>
  );
}
