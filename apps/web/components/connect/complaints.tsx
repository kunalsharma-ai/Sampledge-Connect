'use client';
import * as React from 'react';
import { CheckCircle2, Clock3, Mail, Scale, Send } from 'lucide-react';
import {
  GRIEVANCE_ACK_HOURS,
  GRIEVANCE_KINDS,
  GRIEVANCE_OFFICER,
  GRIEVANCE_RESOLVE_DAYS,
  type Grievance,
  type GrievanceKind,
} from '@sampledge/contracts';
import { Badge, Button, StateView, useToast } from '@sampledge/ui';
import { useConnectApi, useConnectData } from '@/lib/connect';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
const STATE = {
  new: { label: 'Sent', tone: 'neutral' },
  acknowledged: { label: 'Being looked at', tone: 'accent' },
  resolved: { label: 'Solved', tone: 'success' },
} as const;
const newId = () => crypto.randomUUID();

/** The Grievance Officer, the form, and every complaint of this person with the answers. */
export function Complaints() {
  const api = useConnectApi();
  const { toast } = useToast();
  const { data, error, reload } = useConnectData<{ items: Grievance[] }>('grievances');
  const [kind, setKind] = React.useState<GrievanceKind | ''>('');
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [sent, setSent] = React.useState<string | null>(null);
  // Pressing twice, or again after a lost answer, makes one ticket.
  const id = React.useRef(newId());
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kind) return;
    setBusy(true);
    try {
      const g = await api<Grievance>('POST', 'grievances', { clientId: id.current, kind, text });
      id.current = newId();
      setSent(g.ticket);
      setText('');
      setKind('');
      await reload();
    } catch (err) {
      toast({ title: 'Not sent', description: (err as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-5" data-testid="connect-complaints">
      <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-accent-soft p-4 sm:p-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent text-accent-fg">
          <Scale className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-meta text-text-muted">Grievance Officer</p>
          <p className="text-body font-semibold text-text">{GRIEVANCE_OFFICER.name}</p>
          <a
            href={`mailto:${GRIEVANCE_OFFICER.email}`}
            className="inline-flex items-center gap-1.5 break-all text-label font-normal text-accent hover:underline"
          >
            <Mail className="size-4 shrink-0" aria-hidden /> {GRIEVANCE_OFFICER.email}
          </a>
        </div>
        <p className="basis-full text-meta text-text-muted sm:basis-52">
          First answer within {GRIEVANCE_ACK_HOURS} hours, solution within {GRIEVANCE_RESOLVE_DAYS}{' '}
          days.
        </p>
      </section>

      <form
        onSubmit={(e) => void send(e)}
        className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5"
      >
        <h3 className="text-label font-semibold text-text">Send a complaint</h3>
        {sent ? (
          <p
            role="status"
            className="flex items-start gap-2.5 rounded-xl bg-accent-soft p-3 text-label font-normal text-text"
          >
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            <span>
              We have it. Your ticket number is <strong>{sent}</strong>. You find the answer here.
            </span>
          </p>
        ) : null}
        <label className="flex flex-col gap-1.5 text-meta text-text-muted">
          What is it about?
          <select
            required
            value={kind}
            onChange={(e) => setKind(e.target.value as GrievanceKind)}
            className="h-11 rounded-xl border border-border bg-surface px-3 text-body text-text"
          >
            <option value="" disabled>
              Please choose
            </option>
            {GRIEVANCE_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-meta text-text-muted">
          What happened?
          <textarea
            required
            minLength={10}
            maxLength={3000}
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Who or what it is about, and when. Please leave out health details and passwords."
            className="resize-y rounded-xl border border-border bg-surface px-3 py-2.5 text-body text-text placeholder:text-text-subtle"
          />
        </label>
        <Button type="submit" disabled={busy || !kind || text.trim().length < 10} className="h-11">
          <Send /> {busy ? 'Sending…' : 'Send complaint'}
        </Button>
      </form>

      <section aria-label="Your complaints" className="flex flex-col gap-3">
        <h3 className="px-1 text-label font-semibold text-text">Your complaints</h3>
        {error ? (
          <StateView
            state="error"
            title="This could not load"
            description={error}
            action={<Button onClick={() => void reload()}>Try again</Button>}
          />
        ) : !data ? (
          <StateView state="loading" title="One moment" />
        ) : data.items.length ? (
          data.items.map((g) => (
            <article
              key={g.ticket}
              data-testid="complaint"
              className="rounded-2xl border border-border bg-surface p-4"
            >
              <header className="flex flex-wrap items-center gap-2">
                <h4 className="text-label font-semibold text-text">{g.ticket}</h4>
                <Badge tone={STATE[g.state].tone}>{STATE[g.state].label}</Badge>
                <span className="ms-auto text-meta text-text-subtle">{when(g.createdAt)}</span>
              </header>
              <p className="mt-1 text-meta text-text-muted">
                {GRIEVANCE_KINDS.find((k) => k.id === g.kind)?.label}
              </p>
              <p className="mt-2 whitespace-pre-wrap break-words text-label font-normal text-text">
                {g.text}
              </p>
              {g.replies.map((r) => (
                <div
                  key={r.at}
                  className="mt-3 rounded-2xl rounded-ss-md bg-surface-raised px-3.5 py-2.5"
                >
                  <p className="text-meta text-text-subtle">Team · {when(r.at)}</p>
                  <p className="whitespace-pre-wrap break-words text-label font-normal text-text">
                    {r.text}
                  </p>
                </div>
              ))}
              {g.state === 'resolved' ? null : (
                <p className="mt-3 flex items-center gap-1.5 text-meta text-text-muted">
                  <Clock3 className="size-3.5" aria-hidden />
                  {g.state === 'new'
                    ? `First answer by ${when(g.ackDueAt)}`
                    : `Solution by ${when(g.dueAt)}`}
                </p>
              )}
            </article>
          ))
        ) : (
          <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-label font-normal text-text-muted">
            You have not sent a complaint.
          </p>
        )}
      </section>
    </div>
  );
}
