'use client';

import * as React from 'react';
import { AnimatePresence, Reorder, useDragControls } from 'motion/react';
import { ArrowDown, ArrowUp, ExternalLink, GripVertical, Plus, Trash2 } from 'lucide-react';
import {
  SOCIAL_LABELS,
  SOCIAL_NETWORKS,
  socialLink,
  type SocialAccount,
  type SocialNetwork,
} from '@sampledge/contracts';
import { Button, Input, cn } from '@sampledge/ui';
import { SocialIcon, socialTint } from './social-icon';

/**
 * Your social accounts in the order people see them: add one from the networks you have not
 * used yet, edit it, drag (or use the arrows) to reorder, check the link opens, remove it.
 */
export function SocialLinksEditor({
  value,
  onChange,
}: {
  value: SocialAccount[];
  onChange: (next: SocialAccount[]) => void;
}) {
  const [adding, setAdding] = React.useState(false);
  const free = SOCIAL_NETWORKS.filter((n) => !value.some((s) => s.network === n));
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  const add = (n: SocialNetwork) => {
    onChange([...value, { network: n, value: '' }]);
    setAdding(false);
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>(`[data-social-input="${n}"]`)?.focus(),
    );
  };

  return (
    <div className="space-y-3" data-testid="social-links-editor">
      <p className="text-meta text-text-muted">
        These show on your profile in this order. Drag a row or use the arrows to reorder.
      </p>
      {value.length ? (
        <Reorder.Group axis="y" values={value} onReorder={onChange} className="space-y-2">
          <AnimatePresence initial={false}>
            {value.map((s, i) => (
              <Row
                key={s.network}
                item={s}
                first={i === 0}
                last={i === value.length - 1}
                onUp={() => move(i, -1)}
                onDown={() => move(i, 1)}
                onEdit={(v) => onChange(value.map((x, k) => (k === i ? { ...x, value: v } : x)))}
                onRemove={() => onChange(value.filter((_, k) => k !== i))}
              />
            ))}
          </AnimatePresence>
        </Reorder.Group>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-4 text-center text-label text-text-muted">
          No social accounts yet. Add Instagram, LinkedIn, X and more so people can find you.
        </p>
      )}
      {free.length ? (
        adding ? (
          <div
            className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-surface-raised p-2 sm:grid-cols-5"
            role="group"
            aria-label="Choose a network"
          >
            {free.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => add(n)}
                className="flex flex-col items-center gap-1 rounded-lg p-2 text-meta text-text hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
          </div>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden /> Add a social account
          </Button>
        )
      ) : null}
    </div>
  );
}

function Row({
  item,
  first,
  last,
  onUp,
  onDown,
  onEdit,
  onRemove,
}: {
  item: SocialAccount;
  first: boolean;
  last: boolean;
  onUp: () => void;
  onDown: () => void;
  onEdit: (v: string) => void;
  onRemove: () => void;
}) {
  const drag = useDragControls();
  const n = item.network;
  const href = socialLink(n, item.value);
  const label = SOCIAL_LABELS[n].label;
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={drag}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="flex items-center gap-2 rounded-xl border border-border bg-surface-raised p-2"
      data-testid={`social-row-${n}`}
    >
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
      <Input
        data-social-input={n}
        aria-label={label}
        className="border-none bg-transparent"
        value={item.value}
        maxLength={200}
        placeholder={`${label}: ${SOCIAL_LABELS[n].placeholder}`}
        onChange={(e) => onEdit(e.target.value)}
      />
      <a
        href={href ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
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
    </Reorder.Item>
  );
}
