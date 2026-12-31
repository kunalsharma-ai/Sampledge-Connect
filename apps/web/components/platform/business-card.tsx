'use client';
import * as React from 'react';
import { Save, Store } from 'lucide-react';
import {
  BUSINESS_MODULES,
  type BusinessModuleKey,
  type ConsoleBusinessView,
} from '@sampledge/contracts';
import { Badge, Button, Field, Input, StateView, cn, useToast } from '@sampledge/ui';
import { useBusinessApi } from '@/lib/business';
import { errorText, usePlatformChange } from './api';

type Draft = {
  enabled: boolean;
  modules: BusinessModuleKey[];
  maxSeats: number | null;
  dailyMessages: number | null;
  reachEveryone: boolean;
  maxChatbots: number | null;
  maxWebsites: number | null;
  webChatsPerDay: number | null;
  maxWorkflows: number | null;
  webhooks: boolean;
  maxProducts: number | null;
  maxServices: number | null;
  maxMembers: number | null;
  maxApiKeys: number | null;
  maxHooks: number | null;
  maxForms: number | null;
  maxArticles: number | null;
  maxReports: number | null;
  onlinePayments: boolean;
};
const draftOf = (v: ConsoleBusinessView): Draft => ({
  enabled: v.enabled,
  modules: v.modules,
  maxSeats: v.maxSeats,
  dailyMessages: v.dailyMessages,
  reachEveryone: v.reachEveryone,
  maxChatbots: v.maxChatbots,
  maxWebsites: v.maxWebsites,
  webChatsPerDay: v.webChatsPerDay,
  maxWorkflows: v.maxWorkflows,
  webhooks: v.webhooks,
  maxProducts: v.maxProducts,
  maxServices: v.maxServices,
  maxMembers: v.maxMembers,
  maxApiKeys: v.maxApiKeys,
  maxHooks: v.maxHooks,
  maxForms: v.maxForms,
  maxArticles: v.maxArticles,
  maxReports: v.maxReports,
  onlinePayments: v.onlinePayments,
});

/**
 * Console → organization → Features & limits → Business (docs/business.md → Console).
 * Only SampConnect decides whether a super workspace gets Business, which modules and how many
 * people. The owner then picks the people inside these limits.
 */
