'use client';
import * as React from 'react';
import {
  LOOP_PERMISSION_LABELS,
  type LoopOp,
  type LoopPermissionMode,
  type LoopView,
} from '@sampledge/contracts';
import { Avatar, Switch, cn } from '@sampledge/ui';
import type { LoopPerson } from './loop-editor';

const MODES: LoopPermissionMode[] = ['everyone', 'selected', 'creator', 'view'];

function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Who can edit, plus the voting / form rules. Only the creator changes these. */
export function LoopSettings({
  view,
  me,
  people,
  onOps,
  avatarSrc,
}: {
  view: LoopView;
  me: string;
  people: LoopPerson[];
  onOps: (ops: LoopOp[]) => void;
  avatarSrc?: (userId: string) => string | undefined;
}) {
  const mode = view.permissions.mode;
  const editors = view.permissions.editors;
  const others = people.filter((p) => p.userId !== me);
  const v = view.voting;
  const f = view.form;
  const rules = v ?? f;
  const row = 'flex items-center justify-between gap-3 py-1.5 text-label text-text';
  return (
    <div
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface/60 p-3"
      data-testid="loop-settings"
    >
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-meta font-semibold uppercase tracking-wide text-text-subtle">
          Who can edit
        </legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {MODES.map((m) => (
            <label
              key={m}
              className={cn(
                'flex cursor-pointer items-start gap-2 rounded-md border px-2.5 py-2',
                mode === m
                  ? 'border-accent bg-accent-soft'
                  : 'border-border hover:border-border-strong',
              )}
            >
              <input
                type="radio"
                name={`perm-${view.componentId}`}
                checked={mode === m}
                onChange={() => onOps([{ op: 'perm', mode: m, editors }])}
                className="mt-1 accent-[var(--sc-accent)]"
              />
              <span>
                <span className="block text-label text-text">
                  {LOOP_PERMISSION_LABELS[m].label}
                </span>
                <span className="block text-meta text-text-subtle">
                  {LOOP_PERMISSION_LABELS[m].hint}
                </span>
              </span>
            </label>
          ))}
        </div>
        {mode === 'selected' ? (
          <div className="mt-1 flex max-h-40 flex-col overflow-y-auto rounded-md border border-border">
            {others.length === 0 ? (
              <span className="p-2 text-meta text-text-subtle">
                Nobody else is in this chat yet.
              </span>
            ) : (
              others.map((p) => {
                const on = editors.includes(p.userId);
                return (
                  <label
                    key={p.userId}
                    className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 hover:bg-surface"
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() =>
                        onOps([
                          {
                            op: 'perm',
                            mode: 'selected',
                            editors: on
                              ? editors.filter((x) => x !== p.userId)
                              : [...editors, p.userId],
                          },
                        ])
                      }
                      className="accent-[var(--sc-accent)]"
                    />
                    <Avatar name={p.displayName} src={avatarSrc?.(p.userId)} size="xs" />
                    <span className="truncate text-label">{p.displayName}</span>
                  </label>
                );
              })
            )}
          </div>
        ) : null}
      </fieldset>
      {rules ? (
        <fieldset className="flex flex-col">
          <legend className="mb-1 text-meta font-semibold uppercase tracking-wide text-text-subtle">
            {v ? 'Voting rules' : 'Form settings'}
          </legend>
          {v ? (
            <>
              <div className={row}>
                Let people pick more than one
                <Switch
                  checked={v.multiple}
                  onChange={(x) => onOps([{ op: 'vote_rules', rules: { multiple: x } }])}
                  label="Pick more than one"
                />
              </div>
              <div className={row}>
                Anonymous (counts only)
                <Switch
                  checked={v.anonymous}
                  disabled={v.totalVoters > 0}
                  onChange={(x) => onOps([{ op: 'vote_rules', rules: { anonymous: x } }])}
                  label="Anonymous voting"
                />
              </div>
              <div className={row}>
                People can change their vote
                <Switch
                  checked={v.allowChange}
                  onChange={(x) => onOps([{ op: 'vote_rules', rules: { allowChange: x } }])}
                  label="Allow changing votes"
                />
              </div>
              <div className={row}>
                Show results
                <select
                  value={v.showResults}
                  onChange={(e) =>
                    onOps([
                      { op: 'vote_rules', rules: { showResults: e.target.value as 'always' } },
                    ])
                  }
                  className="min-h-8 rounded-md border border-border bg-surface px-2 text-label"
                >
                  <option value="always">Always</option>
                  <option value="after_vote">After voting</option>
                  <option value="after_close">When voting closes</option>
                </select>
              </div>
              <div className={row}>
                Who can add options
                <select
                  value={v.addOptions}
                  onChange={(e) =>
                    onOps([
                      { op: 'vote_rules', rules: { addOptions: e.target.value as 'editors' } },
                    ])
                  }
                  className="min-h-8 rounded-md border border-border bg-surface px-2 text-label"
                >
                  <option value="creator">Only me</option>
                  <option value="editors">People who can edit</option>
                  <option value="everyone">Everyone</option>
                </select>
              </div>
            </>
          ) : f ? (
            <>
              <div className={row}>
                Everyone sees the answers
                <Switch
                  checked={f.results === 'everyone'}
                  onChange={(x) =>
                    onOps([{ op: 'form_rules', rules: { results: x ? 'everyone' : 'creator' } }])
                  }
                  label="Everyone sees the answers"
                />
              </div>
              <div className={row}>
                People can change their answers
                <Switch
                  checked={f.allowChange}
                  onChange={(x) => onOps([{ op: 'form_rules', rules: { allowChange: x } }])}
                  label="Allow changing answers"
                />
              </div>
            </>
          ) : null}
          <div className={row}>
            Deadline
            <span className="flex items-center gap-1">
              <input
                type="datetime-local"
                value={toLocalInput(rules.deadline)}
                min={toLocalInput(new Date(Date.now() + 60_000).toISOString())}
                onChange={(e) => {
                  const d = e.target.value ? new Date(e.target.value) : null;
                  if (d && d.getTime() <= Date.now()) return;
                  const r = { deadline: d ? d.toISOString() : null };
                  onOps([v ? { op: 'vote_rules', rules: r } : { op: 'form_rules', rules: r }]);
                }}
                aria-label="Deadline"
                className="min-h-8 rounded-md border border-border bg-surface px-2 text-label [color-scheme:light] dark:[color-scheme:dark]"
              />
            </span>
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}
