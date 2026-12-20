'use client';
import * as React from 'react';
import { AlertTriangle, CheckCircle2, Mic, Plug } from 'lucide-react';
import {
  DEFAULT_CALL_RECORDING_RULES,
  type CallRecordingRules,
  type CallRecordingRulesView,
} from '@sampledge/contracts';
import { Button, StateView, cn, useToast } from '@sampledge/ui';
import { useCallRecordsApi } from '@/lib/call-records';
import type { ModuleId } from './modules';

/**
 * Settings → Workspace → Call recording (docs/call-records.md). The owner (or a super admin with
 * recordings.manage / tenant.manage) decides whether calls can be recorded, who may start a
 * recording, how consent works, transcripts, who sees recordings and how long they are kept.
 * The API refuses everyone else.
 */
export function CallRecordingSettings({ onOpenModule }: { onOpenModule?: (m: ModuleId) => void }) {
  const api = useCallRecordsApi();
  const { toast } = useToast();
  const [view, setView] = React.useState<CallRecordingRulesView | null>(null);
  const [rules, setRules] = React.useState<CallRecordingRules>(DEFAULT_CALL_RECORDING_RULES);
  const [fileDays, setFileDays] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    api
      .rules()
      .then((v) => {
        setView(v);
        setRules(v.rules);
        setFileDays(v.fileRetentionDays);
      })
      .catch((e: Error) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error)
    return <StateView state="error" title="Couldn’t load recording settings" description={error} />;
  if (!view) return <StateView state="loading" title="Loading recording settings" />;

  const set = <K extends keyof CallRecordingRules>(k: K, v: CallRecordingRules[K]) =>
    setRules((r) => ({ ...r, [k]: v }));
  const dirty =
    JSON.stringify(rules) !== JSON.stringify(view.rules) || fileDays !== view.fileRetentionDays;

  const save = async () => {
    setSaving(true);
    try {
      const v = await api.saveRules(rules, fileDays);
      setView(v);
      setRules(v.rules);
      setFileDays(v.fileRetentionDays);
      toast({ title: 'Call recording settings saved', tone: 'success' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="min-w-0 flex-1 overflow-y-auto" data-testid="call-recording-settings">
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
        <header className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <Mic className="size-5" />
          </span>
          <div>
            <h1 className="font-display text-h2 text-text">Call recording</h1>
            <p className="text-meta text-text-muted">
              Recordings, transcripts and notes of voice and video calls. People always see when a
              call is recorded, and only people who were in the call can open it.
            </p>
          </div>
        </header>

        <div className="grid gap-2 sm:grid-cols-2">
          <Health
            ok={view.transcriptionConfigured}
            good="Speech-to-text is set up"
            bad="Speech-to-text isn’t set up yet"
            hint={
              view.transcriptionConfigured
                ? 'Transcripts are made on your own server after each call.'
                : 'Recordings still work. Transcripts wait and are made once you add it.'
            }
            action={
              !view.transcriptionConfigured && onOpenModule ? (
                <Button size="sm" variant="secondary" onClick={() => onOpenModule('integrations')}>
                  <Plug /> Integrations → AI
                </Button>
              ) : null
            }
          />
          <Health
            ok={view.serverRecorder && view.serverRecorderLast?.ok !== false}
            good="Server recorder is set up"
            bad={view.serverRecorder ? 'Server recorder needs attention' : 'No server recorder'}
            hint={
              view.serverRecorder
                ? view.serverRecorderLast && !view.serverRecorderLast.ok
                  ? `Last server recording failed (${new Date(view.serverRecorderLast.at).toLocaleString()}): ${view.serverRecorderLast.error ?? ''}`
                  : `Every recording is made on your server, so it keeps going when anyone reloads, drops off or leaves, and phones can record too.${view.serverRecorderLast ? ` Last server recording worked (${new Date(view.serverRecorderLast.at).toLocaleString()}).` : ''}`
                : 'Recordings are made by the browser of the person who presses Record (they stop if that tab closes; what was sent is kept). Phones need the server recorder.'
            }
          />
        </div>

        <Section title="Recording">
          <Toggle
            label="Allow call recording"
            hint="Off: nobody can record calls. Existing recordings stay."
            on={rules.enabled}
            onChange={(v) => set('enabled', v)}
            testId="rec-enabled"
          />
          <Choice
            label="Who can start a recording"
            value={rules.whoCanRecord}
            onChange={(v) => set('whoCanRecord', v)}
            options={[
              ['everyone', 'Anyone in the call'],
              ['hosts', 'Hosts (who started the call, chat owners and moderators)'],
              ['admins', 'Workspace admins only'],
            ]}
          />
          <Choice
            label="Consent"
            value={rules.consent}
            onChange={(v) => set('consent', v)}
            options={[
              ['ask', 'Ask everyone first: recording starts once all people in the call allow it'],
              ['notify', 'Notify: recording starts at once and everyone sees a clear banner'],
            ]}
          />
          <NumberField
            label="Longest recording"
            suffix="minutes"
            min={5}
            max={1440}
            value={rules.maxMinutes}
            onChange={(v) => set('maxMinutes', v ?? DEFAULT_CALL_RECORDING_RULES.maxMinutes)}
          />
        </Section>

        <Section title="Transcripts">
          <Toggle
            label="Make transcripts"
            hint="Speech to text with speaker names and times, made on your own speech-to-text server."
            on={rules.transcription}
            onChange={(v) => set('transcription', v)}
            testId="rec-transcription"
          />
        </Section>

        <Section title="Call notes">
          <Choice
            label="Who can edit shared notes"
            value={rules.sharedNotesEdit}
            onChange={(v) => set('sharedNotesEdit', v)}
            options={[
              [
                'participants',
                'Everyone who was in the call (each change is kept in the note’s history)',
              ],
              ['author', 'Only the person who wrote the note'],
            ]}
          />
          <p className="text-meta text-text-subtle">
            Private notes are only ever seen and edited by the person who wrote them.
          </p>
        </Section>

        <Section title="Access and keeping">
          <Choice
            label="Who can open a recording"
            value={rules.visibility}
            onChange={(v) => set('visibility', v)}
            options={[
              ['participants', 'Only people who were in the call'],
              ['conversation', 'Everyone in the chat the call belongs to'],
            ]}
          />
          <Choice
            label="Who can download recordings, transcripts and notes"
            value={rules.whoCanDownload}
            onChange={(v) => set('whoCanDownload', v)}
            options={[
              ['viewers', 'Everyone who can open the recording'],
              ['recorder', 'Who recorded it, chat owners and moderators, recording admins'],
              ['admins', 'Recording admins only'],
            ]}
          />
          <Choice
            label="Who can share a recording with people who weren’t in the call"
            value={rules.whoCanShare}
            onChange={(v) => set('whoCanShare', v)}
            options={[
              ['recorder', 'Who recorded it, chat owners and moderators, recording admins'],
              ['viewers', 'Anyone who was in the call'],
              ['admins', 'Recording admins only'],
              ['nobody', 'Nobody'],
            ]}
          />
          <p className="text-meta text-text-subtle">
            Playing in the app is always allowed for people who can open a recording. Downloads,
            shares and deletes are in each recording’s access history.
          </p>
          <NumberField
            label="Delete recording files after"
            suffix="days (empty = keep)"
            min={1}
            max={3650}
            value={fileDays}
            onChange={setFileDays}
          />
          <NumberField
            label="Delete transcripts after"
            suffix="days (empty = keep)"
            min={1}
            max={3650}
            value={rules.transcriptRetentionDays}
            onChange={(v) => set('transcriptRetentionDays', v)}
          />
          <NumberField
            label="Delete call notes after"
            suffix="days (empty = keep)"
            min={1}
            max={3650}
            value={rules.noteRetentionDays}
            onChange={(v) => set('noteRetentionDays', v)}
          />
          <p className="text-meta text-text-subtle">
            Recordings under a legal hold are never deleted. Without a time limit, notes are kept
            until their author deletes them. Every open, download and delete is in each recording’s
            access history.
          </p>
        </Section>

        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-border bg-bg/90 py-3 backdrop-blur">
          <Button
            variant="ghost"
            disabled={!dirty || saving}
            onClick={() => {
              setRules(view.rules);
              setFileDays(view.fileRetentionDays);
            }}
          >
            Undo changes
          </Button>
          <Button
            disabled={!dirty}
            loading={saving}
            onClick={() => void save()}
            data-testid="rec-save"
          >
            Save
          </Button>
        </div>
      </div>
    </main>
  );
}

function Health({
  ok,
  good,
  bad,
  hint,
  action,
}: {
  ok: boolean;
  good: string;
  bad: string;
  hint: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-1.5 rounded-lg border p-3',
        ok ? 'border-success/40 bg-success/10' : 'border-warning/40 bg-warning/10',
      )}
    >
      <p className="flex items-center gap-1.5 text-label font-semibold text-text">
        {ok ? (
          <CheckCircle2 className="size-4 text-success" />
        ) : (
          <AlertTriangle className="size-4 text-warning" />
        )}
        {ok ? good : bad}
      </p>
      <p className="text-meta text-text-muted">{hint}</p>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4">
      <h2 className="text-[11px] font-semibold uppercase tracking-wider text-text-subtle">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Toggle({
  label,
  hint,
  on,
  onChange,
  testId,
}: {
  label: string;
  hint: string;
  on: boolean;
  onChange: (v: boolean) => void;
  testId?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span>
        <span className="block text-label text-text">{label}</span>
        <span className="block text-meta text-text-muted">{hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 size-5 shrink-0 accent-[var(--sc-color-accent)]"
        data-testid={testId}
      />
    </label>
  );
}

function Choice<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-label text-text">{label}</legend>
      {options.map(([v, text]) => (
        <label
          key={v}
          className="flex min-h-7 cursor-pointer items-center gap-2.5 text-meta text-text-muted"
        >
          <input
            type="radio"
            checked={value === v}
            onChange={() => onChange(v)}
            className="size-5 shrink-0 accent-[var(--sc-color-accent)]"
          />
          <span className={cn(value === v && 'text-text')}>{text}</span>
        </label>
      ))}
    </fieldset>
  );
}

function NumberField({
  label,
  suffix,
  min,
  max,
  value,
  onChange,
}: {
  label: string;
  suffix: string;
  min: number;
  max: number;
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <label className="flex flex-wrap items-center gap-2">
      <span className="min-w-48 text-label text-text">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={value ?? ''}
        onChange={(e) => {
          const n = e.target.value === '' ? null : Math.round(Number(e.target.value));
          onChange(n === null || Number.isNaN(n) ? null : Math.min(max, Math.max(min, n)));
        }}
        className="h-9 w-28 rounded-md border border-border bg-surface px-2 text-label text-text focus:outline-none focus:ring-2 focus:ring-accent"
      />
      <span className="text-meta text-text-muted">{suffix}</span>
    </label>
  );
}
