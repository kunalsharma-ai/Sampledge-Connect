'use client';
import * as React from 'react';
import { Upload } from 'lucide-react';
import { ICON_SVG_MAX_BYTES, readSvgIcon, type UploadedIcon } from '@sampledge/contracts';
import { fitParts, type DrawPart } from '@sampledge/design-tokens';
import { Button, Dialog, DialogContent, Field, Input, Switch } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { useIconApi, useIconStore, setIconState, useIconTheme } from '@/lib/iconverse';
import { IconView, themeBase } from './icon-view';

/**
 * Adds your own SVG icon. The file is read here first, so a problem shows at once, and again on
 * the server, which keeps only the shapes: no script, link or picture in a file ever arrives in
 * the app.
 */
export function UploadIconDialog({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (icon: UploadedIcon) => void;
}) {
  const t = useT();
  const api = useIconApi();
  const theme = useIconTheme();
  const { state } = useIconStore();
  const [svg, setSvg] = React.useState('');
  const [name, setName] = React.useState('');
  const [shared, setShared] = React.useState(false);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const read = React.useMemo(() => (svg ? readSvgIcon(svg) : null), [svg]);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (file.size > ICON_SVG_MAX_BYTES) {
      setSvg('');
      setError(t('This file is too big for an icon. The limit is 32 KB.') as string);
      return;
    }
    setSvg(await file.text());
    setName((n) => n || file.name.replace(/\.svg$/i, '').slice(0, 60));
  };
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const r = (await api('POST', '/v1/me/icons/uploads', {
        name: name.trim(),
        svg,
        shared,
      })) as { icon: UploadedIcon };
      if (state) setIconState({ ...state, uploads: [r.icon, ...state.uploads] });
      onAdded(r.icon);
    } catch (e) {
      setError(e instanceof Error ? e.message : (t('That didn’t work. Try again.') as string));
      setBusy(false);
    }
  };
  const problem = error || (read && !read.ok ? t(read.reason) : '');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={t('Upload an SVG icon') as string}
        description={
          t(
            'Only the shapes are kept. Files with scripts, links or pictures are refused.',
          ) as string
        }
        data-testid="icon-upload"
      >
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border p-6 text-center text-label font-normal text-text-muted focus-within:border-accent hover:border-accent">
          {read?.ok ? (
            <span className="flex items-center gap-4">
              {[56, 32, 20].map((s) => (
                <IconView
                  key={s}
                  look={{ style: 'twotone' }}
                  parts={fitParts(read.parts as DrawPart[], read.viewBox)}
                  base={themeBase(theme)}
                  size={s}
                  inline
                />
              ))}
            </span>
          ) : (
            <Upload className="size-6" aria-hidden />
          )}
          {t('Choose an SVG file')}
          <input
            type="file"
            accept=".svg,image/svg+xml"
            className="sr-only"
            data-testid="icon-upload-file"
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        {problem ? (
          <p role="alert" className="mt-3 text-label font-normal text-danger">
            {problem}
          </p>
        ) : null}
        <Field label={t('Name') as string} htmlFor="icon-upload-name">
          <Input
            id="icon-upload-name"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        {state?.can.manage ? (
          <label className="mt-3 flex items-center gap-3 text-label font-normal text-text">
            <Switch
              checked={shared}
              onChange={setShared}
              label={t('Everyone in the workspace can use it') as string}
            />
            {t('Everyone in the workspace can use it')}
          </label>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            size="sm"
            loading={busy}
            disabled={!read?.ok || !name.trim()}
            onClick={() => void save()}
            data-testid="icon-upload-save"
          >
            {t('Add icon')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