export function WorkspaceBusinessCard({
  tenantId,
  canEdit,
}: {
  tenantId: string;
  canEdit: boolean;
}) {
  const api = useBusinessApi();
  const { toast } = useToast();
  const [view, setView] = React.useState<ConsoleBusinessView | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(() => {
    api
      .consoleGet(tenantId)
      .then((r) => {
        setView(r);
        setDraft(draftOf(r));
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api, tenantId]);
  React.useEffect(load, [load]);
  usePlatformChange(['orgs'], (t) => (!t || t === tenantId ? load() : undefined));

  if (!view || !draft)
    return error ? (
      <StateView
        state="error"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    ) : (
      <StateView state="loading" title="Loading Business" />
    );

  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(view));
  const toggle = (k: BusinessModuleKey) =>
    setDraft({
      ...draft,
      modules: draft.modules.includes(k)
        ? draft.modules.filter((x) => x !== k)
        : [...draft.modules, k],
    });
  const built = BUSINESS_MODULES.filter((m) => m.built);
  const coming = BUSINESS_MODULES.filter((m) => !m.built);

  const save = async () => {
    setBusy(true);
    try {
      const r = await api.consoleSet(tenantId, draft);
      setView(r);
      setDraft(draftOf(r));
      toast({
        title: r.enabled ? 'Business saved' : 'Business turned off',
        description: r.enabled
          ? 'The owner can now give Business to people, within these limits.'
          : 'Nobody in this workspace sees Business now. Their data is kept.',
        tone: 'success',
      });
    } catch (e) {
      toast({ title: 'Couldn’t save Business', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="rounded-xl border border-border bg-surface p-5"
      data-testid="workspace-business"
    >
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-[#0f766e]/15 text-[#0f766e]">
          <Store className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-label text-text">Business</h3>
          <p className="text-meta text-text-subtle">
            The separate Business side (Business Inbox, CRM, business profile). Off unless you turn
            it on here. The owner then chooses who gets it, up to the number of people you set.
          </p>
        </div>
        {canEdit ? (
          <Button size="sm" disabled={!dirty || busy} onClick={() => void save()}>
            <Save /> {busy ? 'Saving…' : 'Save Business'}
          </Button>
        ) : null}
      </div>

      <label className="mt-4 flex items-start gap-3 rounded-lg border border-border bg-surface-raised p-3">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[var(--color-accent)]"
          disabled={!canEdit}
          checked={draft.enabled}
          onChange={(e) =>
            setDraft({
              ...draft,
              enabled: e.target.checked,
              modules:
                e.target.checked && draft.modules.length === 0
                  ? built.map((m) => m.key)
                  : draft.modules,
            })
          }
        />
        <span>
          <span className="block text-label text-text">Give this workspace Business</span>
          <span className="block text-meta text-text-subtle">
            {view.fromPlan
              ? 'Its plan already includes Business. Turning it off here overrides the plan.'
              : 'Turning it off hides Business for everyone in the workspace. Nothing is deleted.'}
          </span>
        </span>
      </label>

      <div className={cn('mt-4 grid gap-4', !draft.enabled && 'opacity-60')}>
        <Field
          label="People who can have Business"
          htmlFor="biz-seats"
          hint="Includes the owner. Leave empty for no limit."
        >
          <div className="flex items-center gap-2">
            <Input
              id="biz-seats"
              type="number"
              min={1}
              placeholder="No limit"
              disabled={!canEdit || !draft.enabled}
              value={draft.maxSeats ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  maxSeats:
                    e.target.value.trim() === ''
                      ? null
                      : Math.max(1, Math.floor(Number(e.target.value) || 1)),
                })
              }
              className="w-32"
            />
            <Badge
              tone={
                draft.maxSeats !== null && view.seatsUsed > draft.maxSeats ? 'warning' : 'neutral'
              }
            >
              {view.seatsUsed} in use{draft.maxSeats !== null ? ` of ${draft.maxSeats}` : ''}
            </Badge>
          </div>
        </Field>

        <Field
          label="Messages a day to people on SampConnect"
          htmlFor="biz-daily"
          hint="Broadcasts that reach it go on the next day. Leave empty for no limit."
        >
          <Input
            id="biz-daily"
            type="number"
            min={0}
            placeholder="No limit"
            disabled={!canEdit || !draft.enabled}
            value={draft.dailyMessages ?? ''}
            onChange={(e) =>
              setDraft({
                ...draft,
                dailyMessages:
                  e.target.value.trim() === ''
                    ? null
                    : Math.max(0, Math.floor(Number(e.target.value) || 0)),
              })
            }
            className="w-40"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              ['maxChatbots', 'Chatbots', 'How many they can make.'],
              ['maxWebsites', 'Websites with chat', 'How many chat buttons they can have.'],
              ['webChatsPerDay', 'New website chats a day', 'Chats already going on continue.'],
              [
                'maxWorkflows',
                'Workflows on at once',
                'Automation. Those already on keep running.',
              ],
              ['maxProducts', 'Products and services', 'In their catalogue.'],
              ['maxServices', 'Services to book', 'In Bookings.'],
              ['maxMembers', 'Members of the points programme', 'In Loyalty & Feedback.'],
              ['maxArticles', 'Help articles', 'In Tickets & Help.'],
              ['maxForms', 'Enquiry forms', 'In Integrations.'],
              ['maxApiKeys', 'API keys', 'In Integrations. Each may make 120 requests a minute.'],
              ['maxHooks', 'Addresses that get events', 'In Integrations. Needs webhooks below.'],
              ['maxReports', 'Saved reports', 'In Analytics & Reports, also those sent by email.'],
            ] as const
          ).map(([key, label, hint]) => (
            <Field
              key={key}
              label={label}
              htmlFor={`biz-${key}`}
              hint={`${hint} Empty for no limit.`}
            >
              <Input
                id={`biz-${key}`}
                type="number"
                min={0}
                placeholder="No limit"
                disabled={!canEdit || !draft.enabled}
                value={draft[key] ?? ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    [key]:
                      e.target.value.trim() === ''
                        ? null
                        : Math.max(0, Math.floor(Number(e.target.value) || 0)),
                  })
                }
                className="w-32"
              />
            </Field>
          ))}
        </div>

        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-[var(--color-accent)]"
            disabled={!canEdit || !draft.enabled}
            checked={draft.webhooks}
            onChange={(e) => setDraft({ ...draft, webhooks: e.target.checked })}
          />
          <span>
            <span className="block text-label text-text">Workflows may tell other systems</span>
            <span className="block text-meta text-text-subtle">
              Automation can send what happened to the business’s own web address (webhook). Turning
              it off stops it at once, also in workflows that are on.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-[var(--color-accent)]"
            disabled={!canEdit || !draft.enabled}
            checked={draft.onlinePayments}
            onChange={(e) => setDraft({ ...draft, onlinePayments: e.target.checked })}
          />
          <span>
            <span className="block text-label text-text">Their shop may take payments online</span>
            <span className="block text-meta text-text-subtle">
              Into the business’s own Razorpay or Stripe account. Turning it off stops new payment
              pages; one that is open can still be paid.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-[var(--color-accent)]"
            disabled={!canEdit || !draft.enabled}
            checked={draft.reachEveryone}
            onChange={(e) => setDraft({ ...draft, reachEveryone: e.target.checked })}
          />
          <span>
            <span className="block text-label text-text">May write to everyone on SampConnect</span>
            <span className="block text-meta text-text-subtle">
              Adds “Everyone” and “New on SampConnect” as audiences for announcements and surveys.
              Offers still need each person’s yes, and Stop always wins.
            </span>
          </span>
        </label>

        <div>
          <p className="text-label text-text">Modules this workspace can use</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {built.map((m) => {
              const on = draft.modules.includes(m.key);
              return (
                <button
                  key={m.key}
                  type="button"
                  disabled={!canEdit || !draft.enabled}
                  aria-pressed={on}
                  title={m.description}
                  onClick={() => toggle(m.key)}
                  className={cn(
                    'h-8 rounded-full border px-3 text-meta transition-colors',
                    on
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border text-text-muted line-through',
                  )}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
          {coming.length ? (
            <p className="mt-2 text-meta text-text-subtle">
              Coming in later releases (can’t be given yet): {coming.map((m) => m.label).join(', ')}
              .
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
