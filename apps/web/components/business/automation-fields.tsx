'use client';
import * as React from 'react';
import { Copy, Eye, Plus, X } from 'lucide-react';
import {
  ENQUIRY_CHANNELS,
  ENQUIRY_CHANNEL_LABELS,
  TRIGGER_REPEATS,
  TRIGGER_REPEAT_LABELS,
  WAIT_FOR,
  WAIT_FOR_LABELS,
  WAIT_UNITS,
  YEARLY_DATES,
  YEARLY_DATE_LABELS,
  type WorkflowStep,
  type WorkflowTrigger,
} from '@sampledge/contracts';
import { Button, Field, Input, Textarea, useToast } from '@sampledge/ui';
import type { AutomationOptions } from '@/lib/automation';

export const selectCls =
  'h-9 w-full rounded-md border border-border bg-surface px-2.5 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** A moment as the date field of the browser wants it, in this person's own time. */
const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

function Pick({
  id,
  label,
  hint,
  value,
  none,
  items,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string | null;
  none?: string;
  items: { id: string; name: string }[] | undefined;
  onChange: (id: string | null) => void;
}) {
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <select
        id={id}
        className={selectCls}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
      >
        {none !== undefined ? <option value="">{none}</option> : null}
        {items?.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

const labelled = <T extends string>(ids: readonly T[], names: Record<T, string>) =>
  ids.map((id) => ({ id, name: names[id] }));

/** What the triggers about broadcasts, conversations, people and dates ask for. */
export function MoreTriggerFields({
  t,
  options,
  setT,
}: {
  t: WorkflowTrigger;
  options: AutomationOptions | null;
  setT: (p: Partial<WorkflowTrigger>) => void;
}) {
  const answer = (list?: string[]) => (
    <Field label="Which answer" htmlFor="wf-answer" hint="Empty = any">
      <Input
        id="wf-answer"
        list={list ? 'wf-answers' : undefined}
        value={t.answer}
        maxLength={80}
        onChange={(e) => setT({ answer: e.target.value })}
      />
      {list ? (
        <datalist id="wf-answers">
          {list.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      ) : null}
    </Field>
  );
  const broadcast = (none: string) => (
    <Pick
      id="wf-bc"
      label="Which one"
      value={t.broadcastId}
      none={none}
      items={options?.broadcasts}
      onChange={(broadcastId) => setT({ broadcastId })}
    />
  );
  switch (t.type) {
    case 'link_clicked':
      return broadcast('Any broadcast or workflow message');
    case 'message_sent':
    case 'finished':
      return broadcast('Any broadcast');
    case 'answered':
      return (
        <>
          {broadcast('Any broadcast')}
          {answer()}
        </>
      );
    case 'bot_option': {
      const bots = options?.chatbots ?? [];
      const mine = t.botId ? bots.filter((b) => b.id === t.botId) : bots;
      return (
        <>
          <Pick
            id="wf-bot"
            label="Chatbot"
            value={t.botId}
            none="Any chatbot"
            items={bots}
            onChange={(botId) => setT({ botId })}
          />
          {answer([...new Set(mine.flatMap((b) => b.options))])}
        </>
      );
    }
    case 'enquiry':
    case 'asked_human':
    case 'chat_resolved':
      return (
        <Pick
          id="wf-from"
          label="From"
          value={t.enquiryFrom}
          items={labelled(ENQUIRY_CHANNELS, ENQUIRY_CHANNEL_LABELS)}
          onChange={(v) => setT({ enquiryFrom: v as WorkflowTrigger['enquiryFrom'] })}
        />
      );
    case 'date':
      return (
        <>
          <Pick
            id="wf-aud"
            label="For everybody in"
            value={t.audienceId}
            none="Pick an audience…"
            items={options?.audiences}
            hint={
              options && !options.audiences.length
                ? 'Make one in Broadcasts → Audiences'
                : undefined
            }
            onChange={(audienceId) => setT({ audienceId })}
          />
          <Field label="Starts" htmlFor="wf-at" hint="In your own time">
            <Input
              id="wf-at"
              type="datetime-local"
              value={toLocal(t.at)}
              onChange={(e) =>
                setT({ at: e.target.value ? new Date(e.target.value).toISOString() : null })
              }
            />
          </Field>
          <Pick
            id="wf-rep"
            label="Repeats"
            value={t.repeat}
            items={labelled(TRIGGER_REPEATS, TRIGGER_REPEAT_LABELS)}
            onChange={(v) => setT({ repeat: v as WorkflowTrigger['repeat'] })}
          />
        </>
      );
    case 'yearly_date':
      return (
        <>
          <Pick
            id="wf-yd"
            label="Which date"
            value={t.date}
            items={labelled(YEARLY_DATES, YEARLY_DATE_LABELS)}
            hint="Filled in on the CRM contact"
            onChange={(v) => setT({ date: v as WorkflowTrigger['date'] })}
          />
          <Field label="Days before" htmlFor="wf-before" hint="0 = on the day">
            <Input
              id="wf-before"
              type="number"
              min={0}
              max={60}
              value={t.daysBefore}
              onChange={(e) =>
                setT({ daysBefore: Math.min(60, Math.max(0, Number(e.target.value) || 0)) })
              }
            />
          </Field>
          <Field label="At" htmlFor="wf-time" hint="By the time zone of your business profile">
            <Input
              id="wf-time"
              type="time"
              value={t.time}
              onChange={(e) => (e.target.value ? setT({ time: e.target.value }) : undefined)}
            />
          </Field>
        </>
      );
    case 'joined':
      return (
        <p className="self-end text-meta text-text-subtle">
          {options && !options.everyoneAllowed
            ? 'SampConnect has not allowed your business to write to everyone, so this can’t be turned on.'
            : 'They get a message only if they allow messages from businesses.'}
        </p>
      );
    case 'connected':
      return (
        <p className="self-end text-meta text-text-subtle">
          Counts connections of whoever makes this workflow, from the moment it is on.
        </p>
      );
    default:
      return (
        <p className="self-end text-meta text-text-subtle">
          Turn it on, then use “Add people” to pick contacts or a list.
        </p>
      );
  }
}

/** "1 [days]" of the waiting steps. */
export function Duration({
  amount,
  unit,
  onChange,
}: {
  amount: number;
  unit: (typeof WAIT_UNITS)[number];
  onChange: (v: { amount?: number; unit?: (typeof WAIT_UNITS)[number] }) => void;
}) {
  return (
    <>
      <Input
        aria-label="How long"
        type="number"
        min={1}
        max={999}
        className="h-9 w-24"
        value={amount}
        onChange={(e) =>
          onChange({ amount: Math.min(999, Math.max(1, Number(e.target.value) || 1)) })
        }
      />
      <select
        aria-label="Unit"
        className={`${selectCls} !w-32`}
        value={unit}
        onChange={(e) => onChange({ unit: e.target.value as (typeof WAIT_UNITS)[number] })}
      >
        {WAIT_UNITS.map((u) => (
          <option key={u} value={u}>
            {u}
          </option>
        ))}
      </select>
    </>
  );
}

type MoreStep = Extract<
  WorkflowStep,
  {
    type:
      | 'wait_reply'
      | 'reply_chat'
      | 'assign_chat'
      | 'close_chat'
      | 'add_to_crm'
      | 'start_workflow'
      | 'webhook';
  }
>;

/** Steps in the conversation, waiting for people, other workflows and other systems. */
export function MoreStepFields({
  step,
  options,
  workflowId,
  tags,
  onChange,
}: {
  step: MoreStep;
  options: AutomationOptions | null;
  workflowId: string | null;
  tags: (value: string[], onChange: (v: string[]) => void) => React.ReactNode;
  onChange: (s: WorkflowStep) => void;
}) {
  const id = (x: string) => `${x}-${step.id}`;
  switch (step.type) {
    case 'wait_reply':
      return (
        <div className="grid gap-3">
          <Pick
            id={id('wr')}
            label="Wait until"
            value={step.for}
            items={labelled(WAIT_FOR, WAIT_FOR_LABELS)}
            onChange={(v) => onChange({ ...step, for: v as typeof step.for })}
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-label text-text">At most</span>
            <Duration
              amount={step.amount}
              unit={step.unit}
              onChange={(v) => onChange({ ...step, ...v })}
            />
          </div>
          <p className="text-meta text-text-subtle">
            Goes on at once when it happens, or when the time is over. Put an “If / else” after it
            to tell the two apart.
          </p>
        </div>
      );
    case 'reply_chat':
      return (
        <div className="grid gap-3">
          <Field
            label="Message"
            htmlFor={id('rc')}
            hint="{{first_name}} and the other variables of Broadcasts work here"
          >
            <Textarea
              id={id('rc')}
              rows={3}
              maxLength={2000}
              value={step.text}
              onChange={(e) => onChange({ ...step, text: e.target.value })}
            />
          </Field>
          {step.links.map((l, i) => {
            const set = (p: Partial<typeof l>) =>
              onChange({
                ...step,
                links: step.links.map((x, j) => (j === i ? { ...x, ...p } : x)),
              });
            return (
              <div key={i} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                <Input
                  aria-label="Name of the link"
                  placeholder="Book a time"
                  value={l.label}
                  maxLength={60}
                  onChange={(e) => set({ label: e.target.value })}
                />
                <Input
                  aria-label="Address of the link"
                  placeholder="https://"
                  value={l.url}
                  maxLength={500}
                  onChange={(e) => set({ url: e.target.value })}
                />
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Remove link"
                  onClick={() => onChange({ ...step, links: step.links.filter((_, j) => j !== i) })}
                >
                  <X />
                </Button>
              </div>
            );
          })}
          {step.links.length < 3 ? (
            <Button
              size="sm"
              variant="ghost"
              className="w-fit"
              onClick={() =>
                onChange({ ...step, links: [...step.links, { label: '', url: 'https://' }] })
              }
            >
              <Plus /> Link
            </Button>
          ) : null}
          <p className="text-meta text-text-subtle">
            Written in the conversation they started with you. People without one are skipped.
          </p>
        </div>
      );
    case 'assign_chat':
      return (
        <div className="grid gap-3 sm:grid-cols-3">
          <Pick
            id={id('ac')}
            label="Executive"
            value={step.userId}
            none="Whoever is free"
            items={options?.agents.map((p) => ({ id: p.userId, name: p.displayName }))}
            onChange={(userId) => onChange({ ...step, userId })}
          />
          <Pick
            id={id('at')}
            label="Team"
            value={step.teamId}
            none="As it is"
            items={options?.teams}
            onChange={(teamId) => onChange({ ...step, teamId })}
          />
          <Pick
            id={id('ap')}
            label="Priority"
            value={step.priority}
            none="As it is"
            items={[
              { id: 'low', name: 'Low' },
              { id: 'normal', name: 'Normal' },
              { id: 'high', name: 'High' },
              { id: 'urgent', name: 'Urgent' },
            ]}
            onChange={(v) => onChange({ ...step, priority: v as typeof step.priority })}
          />
        </div>
      );
    case 'close_chat':
      return (
        <p className="text-meta text-text-subtle">
          Their latest conversation is marked resolved. It opens again when they write.
        </p>
      );
    case 'add_to_crm':
      return (
        <div className="grid gap-2">
          {tags(step.addTags, (addTags) => onChange({ ...step, addTags }))}
          <p className="text-meta text-text-subtle">
            Only for people who wrote to you. Nobody is added twice, and nobody is opted in to
            messages by this.
          </p>
        </div>
      );
    case 'start_workflow':
      return (
        <Pick
          id={id('sw')}
          label="Workflow"
          value={step.workflowId}
          none="Pick a workflow…"
          items={options?.workflows
            .filter((w) => w.id !== workflowId)
            .map((w) => ({
              id: w.id,
              name: w.status === 'active' ? w.name : `${w.name} (not on)`,
            }))}
          hint="It has to be on when they get here. Its own entry rules apply"
          onChange={(v) => onChange({ ...step, workflowId: v ?? '' })}
        />
      );
    case 'webhook':
      return (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
            <Field label="Address" htmlFor={id('wh')} hint="Gets a POST request with JSON">
              <Input
                id={id('wh')}
                placeholder="https://crm.example.com/hook"
                value={step.url}
                maxLength={500}
                onChange={(e) => onChange({ ...step, url: e.target.value })}
              />
            </Field>
            <Field label="Try again" htmlFor={id('wt')}>
              <select
                id={id('wt')}
                className={selectCls}
                value={step.retries}
                onChange={(e) => onChange({ ...step, retries: Number(e.target.value) })}
              >
                {[0, 1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n ? `${n} time${n === 1 ? '' : 's'}` : 'Never'}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <p className="text-meta text-text-subtle">
            Tells the name, email, phone, lifecycle and tags of people in your CRM or inbox. Make
            sure you may share them. Only Business managers can turn this on.
          </p>
          {options?.webhookSecret ? <Secret value={options.webhookSecret} /> : null}
        </div>
      );
  }
}

function Secret({ value }: { value: string }) {
  const { toast } = useToast();
  const [shown, setShown] = React.useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-meta">
      <span className="text-text-muted">Key to check the signature</span>
      <code className="min-w-0 break-all text-text">
        {shown ? value : `${value.slice(0, 9)}${'•'.repeat(12)}`}
      </code>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Show the key"
        onClick={() => setShown((x) => !x)}
      >
        <Eye />
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Copy the key"
        onClick={() =>
          void navigator.clipboard
            .writeText(value)
            .then(() => toast({ title: 'Copied', tone: 'success' }))
        }
      >
        <Copy />
      </Button>
    </div>
  );
}
