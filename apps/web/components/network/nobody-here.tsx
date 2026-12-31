'use client';
import * as React from 'react';
import { DefaultFace, FaceMark, cn } from '@sampledge/ui';

/** Three members nobody is: a place that waits for people (docs/discovery.md → Looks). */
const WAITING = ['sampconnect-a', 'sampconnect-c', 'sampconnect-f'];

/** What stands where nobody is yet, or nobody was found. */
export function NobodyHere({
  title,
  description,
  action,
  small,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  small?: boolean;
}) {
  return (
    <div
      role="status"
      data-state="empty"
      className={cn(
        'flex flex-col items-center gap-3 rounded-[2rem] bg-accent-soft px-6 text-center',
        small ? 'py-9' : 'py-14',
      )}
    >
      <span aria-hidden className="mb-1 flex items-end -space-x-4 rtl:space-x-reverse">
        {WAITING.map((seed, i) => (
          <span
            key={seed}
            className={cn(
              'relative block rounded-full ring-4 ring-surface',
              i === 1 ? 'z-[1] size-20' : 'size-14 opacity-80',
            )}
          >
            <DefaultFace name="" seed={seed} letters={false} />
            {i === 1 ? <FaceMark /> : null}
          </span>
        ))}
      </span>
      {small ? (
        <p className="max-w-md text-body font-medium text-text">{title}</p>
      ) : (
        <h3 className="font-display text-h2 font-extrabold text-text">{title}</h3>
      )}
      {description ? <p className="max-w-md text-body text-text-muted">{description}</p> : null}
      {action}
    </div>
  );
}
