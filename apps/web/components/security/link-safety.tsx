'use client';
import * as React from 'react';
import { REMOVED_LINK_TEXT, splitRemoved, type RemovedLink } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { cn } from '@sampledge/ui';
import { ShieldAlert, ShieldBan } from 'lucide-react';

/** Stands where a dangerous link was taken out (docs/security.md → Links). Pressing it says why. */
export function RemovedLinkSign({ kind, own }: { kind: RemovedLink; own?: boolean }) {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const { label, why } = REMOVED_LINK_TEXT[kind];
  return (
    <button
      type="button"
      aria-expanded={open}
      data-testid="removed-link"
      onClick={(e) => {
        e.stopPropagation();
        setOpen(!open);
      }}
      className={cn(
        'my-0.5 inline-flex max-w-full items-start gap-1.5 rounded-lg border px-2 py-1 text-left align-middle text-[13px] font-semibold leading-snug',
        own
          ? 'border-white/45 bg-black/20 text-inherit'
          : 'border-danger/45 bg-danger/10 text-text',
      )}
    >
      <ShieldBan className={cn('mt-0.5 size-4 shrink-0', !own && 'text-danger')} aria-hidden />
      <span className="min-w-0">
        {t(label)}
        {open ? (
          <span className="mt-0.5 block font-normal">
            {t(why)} {t('Nobody can open it. The rest of the message was not changed.')}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** Plain text, with a sign where a link was removed. */
export function TextWithSigns({ text }: { text: string }) {
  const parts = React.useMemo(() => splitRemoved(text), [text]);
  if (parts.length === 1 && !parts[0]!.removed) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) =>
        p.removed ? (
          <RemovedLinkSign key={i} kind={p.removed} />
        ) : (
          <React.Fragment key={i}>{p.text}</React.Fragment>
        ),
      )}
    </>
  );
}

/** Under a message in which somebody asks for a one-time code or a PIN. */
export function SecretReminder() {
  const t = useT();
  return (
    <p
      className="mt-1.5 flex items-start gap-1.5 rounded-lg border border-warning/50 bg-warning/15 px-2 py-1.5 text-[13px] leading-snug text-text"
      data-testid="secret-reminder"
    >
      <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {t(
        'Never give your OTP or PIN to anyone. SampConnect and your bank never ask for it in a chat.',
      )}
    </p>
  );
}
