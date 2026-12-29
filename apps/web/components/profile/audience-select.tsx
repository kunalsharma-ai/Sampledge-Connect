'use client';
import * as React from 'react';
import {
  EyeOff,
  Globe,
  ListChecks,
  Lock,
  Rss,
  UserCheck,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { PROFILE_AUDIENCE_LABELS, type ProfileAudience } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

const ICON: Record<ProfileAudience, LucideIcon> = {
  everyone: Globe,
  members: UsersRound,
  followers: Rss,
  connections: UserCheck,
  selected: ListChecks,
  nobody: Lock,
  hidden: EyeOff,
};

/** Who sees one part of a profile, as a small menu with the choice's own icon. */
export function AudienceSelect({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: ProfileAudience;
  options: readonly ProfileAudience[];
  disabled?: boolean;
  onChange: (a: ProfileAudience) => void;
}) {
  const Icon = ICON[value];
  // A choice the Console no longer offers stays listed for who already has it.
  const list = options.includes(value) ? options : [...options, value];
  return (
    <label
      className={cn(
        'relative inline-flex h-9 w-[12.5rem] shrink-0 items-center gap-2 rounded-full border border-border bg-surface ps-3 text-meta text-text transition-colors focus-within:border-accent hover:border-border-strong',
        disabled && 'opacity-60',
      )}
    >
      <Icon
        className={cn(
          'size-3.5 shrink-0',
          value === 'everyone' || value === 'members' ? 'text-text-subtle' : 'text-accent',
        )}
        aria-hidden
      />
      <select
        aria-label={`Who can see: ${label}`}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as ProfileAudience)}
        className="h-full min-w-0 flex-1 cursor-pointer truncate rounded-e-full bg-transparent pe-2 focus:outline-none"
      >
        {list.map((a) => (
          <option key={a} value={a} className="bg-surface text-text">
            {PROFILE_AUDIENCE_LABELS[a].label}
          </option>
        ))}
      </select>
    </label>
  );
}
