'use client';
import * as React from 'react';
import type { LiveVisibility, MyNetworkProfile } from '@sampledge/contracts';
import { Switch, cn } from '@sampledge/ui';
import { useNet } from '@/lib/network';
import { usePresenceSettings } from '@/lib/presence';
import { useMyStatus } from '@/lib/status';
import { useSetPrivacy } from '../network/preferences';
import { openRing } from '../network/person-card';

/**
 * Who sees you in LIVE NOW (docs/live-now.md → Privacy): on the screen itself, in Settings of a
 * panel and in Privacy & visibility of the full app. The server applies it to everything.
 */
export function LiveNowPrivacy({ onChanged }: { onChanged?: () => void }) {
  const { settings, setSettings } = usePresenceSettings();
  const { status, setStatus } = useMyStatus();
  const { data: me } = useNet<MyNetworkProfile>('/v1/network/me', ['profile']);
  const setPrivacy = useSetPrivacy();
  // Asked again when the server has it.
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const tell = () => {
    if (!onChanged) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(onChanged, 900);
  };
  const live: LiveVisibility = settings.liveNow ?? 'everyone';
  // Without the badge nobody is shown either: switching this on brings both back.
  const hidden = live === 'nobody' || settings.showOnline === 'nobody';
  const setLive = (liveNow: LiveVisibility) => {
    setSettings({
      ...settings,
      liveNow,
      ...(liveNow !== 'nobody' && settings.showOnline === 'nobody'
        ? { showOnline: 'connections' as const }
        : {}),
    });
    tell();
  };
  const offline = status.availability === 'offline';
  return (
    <div className="divide-y divide-border" data-testid="live-privacy-settings">
      <Line
        title="Show me in LIVE NOW"
        hint="Off: nobody finds you there, and you are not counted. You can still see others."
      >
        <Switch
          checked={!hidden}
          label="Show me in LIVE NOW"
          onChange={(on) => setLive(on ? 'everyone' : 'nobody')}
        />
      </Line>
      <Line
        title="Who finds me there"
        hint={
          me &&
          (me.privacy.discoverableByName === false || me.privacy.discoverableInSearch === false)
            ? 'You chose that people can’t find you in search, so only your connections see you.'
            : 'People you blocked never see you.'
        }
      >
        <div
          role="radiogroup"
          aria-label="Who finds me there"
          className="flex flex-wrap gap-1 rounded-full bg-surface-sunken p-1"
        >
          {(
            [
              ['everyone', 'Everyone'],
              ['connections', 'My connections'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={!hidden && live === id}
              disabled={hidden}
              onClick={() => setLive(id)}
              className={cn(
                'h-9 rounded-full px-3.5 text-label transition-colors disabled:opacity-60',
                openRing,
                !hidden && live === id
                  ? 'bg-surface font-bold text-text shadow-sm'
                  : 'text-text-muted hover:text-text',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </Line>
      <Line
        title="Show what I am doing"
        hint="The name of the game you are in. Never with whom, and never what you write."
      >
        <Switch
          checked={settings.liveActivity !== false}
          label="Show what I am doing"
          onChange={(liveActivity) => {
            setSettings({ ...settings, liveActivity });
            tell();
          }}
        />
      </Line>
      <Line
        title="Available for a chat"
        hint="Off: you are shown as busy. Your connections can still write to you."
      >
        <Switch
          checked={!offline && status.availability !== 'busy' && status.availability !== 'dnd'}
          disabled={offline}
          label="Available for a chat"
          onChange={(on) => {
            setStatus({ ...status, availability: on ? 'auto' : 'busy', expiresAt: null });
            tell();
          }}
        />
      </Line>
      <Line title="Appear offline" hint="You use SampConnect as usual, and others see you offline.">
        <Switch
          checked={offline}
          label="Appear offline"
          onChange={(on) => {
            setStatus({ ...status, availability: on ? 'offline' : 'auto', expiresAt: null });
            tell();
          }}
        />
      </Line>
      <Line title="Connection requests" hint="Off: people you don’t know can’t ask to connect.">
        <Switch
          checked={me?.privacy.allowRequestsFrom !== 'nobody'}
          disabled={!me}
          label="Connection requests"
          onChange={(on) => void setPrivacy({ allowRequestsFrom: on ? 'everyone' : 'nobody' })}
        />
      </Line>
    </div>
  );
}

const Line = ({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
    <div className="min-w-0 flex-1 basis-52">
      <p className="text-label font-semibold text-text">{title}</p>
      <p className="text-meta text-text-muted">{hint}</p>
    </div>
    <div className="shrink-0">{children}</div>
  </div>
);
