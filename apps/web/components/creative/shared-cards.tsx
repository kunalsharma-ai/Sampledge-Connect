'use client';
import * as React from 'react';
import { Copy, ExternalLink, Unlink, Send } from 'lucide-react';
import {
  cardLinkPath,
  type CardLink,
  type CreativeMessage,
  type SentCard,
} from '@sampledge/contracts';
import { Button, useToast } from '@sampledge/ui';
import { useCreativeList } from '@/lib/creative';
import { CardArt } from './card';
import { HtmlFrame } from './html-card';
import { useCardActions } from './card-actions';
import { EmailState } from './send-card';

export function CardStill({ c }: { c: CreativeMessage }) {
  return c.kind === 'card' ? (
    <CardArt card={c.card} mode="still" />
  ) : c.kind === 'html' ? (
    <HtmlFrame card={{ ...c.card, shape: 'card' }} still className="border border-border" />
  ) : null;
}
const note = 'py-10 text-center text-label text-text-muted';
const day = (iso: string) =>
  new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

/** Cards you sent in chats: change a copy, or send the same one again. */
export function SentCards() {
  const { data, failed } = useCreativeList<{ cards: SentCard[] }>('sent', true);
  const actions = useCardActions();
  if (!data)
    return <p className={note}>{failed ? 'Your sent cards need a connection.' : 'Loading…'}</p>;
  if (!data.cards.length)
    return <p className={note}>Cards you send show up here, ready to use again.</p>;
  return (
    <ul
      data-testid="sent-cards"
      className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-4 max-sm:grid-cols-2"
    >
      {data.cards.map((s) => {
        const c = s.creative;
        if (c.kind !== 'card' && c.kind !== 'html') return null;
        return (
          <li key={s.messageId} className="flex flex-col gap-1.5">
            <button
              type="button"
              aria-label={`Use ${c.card.title} again`}
              onClick={() => actions?.edit(c)}
              className="block w-full rounded-xl focus-visible:outline-2 focus-visible:outline-accent"
            >
              <CardStill c={c} />
            </button>
            <p className="truncate text-label font-semibold text-text">{c.card.title}</p>
            <div className="flex items-center justify-between gap-2">
              <span className="text-meta text-text-muted">{day(s.sentAt)}</span>
              <Button size="sm" variant="secondary" onClick={() => actions?.share(c)}>
                <Send /> Send
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Links and emails you made, how they did, and the switch to turn each one off. */
export function SharedCards() {
  const { data, failed, call, reload } = useCreativeList<{ links: CardLink[] }>('links', true);
  const { toast } = useToast();
  if (!data)
    return <p className={note}>{failed ? 'Shared cards need a connection.' : 'Loading…'}</p>;
  if (!data.links.length)
    return <p className={note}>Links and emails you send from “More ways” are listed here.</p>;
  const url = (l: CardLink) => new URL(cardLinkPath(l.code), window.location.origin).href;
  return (
    <ul className="flex flex-col gap-2" data-testid="shared-cards">
      {data.links.map((l) => (
        <li
          key={l.code}
          className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-2.5"
        >
          <div className="w-12 shrink-0" aria-hidden>
            <CardStill c={l.creative} />
          </div>
          <div className="min-w-40 flex-1">
            <p className="truncate text-label font-semibold text-text">
              {l.title}
              {l.email ? ` · ${l.email.name || l.email.to}` : ''}
            </p>
            <p className="flex flex-wrap gap-x-2 text-meta text-text-muted">
              {l.email ? <EmailState link={l} /> : <span>Link from {day(l.createdAt)}</span>}
              <span>{l.views ? `Opened ${l.views}×` : 'Not opened yet'}</span>
              {!l.open ? <span className="text-danger">Turned off</span> : null}
              {l.open && l.expiresAt ? <span>Until {day(l.expiresAt)}</span> : null}
            </p>
          </div>
          {l.open ? (
            <div className="flex gap-1">
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Copy the link of ${l.title}`}
                title="Copy link"
                onClick={() =>
                  void navigator.clipboard.writeText(url(l)).then(
                    () => toast({ title: 'Link copied', tone: 'success' }),
                    () => toast({ title: 'Couldn’t copy the link', tone: 'danger' }),
                  )
                }
              >
                <Copy />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Open ${l.title}`}
                title="Open it"
                onClick={() => window.open(url(l), '_blank', 'noopener')}
              >
                <ExternalLink />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Turn off ${l.title}`}
                title={l.email?.status === 'scheduled' ? 'Cancel the email' : 'Turn off the link'}
                onClick={() =>
                  void call('DELETE', `links/${l.code}`).then(reload, (e: Error) =>
                    toast({ title: 'Not turned off', description: e.message, tone: 'danger' }),
                  )
                }
              >
                <Unlink />
              </Button>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
