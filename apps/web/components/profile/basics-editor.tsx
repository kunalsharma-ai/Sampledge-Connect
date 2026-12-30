'use client';
import * as React from 'react';
import { BadgeCheck, Pencil, Plus, RotateCcw } from 'lucide-react';
import {
  BASIC_FIELDS,
  BASIC_GROUPS,
  isCareer,
  BASIC_GROUP_LABELS,
  GENDER_OPTIONS,
  PROFILE_AUDIENCE_LABELS,
  RELATIONSHIP_LABELS,
  RELATIONSHIP_STATUSES,
  basicProblem,
  cleanBasic,
  listCountries,
  type BasicAudience,
  type BasicChange,
  type BasicFieldId,
  type BasicGroup,
  type MyBasic,
  type MyRichProfile,
  type UpdateBasics,
} from '@sampledge/contracts';
import { Button, Input, Textarea, cn } from '@sampledge/ui';
import { basicText, useMyBasics } from '@/lib/profile-identity';
import { AUDIENCE_ICON } from './about-cards';

const select =
  'h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

/** Who sees one line, small enough to stand beside it. */
function LineAudience({
  line,
  disabled,
  onChange,
}: {
  line: MyBasic;
  disabled: boolean;
  onChange: (a: BasicAudience) => void;
}) {
  const f = BASIC_FIELDS[line.id];
  const Icon = AUDIENCE_ICON[line.audience];
  const list: BasicAudience[] =
    f.widest === 'everyone' ? ['everyone', 'connections', 'nobody'] : ['connections', 'nobody'];
  return (
    <label className="relative inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-surface-sunken px-2.5 text-[12px] text-text-muted transition-colors focus-within:ring-2 focus-within:ring-accent hover:text-text">
      <Icon
        className={cn('size-3.5 shrink-0', line.audience !== 'nobody' && 'text-accent')}
        aria-hidden
      />
      <span className="hidden @sm:inline">{PROFILE_AUDIENCE_LABELS[line.audience].label}</span>
      <select
        aria-label={`Who can see: ${f.label}`}
        title={PROFILE_AUDIENCE_LABELS[line.audience].label}
        data-testid={`basic-audience-${line.id}`}
        value={line.audience}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as BasicAudience)}
        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
      >
        {list.map((a) => (
          <option key={a} value={a} className="bg-surface text-text">
            {PROFILE_AUDIENCE_LABELS[a].label}
          </option>
        ))}
      </select>
    </label>
  );
}

function LineInput({
  id,
  value,
  onChange,
  onEnter,
}: {
  id: BasicFieldId;
  value: string;
  onChange: (v: string) => void;
  onEnter: () => void;
}) {
  const f = BASIC_FIELDS[id];
  const countries = React.useMemo(() => (f.kind === 'country' ? listCountries() : []), [f.kind]);
  const common = {
    id: `basic-${id}`,
    'aria-label': f.label,
    value,
    autoFocus: true,
  };
  if (f.kind === 'country' || f.kind === 'marital')
    return (
      <select {...common} className={select} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {f.kind === 'country' ? (
          countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))
        ) : (
          <>
            {value && !(RELATIONSHIP_STATUSES as readonly string[]).includes(value) ? (
              <option value={value}>{value}</option>
            ) : null}
            {RELATIONSHIP_STATUSES.map((r) => (
              <option key={r} value={r}>
                {RELATIONSHIP_LABELS[r]}
              </option>
            ))}
          </>
        )}
      </select>
    );
  if (f.kind === 'long')
    return (
      <Textarea {...common} rows={3} maxLength={f.max} onChange={(e) => onChange(e.target.value)} />
    );
  return (
    <>
      <Input
        {...common}
        type={
          f.kind === 'date'
            ? 'date'
            : f.kind === 'email'
              ? 'email'
              : f.kind === 'phone'
                ? 'tel'
                : 'text'
        }
        maxLength={f.max}
        max={f.kind === 'date' ? new Date().toISOString().slice(0, 10) : undefined}
        placeholder={f.kind === 'phone' ? '+91 98765 43210' : undefined}
        list={f.kind === 'gender' ? 'basic-genders' : f.kind === 'zone' ? 'basic-zones' : undefined}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          onEnter();
        }}
      />
      {f.kind === 'gender' ? (
        <datalist id="basic-genders">
          {GENDER_OPTIONS.map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>
      ) : f.kind === 'zone' ? (
        <datalist id="basic-zones">
          {Intl.supportedValuesOf('timeZone').map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
      ) : null}
    </>
  );
}

