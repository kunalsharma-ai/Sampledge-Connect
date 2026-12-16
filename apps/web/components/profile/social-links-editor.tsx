'use client';

import * as React from 'react';
import { AnimatePresence, Reorder, useDragControls } from 'motion/react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ExternalLink,
  GripVertical,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  SOCIAL_ACCOUNT_AUDIENCES,
  SOCIAL_LABELS,
  SOCIAL_NETWORKS,
  SOCIAL_NETWORK_SIDE,
  socialLink,
  socialSide,
  type SocialAccount,
  type SocialNetwork,
} from '@sampledge/contracts';
import { Button, Input, cn } from '@sampledge/ui';
import { SocialIcon, socialTint } from './social-icon';

type Side = 'career' | 'social';

export const SIDE_LINKS: Record<Side, { title: string; info: string; empty: string }> = {
  career: {
    title: 'Professional Networks & External Profiles',
    info: 'Shown on CareerSpace only: LinkedIn, GitHub, Behance, your portfolio and more.',
    empty: 'No professional profiles yet. Add LinkedIn, GitHub or your portfolio.',
  },
  social: {
    title: 'Social Media & Social Handles',
    info: 'Shown on SocialSphere only: Instagram, Snapchat, WhatsApp, TikTok and more.',
    empty: 'No social handles yet. Add Instagram, Snapchat or WhatsApp.',
  },
};

const AUDIENCE_LABEL: Record<(typeof SOCIAL_ACCOUNT_AUDIENCES)[number], string> = {
  everyone: 'Everyone',
  connections: 'Friends & connections',
  only_me: 'Only me',
};

const nameOf = (s: SocialAccount) =>
  s.network === 'custom' && s.label ? s.label : SOCIAL_LABELS[s.network].label;

/**
 * One side's external accounts (docs/identity.md → External accounts). The list you edit is the
 * whole `socials` array: this editor shows and changes only the accounts on its side, so the
 * other side's order and handles are never touched. Nothing is copied between sides: X, a
 * website or a custom link ask which side they belong to, and the same platform can sit on both
 * sides as two separate accounts.
 */
export function SocialLinksEditor({
  value,
  onChange,
  side,
}: {
  value: SocialAccount[];
  onChange: (next: SocialAccount[]) => void;
  side: Side;
}) {
  const [adding, setAdding] = React.useState(false);
  const [q, setQ] = React.useState('');
  const mine = value.filter((s) => socialSide(s) === side);
  const taken = new Set(mine.filter((s) => s.network !== 'custom').map((s) => s.network));
  const choices = SOCIAL_NETWORKS.filter(
    (n) =>
      (SOCIAL_NETWORK_SIDE[n] === side || SOCIAL_NETWORK_SIDE[n] === 'either') &&
      !taken.has(n) &&
      SOCIAL_LABELS[n].label.toLowerCase().includes(q.trim().toLowerCase()),
  );

  /** Put this side's accounts back into the full list in their new order. */
  const setMine = (next: SocialAccount[]) => {
    const queue = [...next];
    const out: SocialAccount[] = [];
    for (const s of value) {
      if (socialSide(s) !== side) out.push(s);
      else if (queue.length) out.push(queue.shift()!);
    }
    onChange([...out, ...queue]);
  };
  const update = (item: SocialAccount, patch: Partial<SocialAccount>) =>
    onChange(value.map((x) => (x === item ? { ...x, ...patch } : x)));
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= mine.length) return;
    const next = [...mine];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setMine(next);
  };
  const add = (n: SocialNetwork) => {
    onChange([...value, { network: n, value: '', side, audience: 'everyone' }]);
    setAdding(false);
    setQ('');
    requestAnimationFrame(() =>
      document
        .querySelectorAll<HTMLInputElement>(`[data-social-input="${side}-${n}"]`)
        .forEach((el, i, all) => i === all.length - 1 && el.focus()),
    );
  };

  return (
    <section className="space-y-3" data-testid={`social-links-editor-${side}`}>
      <header>
        <h3 className="text-label font-semibold text-text">{SIDE_LINKS[side].title}</h3>
        <p className="text-meta text-text-muted">
          {SIDE_LINKS[side].info} Drag a row or use the arrows to reorder.
        </p>
      </header>
      {mine.length ? (
        <Reorder.Group axis="y" values={mine} onReorder={setMine} className="space-y-2">
          <AnimatePresence initial={false}>
            {mine.map((s, i) => (
              <Row
                key={`${s.network}-${value.indexOf(s)}`}
                item={s}
                side={side}
                first={i === 0}
                last={i === mine.length - 1}
                canSwap={
                  SOCIAL_NETWORK_SIDE[s.network] === 'either' &&
                  (s.network === 'custom' ||
                    !value.some(
                      (o) => o !== s && o.network === s.network && socialSide(o) !== side,
                    ))
                }
                onUp={() => move(i, -1)}
                onDown={() => move(i, 1)}
                onEdit={(patch) => update(s, patch)}
                onRemove={() => onChange(value.filter((x) => x !== s))}
              />
            ))}
          </AnimatePresence>
        </Reorder.Group>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-4 text-center text-label text-text-muted">
          {SIDE_LINKS[side].empty}
        </p>
      )}
      {adding ? (
        <div className="space-y-2 rounded-xl border border-border bg-surface-raised p-2">
          <label className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2">
            <Search className="size-4 text-text-subtle" aria-hidden />
            <Input
              autoFocus
              aria-label="Search platforms"
              placeholder="Search platforms"
              className="border-none bg-transparent"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              data-testid={`social-add-search-${side}`}
            />
          </label>
          <div
            className="grid grid-cols-3 gap-2 sm:grid-cols-5"
            role="group"
            aria-label="Choose a platform"
          >
            {choices.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => add(n)}
                className="flex flex-col items-center gap-1 rounded-lg p-2 text-center text-meta text-text hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                data-testid={`social-add-${side}-${n}`}
              >
                <span
                  className="flex size-9 items-center justify-center rounded-lg"
                  style={{ background: socialTint(n) }}
                >
                  <SocialIcon network={n} className="size-[18px]" />
                </span>
                {SOCIAL_LABELS[n].label}
              </button>
            ))}
            {!choices.length ? (
              <p className="col-span-full p-2 text-center text-meta text-text-muted">
                No platform matches. Use “Other link” for anything else.
              </p>
            ) : null}
          </div>
          <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setAdding(true)}
          data-testid={`social-add-open-${side}`}
        >
          <Plus className="size-4" aria-hidden />{' '}
          {side === 'career' ? 'Add a professional profile' : 'Add a social handle'}
        </Button>
      )}
    </section>
  );
}

