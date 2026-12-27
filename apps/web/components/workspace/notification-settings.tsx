'use client';
import * as React from 'react';
import { Bell, Pause, Play, Star, Volume2, X } from 'lucide-react';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_TONES,
  type NotificationCategory,
  type ToneChoice,
} from '@sampledge/contracts';
import { Avatar, Card, cn, PersonLink } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { usePreview } from '@/lib/call-sounds';
import { useConversations, useEngine } from '@/lib/engine';
import { useNotificationPrefs } from '@/lib/notification-prefs';
import { Switch } from '../network/profile';
import { OnlineAlertSettings } from '../team-status/online-alert-settings';
import { avatarOf, chatLabel, nameOf } from './helpers';
import { NotifyLevelMenu } from './notify-level-menu';
import { NotificationStudio } from '../notifications/notification-studio';

/**
 * Settings → Notifications (docs/notifications.md): the Notification studio (look, text and
 * privacy, timing, sounds, each kind, mute and quiet periods) with priority people, online-now
 * alerts and per-chat levels in its Mute and quiet tab. Saved to the account and synced live.
 */
export function NotificationSettingsCard() {
  return (
    <NotificationStudio
      peopleSlot={<PriorityPeople />}
      onlineSlot={
        <details
          className="rounded-xl border border-border p-3"
          data-testid="online-alerts-section"
        >
          <summary className="cursor-pointer text-label text-text">
            Online now alerts: who and how often
          </summary>
          <div className="mt-3">
            <OnlineAlertSettings compact />
          </div>
        </details>
      }
      chatsSlot={<PerChatLevels />}
    />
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
            <Avatar
              profileId={id}
              src={avatarOf(id, directory)}
              name={nameOf(id, directory)}
              size="xs"
            />
            <PersonLink userId={id} name={nameOf(id, directory)} />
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
              <PersonLink userId={d.userId} name={d.displayName} />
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
            const name = other ? chatLabel(c, me, directory) : (c.name ?? 'Group');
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