/**
 * Basic information (docs/profiles.md → Basic information). What the panel knows is there already;
 * every line has its own correction and its own "who sees this". Each change is saved at once.
 */
export function BasicsEditor({
  groups = BASIC_GROUPS.filter((g) => g !== 'career'),
  online,
  onSaved,
}: {
  /** The career is edited with the rest of the work, everything else here. */
  groups?: readonly BasicGroup[];
  online: boolean;
  /** The profile after a change: the place, the birthday and the headline follow. */
  onSaved: (p: MyRichProfile) => void;
}) {
  const { data, error, update, history } = useMyBasics();
  const [editing, setEditing] = React.useState<{ id: BasicFieldId; value: string } | null>(null);
  const [busy, setBusy] = React.useState<BasicFieldId | null>(null);
  const [problem, setProblem] = React.useState<{ id: BasicFieldId; text: string } | null>(null);
  const [log, setLog] = React.useState<BasicChange[] | null>(null);
  if (!data)
    return (
      <p className="text-label font-normal text-text-muted">
        {error ?? 'Loading your basic information…'}
      </p>
    );
  const save = async (id: BasicFieldId, body: UpdateBasics) => {
    setBusy(id);
    setProblem(null);
    try {
      onSaved(await update(body));
      setEditing(null);
      setLog(null);
    } catch (e) {
      setProblem({ id, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const keep = () => {
    if (!editing) return;
    const v = editing.value.trim();
    if (v && cleanBasic(editing.id, v) === null)
      return setProblem({ id: editing.id, text: basicProblem(editing.id) });
    void save(editing.id, { values: { [editing.id]: v || null } });
  };
  const lines = new Map(data.fields.map((l) => [l.id, l]));
  const career = groups.includes('career');
  const isOpen =
    career && data.fields.some((l) => l.value && isCareer(l.id) && l.audience === 'everyone');
  const intro = !data.fromPanel
    ? 'Fill in what you like. Only you see a line until you open it to others.'
    : !data.syncedAt
      ? 'Your basic information is on its way from your panel. It appears here by itself in a few minutes.'
      : isOpen
        ? 'Your career came with you from your panel. Lines with a globe are shown to everyone, so people can find you. Hide or change any of them here.'
        : 'This came with you from your panel, so there is nothing to type again. Only you see a line until you open it to others.';
  return (
    <div
      className="@container flex flex-col gap-5"
      data-testid={career ? 'career-editor' : 'basics-editor'}
    >
      <p
        className={
          data.fromPanel
            ? 'rounded-2xl bg-accent-soft px-3.5 py-3 text-meta text-text'
            : 'text-meta text-text-muted'
        }
      >
        {intro}
      </p>
      {groups.map((g) => {
        const own = data.fields.filter((l) => BASIC_FIELDS[l.id].group === g);
        const shown = own.filter((l) => l.value || editing?.id === l.id);
        const empty = own.filter((l) => !shown.includes(l) && !l.fixed);
        return (
          <section key={g} aria-label={BASIC_GROUP_LABELS[g]}>
            {groups.length > 1 ? (
              <h3 className="mb-1 text-label font-semibold text-text">{BASIC_GROUP_LABELS[g]}</h3>
            ) : null}
            <ul className="flex flex-col">
              {shown.map((l) => {
                const f = BASIC_FIELDS[l.id];
                const open = editing?.id === l.id;
                return (
                  <li
                    key={l.id}
                    data-testid={`basic-line-${l.id}`}
                    className="border-b border-border py-2.5 last:border-0"
                  >
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-text-subtle">
                          {f.label}
                          {l.verified ? (
                            <span className="inline-flex items-center gap-0.5 text-accent">
                              <BadgeCheck className="size-3.5" aria-hidden /> Verified
                            </span>
                          ) : null}
                        </p>
                        {open ? null : (
                          <p className="break-words text-label font-normal text-text">
                            {basicText(l.id, l.value ?? '')}
                          </p>
                        )}
                      </div>
                      {open ? null : (
                        <>
                          <LineAudience
                            line={l}
                            disabled={!online || !!busy}
                            onChange={(a) => void save(l.id, { audiences: { [l.id]: a } })}
                          />
                          {l.fixed ? null : (
                            <button
                              type="button"
                              aria-label={`Edit: ${f.label}`}
                              disabled={!!busy}
                              onClick={() => {
                                setProblem(null);
                                setEditing({ id: l.id, value: l.value ?? '' });
                              }}
                              className="grid size-9 shrink-0 place-items-center rounded-full text-text-muted transition-colors hover:bg-accent-soft hover:text-accent"
                            >
                              <Pencil className="size-4" aria-hidden />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    {open ? (
                      <div className="mt-1.5 flex flex-col gap-2">
                        <LineInput
                          id={l.id}
                          value={editing.value}
                          onChange={(value) => setEditing({ id: l.id, value })}
                          onEnter={keep}
                        />
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => (setEditing(null), setProblem(null))}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            loading={busy === l.id}
                            disabled={!online || !!busy}
                            onClick={keep}
                            data-testid="basic-save"
                          >
                            Save
                          </Button>
                        </div>
                      </div>
                    ) : l.panelValue ? (
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-text-muted">
                        You changed this. Your panel has: {basicText(l.id, l.panelValue)}
                        <button
                          type="button"
                          disabled={!online || !!busy}
                          onClick={() => void save(l.id, { usePanel: [l.id] })}
                          className="inline-flex min-h-8 items-center gap-1 font-medium text-accent hover:underline"
                        >
                          <RotateCcw className="size-3" aria-hidden /> Use that
                        </button>
                      </p>
                    ) : null}
                    {problem?.id === l.id ? (
                      <p role="alert" className="mt-1 text-meta text-danger">
                        {problem.text}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {empty.length ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {empty.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    disabled={!!busy}
                    onClick={() => {
                      setProblem(null);
                      setEditing({ id: l.id, value: l.panelValue ?? '' });
                    }}
                    data-testid={`basic-add-${l.id}`}
                    className="inline-flex min-h-9 items-center gap-1 rounded-full border border-dashed border-border-strong px-3 text-meta text-text-muted transition-colors hover:border-accent hover:text-text"
                  >
                    <Plus className="size-3.5" aria-hidden /> {BASIC_FIELDS[l.id].label}
                  </button>
                ))}
              </div>
            ) : null}
          </section>
        );
      })}
      {log ? (
        <section aria-label="Changes" className="border-t border-border pt-4">
          <h3 className="mb-1.5 text-label font-semibold text-text">Changes</h3>
          {log.some((c) => isCareer(c.id) === career) ? (
            <ul className="flex flex-col gap-1.5" data-testid="basic-history">
              {log
                .filter((c) => isCareer(c.id) === career)
                .map((c, i) => (
                  <li key={`${c.at}-${c.id}-${i}`} className="text-meta text-text-muted">
                    <span className="text-text">
                      {lines.has(c.id) ? BASIC_FIELDS[c.id].label : c.id}
                    </span>
                    {': '}
                    {c.from ? basicText(c.id, c.from) : 'empty'} to{' '}
                    {c.to ? basicText(c.id, c.to) : 'empty'},{' '}
                    {c.by === 'you' ? 'by you' : 'from your panel'},{' '}
                    {new Date(c.at).toLocaleDateString(undefined, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </li>
                ))}
            </ul>
          ) : (
            <p className="text-meta text-text-muted">Nothing was changed yet.</p>
          )}
        </section>
      ) : (
        <button
          type="button"
          onClick={() =>
            void history()
              .then(setLog)
              .catch(() => undefined)
          }
          className="self-start text-meta text-accent hover:underline"
        >
          See what changed
        </button>
      )}
    </div>
  );
}
