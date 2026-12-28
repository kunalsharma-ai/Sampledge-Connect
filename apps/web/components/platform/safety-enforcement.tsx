'use client';
import * as React from 'react';
import { type SafetyBlockDetails, type SafetySettings } from '@sampledge/contracts';
import { Button, Input, Switch, Textarea } from '@sampledge/ui';
import { BlockWarning } from '../safety/safety-layer';
import { selectCls } from './safety';

type Props = { s: SafetySettings; set: (s: SafetySettings) => void; canEdit: boolean };
type Enforcement = SafetySettings['enforcement'];

/** The three stages, who hears about them and the words people see (docs/safety.md → Enforcement). */
export function EnforcementSections({ s, set, canEdit }: Props) {
  const e = s.enforcement;
  const [preview, setPreview] = React.useState(false);
  const put = (p: Partial<Enforcement>) => set({ ...s, enforcement: { ...e, ...p } });
  const notices = (p: Partial<SafetySettings['notices']>) =>
    set({ ...s, notices: { ...s.notices, ...p } });
  const words = (p: Partial<SafetySettings['wording']>) =>
    set({ ...s, wording: { ...s.wording, ...p } });
  const num = (k: keyof Enforcement, label: string, unit: string, min: number, max: number) => (
    <label className="flex flex-wrap items-center gap-2 text-meta text-text-muted">
      {label}
      <Input
        type="number"
        min={min}
        max={max}
        disabled={!canEdit}
        className="h-9 w-24"
        value={e[k] as number}
        onChange={(ev) =>
          put({ [k]: Math.min(max, Math.max(min, Math.round(Number(ev.target.value)) || min)) })
        }
      />
      {unit}
    </label>
  );
  const stage = (n: number, title: string, children: React.ReactNode) => (
    <div className="grid content-start gap-2 rounded-xl border border-border bg-surface p-4">
      <p className="flex items-center gap-2 text-label text-text">
        <span className="grid size-6 place-items-center rounded-full bg-danger text-meta font-bold text-white">
          {n}
        </span>
        {title}
      </p>
      {children}
    </div>
  );
  const sample: SafetyBlockDetails['safety'] = {
    kind: 'strike',
    category: 'harassment',
    severity: 3,
    surface: 'chat_direct',
    caseNo: null,
    standing: 'warned',
    restriction: null,
    strikes: 1,
    warningsLeft: Math.max(0, e.warnings - 1),
    nextSuspendHours: e.suspendHours,
    title: s.wording.warningTitle,
    text: s.wording.warningText,
    supportEmail: s.notices.supportEmail,
  };
  return (
    <>
      <section className="grid gap-3" data-testid="safety-stages">
        <div>
          <p className="text-label text-text">Three stages</p>
          <p className="text-meta text-text-muted">
            Only confirmed violations count. News, education, reporting and uncertain matches never
            do. A permanent ban is never automatic.
          </p>
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          {stage(1, 'Warning', num('warnings', 'Violations that only warn', '', 0, 10))}
          {stage(
            2,
            'Suspension',
            <>
              {num('suspendHours', 'First suspension', 'hours', 1, 8760)}
              <label className="grid gap-1 text-meta text-text-muted">
                When the time is up
                <select
                  className={selectCls}
                  disabled={!canEdit}
                  value={e.restore}
                  onChange={(ev) => put({ restore: ev.target.value as Enforcement['restore'] })}
                >
                  <option value="console">Stay locked until a Console Admin approves</option>
                  <option value="auto">Open the account by itself</option>
                </select>
              </label>
            </>,
          )}
          {stage(
            3,
            'Repeat violations',
            <>
              {num('repeatSuspendHours', 'Longer suspension', 'hours', 1, 8760)}
              {num('reviewAfterSuspensions', 'No end date from suspension number', '', 2, 20)}
            </>,
          )}
        </div>
        <div className="grid gap-3 rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {num('windowDays', 'Violations stop counting after', 'days', 1, 730)}
            {num('mildLimit', 'Mild swear words count once there are', '', 0, 50)}
            {num('mildWindowHours', 'within', 'hours', 1, 720)}
          </div>
          <label className="flex items-center gap-2 text-meta text-text">
            <Switch
              size="sm"
              disabled={!canEdit}
              checked={e.criticalLock}
              onChange={(v) => put({ criticalLock: v })}
              label="Lock at once"
            />
            Child safety and credible threats lock the account at once, for review by a person
          </label>
        </div>
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        <div className="grid content-start gap-3 rounded-xl border border-border bg-surface p-4">
          <p className="text-label text-text">Support email and notifications</p>
          <label className="grid gap-1 text-meta text-text-muted">
            Support email shown to suspended people
            <Input
              type="email"
              disabled={!canEdit}
              placeholder="The platform’s support email"
              value={s.notices.supportEmail ?? ''}
              onChange={(ev) => notices({ supportEmail: ev.target.value.trim() || null })}
            />
          </label>
          <label className="grid gap-1 text-meta text-text-muted">
            More addresses for the alerts, one per line
            <Textarea
              rows={2}
              disabled={!canEdit}
              value={s.notices.recipients.join('\n')}
              onChange={(ev) => notices({ recipients: ev.target.value.split('\n') })}
              onBlur={() =>
                notices({ recipients: s.notices.recipients.map((x) => x.trim()).filter(Boolean) })
              }
            />
          </label>
          <label className="flex items-center gap-2 text-meta text-text">
            <Switch
              size="sm"
              disabled={!canEdit}
              checked={s.notices.notifyOperators}
              onChange={(v) => notices({ notifyOperators: v })}
              label="Email Console Admins"
            />
            Email every Console Admin who can reinstate accounts
          </label>
          <label className="flex items-center gap-2 text-meta text-text">
            <Switch
              size="sm"
              disabled={!canEdit}
              checked={s.notices.warningEmail}
              onChange={(v) => notices({ warningEmail: v })}
              label="Email the warning"
            />
            Also email people their warning
          </label>
        </div>
        <div className="grid content-start gap-3 rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center gap-2">
            <p className="flex-1 text-label text-text">What people read</p>
            <Button size="sm" variant="secondary" onClick={() => setPreview(true)}>
              Preview the warning
            </Button>
          </div>
          {(
            [
              ['warningTitle', 'Warning heading', false],
              ['warningText', 'Warning text', true],
              ['suspendedTitle', 'Suspension heading', false],
              ['suspendedText', 'Suspension text', true],
              ['appealHelp', 'How to appeal', true],
            ] as const
          ).map(([k, label, long]) => (
            <label key={k} className="grid gap-1 text-meta text-text-muted">
              {label}
              {long ? (
                <Textarea
                  rows={2}
                  maxLength={500}
                  disabled={!canEdit}
                  value={s.wording[k]}
                  onChange={(ev) => words({ [k]: ev.target.value })}
                />
              ) : (
                <Input
                  maxLength={80}
                  disabled={!canEdit}
                  value={s.wording[k]}
                  onChange={(ev) => words({ [k]: ev.target.value })}
                />
              )}
            </label>
          ))}
        </div>
      </section>
      {preview ? <BlockWarning block={sample} onClose={() => setPreview(false)} /> : null}
    </>
  );
}