function Row({
  item,
  side,
  first,
  last,
  canSwap,
  onUp,
  onDown,
  onEdit,
  onRemove,
}: {
  item: SocialAccount;
  side: Side;
  first: boolean;
  last: boolean;
  canSwap: boolean;
  onUp: () => void;
  onDown: () => void;
  onEdit: (patch: Partial<SocialAccount>) => void;
  onRemove: () => void;
}) {
  const drag = useDragControls();
  const n = item.network;
  const href = socialLink(n, item.value);
  const label = nameOf(item);
  const bad = !!item.value.trim() && !href;
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={drag}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="rounded-xl border border-border bg-surface-raised p-2"
      data-testid={`social-row-${side}-${n}`}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onPointerDown={(e) => drag.start(e)}
          className="cursor-grab touch-none text-text-subtle active:cursor-grabbing"
          aria-label={`Drag to reorder ${label}`}
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-lg"
          style={{ background: socialTint(n) }}
        >
          <SocialIcon network={n} className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          {n === 'custom' ? (
            <Input
              aria-label="Platform name"
              className="h-7 border-none bg-transparent px-2 text-meta font-semibold"
              value={item.label ?? ''}
              maxLength={40}
              placeholder="Platform name, e.g. Mastodon"
              onChange={(e) => onEdit({ label: e.target.value || null })}
            />
          ) : (
            <p className="px-2 text-meta font-semibold text-text-muted">{label}</p>
          )}
          <Input
            data-social-input={`${side}-${n}`}
            aria-label={`${label} handle or link`}
            aria-invalid={bad || undefined}
            className="h-8 border-none bg-transparent"
            value={item.value}
            maxLength={200}
            placeholder={SOCIAL_LABELS[n].placeholder}
            onChange={(e) => onEdit({ value: e.target.value })}
          />
        </div>
        <a
          href={href ?? undefined}
          target="_blank"
          rel="noopener noreferrer nofollow"
          aria-disabled={!href}
          aria-label={`Open ${label} link to check it`}
          title={href ? `Check: ${href}` : 'Type a username or link first'}
          className={cn(
            'rounded-md p-1.5 text-text-muted hover:bg-surface-sunken hover:text-text',
            !href && 'pointer-events-none opacity-30',
          )}
        >
          <ExternalLink className="size-4" aria-hidden />
        </a>
        <div className="flex flex-col">
          <button
            type="button"
            onClick={onUp}
            disabled={first}
            aria-label={`Move ${label} up`}
            className="rounded p-0.5 text-text-muted hover:text-text disabled:opacity-30"
          >
            <ArrowUp className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={onDown}
            disabled={last}
            aria-label={`Move ${label} down`}
            className="rounded p-0.5 text-text-muted hover:text-text disabled:opacity-30"
          >
            <ArrowDown className="size-3.5" aria-hidden />
          </button>
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${label}`}
          className="rounded-md p-1.5 text-text-muted hover:bg-danger/10 hover:text-danger"
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
      {bad ? (
        <p className="px-11 text-meta text-danger" role="alert">
          {n === 'website' || n === 'portfolio' || n === 'company' || n === 'custom'
            ? 'Use a full https:// link.'
            : 'This doesn’t look like a username or https:// link.'}
        </p>
      ) : null}
      <div className="mt-1 flex flex-wrap items-center gap-2 pl-11">
        <Input
          aria-label={`${label} note`}
          className="h-8 min-w-0 flex-1 text-meta"
          value={item.description ?? ''}
          maxLength={120}
          placeholder="Optional note, e.g. “Travel photos”"
          onChange={(e) => onEdit({ description: e.target.value || null })}
        />
        <select
          aria-label={`Who sees ${label}`}
          value={item.audience ?? 'everyone'}
          onChange={(e) =>
            onEdit({ audience: e.target.value as NonNullable<SocialAccount['audience']> })
          }
          className="h-8 rounded-lg border border-border bg-surface px-2 text-meta text-text"
          data-testid={`social-audience-${side}-${n}`}
        >
          {SOCIAL_ACCOUNT_AUDIENCES.map((a) => (
            <option key={a} value={a}>
              {AUDIENCE_LABEL[a]}
            </option>
          ))}
        </select>
        {canSwap ? (
          <button
            type="button"
            onClick={() => onEdit({ side: side === 'career' ? 'social' : 'career' })}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-meta text-text-muted hover:bg-surface-sunken hover:text-text"
            title="Show this account on the other side instead"
          >
            <ArrowLeftRight className="size-3.5" aria-hidden />
            Move to {side === 'career' ? 'SocialSphere' : 'CareerSpace'}
          </button>
        ) : null}
      </div>
    </Reorder.Item>
  );
}
