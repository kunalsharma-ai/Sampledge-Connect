'use client';
import * as React from 'react';
import { Play } from 'lucide-react';
import {
  NOTIFICATION_TONES,
  ONLINE_ALERT_COOLDOWNS,
  type OnlineAlertWho,
  type ToneChoice,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useNotificationPrefs } from '@/lib/notification-prefs';
import { usePreview } from '@/lib/call-sounds';
import { Switch } from '../network/profile';

const cooldownLabel = (m: number) =>
  m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours`;

/**
 * "Online now" alert settings (category `online` in notification settings): on/off, sound,
 * who (everyone or favourites only) and how often the same person may pop up. Shared by the
 * Team status screen and Settings → Notifications; synced to every device.
 */
export function OnlineAlertSettings({ compact = false }: { compact?: boolean }) {
  const { prefs, save } = useNotificationPrefs();
  const preview = usePreview();
  const cat = prefs.categories.online;
  const on = cat.inApp || cat.push;
  return (
    <div
      className={cn('flex flex-col gap-3', compact && 'gap-2')}
      data-testid="online-alert-settings"
    >
      <Line title="Online now pop-ups" hint="While SampConnect is open">
        <Switch
          checked={cat.inApp}
          onChange={(v) => save({ categories: { online: { inApp: v } } })}
          label="Online now pop-ups"
        />
      </Line>
      <Line title="Also as a push" hint="When SampConnect is closed (off by default)">
        <Switch
          checked={cat.push}
          onChange={(v) => save({ categories: { online: { push: v } } })}
          label="Online now push"
        />
      </Line>
      <fieldset disabled={!on} className="flex flex-col gap-3 disabled:opacity-50">
        <div className="rounded-lg border border-border p-3">
          <p className="text-label text-text">Who</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(
              [
                [
                  'everyone',
                  'Everyone I can see',
                  'Colleagues or connections who share their status',
                ],
                ['favourites', 'Only my favourites', 'People you starred in Team status'],
              ] as [OnlineAlertWho, string, string][]
            ).map(([id, title, hint]) => (
              <label
                key={id}
                className={cn(
                  'flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2',
                  prefs.onlineAlerts.who === id
                    ? 'border-accent bg-accent/10'
                    : 'border-border hover:bg-surface-raised',
                )}
              >
                <input
                  type="radio"
                  name="online-who"
                  className="mt-1 accent-[var(--color-accent,#12825C)]"
                  checked={prefs.onlineAlerts.who === id}
                  onChange={() => save({ onlineAlerts: { who: id } })}
                />
                <span>
                  <span className="block text-label text-text">{title}</span>
                  <span className="block text-meta text-text-subtle">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 rounded-lg border border-border p-3">
            <span className="text-label text-text">Same person at most once every</span>
            <select
              value={prefs.onlineAlerts.cooldownMinutes}
              onChange={(e) => save({ onlineAlerts: { cooldownMinutes: Number(e.target.value) } })}
              className="h-8 rounded-md border border-border bg-surface px-2 text-meta text-text"
              aria-label="Same person at most once every"
            >
              {ONLINE_ALERT_COOLDOWNS.map((m) => (
                <option key={m} value={m}>
                  {cooldownLabel(m)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 rounded-lg border border-border p-3">
            <span className="text-label text-text">Sound</span>
            <span className="flex gap-1.5">
              <select
                value={cat.sound}
                onChange={(e) => {
                  const sound = e.target.value as ToneChoice;
                  save({ categories: { online: { sound } } });
                  if (sound !== 'none') preview.play(sound, prefs.volume);
                }}
                className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2 text-meta text-text"
                aria-label="Online now sound"
              >
                {NOTIFICATION_TONES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
                <option value="none">None (silent)</option>
              </select>
              <button
                type="button"
                disabled={cat.sound === 'none'}
                onClick={() => preview.play(cat.sound, prefs.volume)}
                aria-label="Play online now sound"
                className="grid size-8 place-items-center rounded-md border border-border text-text-muted hover:bg-surface-raised disabled:opacity-40"
              >
                <Play className="size-3.5" />
              </button>
            </span>
          </label>
        </div>
      </fieldset>
      <p className="text-meta text-text-subtle">
        Quiet while you’re in a call or in Do not disturb (priority people still get through), and
        never more than 6 pop-ups in 10 minutes. People who hide their status from you never pop up.
      </p>
    </div>
  );
}

function Line({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block text-label text-text">{title}</span>
        <span className="block text-meta text-text-subtle">{hint}</span>
      </span>
      {children}
    </div>
  );
}
