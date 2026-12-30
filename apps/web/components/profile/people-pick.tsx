'use client';
import * as React from 'react';
import { X } from 'lucide-react';
import { Avatar, Input, PersonLink } from '@sampledge/ui';
import { avatarUrl } from '@/components/workspace/helpers';

/** Pick people by typing a name; who is picked shows as chips. */
export function PeoplePick({
  label,
  placeholder = 'Type a name',
  people,
  value,
  disabled,
  onChange,
}: {
  label: string;
  placeholder?: string;
  people: { userId: string; displayName: string; avatarUrl?: string | null }[];
  value: string[];
  disabled: boolean;
  onChange: (ids: string[]) => void;
}) {
  const [q, setQ] = React.useState('');
  const byId = new Map(people.map((u) => [u.userId, u]));
  const matches = q.trim()
    ? people
        .filter(
          (u) =>
            !value.includes(u.userId) &&
            u.displayName.toLowerCase().includes(q.trim().toLowerCase()),
        )
        .slice(0, 6)
    : [];
  return (
    <div className="mt-3">
      <p className="text-meta text-text-muted">{label}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {value.map((id) => (
          <span
            key={id}
            className="flex items-center gap-1 rounded-full bg-surface px-2 py-1 text-meta text-text"
          >
            {byId.get(id)?.displayName ?? 'Someone'}
            <button
              aria-label={`Remove ${byId.get(id)?.displayName ?? 'person'}`}
              disabled={disabled}
              onClick={() => onChange(value.filter((v) => v !== id))}
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>
      <Input
        className="mt-2"
        placeholder={placeholder}
        aria-label={label}
        value={q}
        disabled={disabled}
        onChange={(e) => setQ(e.target.value)}
      />
      {matches.length ? (
        <ul className="mt-1 rounded-xl border border-border bg-surface">
          {matches.map((u) => (
            <li key={u.userId}>
              <button
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-label hover:bg-surface-raised"
                onClick={() => {
                  onChange([...value, u.userId]);
                  setQ('');
                }}
              >
                <Avatar
                  name={u.displayName}
                  who={u.userId}
                  src={avatarUrl(u.avatarUrl)}
                  size="xs"
                />
                <PersonLink userId={u.userId} name={u.displayName} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
