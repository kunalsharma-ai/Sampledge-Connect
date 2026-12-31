'use client';
import * as React from 'react';
import { Plus, X } from 'lucide-react';
import {
  FEEDBACK_QUESTIONS,
  FEEDBACK_QUESTION_LABELS,
  FeedbackSettingsSchema,
  LOYALTY_NEEDS,
  LoyaltySettingsSchema,
  type FeedbackSettings,
  type LoyaltyHome,
  type LoyaltyLevel,
  type LoyaltyReward,
  type LoyaltySettings,
} from '@sampledge/contracts';
import { Button, Field, Input, Switch, Textarea, useToast } from '@sampledge/ui';
import { shopError } from '@/lib/shop';
import type { LoyaltyApi } from '@/lib/loyalty';
import { selectClass } from './chatbot-screen';
import { MoneyInput } from './shop-parts';

const newId = () => crypto.randomUUID().slice(0, 8);
const card = 'space-y-4 rounded-xl border border-border bg-surface p-4 md:p-5';

/** A whole number; empty counts as 0 while typing. */
function Whole({
  id,
  value,
  onChange,
  ...rest
}: { id: string; value: number; onChange: (n: number) => void } & Omit<
  React.ComponentProps<typeof Input>,
  'id' | 'value' | 'onChange'
>) {
  const [text, setText] = React.useState(String(value));
  return (
    <Input
      {...rest}
      id={id}
      inputMode="numeric"
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, '').slice(0, 8);
        setText(t);
        onChange(Number(t || 0));
      }}
      onBlur={() => setText(String(value))}
    />
  );
}

export function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-3">
      <Switch checked={checked} onChange={onChange} label={label} disabled={disabled} />
      <div className="min-w-0">
        <p className="text-label text-text">{label}</p>
        {hint ? <p className="text-meta text-text-subtle">{hint}</p> : null}
      </div>
    </div>
  );
}

function SaveBar({
  error,
  busy,
  dirty,
  onSave,
}: {
  error: string | null;
  busy: boolean;
  dirty: boolean;
  onSave: () => void;
}) {
  return (
    <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t border-border bg-bg py-3">
      {error ? (
        <p role="alert" className="flex-1 text-label text-danger">
          {error}
        </p>
      ) : dirty ? (
        <p className="flex-1 text-meta text-text-subtle">Not saved yet</p>
      ) : null}
      <Button disabled={busy || !dirty} onClick={onSave}>
        Save
      </Button>
    </div>
  );
}

