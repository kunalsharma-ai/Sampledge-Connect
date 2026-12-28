'use client';
import * as React from 'react';
import {
  SAFETY_NOTICE_LOOKS,
  SAFETY_NOTICE_LOOK_LABELS,
  type SafetyBlockDetails,
  type SafetyNoticeLook,
  type SafetyOverview,
  type SafetySettings,
} from '@sampledge/contracts';
import { useSafetyApi } from '@/lib/safety';
import { Button, Input, Switch, Textarea } from '@sampledge/ui';
import { ProtectionPreview } from '../safety/protection-notice';
import { BlockWarning } from '../safety/safety-layer';
import { selectCls, useLoad } from './safety';

type Props = { s: SafetySettings; set: (s: SafetySettings) => void; canEdit: boolean };
type Enforcement = SafetySettings['enforcement'];

/** Warnings, suspensions, who hears about them and the words people see (docs/safety.md → Enforcement). */
export function EnforcementSections({ s, set, canEdit }: Props) {
  const e = s.enforcement;
  const [preview, setPreview] = React.useState(0);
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
  const toggle = (
    k: 'automatic' | 'criticalLock' | 'acknowledge' | 'appeals',
    text: string,
    short: string,
  ) => (
    <label className="flex items-center gap-2 text-meta text-text">
      <Switch
        size="sm"
        disabled={!canEdit}
        checked={e[k]}
        onChange={(v) => put({ [k]: v })}
        label={short}
      />
      {text}
    </label>
  );
  const stages = s.wording.stages;
  const stageAt = (i: number) => stages[Math.min(i, stages.length - 1)]!;
  const setStage = (i: number, p: Partial<(typeof stages)[number]>) =>
    words({
      stages: Array.from({ length: Math.max(stages.length, i + 1) }, (_, k) =>
        k === i ? { ...stageAt(k), ...p } : stageAt(k),
      ),
    });
  const sample: SafetyBlockDetails['safety'] = {
    kind: 'strike',
    category: 'harassment',
    severity: 3,
    surface: 'chat_direct',
    caseNo: null,
    standing: 'warned',
    restriction: null,
    strikes: preview,
    warningsLeft: Math.max(0, e.warnings - preview),
    style: e.warningStyle,
    nextSuspendHours: e.suspendHours,
    title: stageAt(preview - 1 < 0 ? 0 : preview - 1).title,
    text: stageAt(preview - 1 < 0 ? 0 : preview - 1).text,
    supportEmail: s.notices.supportEmail,
  };
  return (
    <>
      <section className="grid gap-3" data-testid="safety-stages">
        <div>
          <p className="text-label text-text">Warnings, suspensions and the final step</p>
          <p className="text-meta text-text-muted">
            Only confirmed violations count. News, education, reporting and uncertain matches never
            do. The final step locks the account until a Console Admin confirms it or gives it back.
          </p>
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          {stage(
            1,
            'Warnings',
            <>
              {num('warnings', 'Official warnings first', '', 0, 10)}
              <label className="grid gap-1 text-meta text-text-muted">
                How a warning looks
                <select
                  className={selectCls}
                  disabled={!canEdit}
                  value={e.warningStyle}
                  onChange={(ev) =>
                    put({ warningStyle: ev.target.value as Enforcement['warningStyle'] })
                  }
                >
                  <option value="strong">Danger animation</option>
                  <option value="calm">Calm, without hazard tape and beacon</option>
                </select>
              </label>
              {toggle('acknowledge', 'People must press Acknowledge', 'Must acknowledge')}
            </>,
          )}
          {stage(
            2,
            'Suspensions',
            <>
              {num('suspendHours', 'First suspension', 'hours', 1, 8760)}
              {num('repeatSuspendHours', 'Every one after it', 'hours', 1, 8760)}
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
            'Permanently disabled',
            <>
              {num('reviewAfterSuspensions', 'From suspension number', '', 2, 20)}
              <p className="text-meta text-text-muted">
                No end date: the account stays closed until a Console Admin confirms it or gives it
                back. Nothing is deleted.
              </p>
            </>,
          )}
        </div>
        <div className="grid gap-3 rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {num('windowDays', 'Violations stop counting after', 'days', 1, 730)}
            {num('mildLimit', 'Mild swear words count once there are', '', 0, 50)}
            {num('mildWindowHours', 'within', 'hours', 1, 720)}
          </div>
          {toggle(
            'automatic',
            'Suspend by itself. Off: warnings still go out, and a person decides about every suspension',
            'Automatic suspensions',
          )}
          {toggle(
            'criticalLock',
            'Child safety and credible threats lock the account at once, for review by a person',
            'Lock at once',
          )}
          {toggle('appeals', 'People can appeal a warning or a suspension', 'Appeals')}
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
          </div>
          {Array.from({ length: Math.min(e.warnings, 10) }, (_, i) => (
            <fieldset key={i} className="grid gap-1 rounded-lg border border-border p-3">
              <legend className="px-1 text-meta font-semibold text-text">Warning {i + 1}</legend>
              <Input
                aria-label={`Warning ${i + 1} heading`}
                maxLength={80}
                disabled={!canEdit}
                value={stageAt(i).title}
                onChange={(ev) => setStage(i, { title: ev.target.value })}
              />
              <Textarea
                aria-label={`Warning ${i + 1} text`}
                rows={3}
                maxLength={700}
                disabled={!canEdit}
                value={stageAt(i).text}
                onChange={(ev) => setStage(i, { text: ev.target.value })}
              />
              <Button
                size="sm"
                variant="secondary"
                className="w-fit"
                onClick={() => setPreview(i + 1)}
              >
                Preview warning {i + 1}
              </Button>
            </fieldset>
          ))}
          {(
            [
              ['suspendedTitle', 'Suspension heading', false],
              ['suspendedText', 'Suspension text', true],
              ['repeatTitle', 'Second suspension heading', false],
              ['repeatText', 'Second suspension text', true],
              ['disabledTitle', 'Disabled account heading', false],
              ['disabledText', 'Disabled account text', true],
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
      {preview ? (
        <BlockWarning
          block={{
            ...sample,
            warning: { id: '', number: preview, of: e.warnings, mustAcknowledge: false },
          }}
          onClose={() => setPreview(0)}
        />
      ) : null}
    </>
  );
}

const LANGS = [
  ['eng', 'English'],
  ['hin', 'Hindi'],
  ['ara', 'Arabic'],
] as const;

/** "Suspended by SampConnect": what other people see of a restricted account, and who is told. */
export function VisibilitySection({ s, set, canEdit }: Props) {
  const v = s.visibility;
  const put = (x: Partial<SafetySettings['visibility']>) =>
    set({ ...s, visibility: { ...v, ...x } });
  const num = (k: 'days' | 'liftedDays', label: string, min: number, max: number) => (
    <Input
      type="number"
      min={min}
      max={max}
      aria-label={label}
      disabled={!canEdit || !v.enabled}
      className="h-9 w-20"
      value={v[k]}
      onChange={(ev) =>
        put({ [k]: Math.min(max, Math.max(min, Math.round(Number(ev.target.value)) || min)) })
      }
    />
  );
  const row = 'flex flex-wrap items-center gap-2 text-meta text-text-muted';
  return (
    <section
      className="grid gap-3 rounded-xl border border-border bg-surface p-4"
      data-testid="safety-visibility"
    >
      <div>
        <p className="text-label text-text">Suspended by SampConnect</p>
        <p className="text-meta text-text-muted">
          Colleagues, contacts and people in the same chats see that an account is restricted, never
          why. A reason is shown only when a Console Admin approves it for that account.
        </p>
      </div>
      <label className="flex items-center gap-2 text-meta text-text">
        <Switch
          size="sm"
          disabled={!canEdit}
          checked={v.enabled}
          onChange={(enabled) => put({ enabled })}
          label="Show the status of restricted accounts"
        />
        Show the status of restricted accounts
      </label>
      <label className="flex items-center gap-2 text-meta text-text">
        <Switch
          size="sm"
          disabled={!canEdit || !v.enabled}
          checked={v.notify}
          onChange={(notify) => put({ notify })}
          label="Tell the people who recently wrote with the person"
        />
        Tell the people who recently wrote with the person, when it starts and when it ends
      </label>
      <p className={row}>
        “Recently” means the last {num('days', 'Days that count as recently', 1, 365)} days.
        “Restriction Lifted” stays for {num('liftedDays', 'Days “Restriction Lifted” stays', 0, 60)}{' '}
        days.
      </p>
    </section>
  );
}

/** Pictures, videos, voice messages and documents (docs/safety.md → Pictures, videos and files). */
/** "Your Safety Matters": what the people it was meant for see, and when moderators hear of it. */
export function ProtectionSection({ s, set, canEdit }: Props) {
  const p = s.protection;
  const [preview, setPreview] = React.useState<SafetyNoticeLook | null>(null);
  const put = (x: Partial<SafetySettings['protection']>) =>
    set({ ...s, protection: { ...p, ...x } });
  const num = (
    k: 'maxRecipients' | 'repeatMinutes' | 'targetingCount' | 'targetingDays',
    min: number,
    max: number,
  ) => (
    <Input
      type="number"
      min={min}
      max={max}
      aria-label={k}
      disabled={!canEdit || !p.enabled}
      className="h-9 w-20"
      value={p[k]}
      onChange={(ev) =>
        put({ [k]: Math.min(max, Math.max(min, Math.round(Number(ev.target.value)) || min)) })
      }
    />
  );
  const row = 'flex flex-wrap items-center gap-2 text-meta text-text-muted';
  return (
    <section
      className="grid gap-3 rounded-xl border border-border bg-surface p-4"
      data-testid="safety-protection"
    >
      <div>
        <p className="text-label text-text">Your Safety Matters</p>
        <p className="text-meta text-text-muted">
          When something is blocked, the people it was meant for learn who sent it, never what it
          said, and can block or report that person themselves.
        </p>
      </div>
      <label className="flex items-center gap-2 text-meta text-text">
        <Switch
          size="sm"
          disabled={!canEdit}
          checked={p.enabled}
          onChange={(enabled) => put({ enabled })}
          label="Tell the people it was meant for"
        />
        Tell the people it was meant for
      </label>
      <label className="flex items-center gap-2 text-meta text-text">
        <Switch
          size="sm"
          disabled={!canEdit || !p.enabled}
          checked={p.groupAdmins}
          onChange={(groupAdmins) => put({ groupAdmins })}
          label="Let people also tell the admins of their group"
        />
        Let people also tell the admins of their group
      </label>
      <p className={row}>
        Attempts within {num('repeatMinutes', 1, 1440)} minutes share one notice. In chats with more
        than {num('maxRecipients', 1, 1000)} people nobody is told one by one.
      </p>
      <p className={row}>
        Moderators are told after {num('targetingCount', 2, 50)} attempts against the same person in{' '}
        {num('targetingDays', 1, 365)} days.
      </p>
      <label className={row}>
        Look
        <select
          className={selectCls}
          disabled={!canEdit || !p.enabled}
          value={p.look}
          onChange={(e) => put({ look: e.target.value as typeof p.look })}
        >
          <option value="auto">Picked by what was hidden</option>
          {SAFETY_NOTICE_LOOKS.map((l) => (
            <option key={l} value={l}>
              {SAFETY_NOTICE_LOOK_LABELS[l]}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-2">
        <Input
          aria-label="Title of the notice"
          disabled={!canEdit || !p.enabled}
          maxLength={80}
          value={p.title}
          onChange={(e) => put({ title: e.target.value })}
        />
        <Textarea
          aria-label="Text of the notice"
          rows={3}
          disabled={!canEdit || !p.enabled}
          maxLength={500}
          value={p.text}
          onChange={(e) => put({ text: e.target.value })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-meta text-text-muted">See it:</span>
        {SAFETY_NOTICE_LOOKS.map((l) => (
          <Button key={l} size="sm" variant="secondary" onClick={() => setPreview(l)}>
            {SAFETY_NOTICE_LOOK_LABELS[l]}
          </Button>
        ))}
      </div>
      {preview ? (
        <ProtectionPreview
          look={preview}
          title={p.title}
          text={p.text}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </section>
  );
}

export function MediaSection({ s, set, canEdit }: Props) {
  const api = useSafetyApi();
  const { data } = useLoad<SafetyOverview>(() => api.overview(), [api]);
  const m = s.media;
  const put = (p: Partial<SafetySettings['media']>) => set({ ...s, media: { ...m, ...p } });
  const have = data?.media;
  const on = (
    k: 'enabled' | 'readText' | 'documents' | 'speech' | 'skinHold' | 'holdUnchecked',
    text: string,
  ) => (
    <label className="flex items-start gap-2 text-meta text-text">
      <Switch
        size="sm"
        disabled={!canEdit || (k !== 'enabled' && !m.enabled)}
        checked={m[k]}
        onChange={(v) => put({ [k]: v })}
        label={text}
      />
      {text}
    </label>
  );
  const num = (k: 'frameSeconds' | 'maxFrames' | 'skinPercent', min: number, max: number) => (
    <Input
      type="number"
      min={min}
      max={max}
      aria-label={k}
      disabled={!canEdit || !m.enabled}
      className="h-9 w-20"
      value={m[k]}
      onChange={(ev) =>
        put({ [k]: Math.min(max, Math.max(min, Math.round(Number(ev.target.value)) || min)) })
      }
    />
  );
  return (
    <section
      className="grid gap-3 rounded-xl border border-border bg-surface p-4"
      data-testid="safety-media"
    >
      <div>
        <p className="text-label text-text">Pictures, videos, voice and documents</p>
        <p className="text-meta text-text-muted">
          Checked on your own server before anyone else can open them. The check reads words. It
          can’t understand what a picture shows, so unclear files wait in the review queue, and
          files you block there are recognised when someone sends them again.
        </p>
      </div>
      {have ? (
        <p className="text-meta text-text-muted">
          On this server: reading pictures{' '}
          {have.languages.length ? `(${have.languages.join(', ')})` : 'is not installed'} · videos{' '}
          {have.video ? 'ready' : 'not installed'} · PDF {have.pdf ? 'ready' : 'not installed'}
        </p>
      ) : null}
      <div className="grid gap-2 lg:grid-cols-2">
        {on('enabled', 'Check files before they are delivered')}
        {on('readText', 'Read the words inside pictures and video frames')}
        {on('documents', 'Read PDF, Word, Excel, PowerPoint and text files')}
        {on('speech', 'Listen to voice and video when a speech-to-text server is connected')}
        {on('skinHold', 'Hold pictures that are mostly skin-coloured for a person (a rough guess)')}
        {on('holdUnchecked', 'Hold files that could not be checked, instead of delivering them')}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-meta text-text-muted">
        One video frame every {num('frameSeconds', 1, 120)} seconds, at most{' '}
        {num('maxFrames', 1, 200)} frames. Hold from {num('skinPercent', 30, 95)} % skin colour.
      </div>
      <div className="flex flex-wrap items-center gap-3 text-meta text-text">
        Read pictures in
        {LANGS.map(([k, l]) => (
          <label key={k} className="flex items-center gap-1.5">
            <input
              type="checkbox"
              disabled={!canEdit || !m.enabled}
              checked={m.languages.includes(k)}
              onChange={(ev) => {
                const next = ev.target.checked
                  ? [...m.languages, k]
                  : m.languages.filter((x) => x !== k);
                if (next.length) put({ languages: next });
              }}
            />
            {l}
          </label>
        ))}
      </div>
    </section>
  );
}
