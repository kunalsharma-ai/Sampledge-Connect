'use client';
import type { PublicShownAvatar } from '@sampledge/contracts';
import { ShownPicture } from './shown-avatar';

/** The public page of an avatar. No sound: whoever opens a link did not ask for one. */
export function SharedAvatar({ a }: { a: PublicShownAvatar }) {
  return (
    <figure
      className="w-full max-w-sm overflow-hidden rounded-3xl border border-border bg-surface shadow-lg"
      data-testid="shared-avatar"
    >
      <ShownPicture parts={a} />
      <figcaption className="px-5 py-4 text-center">
        <h1 className="break-words font-display text-h2 font-extrabold">{a.name}</h1>
        {a.by ? <p className="text-label font-normal text-text-muted">by {a.by}</p> : null}
      </figcaption>
    </figure>
  );
}
