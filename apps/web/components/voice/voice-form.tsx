'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Building2,
  Globe2,
  LifeBuoy,
  Lock,
  Send,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import {
  VOICE_ISSUES,
  VOICE_KIND_INFO,
  VOICE_PRIORITIES,
  VOICE_PRIORITY_LABELS,
  VOICE_SECTIONS,
  VOICE_STATUS_LABELS,
  VOICE_TITLE_MAX,
  uuidv7,
  type VoiceDevice,
  type VoiceHome,
  type VoiceIssueType,
  type VoiceKind,
  type VoicePage,
  type VoicePriority,
  type VoiceRoute,
  type VoiceSummary,
} from '@sampledge/contracts';
import { Button, Field, Input, cn } from '@sampledge/ui';
import { useEngine } from '@/lib/engine';
import { usePendingVoice, useVoice, useVoiceActions, useVoiceFiles } from '@/lib/voice';
import { Confetti } from '../games/celebrate';
import { KIND_LOOK, KindTile, SELECT, VoiceEditor, VoiceFilePicker, chip } from './voice-ui';

/** What this browser says about itself. Read only when the person asks for it. */
function readDevice(): VoiceDevice {
  const ua = navigator.userAgent;
  const pick = (list: [RegExp, string][]) => {
    for (const [re, name] of list) {
      const m = re.exec(ua);
      if (m) return m[1] ? `${name} ${m[1].replace(/_/g, '.')}` : name;
    }
    return null;
  };
  return {
    browser: pick([
      [/Edg\/(\d+)/, 'Edge'],
      [/OPR\/(\d+)/, 'Opera'],
      [/Firefox\/(\d+)/, 'Firefox'],
      [/Chrome\/(\d+)/, 'Chrome'],
      [/Version\/(\d+).*Safari/, 'Safari'],
    ]),
    os: pick([
      [/Windows NT ([\d.]+)/, 'Windows'],
      [/Android ([\d.]+)/, 'Android'],
      [/(?:iPhone|iPad).*OS ([\d_]+)/, 'iOS'],
      [/Mac OS X ([\d_]+)/, 'macOS'],
      [/Linux/, 'Linux'],
    ]),
    device: /Mobi|Android/.test(ua) ? 'Phone or tablet' : 'Computer',
    screen: `${window.innerWidth} × ${window.innerHeight}`,
    appVersion: process.env.NEXT_PUBLIC_BUILD_ID || null,
  };
}
const DEVICE_LABEL: Record<keyof VoiceDevice, string> = {
  browser: 'Browser',
  os: 'System',
  device: 'Device',
  screen: 'Window size',
  appVersion: 'App version',
};

interface Draft {
  kind: VoiceKind;
  categoryId: string | null;
  title: string;
  body: string;
}

/**
 * One form for every kind of submission. Only a title and a few words are needed; the rest is
 * optional and folded away. `compact` is the shortcut in the header.
 */
