'use client';
import * as React from 'react';
import {
  ICON_AUDIENCES,
  ICON_PACKS,
  ICON_STYLES,
  type IconAudience,
  type IconPolicy,
  type IconPrefs,
} from '@sampledge/contracts';
import { Button, Card, Switch, cn } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { useIconStore } from '@/lib/iconverse';
import { Segmented } from '../workspace/appearance/controls';
import { IconSample } from './collections';

const AUDIENCE: Record<IconAudience, string> = {
  everyone: 'Everyone',
  admins: 'Admins only',
  nobody: 'Nobody',
};

/** Ticks a few of a list; all ticked = no limit, so new styles and packs join by themselves. */
function Allowed<T extends string>({
  title,
  all,
  value,
  onChange,
  testId,
}: {
  title: string;
  all: readonly { id: T; label: string }[];
  value: readonly T[] | null;
  onChange: (v: T[] | null) => void;
  testId: string;
}) {
  const t = useT();
  const on = new Set(value ?? all.map((x) => x.id));
  return (
    <fieldset data-testid={testId}>
      <legend className="flex w-full items-center gap-2 text-label text-text">
        {title}
        <button
          type="button"
          className="text-meta font-normal text-accent hover:underline"
          onClick={() => onChange(null)}
        >
          {t('Allow all')}
        </button>
      </legend>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {all.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={on.has(x.id)}
            onClick={() => {
              const next = all.filter((y) => (y.id === x.id ? !on.has(y.id) : on.has(y.id)));
              onChange(next.length === all.length ? null : next.map((y) => y.id));
            }}
            className={cn(
              'rounded-full border px-2.5 py-1 text-meta',
              on.has(x.id)
                ? 'border-accent bg-accent/15 text-text'
                : 'border-border text-text-subtle line-through',
            )}
          >
            {t(x.label)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Icons for the whole workspace: who may change theirs, what they may choose from, and the icons
 * people see until they choose. Only for people who manage the workspace's themes; the API checks
 * all of it again.
 */
export function WorkspaceRules({
  prefs,
  busy,
  onPolicy,
  onDefaults,
}: {
  /** What is being designed in the studio now. */
  prefs: IconPrefs;
  busy: boolean;
  onPolicy: (p: IconPolicy) => void;
  onDefaults: (p: IconPrefs | null) => void;
}) {
  const t = useT();
  const { state } = useIconStore();
  const [draft, setDraft] = React.useState<IconPolicy | null>(null);
  const saved = state?.policy;
  React.useEffect(() => setDraft(null), [saved]);
  if (!saved) return null;
  const p = draft ?? saved;
  const set = (x: Partial<IconPolicy>) => setDraft({ ...p, ...x });
  const audience = ICON_AUDIENCES.map((id) => ({ id, label: t(AUDIENCE[id]) as string }));
  return (
    <div className="space-y-4" data-testid="icon-rules">
      <Card className="space-y-4 p-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-label text-text">{t('Who may choose their own icons')}</h3>
            <Segmented
              label={t('Who may choose their own icons') as string}
              value={p.customize}
              onChange={(customize) => set({ customize })}
              options={audience}
              testId="icon-rule-customize"
            />
          </div>
          <div>
            <h3 className="mb-2 text-label text-text">{t('Who may upload SVG icons')}</h3>
            <Segmented
              label={t('Who may upload SVG icons') as string}
              value={p.uploads}
              onChange={(uploads) => set({ uploads })}
              options={audience}
              testId="icon-rule-uploads"
            />
          </div>
        </div>
        <label className="flex items-center gap-3 text-label text-text">
          <Switch
            checked={p.animations}
            onChange={(animations) => set({ animations })}
            label={t('Allow moving icons') as string}
          />
          {t('Allow moving icons')}
        </label>
        <Allowed
          title={t('Theme packs people can pick') as string}
          all={ICON_PACKS.map((x) => ({ id: x.id, label: x.name }))}
          value={p.packs}
          onChange={(packs) => set({ packs })}
          testId="icon-rule-packs"
        />
        <Allowed
          title={t('Icon styles people can pick') as string}
          all={ICON_STYLES}
          value={p.styles}
          onChange={(styles) => set({ styles })}
          testId="icon-rule-styles"
        />
        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={!draft || busy}
            onClick={() => draft && onPolicy(draft)}
            data-testid="icon-rules-save"
          >
            {t('Save rules')}
          </Button>
          {draft ? (
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              {t('Cancel')}
            </Button>
          ) : null}
        </div>
      </Card>
      <Card className="space-y-3 p-5">
        <h3 className="text-label text-text">{t('Icons for the whole workspace')}</h3>
        <p className="text-meta text-text-subtle">
          {t(
            'Everyone sees these until they choose their own. Icons people have already chosen stay as they are.',
          )}
        </p>
        <IconSample prefs={state?.defaults ?? {}} />
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={busy || !Object.keys(prefs).some((k) => k !== 'favourites')}
            onClick={() => onDefaults(prefs)}
            data-testid="icon-defaults-set"
          >
            {t('Use what I’ve designed')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy || !state?.defaults}
            onClick={() => onDefaults(null)}
            data-testid="icon-defaults-reset"
          >
            {t('Back to SampConnect’s icons')}
          </Button>
        </div>
      </Card>
    </div>
  );
}
