'use client';
import * as React from 'react';
import {
  BADGE_COLORS,
  BADGE_COLOR_IDS,
  BADGE_DAYS,
  BADGE_STYLES,
  BADGE_STYLE_LABELS,
  BADGE_TEXT_MAX,
  badgeTextProblem,
  type MyBadge,
  type MyRichProfile,
  type SetBadge,
  type ShownBadge,
} from '@sampledge/contracts';
import { Button, Field, Input, cn } from '@sampledge/ui';
import { useMyIdentity } from '@/lib/profile-identity';
import { Portrait } from './identity-card';
import { StatusBadge, badgeGradient, badgeRing } from './status-badge';

type Form = Required<Omit<SetBadge, 'days'>> & { days: SetBadge['days'] | undefined };
const formOf = (b: MyBadge | null): Form => ({
  kind: b?.kind ?? '',
  text: b?.kind === 'custom' ? b.text : '',
  style: b?.style ?? 'pill',
  color: b?.color ?? 'green',
  audience: b?.audience ?? 'everyone',
  on: b?.on ?? true,
  // undefined: keep the day it ends.
  days: b ? undefined : null,
});

const Pick = ({
  on,
  children,
  ...rest
}: { on: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type="button"
    aria-pressed={on}
    {...rest}
    className={cn(
      'min-h-9 rounded-full border px-3 text-meta transition-colors',
      on ? 'border-accent bg-accent-soft font-medium text-text' : 'border-border text-text',
      rest.className,
    )}
  >
    {children}
  </button>
);

/** The label below your photo: "Hiring", "Open to work" or your own words (docs/profiles.md). */
export function BadgeEditor({
  name,
  seed,
  photo,
  online,
  onSaved,
}: {
  name: string;
  seed: string;
  photo: string | null;
  online: boolean;
  onSaved: (p: MyRichProfile) => void;
}) {
  const { data, error, setBadge, dropBadge } = useMyIdentity();
  const [form, setForm] = React.useState<Form | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  if (!data)
    return <p className="text-label font-normal text-text-muted">{error ?? 'Loading badges…'}</p>;
  const { badge: saved, options } = data;
  if (!options.badgesOn)
    return <p className="text-meta text-text-muted">Status badges are switched off.</p>;
  const f = form ?? formOf(saved);
  const set = (x: Partial<Form>) => {
    setProblem(null);
    setForm({ ...f, ...x });
  };
  const option = options.badges.find((b) => b.id === f.kind);
  const text = f.kind === 'custom' ? f.text.trim() : (option?.label ?? '');
  const look: ShownBadge | null = text
    ? { text, style: f.style, color: f.color, meanings: option?.meanings ?? [] }
    : null;
  const run = async (go: () => Promise<MyRichProfile>) => {
    setBusy(true);
    setProblem(null);
    try {
      onSaved(await go());
      setForm(null);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const leftDays = saved?.expiresAt
    ? Math.max(1, Math.ceil((Date.parse(saved.expiresAt) - Date.now()) / 86_400_000))
    : null;
  const save = () => {
    const wrong = f.kind === 'custom' ? badgeTextProblem(f.text) : null;
    if (wrong) return setProblem(wrong);
    // Not touched: the nearest choice that does not end it earlier.
    const days =
      f.days === undefined
        ? leftDays === null
          ? null
          : (([7, 14, 30, 90] as const).find((d) => d >= leftDays) ?? 90)
        : f.days;
    void run(() =>
      setBadge({
        kind: f.kind,
        ...(f.kind === 'custom' ? { text: f.text } : {}),
        style: f.style,
        color: f.color,
        audience: f.audience,
        on: f.on,
        days,
      }),
    );
  };
  return (
    <div className="flex flex-col gap-4" data-testid="badge-editor">
      <div className="@container flex flex-col items-center gap-2.5 rounded-3xl bg-surface-sunken p-5">
        <Portrait name={name} seed={seed} src={photo} frame={badgeRing(look)} />
        {look ? (
          <StatusBadge badge={look} />
        ) : (
          <p className="text-meta text-text-muted">Pick a badge. It stands below your photo.</p>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Badge">
        {options.badges.map((b) => (
          <Pick
            key={b.id}
            on={f.kind === b.id}
            data-testid={`badge-${b.id}`}
            onClick={() => set({ kind: b.id, on: true, ...(f.kind ? {} : { color: b.color }) })}
          >
            {b.label}
          </Pick>
        ))}
        {options.customBadges ? (
          <Pick
            on={f.kind === 'custom'}
            data-testid="badge-custom"
            onClick={() => set({ kind: 'custom', on: true })}
          >
            My own words
          </Pick>
        ) : null}
      </div>
      {f.kind === 'custom' ? (
        <Field
          label="Your own words"
          htmlFor="badge-text"
          hint={`Short works best. ${f.text.length}/${BADGE_TEXT_MAX}`}
        >
          <Input
            id="badge-text"
            value={f.text}
            maxLength={BADGE_TEXT_MAX}
            placeholder="Open to International Opportunities"
            onChange={(e) => set({ text: e.target.value })}
          />
        </Field>
      ) : null}
      {f.kind ? (
        <>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Colour">
              {BADGE_COLOR_IDS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={f.color === c}
                  aria-label={BADGE_COLORS[c].label}
                  title={BADGE_COLORS[c].label}
                  onClick={() => set({ color: c })}
                  className={cn(
                    'size-9 rounded-full border-[3px] border-surface',
                    f.color === c && 'ring-2 ring-accent',
                  )}
                  style={{ backgroundImage: badgeGradient(c) }}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Style">
              {BADGE_STYLES.map((s) => (
                <Pick key={s} on={f.style === s} onClick={() => set({ style: s })}>
                  {BADGE_STYLE_LABELS[s]}
                </Pick>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Who sees it" htmlFor="badge-who">
              <select
                id="badge-who"
                value={f.audience}
                onChange={(e) => set({ audience: e.target.value as Form['audience'] })}
                className="h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text"
              >
                <option value="everyone">Everyone</option>
                <option value="connections">Connections only</option>
              </select>
            </Field>
            <Field label="How long" htmlFor="badge-days">
              <select
                id="badge-days"
                value={f.days === undefined ? 'keep' : (f.days ?? 'always')}
                onChange={(e) =>
                  set({
                    days:
                      e.target.value === 'keep'
                        ? undefined
                        : e.target.value === 'always'
                          ? null
                          : (Number(e.target.value) as 7),
                  })
                }
                className="h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text"
              >
                {saved && leftDays !== null ? (
                  <option value="keep">
                    {leftDays === 1 ? '1 more day' : `${leftDays} more days`}
                  </option>
                ) : null}
                {BADGE_DAYS.map((d) => (
                  <option
                    key={d ?? 'always'}
                    value={d === null && saved && leftDays === null ? 'keep' : (d ?? 'always')}
                  >
                    {d === null ? 'Until I remove it' : `${d} days`}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </>
      ) : null}
      {problem ? (
        <p role="alert" className="text-meta text-danger">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        {saved ? (
          <Button
            variant="ghost"
            disabled={busy || !online}
            onClick={() => void run(dropBadge)}
            data-testid="badge-remove"
          >
            Remove badge
          </Button>
        ) : null}
        {form && f.kind ? (
          <Button
            loading={busy}
            disabled={!online || !look || text.length < 2}
            onClick={save}
            data-testid="badge-save"
          >
            Show this badge
          </Button>
        ) : null}
      </div>
    </div>
  );
}