export function VoiceForm({
  home,
  kind: startKind,
  sectionId: startSection = null,
  featureId = null,
  compact = false,
  onBack,
  onOpen,
  onDone,
}: {
  home: VoiceHome;
  kind: VoiceKind;
  sectionId?: string | null;
  featureId?: string | null;
  compact?: boolean;
  onBack?: () => void;
  /** Open the submission that was just made. */
  onOpen: (id: string) => void;
  onDone?: () => void;
}) {
  const { db, state } = useEngine();
  const actions = useVoiceActions();
  const [kind, setKind] = React.useState(startKind);
  const [route, setRoute] = React.useState<VoiceRoute>(
    home.rules.platform?.canSubmit === false && home.routes.includes('org') ? 'org' : 'platform',
  );
  const rules = home.rules[route]!;
  const categories = rules.categories.filter((c) => c.kind === kind);
  const [chosen, setCategory] = React.useState<string | null>(null);
  const categoryId = categories.find((c) => c.id === chosen)?.id ?? categories[0]?.id ?? null;
  const [title, setTitle] = React.useState('');
  const [body, setBody] = React.useState('');
  const [sectionId, setSection] = React.useState(startSection ?? '');
  const [priority, setPriority] = React.useState<VoicePriority>('normal');
  const [issueType, setIssue] = React.useState<VoiceIssueType | ''>('');
  const [errorText, setErrorText] = React.useState('');
  const [device, setDevice] = React.useState<VoiceDevice | null>(null);
  const [share, setShare] = React.useState<'private' | 'named' | 'anonymous'>('private');
  const [tried, setTried] = React.useState(false);
  const [sent, setSent] = React.useState<{ clientId: string; title: string } | null>(null);
  const [sending, setSending] = React.useState(false);
  const files = useVoiceFiles('mine', route);
  const kinds = (Object.keys(VOICE_KIND_INFO) as VoiceKind[]).filter((k) =>
    rules.categories.some((c) => c.kind === k),
  );

  // Words are kept on this device until they are sent, so closing by mistake loses nothing.
  const draftKey = compact ? 'voice:draft:quick' : 'voice:draft';
  const loaded = React.useRef(false);
  React.useEffect(() => {
    let on = true;
    void db.meta.get(draftKey).then((row) => {
      const d = row?.value as Draft | undefined;
      if (on && d && d.kind === startKind) {
        setTitle((v) => v || d.title);
        setBody((v) => v || d.body);
        setCategory((v) => v ?? d.categoryId);
      }
      loaded.current = true;
    });
    return () => {
      on = false;
    };
  }, [db, draftKey, startKind]);
  React.useEffect(() => {
    if (!loaded.current || sent) return;
    const id = setTimeout(() => {
      const d: Draft = { kind, categoryId: chosen, title, body };
      void (title || body ? db.meta.put({ key: draftKey, value: d }) : db.meta.delete(draftKey));
    }, 400);
    return () => clearTimeout(id);
  }, [db, draftKey, kind, chosen, title, body, sent]);

  const issue = kind === 'issue';
  const sharable = (kind === 'idea' || kind === 'kudos') && home.ideas;
  const needBody = kind !== 'kudos';
  const badTitle = title.trim().length < 3;
  const badBody = needBody && !body.trim();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (badTitle || badBody || !categoryId || files.busy || sending) return;
    setSending(true);
    const clientId = uuidv7();
    await actions.send(
      {
        categoryId,
        title: title.trim(),
        body: body.trim(),
        route,
        sectionId: sectionId || null,
        featureId,
        priority,
        issueType: issue && issueType ? issueType : null,
        errorText: issue && errorText.trim() ? errorText.trim() : null,
        device: issue ? device : null,
        attachmentIds: files.ids,
        share: sharable ? share : 'private',
      },
      clientId,
    );
    void db.meta.delete(draftKey);
    setSent({ clientId, title: title.trim() });
  };

  if (sent)
    return (
      <VoiceSent
        clientId={sent.clientId}
        title={sent.title}
        kind={kind}
        responseTime={rules.responseTime}
        onOpen={onOpen}
        onAgain={() => {
          setTitle('');
          setBody('');
          setErrorText('');
          setDevice(null);
          setShare('private');
          files.clear();
          setTried(false);
          setSending(false);
          setSent(null);
        }}
        onDone={onDone ?? onBack}
      />
    );

  const look = KIND_LOOK[kind];
  return (
    <form onSubmit={submit} noValidate data-testid="voice-form" className="space-y-5">
      {!compact ? (
        <div className="flex items-center gap-3">
          {onBack ? (
            <Button type="button" variant="ghost" size="icon" aria-label="Back" onClick={onBack}>
              <ArrowLeft className="rtl:rotate-180" />
            </Button>
          ) : null}
          <KindTile kind={kind} />
          <div className="min-w-0">
            <h2 className="text-h2 text-text">{VOICE_KIND_INFO[kind].action}</h2>
            <p className="text-label font-normal text-text-muted">{VOICE_KIND_INFO[kind].hint}</p>
          </div>
        </div>
      ) : null}

      <div role="radiogroup" aria-label="What is it?" className="flex flex-wrap gap-2">
        {kinds.map((k) => {
          const Icon = KIND_LOOK[k].icon;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={cn(chip(kind === k), 'inline-flex items-center gap-1.5')}
              style={
                kind === k
                  ? {
                      background: `linear-gradient(120deg, ${look.from}, ${look.to})`,
                      color: '#fff',
                      borderColor: 'transparent',
                    }
                  : undefined
              }
            >
              <Icon className="size-4" aria-hidden />
              {
                {
                  feedback: 'Feedback',
                  question: 'Question',
                  idea: 'Idea',
                  issue: 'Problem',
                  kudos: 'Thank you',
                }[k]
              }
            </button>
          );
        })}
      </div>

      {home.routes.length > 1 ? (
        <fieldset>
          <legend className="mb-1.5 text-label text-text">Who should get it?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ['platform', LifeBuoy, 'SampConnect team', 'About the app itself'],
                [
                  'org',
                  Building2,
                  home.me.workspace ?? 'My workspace',
                  'Your own admins, about your workspace',
                ],
              ] as const
            ).map(([id, Icon, name, hint]) => (
              <label
                key={id}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors focus-within:outline-2 focus-within:outline-accent',
                  route === id
                    ? 'border-accent bg-accent-soft'
                    : 'border-border hover:border-border-strong',
                  !home.rules[id]?.canSubmit && 'cursor-not-allowed opacity-50',
                )}
              >
                <input
                  type="radio"
                  name="voice-route"
                  className="sr-only"
                  checked={route === id}
                  disabled={!home.rules[id]?.canSubmit}
                  onChange={() => setRoute(id)}
                />
                <Icon className="size-5 shrink-0 text-accent" aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate text-label text-text">{name}</span>
                  <span className="block text-meta text-text-muted">
                    {home.rules[id]?.canSubmit ? hint : 'Not taking submissions right now'}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <Field
        label="Title"
        htmlFor="voice-title"
        error={tried && badTitle ? 'Give it a short title (at least 3 letters)' : undefined}
      >
        <Input
          id="voice-title"
          value={title}
          maxLength={VOICE_TITLE_MAX}
          aria-invalid={tried && badTitle}
          placeholder={
            {
              feedback: 'e.g. The new calendar feels great',
              question: 'e.g. How do I record a meeting?',
              idea: 'e.g. Dark mode for the calendar',
              issue: 'e.g. Messages overlap on a small screen',
              kudos: 'e.g. Thank you for the quick help',
            }[kind]
          }
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>
      <div>
        <label htmlFor="voice-body" className="mb-1.5 block text-label text-text">
          {issue ? 'What happened?' : needBody ? 'Tell us more' : 'Anything to add? (optional)'}
        </label>
        <VoiceEditor
          id="voice-body"
          label="Description"
          value={body}
          onChange={setBody}
          rows={compact ? 4 : 6}
          tools={!compact}
          invalid={tried && badBody}
          placeholder={
            issue
              ? 'What did you do, what did you expect, and what did you see instead?'
              : 'Write as much or as little as you like.'
          }
        />
        {tried && badBody ? (
          <p role="alert" className="mt-1.5 text-meta text-danger">
            Add a few words so the team understands it
          </p>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" htmlFor="voice-category">
          <select
            id="voice-category"
            className={SELECT}
            value={categoryId ?? ''}
            onChange={(e) => setCategory(e.target.value)}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Part of the app (optional)" htmlFor="voice-section">
          <select
            id="voice-section"
            className={SELECT}
            value={sectionId}
            onChange={(e) => setSection(e.target.value)}
          >
            <option value="">Not sure</option>
            {VOICE_SECTIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        {issue ? (
          <Field label="Kind of problem (optional)" htmlFor="voice-issue">
            <select
              id="voice-issue"
              className={SELECT}
              value={issueType}
              onChange={(e) => setIssue(e.target.value as VoiceIssueType | '')}
            >
              <option value="">Choose one</option>
              {VOICE_ISSUES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {!compact || issue ? (
          <Field label="How important is it?" htmlFor="voice-priority">
            <select
              id="voice-priority"
              className={SELECT}
              value={priority}
              onChange={(e) => setPriority(e.target.value as VoicePriority)}
            >
              {VOICE_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {VOICE_PRIORITY_LABELS[p]}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>

      {issue ? (
        <div className="space-y-3">
          <Field label="Exact error message (optional)" htmlFor="voice-error">
            <Input
              id="voice-error"
              value={errorText}
              maxLength={1000}
              placeholder="Copy what the screen said"
              onChange={(e) => setErrorText(e.target.value)}
            />
          </Field>
          <div className="rounded-xl border border-border p-3">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                className="mt-1 size-4 accent-[var(--sc-color-accent)]"
                checked={!!device}
                onChange={(e) => setDevice(e.target.checked ? readDevice() : null)}
              />
              <span className="text-label font-normal text-text">
                Add details about my device
                <span className="block text-meta text-text-muted">
                  Off unless you tick it. You see everything that is added; it never includes
                  passwords or messages.
                </span>
              </span>
            </label>
            {device ? (
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 ps-6.5 text-meta">
                {(Object.keys(DEVICE_LABEL) as (keyof VoiceDevice)[])
                  .filter((k) => device[k])
                  .map((k) => (
                    <React.Fragment key={k}>
                      <dt className="text-text-muted">{DEVICE_LABEL[k]}</dt>
                      <dd className="text-text">{device[k]}</dd>
                    </React.Fragment>
                  ))}
              </dl>
            ) : null}
          </div>
        </div>
      ) : null}

      {state.online ? (
        <VoiceFilePicker files={files} rules={rules.files} recording />
      ) : (
        <p className="text-meta text-text-muted">
          You’re offline. You can send this now and it goes out when you’re back; files need a
          connection.
        </p>
      )}

      {sharable ? (
        <fieldset data-testid="voice-share">
          <legend className="mb-1.5 text-label text-text">Who can see it?</legend>
          <div className="space-y-2">
            {(
              [
                ['private', Lock, 'Only me and the team', 'Nothing is shown to anyone else.'],
                [
                  'named',
                  Globe2,
                  'May go to IdeaSphere with my name',
                  'Others can support and discuss it.',
                ],
                [
                  'anonymous',
                  UserRound,
                  'May go to IdeaSphere without my name',
                  'Others see “Anonymous”. The team still sees who sent it.',
                ],
              ] as const
            ).map(([id, Icon, name, hint]) => (
              <label
                key={id}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 focus-within:outline-2 focus-within:outline-accent',
                  share === id ? 'border-accent bg-accent-soft' : 'border-border',
                )}
              >
                <input
                  type="radio"
                  name="voice-share"
                  className="sr-only"
                  checked={share === id}
                  onChange={() => setShare(id)}
                />
                <Icon className="size-4 shrink-0 text-accent" aria-hidden />
                <span>
                  <span className="block text-label text-text">{name}</span>
                  <span className="block text-meta text-text-muted">{hint}</span>
                </span>
              </label>
            ))}
          </div>
          {share !== 'private' ? (
            <p className="mt-2 text-meta text-text-muted">
              The team checks it first. Files, replies, email addresses and phone numbers never go
              public.
            </p>
          ) : null}
        </fieldset>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <p className="flex min-w-0 flex-1 basis-60 items-start gap-2 text-meta text-text-muted">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <span>
            Sent as {home.me.name}
            {compact ? '' : ` (${home.me.email})`}
            {home.me.workspace && !compact ? `, ${home.me.workspace}` : ''}
            {home.me.department && !compact ? `, ${home.me.department}` : ''}
            {compact
              ? ''
              : `, ${new Date().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`}
            . Only the team you chose can read it.
          </span>
        </p>
        <Button type="submit" loading={sending || files.busy}>
          <Send aria-hidden /> {files.busy ? 'Uploading files' : 'Send'}
        </Button>
      </div>
    </form>
  );
}

/** The celebration. The reference shows as soon as the server has it. */
export function VoiceSent({
  clientId,
  title,
  kind,
  responseTime,
  onOpen,
  onAgain,
  onDone,
}: {
  clientId: string;
  title: string;
  kind: VoiceKind;
  responseTime: string | null;
  onOpen: (id: string) => void;
  onAgain: () => void;
  onDone?: () => void;
}) {
  const pending = usePendingVoice().find((a) => a.key === `voice|new|${clientId}`);
  const list = useVoice<VoicePage<VoiceSummary>>('/v1/voice/submissions?status=all');
  const saved = list.data?.items.find((s) => s.clientId === clientId) ?? null;
  const refresh = list.refresh;
  const gone = !pending;
  React.useEffect(() => {
    if (gone && !saved) void refresh();
  }, [gone, saved, refresh]);
  if (pending?.state === 'failed')
    return (
      <div role="alert" className="py-8 text-center">
        <h3 className="text-h3 text-text">This wasn’t sent</h3>
        <p className="mt-1 text-body text-text-muted">
          {pending.lastError?.message ?? 'Something went wrong.'}
        </p>
        <Button className="mt-4" onClick={onAgain}>
          Write it again
        </Button>
      </div>
    );
  return (
    <div
      data-testid="voice-sent"
      role="status"
      className="flex flex-col items-center px-2 py-6 text-center"
    >
      <Confetti pieces={60} />
      <span className="relative mb-5 flex size-20 items-center justify-center">
        <span aria-hidden className="sc-voice-ring absolute inset-0 rounded-full bg-success/40" />
        <span className="relative flex size-20 items-center justify-center rounded-full bg-success text-bg shadow-lg">
          <svg viewBox="0 0 48 48" className="size-11" fill="none" aria-hidden>
            <path
              d="M12 25l8 8 16-18"
              className="sc-voice-tick"
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </span>
      <h3 className="text-h2 text-text">Thank You for Making Samp Connect Better!</h3>
      <p className="mt-1 max-w-md text-body text-text-muted">
        {saved
          ? 'Your voice has been heard. Your submission is now safely recorded.'
          : pending
            ? 'Your words are saved on this device and go out as soon as you’re connected.'
            : 'Your voice has been heard. Fetching your reference…'}
      </p>
      <dl className="mt-5 grid w-full max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-2xl border border-border bg-surface-raised p-4 text-start text-label">
        <dt className="font-normal text-text-muted">Reference</dt>
        <dd data-testid="voice-ref" className="font-mono font-semibold text-accent">
          {saved?.ref ?? 'Coming with the connection'}
        </dd>
        <dt className="font-normal text-text-muted">Title</dt>
        <dd className="min-w-0 truncate text-text">{title}</dd>
        <dt className="font-normal text-text-muted">Category</dt>
        <dd className="text-text">{saved?.categoryLabel ?? VOICE_KIND_INFO[kind].label}</dd>
        <dt className="font-normal text-text-muted">Status</dt>
        <dd className="text-text">{VOICE_STATUS_LABELS[saved?.status ?? 'open']}</dd>
        {responseTime ? (
          <>
            <dt className="font-normal text-text-muted">Usual answer time</dt>
            <dd className="text-text">{responseTime}</dd>
          </>
        ) : null}
      </dl>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button disabled={!saved} onClick={() => saved && onOpen(saved.id)}>
          View my submission
        </Button>
        <Button variant="secondary" onClick={onAgain}>
          Send another
        </Button>
        {onDone ? (
          <Button variant="ghost" onClick={onDone}>
            Done
          </Button>
        ) : null}
      </div>
    </div>
  );
}
