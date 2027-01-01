'use client';
import * as React from 'react';
import { businessModule, type BusinessModuleKey } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useBusinessApi, type MissingSections } from '@/lib/business';

/**
 * Business → More sections (docs/business.md → "A section is missing"): which sections this
 * menu leaves out, and who can add each.
 */
export function MoreSectionsDialog({
  missing,
  canManage,
  userId,
  onAccess,
  onClose,
}: {
  missing: MissingSections;
  canManage: boolean;
  userId: string;
  onAccess?: () => void;
  onClose: () => void;
}) {
  const api = useBusinessApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const addAll = async () => {
    setBusy(true);
    try {
      // The administrator role also gets sections turned on later.
      await api.setPerson(userId, { seat: true, roleId: 'admin' });
      toast({ title: 'The sections are in your Business menu', tone: 'success' });
      onClose();
    } catch (e) {
      toast({
        title: 'Couldn’t add the sections',
        description: e instanceof ApiFailure ? e.message : 'Something went wrong. Try again.',
        tone: 'danger',
      });
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="More Business sections"
        description="These sections are not in your menu. Here is who can add them."
      >
        <div className="grid gap-5" data-testid="more-sections-dialog">
          {missing.notGiven.length ? (
            <Part
              title="Not given to you"
              keys={missing.notGiven}
              how={
                canManage
                  ? 'Your workspace has them. You may give Business access, so you can add them yourself.'
                  : 'Your workspace has them. Ask your workspace owner to give them to you in Settings → Business access.'
              }
            >
              {canManage ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" disabled={busy} onClick={() => void addAll()}>
                    {busy ? 'Adding…' : 'Add all to my menu'}
                  </Button>
                  {onAccess ? (
                    <Button size="sm" variant="secondary" onClick={onAccess}>
                      Open Business access
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </Part>
          ) : null}
          {missing.notOn.length ? (
            <Part
              title="Not on for this workspace"
              keys={missing.notOn}
              how="Only a SampConnect Console Admin can turn these on: Console → Organizations → this workspace → Features & limits → Business. Choose the sections, then press Save Business."
            />
          ) : null}
          {missing.hidden.length ? (
            <Part
              title="Hidden from the menu"
              keys={missing.hidden}
              how="They are on, but the menu leaves them out: a Console Admin hid them in Console → Sections & menus, or a feature rule for you turns them off."
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Part({
  title,
  keys,
  how,
  children,
}: {
  title: string;
  keys: BusinessModuleKey[];
  how: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="grid gap-2">
      <h3 className="text-label text-text">{title}</h3>
      <ul className="flex flex-wrap gap-1.5">
        {keys.map((k) => (
          <li
            key={k}
            title={businessModule(k).description}
            className="rounded-full border border-border bg-surface-sunken px-2.5 py-1 text-meta text-text"
          >
            {businessModule(k).label}
          </li>
        ))}
      </ul>
      <p className="text-meta text-text-muted">{how}</p>
      {children}
    </section>
  );
}
