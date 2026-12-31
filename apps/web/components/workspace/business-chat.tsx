'use client';
import * as React from 'react';
import { CheckCircle2, ExternalLink, Phone, Store } from 'lucide-react';
import {
  businessMessageOf,
  type BusinessButton,
  type BusinessMessagePreferences,
  type Conversation,
  type MyPointsCard,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Button, Switch, cn, useToast } from '@sampledge/ui';
import { apiRequest, ApiFailure } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const B = '/v1/network/business';

/** What a person does with messages of businesses (docs/broadcasts.md → SampConnect). */
export function useBusinessMessagesApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T,>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `${B}${path}`, { token: await getAccessToken(), body });
    return {
      press: (messageId: string, buttonId: string) =>
        req<{ picked: string }>('POST', '/press', { messageId, buttonId }),
      cards: async () =>
        apiRequest<{ cards: MyPointsCard[] }>('GET', '/v1/network/points', {
          token: await getAccessToken(),
        }),
      preferences: () => req<BusinessMessagePreferences>('GET', '/preferences'),
      setAllow: (allow: boolean) =>
        req<BusinessMessagePreferences>('PUT', '/preferences', { allow }),
      set: (businessId: string, v: { offers?: boolean; stopped?: boolean }) =>
        req<BusinessMessagePreferences>('PUT', `/preferences/${encodeURIComponent(businessId)}`, v),
    };
  }, [getAccessToken]);
}

const safeLink = (b: BusinessButton) =>
  b.kind === 'phone'
    ? `tel:${b.value.replace(/[^+\d]/g, '')}`
    : /^https?:\/\//i.test(b.value)
      ? b.value
      : null;

/** The clickable buttons under a message of a business account. */
export function BusinessButtons({
  message,
}: {
  message: { messageId?: string | null; metadata?: Record<string, unknown> };
}) {
  const t = useT();
  const api = useBusinessMessagesApi();
  const { toast } = useToast();
  const b = businessMessageOf(message);
  const [pressed, setPressed] = React.useState<string | null>(null);
  if (!b || !message.messageId || (!b.buttons.length && !b.footer)) return null;
  const picked = b.picked ?? pressed;
  const press = async (id: string) => {
    setPressed(id);
    try {
      await api.press(message.messageId!, id);
    } catch (e) {
      setPressed(null);
      toast({
        title: e instanceof ApiFailure ? e.error.message : t('That didn’t work. Try again.'),
        tone: 'danger',
      });
    }
  };
  const cls =
    'flex min-h-9 w-full items-center justify-center gap-2 rounded-lg border px-3 py-1.5 text-label transition-colors';
  return (
    <div className="mt-1.5 grid w-full min-w-56 max-w-sm gap-1.5" data-testid="business-buttons">
      {b.buttons.map((x) => {
        const link = x.kind === 'url' || x.kind === 'phone' ? safeLink(x) : null;
        if (x.kind === 'url' || x.kind === 'phone')
          return link ? (
            <a
              key={x.id}
              href={link}
              {...(x.kind === 'url' ? { target: '_blank', rel: 'noreferrer noopener' } : {})}
              className={cn(cls, 'border-accent bg-accent-soft text-accent hover:brightness-95')}
            >
              {x.kind === 'url' ? (
                <ExternalLink className="size-3.5" aria-hidden />
              ) : (
                <Phone className="size-3.5" aria-hidden />
              )}
              {x.label}
            </a>
          ) : null;
        const on = picked === x.id;
        return (
          <button
            key={x.id}
            type="button"
            disabled={!!picked}
            aria-pressed={on}
            onClick={() => void press(x.id)}
            className={cn(
              cls,
              on
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-accent/40 bg-surface text-accent hover:bg-accent-soft',
              picked && !on && 'border-border text-text-subtle hover:bg-surface',
            )}
          >
            {on ? <CheckCircle2 className="size-3.5" aria-hidden /> : null}
            {x.label}
          </button>
        );
      })}
      {b.footer ? <p className="px-1 text-meta text-text-subtle">{b.footer}</p> : null}
    </div>
  );
}