function useDraft<T>(saved: T) {
  const { toast } = useToast();
  const [draft, setDraft] = React.useState(saved);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [base, setBase] = React.useState(saved);
  const text = JSON.stringify(saved);
  const dirty = JSON.stringify(draft) !== JSON.stringify(base);
  // Somebody else saved: shown at once, unless this person is in the middle of a change.
  React.useEffect(() => {
    if (!dirty) {
      setDraft(JSON.parse(text) as T);
      setBase(JSON.parse(text) as T);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  const save = async (go: () => Promise<T>) => {
    setBusy(true);
    setError(null);
    try {
      const now = await go();
      setDraft(now);
      setBase(now);
      toast({ title: 'Saved', tone: 'success' });
    } catch (e) {
      setError(shopError(e));
    }
    setBusy(false);
  };
  return { draft, set: (p: Partial<T>) => setDraft((d) => ({ ...d, ...p })), error, setError, busy, dirty, save }; // prettier-ignore
}

export function ProgrammeForm({
  api,
  home,
  onHome,
}: {
  api: LoyaltyApi;
  home: LoyaltyHome;
  onHome: (h: LoyaltyHome) => void;
}) {
  const d = useDraft<LoyaltySettings>(home.settings);
  const s = d.draft;
  const level = (id: string, p: Partial<LoyaltyLevel>) =>
    d.set({ levels: s.levels.map((l) => (l.id === id ? { ...l, ...p } : l)) });
  const reward = (id: string, p: Partial<LoyaltyReward>) =>
    d.set({ rewards: s.rewards.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  const save = () => {
    const ok = LoyaltySettingsSchema.safeParse(s);
    if (!ok.success) return d.setError(ok.error.issues[0]!.message);
    void d.save(async () => {
      const h = await api.save(ok.data);
      onHome(h);
      return h.settings;
    });
  };
  return (
    <div className="space-y-5" data-testid="programme-form">
      <section className={card}>
        <Toggle
          label="Programme is on"
          hint={
            home.crm
              ? 'What customers bought before you switch it on doesn’t count.'
              : LOYALTY_NEEDS
          }
          disabled={!home.crm && !s.on}
          checked={s.on}
          onChange={(on) => d.set({ on })}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="What you call them" htmlFor="l-name" hint="points, stars, coins …">
            <Input
              id="l-name"
              maxLength={20}
              value={s.pointsName}
              onChange={(e) => d.set({ pointsName: e.target.value })}
            />
          </Field>
          <Field label="Colour of the card" htmlFor="l-color">
            <input
              id="l-color"
              type="color"
              className="h-10 w-20 cursor-pointer rounded-lg border border-border bg-surface p-1"
              value={s.color}
              onChange={(e) => d.set({ color: e.target.value })}
            />
          </Field>
        </div>
      </section>

      <section className={card}>
        <h2 className="text-label font-semibold text-text">How customers collect</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {home.has.orders ? (
            <Field
              label={`Spend for 1 of your ${s.pointsName} (${home.currency})`}
              htmlFor="l-spend"
              hint="Counted from money received, when an order is completed. Empty for none."
            >
              <MoneyInput
                id="l-spend"
                currency={home.currency}
                value={s.spendPerPoint || null}
                empty={0}
                onChange={(v, ok) => ok && d.set({ spendPerPoint: v ?? 0 })}
              />
            </Field>
          ) : null}
          {home.has.bookings ? (
            <Field label="For a booking" htmlFor="l-booking" hint="When it took place.">
              <Whole
                id="l-booking"
                value={s.perBooking}
                onChange={(perBooking) => d.set({ perBooking })}
              />
            </Field>
          ) : null}
          <Field label="For joining" htmlFor="l-welcome">
            <Whole id="l-welcome" value={s.welcome} onChange={(welcome) => d.set({ welcome })} />
          </Field>
          <Field
            label="For bringing a friend"
            htmlFor="l-referral"
            hint="When the friend buys for the first time."
          >
            <Whole
              id="l-referral"
              value={s.referral}
              onChange={(referral) => d.set({ referral })}
            />
          </Field>
          <Field label="For the friend" htmlFor="l-friend">
            <Whole id="l-friend" value={s.friend} onChange={(friend) => d.set({ friend })} />
          </Field>
          <Field label="They end after" htmlFor="l-end" hint="Without a purchase or booking.">
            <select
              id="l-end"
              className={selectClass}
              value={s.endAfterMonths ?? ''}
              onChange={(e) => d.set({ endAfterMonths: Number(e.target.value) || null })}
            >
              <option value="">Never</option>
              {[...new Set([3, 6, 12, 18, 24, 36, s.endAfterMonths ?? 12])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n} months
                  </option>
                ))}
            </select>
          </Field>
        </div>
        <Toggle
          label="Customers join with their first purchase"
          hint="Otherwise only on the points page, or when your team adds them."
          checked={s.autoJoin}
          onChange={(autoJoin) => d.set({ autoJoin })}
        />
      </section>

      <section className={card}>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-label font-semibold text-text">Levels</h2>
            <p className="text-meta text-text-subtle">
              Reached with everything collected so far. Taking a reward never lowers a level.
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            disabled={s.levels.length >= 8}
            onClick={() =>
              d.set({
                levels: [
                  ...s.levels,
                  {
                    id: newId(),
                    name: ['Member', 'Silver', 'Gold', 'Platinum'][s.levels.length] ?? '',
                    from: s.levels.length ? Math.max(...s.levels.map((l) => l.from)) * 2 || 500 : 0,
                    times: 1,
                    perks: '',
                    tag: '',
                  },
                ],
              })
            }
          >
            <Plus /> Level
          </Button>
        </div>
        {s.levels.map((l) => (
          <div
            key={l.id}
            className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-[1.4fr_1fr_1fr_auto]"
          >
            <Field label="Name" htmlFor={`v-${l.id}`}>
              <Input
                id={`v-${l.id}`}
                maxLength={40}
                value={l.name}
                onChange={(e) => level(l.id, { name: e.target.value })}
              />
            </Field>
            <Field label="From" htmlFor={`vf-${l.id}`}>
              <Whole id={`vf-${l.id}`} value={l.from} onChange={(from) => level(l.id, { from })} />
            </Field>
            <Field label="Collects" htmlFor={`vt-${l.id}`}>
              <select
                id={`vt-${l.id}`}
                className={selectClass}
                value={l.times}
                onChange={(e) => level(l.id, { times: Number(e.target.value) })}
              >
                {[...new Set([1, 1.25, 1.5, 2, 3, l.times])]
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? 'As usual' : `${n} times as much`}
                    </option>
                  ))}
              </select>
            </Field>
            <Button
              size="sm"
              variant="ghost"
              className="self-end"
              aria-label={`Remove ${l.name || 'this level'}`}
              onClick={() => d.set({ levels: s.levels.filter((x) => x.id !== l.id) })}
            >
              <X />
            </Button>
            <div className="sm:col-span-2">
              <Field label="What they get" htmlFor={`vp-${l.id}`}>
                <Input
                  id={`vp-${l.id}`}
                  maxLength={200}
                  placeholder="Free delivery, a table at the window …"
                  value={l.perks}
                  onChange={(e) => level(l.id, { perks: e.target.value })}
                />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field label="CRM tag" htmlFor={`vg-${l.id}`}>
                <Input
                  id={`vg-${l.id}`}
                  maxLength={40}
                  placeholder="Optional, for example VIP"
                  value={l.tag}
                  onChange={(e) => level(l.id, { tag: e.target.value })}
                />
              </Field>
            </div>
          </div>
        ))}
      </section>

      <section className={card}>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-label font-semibold text-text">Rewards</h2>
            <p className="text-meta text-text-subtle">
              A discount becomes a code for one order in your shop. A gift waits in the overview
              until your team hands it over.
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            disabled={s.rewards.length >= 30}
            onClick={() =>
              d.set({
                rewards: [
                  ...s.rewards,
                  {
                    id: newId(),
                    name: '',
                    description: '',
                    points: 100,
                    kind: home.has.orders ? 'percent' : 'gift',
                    value: 10,
                    active: true,
                  },
                ],
              })
            }
          >
            <Plus /> Reward
          </Button>
        </div>
        {s.rewards.map((r) => (
          <div key={r.id} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Field label="Name" htmlFor={`r-${r.id}`}>
                <Input
                  id={`r-${r.id}`}
                  maxLength={80}
                  placeholder="10% off, a free coffee …"
                  value={r.name}
                  onChange={(e) => reward(r.id, { name: e.target.value })}
                />
              </Field>
            </div>
            <Field label={`Costs (${s.pointsName})`} htmlFor={`rp-${r.id}`}>
              <Whole
                id={`rp-${r.id}`}
                value={r.points}
                onChange={(points) => reward(r.id, { points })}
              />
            </Field>
            <Field label="Kind" htmlFor={`rk-${r.id}`}>
              <select
                id={`rk-${r.id}`}
                className={selectClass}
                value={r.kind}
                onChange={(e) => {
                  const kind = e.target.value as LoyaltyReward['kind'];
                  reward(r.id, {
                    kind,
                    value: kind === 'percent' ? 10 : kind === 'amount' ? 10_000 : 0,
                  });
                }}
              >
                {home.has.orders || r.kind !== 'gift' ? (
                  <>
                    <option value="percent">Percent off</option>
                    <option value="amount">Amount off</option>
                  </>
                ) : null}
                <option value="gift">Gift</option>
              </select>
            </Field>
            {r.kind === 'percent' ? (
              <Field label="Percent" htmlFor={`rv-${r.id}`}>
                <Whole
                  id={`rv-${r.id}`}
                  value={r.value}
                  onChange={(value) => reward(r.id, { value })}
                />
              </Field>
            ) : r.kind === 'amount' ? (
              <Field label={`Amount (${home.currency})`} htmlFor={`ra-${r.id}`}>
                <MoneyInput
                  id={`ra-${r.id}`}
                  currency={home.currency}
                  value={r.value}
                  empty={0}
                  onChange={(v, ok) => ok && reward(r.id, { value: v ?? 0 })}
                />
              </Field>
            ) : null}
            <div className={r.kind === 'gift' ? 'sm:col-span-4' : 'sm:col-span-3'}>
              <Field label="More about it" htmlFor={`rd-${r.id}`}>
                <Input
                  id={`rd-${r.id}`}
                  maxLength={300}
                  placeholder="Optional"
                  value={r.description}
                  onChange={(e) => reward(r.id, { description: e.target.value })}
                />
              </Field>
            </div>
            <div className="flex items-center justify-between sm:col-span-4">
              <Toggle
                label="Customers can take it"
                checked={r.active}
                onChange={(active) => reward(r.id, { active })}
              />
              <Button
                size="sm"
                variant="ghost"
                onClick={() => d.set({ rewards: s.rewards.filter((x) => x.id !== r.id) })}
              >
                <X /> Remove
              </Button>
            </div>
          </div>
        ))}
        {home.has.orders ? (
          <Field label="A discount code can be used for (days)" htmlFor="l-code">
            <Whole
              id="l-code"
              className="w-32"
              value={s.codeDays}
              onChange={(codeDays) => d.set({ codeDays })}
            />
          </Field>
        ) : null}
      </section>
      <SaveBar error={d.error} busy={d.busy} dirty={d.dirty} onSave={save} />
    </div>
  );
}

