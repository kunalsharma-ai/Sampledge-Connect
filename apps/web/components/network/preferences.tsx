'use client';
import * as React from 'react';
import {
  DISCOVER_SECTIONS,
  FIND_ME_SWITCHES,
  type DiscoverSection,
  type NetworkPrivacy,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Skeleton, Switch, cn, useToast } from '@sampledge/ui';
import { isConnect } from '@/lib/connect-mode';
import { useNetwork, useNetworkConfig } from '@/lib/network';
import { SHEET, type useNetworkLook } from './filters';
import { lookOf } from './look';
import { topicsToBrowse } from './suggestions';
import { errorText } from './ui';

/** What Discover shows somebody, and where others come across them (docs/discovery.md → Discover). */

const SECTION_LABEL: Record<DiscoverSection, string> = {
  new: 'New members',
  interests: 'Your interests',
  professionals: 'Professionals',
  popular: 'Popular',
};

export function useSetPrivacy() {
  const net = useNetwork();
  const { toast } = useToast();
  return async (privacy: Partial<NetworkPrivacy>) => {
    try {
      const r = await net.act({
        method: 'PATCH',
        path: '/v1/network/me',
        body: { privacy },
        label: 'Update privacy',
        scopes: ['profile'],
      });
      toast(
        r === null && !net.online
          ? { title: 'Saved on this device', description: 'It syncs when you’re back online.' }
          : { title: 'Saved', tone: 'success' },
      );
    } catch (e) {
      toast({ title: 'Not saved', description: errorText(e), tone: 'danger' });
    }
  };
}

const chip = (on: boolean) =>
  cn(
    'h-8 rounded-full border px-3 text-meta transition-colors disabled:opacity-60',
    on
      ? 'border-accent bg-accent-soft text-text'
      : 'border-border text-text-muted hover:border-border-strong hover:text-text',
  );

function Part({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="border-t border-border py-4 first:border-0 first:pt-0">
      <h3 className="text-label font-semibold text-text">{title}</h3>
      {hint ? <p className="mt-0.5 text-meta text-text-subtle">{hint}</p> : null}
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

function Row({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-label font-normal text-text">{label}</p>
        {hint ? <p className="text-meta text-text-subtle">{hint}</p> : null}
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

export function NetworkPreferences({
  look: { me, view, save },
  onLook,
  onClose,
}: {
  look: ReturnType<typeof useNetworkLook>;
  /** Opens "Pick your look". */
  onLook: () => void;
  onClose: () => void;
}) {
  const now = lookOf(view);
  const setPrivacy = useSetPrivacy();
  const parts = useNetworkConfig()?.parts;
  const { toast } = useToast();
  // Pressed twice before the answer is back: the second press builds on the first.
  const [topics, setTopics] = React.useState<string[] | null>(null);
  const [away, setAway] = React.useState<DiscoverSection[] | null>(null);
  const chosen = topics ?? me?.look?.topics ?? [];
  const hidden = away ?? me?.privacy.hiddenFrom ?? [];
  const pick = (t: string) => {
    const next = chosen.includes(t) ? chosen.filter((x) => x !== t) : [...chosen, t].slice(0, 12);
    setTopics(next);
    void save({ topics: next }).catch((e) =>
      toast({ title: 'Not saved', description: errorText(e), tone: 'danger' }),
    );
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Your Network, your way"
        description="Every choice is saved at once."
        className={cn(SHEET, 'net-type')}
        bodyClassName="min-h-0 flex-1 overflow-y-auto pe-1"
        data-testid="network-preferences"
      >
        {!me ? (
          <Skeleton className="h-64 w-full rounded-2xl" />
        ) : (
          <>
            <Part title="Your look" hint={now.line}>
              <Button
                variant="secondary"
                className="h-11 w-full justify-start rounded-xl"
                onClick={onLook}
                data-testid="preferences-look"
              >
                <now.icon aria-hidden /> {now.name}
                <span className="ms-auto text-meta text-accent">Change</span>
              </Button>
            </Part>
            <Part
              title="Show me people who like"
              hint="Nothing chosen: we use the interests on your profile."
            >
              <div className="flex flex-wrap gap-1.5">
                {topicsToBrowse().map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={chosen.includes(t)}
                    onClick={() => pick(t)}
                    className={chip(chosen.includes(t))}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </Part>
            <Part title="Who can find me">
              {FIND_ME_SWITCHES.filter(
                (s) =>
                  s.key === 'discoverableByName' ||
                  s.key === 'discoverableInSearch' ||
                  s.key === 'showInSuggestions',
              ).map((s) => (
                <Row
                  key={s.key}
                  label={s.label}
                  hint={s.hint}
                  checked={s.on ? me.privacy[s.key] !== false : !!me.privacy[s.key]}
                  onChange={(v) => void setPrivacy({ [s.key]: v })}
                />
              ))}
              <Row
                label="People near me"
                hint="By city only. They see you and you see them, when both have it on."
                checked={!!me.privacy.nearby}
                onChange={(v) => void setPrivacy({ nearby: v })}
              />
            </Part>
            <Part title="Who can ask to connect">
              <Row
                label="Accept connection requests"
                hint="Off: nobody can ask you. Your connections stay."
                checked={me.privacy.allowRequestsFrom === 'everyone'}
                onChange={(v) => void setPrivacy({ allowRequestsFrom: v ? 'everyone' : 'nobody' })}
              />
              {parts?.requiredMessages && !isConnect() ? (
                <Row
                  label="Ask for a message"
                  hint="People write why they want to connect."
                  checked={!!me.privacy.requireMessage}
                  onChange={(v) => void setPrivacy({ requireMessage: v })}
                />
              ) : null}
            </Part>
            <Part
              title="Where I come up"
              hint="Take a section off and nobody sees you in it. Search is not changed."
            >
              <div className="flex flex-wrap gap-1.5">
                {DISCOVER_SECTIONS.map((s) => {
                  const shown = !hidden.includes(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={shown}
                      onClick={() => {
                        const next = shown ? [...hidden, s] : hidden.filter((x) => x !== s);
                        setAway(next);
                        void setPrivacy({ hiddenFrom: next });
                      }}
                      className={chip(shown)}
                      data-testid={`come-up-${s}`}
                    >
                      {SECTION_LABEL[s]}
                    </button>
                  );
                })}
              </div>
            </Part>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
