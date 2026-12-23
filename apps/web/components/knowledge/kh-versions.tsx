'use client';
import * as React from 'react';
import { toApiUrl } from '@/lib/config';
import { EditorContent, useEditor } from '@tiptap/react';
import { History, RotateCcw } from 'lucide-react';
import type { KhItem, KhVersion, KhVersionReason, KhVersionSummary } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { useKhApi } from '@/lib/knowledge';
import { KhFilesContext, khExtensions } from './kh-extensions';

const REASON: Record<KhVersionReason, string> = {
  autosave: 'Autosave',
  manual: 'Saved',
  restore: 'Restored',
  conflict: 'From another device',
  before_restore: 'Before a restore',
  before_large_delete: 'Before a lot was deleted',
  before_other_editor: 'Before someone else’s changes',
};

/** Version history: every kept version, a preview, and Restore (the current text is kept too). */
export function VersionsDialog({
  open,
  onOpenChange,
  item,
  canRestore,
  beforeRestore,
  onRestored,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item: KhItem;
  canRestore: boolean;
  /** Gets unsaved text to the server first, so it is kept in history too. */
  beforeRestore: () => Promise<void>;
  onRestored: (it: KhItem) => void;
}) {
  const api = useKhApi();
  const { toast } = useToast();
  const [list, setList] = React.useState<KhVersionSummary[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [sel, setSel] = React.useState<KhVersion | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setSel(null);
    setList(null);
    api.versions(item.itemId).then(
      (v) => {
        setList(v);
        setError(null);
        if (v[0]) void api.version(item.itemId, v[0].versionId).then(setSel, () => undefined);
      },
      (e: Error) => setError(e.message),
    );
  }, [open, api, item.itemId]);
  const preview = useEditor(
    {
      extensions: khExtensions(''),
      content: sel?.content ?? undefined,
      editable: false,
      immediatelyRender: false,
      editorProps: { attributes: { class: 'kh-prose !min-h-0 !pb-6' } },
    },
    [sel?.versionId],
  );
  const urls = React.useMemo(
    () => Object.fromEntries(item.files.map((f) => [f.fileId, f.url ? toApiUrl(f.url) : null])),
    [item.files],
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Version history"
        description="Autosave keeps a version every 10 minutes while you write; Save (Ctrl+S) always keeps one."
        className="w-[min(960px,calc(100vw-2rem))]"
        bodyClassName="flex min-h-0 flex-col gap-3 md:flex-row"
      >
        <ol
          className="max-h-[28vh] shrink-0 space-y-1 overflow-y-auto md:max-h-[60vh] md:w-64"
          aria-label="Versions"
        >
          {error ? <li className="text-meta text-danger">{error}</li> : null}
          {list && !list.length ? (
            <li className="rounded-lg border border-dashed border-border p-4 text-meta text-text-muted">
              <History className="mb-1 size-4" />
              No versions yet. They appear as you write.
            </li>
          ) : null}
          {list?.map((v) => (
            <li key={v.versionId}>
              <button
                type="button"
                onClick={() => void api.version(item.itemId, v.versionId).then(setSel)}
                className={cn(
                  'w-full rounded-lg border px-3 py-2 text-start transition-colors',
                  sel?.versionId === v.versionId
                    ? 'border-accent bg-accent/10'
                    : 'border-border hover:bg-surface-raised',
                )}
              >
                <span className="block text-label font-semibold text-text">
                  {new Date(v.createdAt).toLocaleString(undefined, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
                <span className="block text-meta text-text-muted">
                  {REASON[v.reason] ?? 'Saved'} · {v.words.toLocaleString()} words
                  {v.byName ? ` · ${v.byName}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ol>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col rounded-xl border border-border bg-surface-raised/40">
          <div className="max-h-[50vh] min-h-[12rem] overflow-y-auto px-5 py-4">
            {sel ? (
              <KhFilesContext.Provider value={{ urls, refresh: () => undefined }}>
                <h3 className="mb-3 font-display text-h3 text-text">{sel.title}</h3>
                <EditorContent editor={preview} />
              </KhFilesContext.Provider>
            ) : (
              <p className="text-meta text-text-muted">Choose a version to see it.</p>
            )}
          </div>
          {sel && canRestore ? (
            <div className="flex justify-end border-t border-border p-3">
              <Button
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await beforeRestore();
                    const it = await api.restoreVersion(item.itemId, sel.versionId);
                    onRestored(it);
                    toast({
                      title: 'Version restored',
                      description: 'The text before it is kept in history too.',
                      tone: 'success',
                    });
                    onOpenChange(false);
                  } catch (e) {
                    toast({
                      title: 'Couldn’t restore',
                      description: (e as Error).message,
                      tone: 'danger',
                    });
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <RotateCcw /> Restore this version
              </Button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