/** Under the header of a chat with a business: what it may send, and Stop. */
export function BusinessChatBar({ business }: { business: NonNullable<Conversation['business']> }) {
  const t = useT();
  const api = useBusinessMessagesApi();
  const { toast } = useToast();
  const [state, setState] = React.useState(business);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setState(business), [business]);
  const set = async (v: { offers?: boolean; stopped?: boolean }, done: string) => {
    setBusy(true);
    try {
      const p = await api.set(state.businessId, v);
      const mine = p.businesses.find((x) => x.businessId === state.businessId);
      if (mine) setState({ ...state, offers: mine.offers, stopped: mine.stopped });
      toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({
        title: e instanceof ApiFailure ? e.error.message : t('That didn’t work. Try again.'),
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-surface-raised px-4 py-2 text-meta text-text-muted"
      data-testid="business-chat-bar"
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <Store className="size-3.5 shrink-0 text-accent" aria-hidden />
        {state.stopped ? t('You stopped messages from this business.') : t('Business account')}
      </span>
      <span className="flex-1" />
      {state.stopped ? (
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void set({ stopped: false }, t('This business can write to you again'))}
        >
          {t('Allow messages again')}
        </Button>
      ) : (
        <>
          <label className="flex items-center gap-2">
            {t('Offers')}
            <Switch
              checked={state.offers === true}
              disabled={busy}
              label={t('Offers from this business')}
              onChange={(on) =>
                void set({ offers: on }, on ? t('Offers are on') : t('Offers are off'))
              }
            />
          </label>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            data-testid="business-stop"
            onClick={() => void set({ stopped: true }, t('Stopped. You get no more messages.'))}
          >
            {t('Stop messages')}
          </Button>
        </>
      )}
    </div>
  );
}

/** Settings → My Safety & Privacy → Business messages. */
export function BusinessMessagesSettings() {
  const t = useT();
  const api = useBusinessMessagesApi();
  const { toast } = useToast();
  const [p, setP] = React.useState<BusinessMessagePreferences | null>(null);
  const [cards, setCards] = React.useState<MyPointsCard[]>([]);
  React.useEffect(() => {
    let live = true;
    // Without a SampConnect account there is nothing to choose: the part stays away.
    api.preferences().then(
      (v) => live && setP(v),
      () => undefined,
    );
    api.cards().then(
      (v) => live && setCards(v.cards),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api]);
  if (!p) return null;
  const run = (fn: () => Promise<BusinessMessagePreferences>) =>
    void fn().then(setP, (e: unknown) =>
      toast({
        title: e instanceof ApiFailure ? e.error.message : t('That didn’t work. Try again.'),
        tone: 'danger',
      }),
    );
  return (
    <div className="grid gap-3" data-testid="business-messages-settings">
      <label className="flex items-center justify-between gap-3 text-label font-normal text-text">
        {t('Businesses may write to me first')}
        <Switch
          checked={p.allow}
          label={t('Businesses may write to me first')}
          onChange={(on) => run(() => api.setAllow(on))}
        />
      </label>
      {p.businesses.map((b) => (
        <div
          key={b.businessId}
          className="flex flex-wrap items-center gap-3 border-t border-border pt-3"
        >
          <span className="min-w-0 flex-1 truncate text-label font-normal text-text">{b.name}</span>
          {b.stopped ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => run(() => api.set(b.businessId, { stopped: false }))}
            >
              {t('Allow messages again')}
            </Button>
          ) : (
            <>
              <label className="flex items-center gap-2 text-meta text-text-muted">
                {t('Offers')}
                <Switch
                  checked={b.offers === true}
                  label={t('Offers from {name}', { name: b.name })}
                  onChange={(on) => run(() => api.set(b.businessId, { offers: on }))}
                />
              </label>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => run(() => api.set(b.businessId, { stopped: true }))}
              >
                {t('Stop')}
              </Button>
            </>
          )}
        </div>
      ))}
      {cards.length ? (
        <div className="grid gap-2 border-t border-border pt-3" data-testid="my-points-cards">
          <p className="text-label text-text">{t('Points cards')}</p>
          {cards.map((x) => (
            <div key={x.link} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate text-label font-normal text-text">
                {x.businessName}: {x.points.toLocaleString()} {x.pointsName}
              </span>
              <Button asChild size="sm" variant="secondary">
                <a href={new URL(x.link).pathname} target="_blank" rel="noreferrer">
                  {t('Open')}
                </a>
              </Button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
