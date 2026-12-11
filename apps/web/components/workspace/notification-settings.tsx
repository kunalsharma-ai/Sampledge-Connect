'use client';
import * as React from 'react';
import { Bell, Pause, Play, Star, Volume2, X } from 'lucide-react';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_TONES,
  type NotificationCategory,
  type ToneChoice,
} from '@sampledge/contracts';
import { Avatar, Card, cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { usePreview } from '@/lib/call-sounds';
import { useConversations, useEngine } from '@/lib/engine';
import { useNotificationPrefs } from '@/lib/notification-prefs';
import { Switch } from '../network/profile';
import { OnlineAlertSettings } from '../team-status/online-alert-settings';
import { avatarOf, nameOf } from './helpers';
import { NotifyLevelMenu } from './notify-level-menu';

/**
 * Settings → Notification settings (docs/notifications.md): sounds and volume, banners,
 * previews, each kind of activity (push, in-app, tone), priority people, and per-chat levels.
 * Saved to the account (both work and personal each keep their own) and synced live.
 */
export function NotificationSettingsCard() {
  const { prefs, save } = useNotificationPrefs();
  const { space } = useAuth();
  const preview = usePreview();
  const categories = NOTIFICATION_CATEGORIES.filter((c) => !c.workOnly || space === 'work');

  const setCategory = (
    id: NotificationCategory,
    patch: Partial<{ push: boolean; inApp: boolean; sound: ToneChoice }>,
  ) => save({ categories: { [id]: patch } });

  return (
    <Card className="mt-6 p-5" data-testid="notification-settings">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#12825C,#0E6B4B)] text-white shadow">
          <Bell className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-label text-text">Notification settings</h3>
          <p className="mt-0.5 text-meta text-text-subtle">
            Choose what reaches you and how it sounds. Applies to this account on every device.
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Row title="Notification sounds" hint="Tones for messages and activity">
          <Switch
            checked={prefs.sounds}
            onChange={(v) => save({ sounds: v })}
            label="Notification sounds"
          />
        </Row>
        <Row title="Banners in the app" hint="Pop-ups while SampConnect is open">
          <Switch checked={prefs.popups} onChange={(v) => save({ popups: v })} label="Banners" />
        </Row>
        <Row title="Show message text" hint="Off: “New message” instead of the text">
          <Switch
            checked={prefs.showPreviews}
            onChange={(v) => save({ showPreviews: v })}
            label="Show message text"
          />
        </Row>
        <Row title="Vibrate" hint="On phones and tablets">
          <Switch checked={prefs.vibrate} onChange={(v) => save({ vibrate: v })} label="Vibrate" />
        </Row>
      </div>
      <label className="mt-3 flex items-center gap-3 rounded-lg border border-border px-3 py-2.5">
        <Volume2 className="size-4 text-text-subtle" aria-hidden />
        <span className="w-28 text-label text-text">Volume</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={prefs.volume}
          disabled={!prefs.sounds}
          onChange={(e) => save({ volume: Number(e.target.value) })}
          className="h-1.5 flex-1 accent-[var(--color-accent,#12825C)]"
          aria-label="Notification volume"
        />
        <span className="w-10 text-right text-meta tabular-nums text-text-muted">
          {prefs.volume}%
        </span>
      </label>

      <h4 className="mt-6 text-meta font-semibold uppercase tracking-wide text-text-subtle">
        What notifies you
      </h4>
      <div className="mt-2 overflow-hidden rounded-xl border border-border">
        <div className="hidden grid-cols-[1fr_64px_64px_190px] gap-3 border-b border-border bg-surface-sunken px-3 py-2 text-meta font-medium text-text-subtle sm:grid">
          <span>Activity</span>
          <span className="text-center">Push</span>
          <span className="text-center">In app</span>
          <span>Sound</span>
        </div>
        <ul className="divide-y divide-border">
          {categories.map((c) => {
            const v = prefs.categories[c.id];
            const callTone = c.id === 'calls' || c.id === 'missed_calls';
            return (
              <li
                key={c.id}
                className="grid grid-cols-[1fr_auto] items-center gap-3 px-3 py-2.5 sm:grid-cols-[1fr_64px_64px_190px]"
                data-testid={`category-${c.id}`}
              >
                <span className="min-w-0">
                  <span className="block text-label text-text">{c.name}</span>
                  <span className="block text-meta text-text-subtle">{c.description}</span>
                </span>
                <span className="flex justify-center">
                  <Switch
                    checked={v.push}
                    onChange={(x) => setCategory(c.id, { push: x })}
                    label={`${c.name}: push`}
                  />
                </span>
                <span className="col-start-2 flex justify-center sm:col-start-auto">
                  <Switch
                    checked={v.inApp}
                    onChange={(x) => setCategory(c.id, { inApp: x })}
                    label={`${c.name}: in app`}
                  />
                </span>
                {callTone ? (
                  <span className="col-span-2 text-meta text-text-subtle sm:col-span-1">
                    Ringtones in Call sounds below
                  </span>
                ) : (
                  <span className="col-span-2 flex items-center gap-1.5 sm:col-span-1">
                    <select
                      value={v.sound}
                      onChange={(e) => {
                        const sound = e.target.value as ToneChoice;
                        setCategory(c.id, { sound });
                        if (sound !== 'none') preview.play(sound, prefs.volume);
                      }}
                      aria-label={`${c.name}: sound`}
                      className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2 text-meta text-text"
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
                      disabled={v.sound === 'none'}
                      onClick={() =>
                        preview.playing === v.sound
                          ? preview.stop()
                          : preview.play(v.sound, prefs.volume)
                      }
                      aria-label={`Play ${c.name} sound`}
                      className="flex size-8 items-center justify-center rounded-md border border-border text-text-muted hover:bg-surface-raised disabled:opacity-40"
                    >
                      {preview.playing === v.sound ? (
                        <Pause className="size-3.5" />
                      ) : (
                        <Play className="size-3.5" />
                      )}
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <details
        className="mt-4 rounded-xl border border-border p-3"
        data-testid="online-alerts-section"
      >
        <summary className="cursor-pointer text-label text-text">
          Online now alerts: who and how often
        </summary>
        <div className="mt-3">
          <OnlineAlertSettings compact />
        </div>
      </details>
      <PriorityPeople />
      <Row
        className="mt-3"
        title="Calls ring through do not disturb"
        hint="Incoming calls still ring during quiet hours and do not disturb"
      >
        <Switch
          checked={prefs.callsBypassDnd}
          onChange={(v) => save({ callsBypassDnd: v })}
          label="Calls ring through do not disturb"
        />
      </Row>
      <PerChatLevels />
    </Card>
  );
}

function Row({
  title,
  hint,
  children,
  className,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-lg border border-border px-3 py-2.5',
        className,
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-label text-text">{title}</span>
        <span className="block text-meta text-text-subtle">{hint}</span>
      </span>
      {children}
    </div>
  );
}

/** People who always get through: do not disturb and quiet hours don't hold their pushes. */
function PriorityPeople() {
  const { prefs, save } = useNotificationPrefs();
  const { directory } = useEngine();
  const { session } = useAuth();
  const me = session?.user.userId;
  const [adding, setAdding] = React.useState('');
  const people = React.useMemo(
    () =>
      [...directory.values()]
        .filter((d) => d.userId !== me && !prefs.priorityUserIds.includes(d.userId))
        .sort((a, b) => a.displayName.localeCompare(b.displayName))
        .slice(0, 500),
    [directory, me, prefs.priorityUserIds],
  );
  return (
    <div className="mt-6" data-testid="priority-people">
      <h4 className="flex items-center gap-1.5 text-meta font-semibold uppercase tracking-wide text-text-subtle">
        <Star className="size-3.5 text-[#F5B83D]" aria-hidden /> Priority people
      </h4>
      <p className="mt-1 text-meta text-text-subtle">
        Their messages and calls always notify you, even in do not disturb and quiet hours.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {prefs.priorityUserIds.map((id) => (
          <span
            key={id}
            className="flex items-center gap-1.5 rounded-full border border-[#F5B83D]/60 bg-[#F5B83D]/10 py-1 pl-1 pr-2 text-meta text-text"
          >
            <Avatar src={avatarOf(id, directory)} name={nameOf(id, directory)} size="xs" />
            {nameOf(id, directory)}
            <button
              type="button"
              aria-label={`Remove ${nameOf(id, directory)}`}
              onClick={() =>
                save({ priorityUserIds: prefs.priorityUserIds.filter((x) => x !== id) })
              }
              className="rounded-full p-0.5 hover:bg-surface-raised"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <select
          value={adding}
          onChange={(e) => {
            const id = e.target.value;
            setAdding('');
            if (id) save({ priorityUserIds: [...prefs.priorityUserIds, id].slice(0, 50) });
          }}
          aria-label="Add a priority person"
          className="h-8 rounded-full border border-dashed border-border-strong bg-surface px-3 text-meta text-text-muted"
        >
          <option value="">+ Add person</option>
          {people.map((d) => (
            <option key={d.userId} value={d.userId}>
              {d.displayName}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

/** Chats you changed from "All activity", with the same menu as in the chat header. */
function PerChatLevels() {
  const conversations = useConversations();
  const { directory } = useEngine();
  const { session } = useAuth();
  const me = session?.user.userId ?? '';
  const changed = (conversations ?? []).filter((c) => (c.myNotifyLevel ?? 'all') !== 'all');
  return (
    <div className="mt-6" data-testid="per-chat-levels">
      <h4 className="text-meta font-semibold uppercase tracking-wide text-text-subtle">
        Chats and groups
      </h4>
      <p className="mt-1 text-meta text-text-subtle">
        Set any chat or group to All activity, Mentions only or Nothing from the bell in its header.
        Chats you changed:
      </p>
      {changed.length === 0 ? (
        <p className="mt-2 rounded-lg border border-dashed border-border px-3 py-2 text-meta text-text-subtle">
          Every chat notifies you of all activity.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
          {changed.map((c) => {
            const other = c.kind === 'dm' ? c.memberIds.find((id) => id !== me) : null;
            const name = other ? nameOf(other, directory) : (c.name ?? 'Group');
            return (
              <li key={c.conversationId} className="flex items-center gap-3 px-3 py-2">
                <Avatar src={other ? avatarOf(other, directory) : null} name={name} size="sm" />
                <span className="min-w-0 flex-1 truncate text-label text-text">{name}</span>
                <NotifyLevelMenu conversation={c} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
