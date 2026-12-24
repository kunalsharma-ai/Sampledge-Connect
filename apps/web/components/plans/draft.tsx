'use client';
import * as React from 'react';
import { FilePen } from 'lucide-react';
import type { ConfigDraftAdd, ConfigDraftItem } from '@sampledge/contracts';
import { Button, cn, useToast } from '@sampledge/ui';
import { errorText, usePlatformChange } from '../platform/api';
import { useEntitlementsApi } from './api';

/** What waits in the console's draft (docs/configuration.md); live across admins. */
export function useDraft(enabled: boolean) {
  const api = useEntitlementsApi();
  const [items, setItems] = React.useState<ConfigDraftItem[]>([]);
  const load = React.useCallback(() => {
    if (!enabled) return setItems([]);
    // Only a hint next to the page's own settings, so a failure here stays quiet.
    api
      .config()
      .then((v) => setItems(v.draft?.items ?? []))
      .catch(() => undefined);
  }, [api, enabled]);
  React.useEffect(load, [load]);
  usePlatformChange(['system', 'entitlements'], load);
  return { items, load };
}

/** Next to a page's own Save: the same change, kept until the draft is published. */
export function SaveAsDraft({
  change,
  disabled,
  size = 'sm',
  onSaved,
}: {
  change: () => ConfigDraftAdd;
  disabled?: boolean;
  size?: 'sm' | 'md';
  onSaved: () => void;
}) {
  const api = useEntitlementsApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  return (
    <Button
      size={size}
      variant="secondary"
      loading={busy}
      disabled={disabled}
      onClick={async () => {
        setBusy(true);
        try {
          await api.addToDraft(change());
          toast({
            title: 'Added to the draft',
            description:
              'Nothing changed for anyone yet. Look at it and publish it under System management → Drafts & versions.',
            tone: 'success',
          });
          onSaved();
        } catch (e) {
          toast({ title: 'That didn’t save', description: errorText(e), tone: 'danger' });
        } finally {
          setBusy(false);
        }
      }}
    >
      <FilePen /> Save as draft
    </Button>
  );
}

/** "There are changes waiting", on the page they belong to. */
export function DraftNotice({
  items,
  onOpen,
  onEdit,
  className,
}: {
  items: ConfigDraftItem[];
  onOpen?: () => void;
  /** Show the drafted values in the editor, to go on from there. */
  onEdit?: () => void;
  className?: string;
}) {
  if (!items.length) return null;
  const one = items.length === 1 ? items[0]! : null;
  return (
    <div
      data-testid="draft-notice"
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-xl border border-accent/40 bg-accent-soft px-4 py-3',
        className,
      )}
    >
      <FilePen className="size-4 shrink-0 text-accent" aria-hidden />
      <p className="min-w-0 flex-1 basis-56 text-label font-normal text-text">
        {one
          ? `Changes to ${one.part === 'menus' ? 'the menu' : one.label} are waiting in the draft${one.byName ? `, from ${one.byName}` : ''}. Below is what people have now.`
          : `Changes to ${items.length} features are waiting in the draft. The list shows what people have now.`}
      </p>
      {onEdit ? (
        <Button size="sm" variant="secondary" onClick={onEdit}>
          Go on editing them
        </Button>
      ) : null}
      {onOpen ? (
        <Button size="sm" variant="ghost" onClick={onOpen}>
          Open the draft
        </Button>
      ) : null}
    </div>
  );
}