export function FeedbackSettingsForm({
  api,
  home,
  onHome,
}: {
  api: LoyaltyApi;
  home: LoyaltyHome;
  onHome: (h: LoyaltyHome) => void;
}) {
  const d = useDraft<FeedbackSettings>(home.feedback);
  const f = d.draft;
  const save = () => {
    const ok = FeedbackSettingsSchema.safeParse(f);
    if (!ok.success) return d.setError(ok.error.issues[0]!.message);
    void d.save(async () => {
      const h = await api.saveFeedback(ok.data);
      onHome(h);
      return h.feedback;
    });
  };
  return (
    <div className="space-y-5" data-testid="feedback-form">
      <section className={card}>
        <h2 className="text-label font-semibold text-text">When to ask</h2>
        {home.has.orders ? (
          <Toggle
            label="After a completed order"
            checked={f.afterOrder}
            onChange={(afterOrder) => d.set({ afterOrder })}
          />
        ) : null}
        {home.has.bookings ? (
          <Toggle
            label="After a booking that took place"
            checked={f.afterBooking}
            onChange={(afterBooking) => d.set({ afterBooking })}
          />
        ) : null}
        {home.has.chats ? (
          <Toggle
            label="After a conversation your team resolved"
            checked={f.afterChat}
            onChange={(afterChat) => d.set({ afterChat })}
          />
        ) : null}
        {home.has.tickets ? (
          <Toggle
            label="After a solved support ticket"
            checked={f.afterTicket}
            onChange={(afterTicket) => d.set({ afterTicket })}
          />
        ) : null}
        <Toggle
          label="A page anybody can open"
          hint="For a sign at the counter or a link on the bill."
          checked={f.page}
          onChange={(page) => d.set({ page })}
        />
        <p className="text-meta text-text-subtle">
          The question goes to their chat with you on SampConnect, or by email. Customers who want
          no messages are never asked.
        </p>
      </section>
      <section className={card}>
        <h2 className="text-label font-semibold text-text">The question</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Question" htmlFor="f-q">
            <select
              id="f-q"
              className={selectClass}
              value={f.question}
              onChange={(e) => d.set({ question: e.target.value as FeedbackSettings['question'] })}
            >
              {FEEDBACK_QUESTIONS.map((q) => (
                <option key={q} value={q}>
                  {FEEDBACK_QUESTION_LABELS[q]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Hours after it is over" htmlFor="f-wait">
            <Whole id="f-wait" value={f.waitHours} onChange={(waitHours) => d.set({ waitHours })} />
          </Field>
          <Field label="Days until the same customer is asked again" htmlFor="f-rest">
            <Whole id="f-rest" value={f.restDays} onChange={(restDays) => d.set({ restDays })} />
          </Field>
        </div>
        <Field label="Words above the question" htmlFor="f-intro" hint="Optional">
          <Textarea
            id="f-intro"
            rows={2}
            maxLength={300}
            value={f.intro}
            onChange={(e) => d.set({ intro: e.target.value })}
          />
        </Field>
        <Field label="Thank you message" htmlFor="f-thanks" hint="Optional">
          <Textarea
            id="f-thanks"
            rows={2}
            maxLength={300}
            value={f.thanks}
            onChange={(e) => d.set({ thanks: e.target.value })}
          />
        </Field>
        <Toggle
          label="Tell the team about a low score"
          hint="Everybody with Loyalty & Feedback gets a notification."
          checked={f.alert}
          onChange={(alert) => d.set({ alert })}
        />
      </section>
      <SaveBar error={d.error} busy={d.busy} dirty={d.dirty} onSave={save} />
    </div>
  );
}
