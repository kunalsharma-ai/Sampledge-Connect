'use client';
import * as React from 'react';
import {
  KH_COLORS,
  KH_NOTEBOOK_ICONS,
  KH_NOTEBOOK_SUGGESTIONS,
  KH_NOTE_TEMPLATES,
  type KhItemSummary,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, cn } from '@sampledge/ui';

/** Create or change a notebook: name, icon and colour (with the suggested starters). */
export function NotebookDialog({
  open,
  onOpenChange,
  initial,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: KhItemSummary | null;
  onSave: (v: { title: string; icon: string; color: string }) => void;
}) {
  const [title, setTitle] = React.useState('');
  const [icon, setIcon] = React.useState<string>(KH_NOTEBOOK_ICONS[0]);
  const [color, setColor] = React.useState<string>(KH_COLORS[0]);
  React.useEffect(() => {
    if (!open) return;
    setTitle(initial?.title ?? '');
    setIcon(initial?.icon ?? KH_NOTEBOOK_ICONS[0]);
    setColor(initial?.color ?? KH_COLORS[0]);
  }, [open, initial]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={initial ? 'Notebook settings' : 'New notebook'}
        description={
          initial
            ? 'Rename it, or change its icon and colour.'
            : 'One notebook per subject, client or project.'
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ title: title.trim() || 'Untitled notebook', icon, color });
            onOpenChange(false);
          }}
        >
          <div
            className="kh-spine flex items-center gap-3 rounded-xl border border-border bg-surface-raised py-3 pe-3 ps-6"
            style={{ ['--kh-color' as string]: color }}
          >
            <span className="text-[28px] leading-none" aria-hidden>
              {icon}
            </span>
            <Input
              autoFocus
              aria-label="Notebook name"
              placeholder="Notebook name"
              value={title}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          {!initial ? (
            <div>
              <p className="mb-1.5 text-meta font-semibold text-text-muted">Suggestions</p>
              <div className="flex flex-wrap gap-1.5">
                {KH_NOTEBOOK_SUGGESTIONS.map((s) => (
                  <button
                    key={s.title}
                    type="button"
                    onClick={() => {
                      setTitle(s.title);
                      setIcon(s.icon);
                      setColor(s.color);
                    }}
                    className="rounded-full border border-border bg-surface px-2.5 py-1 text-meta text-text hover:border-accent"
                  >
                    {s.icon} {s.title}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div>
            <p className="mb-1.5 text-meta font-semibold text-text-muted">Icon</p>
            <div className="flex flex-wrap gap-1">
              {KH_NOTEBOOK_ICONS.map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Icon ${i}`}
                  aria-pressed={icon === i}
                  onClick={() => setIcon(i)}
                  className={cn(
                    'grid size-9 place-items-center rounded-lg text-[20px] hover:bg-surface-raised',
                    icon === i && 'bg-accent/15 ring-2 ring-accent',
                  )}
                >
                  {i}
                </button>
              ))}
            </div>
          </div>
          <ColorRow value={color} onChange={setColor} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" data-testid="kh-notebook-save">
              {initial ? 'Save' : 'Create notebook'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ColorRow({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (c: string) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-meta font-semibold text-text-muted">Colour</p>
      <div className="flex flex-wrap gap-2">
        {KH_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Colour ${c}`}
            aria-pressed={value === c}
            onClick={() => onChange(c)}
            className={cn(
              'size-7 rounded-full shadow-sm',
              value === c && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
            )}
            style={{ background: c }}
          />
        ))}
      </div>
    </div>
  );
}

/** Name (and colour) for a section. */
export function NameDialog({
  open,
  onOpenChange,
  title,
  label,
  initial,
  initialColor,
  withColor,
  submit,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  label: string;
  initial: string;
  initialColor?: string | null;
  withColor?: boolean;
  submit: string;
  onSave: (name: string, color: string | null) => void;
}) {
  const [name, setName] = React.useState(initial);
  const [color, setColor] = React.useState<string | null>(initialColor ?? null);
  React.useEffect(() => {
    if (open) {
      setName(initial);
      setColor(initialColor ?? KH_COLORS[Math.floor(Math.random() * KH_COLORS.length)]!);
    }
  }, [open, initial, initialColor]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(name.trim(), withColor ? color : null);
            onOpenChange(false);
          }}
        >
          <Input
            autoFocus
            aria-label={label}
            placeholder={label}
            value={name}
            maxLength={200}
            onChange={(e) => setName(e.target.value)}
          />
          {withColor ? <ColorRow value={color} onChange={setColor} /> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{submit}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Pick a note template (Blank, Daily notes, Checklist, Project brief…). */
export function TemplateDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onPick: (templateId: string, name: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Start from a template"
        description="Templates give a page a ready structure. You can change everything."
        className="w-[min(760px,calc(100vw-2rem))]"
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {KH_NOTE_TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              data-testid={`kh-template-${t.id}`}
              onClick={() => {
                onPick(t.id, t.id === 'blank' ? '' : t.name);
                onOpenChange(false);
              }}
              className="kh-lift kh-spine flex items-start gap-3 rounded-xl border border-border bg-surface-raised py-3 pe-3 ps-6 text-start"
              style={{ ['--kh-color' as string]: t.color }}
            >
              <span className="text-[26px] leading-none" aria-hidden>
                {t.icon}
              </span>
              <span className="min-w-0">
                <span className="block text-label font-semibold text-text">{t.name}</span>
                <span className="block text-meta text-text-muted">{t.description}</span>
              </span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
