'use client';
import * as React from 'react';
import {
  AlertTriangle,
  Languages,
  Mic,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
} from 'lucide-react';
import {
  KH_VOICE_AUTO,
  KH_VOICE_LANGUAGES,
  KH_VOICE_TRANSLATE_MAX,
  addVoice,
  editVoice,
  emptyVoiceNotes,
  khRoleAtLeast,
  khVoiceBase,
  khVoiceDefault,
  khVoiceDoc,
  khVoiceLanguage,
  khVoiceTitle,
  type KhDoc,
  type KhTree,
  type KhVoiceNotes,
  type KhVoiceStatus,
  type KhVoiceText,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, cn, useToast } from '@sampledge/ui';
import { apiRequest, apiUpload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { desktopApp } from '@/lib/desktop';
import { useEngine } from '@/lib/engine';
import { useKh, useKhApi, useKhCache } from '@/lib/knowledge';
import {
  BrowserListener,
  ServerListener,
  browserListens,
  browserTranslates,
  canRecord,
  installLocalSpeech,
  localSpeech,
  openTranslator,
  secure,
  voiceProblem,
  type Heard,
  type Listener,
  type VoiceProblem,
} from '@/lib/voice-notes';
import { TREE, byOrder, createKh } from './kh-items';
import type { OpenItem } from './kh-list';

const PREFS = 'sampconnect.kh.voice';
const DRAFT = 'kh-voice-draft';
interface Prefs {
  lang?: string;
  english?: boolean;
  /** Prefer this browser's recognition over the organization's server. */
  browser?: boolean;
}
const readPrefs = (): Prefs => {
  try {
    return (JSON.parse(localStorage.getItem(PREFS) ?? '{}') as Prefs | null) ?? {};
  } catch {
    return {};
  }
};
interface Draft {
  text: string;
  title: string;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const selectCls =
  'h-10 w-full rounded-md border border-border bg-surface px-2.5 text-label text-text focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-60';

type Phase = 'ready' | 'starting' | 'listening' | 'finishing' | 'paused' | 'review';

/**
 * Speak, and the words become a note (docs/knowledge-hub.md → Voice notes). Makes a new note, or
 * adds to the open one when `onInsert` is given. What was said is kept on this device until it is
 * saved or thrown away.
 */
export function VoiceDialog({
  open,
  onOpenChange,
  onSaved,
  onInsert,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSaved?: (it: OpenItem) => void;
  onInsert?: (doc: KhDoc) => void;
}) {
  // Closing while listening first stops listening, so the last words are never lost.
  const beforeClose = React.useRef<(() => boolean) | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o || !beforeClose.current?.()) onOpenChange(o);
      }}
    >
      <DialogContent
        title="Voice note"
        description="Speak, and your words become a note you can edit."
        className="w-[min(640px,calc(100vw-1rem))] max-sm:p-4"
        data-testid="kh-voice"
      >
        <VoiceBody
          beforeClose={beforeClose}
          onClose={() => onOpenChange(false)}
          onSaved={onSaved}
          onInsert={onInsert}
        />
      </DialogContent>
    </Dialog>
  );
}

function VoiceBody({
  beforeClose,
  onClose,
  onSaved,
  onInsert,
}: {
  beforeClose: React.RefObject<(() => boolean) | null>;
  onClose: () => void;
  onSaved?: (it: OpenItem) => void;
  onInsert?: (doc: KhDoc) => void;
}) {
  const api = useKhApi();
  const cache = useKhCache();
  const { getAccessToken } = useAuth();
  const { db, state } = useEngine();
  const { toast } = useToast();
  const { data: servers } = useKh<KhVoiceStatus>('/v1/knowledge/voice', { quiet: true });
  const { data: tree } = useKh<KhTree>(onInsert ? null : TREE, { quiet: true });

  const [prefs, setPrefs] = React.useState<Prefs>(readPrefs);
  const pref = (p: Prefs) =>
    setPrefs((prev) => {
      const next = { ...prev, ...p };
      try {
        localStorage.setItem(PREFS, JSON.stringify(next));
      } catch {
        /* private mode */
      }
      return next;
    });

  // ── Which way to listen ──
  const canBrowser = browserListens();
  const canServer = !!servers?.speechServer && canRecord();
  const useServer = canServer && (!canBrowser || !prefs.browser);
  const lang =
    prefs.lang === KH_VOICE_AUTO && !useServer
      ? khVoiceDefault(navigator.languages)
      : (prefs.lang ?? khVoiceDefault(navigator.languages));
  const language = khVoiceLanguage(lang);
  const foreign = lang === KH_VOICE_AUTO || khVoiceBase(lang) !== 'en';
  const [inBrowser, setInBrowser] = React.useState(false);
  React.useEffect(() => {
    let gone = false;
    setInBrowser(false);
    void browserTranslates(lang).then((v) => !gone && setInBrowser(v));
    return () => {
      gone = true;
    };
  }, [lang]);
  // The speech server writes English itself; else this browser; else the translation server.
  const canEnglish = useServer || inBrowser || !!servers?.translation;
  const english = foreign && !!prefs.english && canEnglish;
  const [local, setLocal] = React.useState<'available' | 'downloadable' | 'installing' | null>(
    null,
  );
  React.useEffect(() => {
    let gone = false;
    setLocal(null);
    if (!useServer && canBrowser)
      void localSpeech(lang).then(
        (a) => !gone && (a === 'available' || a === 'downloadable') && setLocal(a),
      );
    return () => {
      gone = true;
    };
  }, [lang, useServer, canBrowser]);

  // ── The notes ──
  const notes = React.useRef<KhVoiceNotes>(emptyVoiceNotes());
  const [text, setText] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [found, setFound] = React.useState(false);
  const put = (n: KhVoiceNotes) => {
    notes.current = n;
    setText(n.text);
  };
  const draftReady = React.useRef(false);
  React.useEffect(() => {
    void db.meta.get(DRAFT).then((r) => {
      const d = r?.value as Draft | undefined;
      if (d?.text && !notes.current.text) {
        put(emptyVoiceNotes(d.text));
        setTitle(d.title);
        setFound(true);
        setPhase((p) => (p === 'ready' ? 'review' : p));
      }
      draftReady.current = true;
    });
  }, [db]);
  React.useEffect(() => {
    if (!draftReady.current) return;
    if (text) void db.meta.put({ key: DRAFT, value: { text, title } satisfies Draft });
    else void db.meta.delete(DRAFT);
  }, [db, text, title]);

  // ── Listening ──
  const [phase, setPhase] = React.useState<Phase>('ready');
  const [interim, setInterim] = React.useState('');
  const [waiting, setWaiting] = React.useState(0);
  const [level, setLevel] = React.useState<number | null>(null);
  const [seconds, setSeconds] = React.useState(0);
  const [problem, setProblem] = React.useState<VoiceProblem | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const listener = React.useRef<Listener | null>(null);
  const chain = React.useRef<Promise<void>>(Promise.resolve());
  const gone = React.useRef(false);
  /** Listening ended with a problem: that message is the one to show. */
  const troubled = React.useRef(false);
  React.useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      listener.current?.cancel();
    };
  }, []);
  const listening = phase === 'listening';
  React.useEffect(() => {
    if (!listening) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [listening]);

  const start = async () => {
    troubled.current = false;
    setProblem(null);
    setNotice(null);
    setFound(false);
    if (!secure()) return setProblem(voiceProblem('insecure'));
    if (!useServer && !canBrowser) return setProblem(unsupported());
    if (!state.online && !(local === 'available' && !useServer))
      return setProblem(voiceProblem('offline'));
    setPhase('starting');
    listener.current?.cancel();

    // English notes: this browser when it can (nothing leaves the device), else the
    // organization's own translation server. A sentence that can't be translated is kept as said.
    let translate: ((t: string) => Promise<string>) | null = null;
    if (english && !useServer) {
      if (inBrowser)
        try {
          const t = await openTranslator(lang, (f) =>
            setNotice(f < 1 ? `Getting English ready… ${Math.round(f * 100)}%` : null),
          );
          setNotice(null);
          translate = (s) => t.translate(s);
        } catch {
          setNotice(null);
        }
      if (!translate && servers?.translation)
        translate = async (s) =>
          (
            await apiRequest<{ text: string }>('POST', '/v1/knowledge/voice/translate', {
              token: await getAccessToken(),
              body: { text: s.slice(0, KH_VOICE_TRANSLATE_MAX), target: 'en' },
            })
          ).text;
      if (!translate) setNotice('English isn’t available right now: writing what you say.');
    }
    if (gone.current) return;

    let heardLanguage = lang;
    const add = (h: Heard, written: string) => {
      put(addVoice(notes.current, h.text, { lang: written, gapMs: h.gapMs, joined: h.joined }));
      // Words that came in after a problem was solved.
      setPhase((p) => (p === 'ready' ? 'review' : p));
    };
    const events = {
      heard: (h: Heard) => {
        if (!translate) {
          const written =
            useServer && english ? 'en' : heardLanguage === KH_VOICE_AUTO ? 'en' : heardLanguage;
          chain.current = chain.current.then(() => add(h, written));
          return;
        }
        const tr = translate;
        setWaiting((n) => n + 1);
        chain.current = chain.current.then(async () => {
          try {
            add({ ...h, text: await tr(h.text) }, 'en');
          } catch {
            add(h, lang);
            setNotice('Some words couldn’t be put into English and are kept as you said them.');
          }
          setWaiting((n) => Math.max(0, n - 1));
        });
      },
      interim: setInterim,
      waiting: setWaiting,
      level: setLevel,
      failed: (p: VoiceProblem) => {
        if (gone.current) return;
        troubled.current = true;
        // Going back to the browser's usual service must be the person's own choice.
        if (p.code === 'language' && local === 'available') setLocal(null);
        setProblem(p);
        setLevel(null);
        setPhase(notes.current.text ? 'paused' : 'ready');
      },
    };
    const l: Listener = useServer
      ? new ServerListener(async (clip) => {
          const q = new URLSearchParams();
          if (lang !== KH_VOICE_AUTO) q.set('language', lang);
          if (english) q.set('to', 'en');
          const r = await apiUpload<KhVoiceText>(
            'POST',
            `/v1/knowledge/voice/transcribe?${q}`,
            clip,
            await getAccessToken(),
          );
          if (lang === KH_VOICE_AUTO && r.language) heardLanguage = r.language;
          return r.text;
        }, events)
      : new BrowserListener(lang, events, local === 'available');
    listener.current = l;
    setPhase('listening');
    await l.start();
  };

  const stop = async (to: 'paused' | 'review') => {
    setPhase('finishing');
    await listener.current?.stop();
    await chain.current;
    if (gone.current) return;
    setLevel(null);
    setInterim('');
    if (!notes.current.text) {
      setPhase('ready');
      if (!troubled.current)
        setNotice('Nothing was heard. Check that your microphone is on and speak a little closer.');
    } else setPhase(to);
  };
  const busy = phase === 'starting' || phase === 'finishing';
  beforeClose.current = () => {
    if (phase !== 'listening') return false;
    void stop('review');
    return true;
  };

  const startOver = () => {
    listener.current?.cancel();
    listener.current = null;
    put(emptyVoiceNotes());
    setTitle('');
    setSeconds(0);
    setWaiting(0);
    setProblem(null);
    setNotice(null);
    setFound(false);
    setPhase('ready');
  };

  // ── Saving ──
  const [place, setPlace] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const books = (tree?.notebooks ?? [])
    .filter((n) => khRoleAtLeast(n.role ?? 'owner', 'editor'))
    .sort(byOrder)
    .map((n) => ({
      ...n,
      sections: (tree?.sections ?? []).filter((s) => s.notebookId === n.itemId).sort(byOrder),
    }))
    .filter((n) => n.sections.length);
  const suggested = khVoiceTitle(text);
  const save = async () => {
    if (!text.trim()) return;
    setSaving(true);
    try {
      const doc = khVoiceDoc(text);
      if (onInsert) onInsert(doc);
      else {
        const section = tree?.sections.find((s) => s.itemId === place);
        const kind = section ? 'page' : 'note';
        const at = section
          ? { notebookId: section.notebookId, sectionId: section.itemId }
          : { notebookId: null, sectionId: null };
        const id = await createKh(api, cache, kind, {
          title: title.trim() || suggested,
          content: doc,
          ...at,
        });
        onSaved?.({ itemId: id, kind, ...at });
      }
      notes.current = emptyVoiceNotes();
      await db.meta.delete(DRAFT);
      draftReady.current = false;
      onClose();
      toast({ title: onInsert ? 'Added to your note' : 'Voice note made', tone: 'success' });
    } catch (e) {
      toast({
        title: 'Couldn’t make the note',
        description: `${(e as Error).message} Your words are kept here.`,
        tone: 'danger',
      });
    } finally {
      setSaving(false);
    }
  };

  const locked = listening || busy;
  const failedClips = problem && waiting > 0 && !listening && listener.current?.retry;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-meta font-semibold text-text-muted">I speak</span>
          <select
            className={selectCls}
            value={lang}
            disabled={locked}
            onChange={(e) => {
              pref({ lang: e.target.value });
              setProblem(null);
            }}
            data-testid="kh-voice-lang"
          >
            {useServer ? <option value={KH_VOICE_AUTO}>Detect automatically</option> : null}
            {(
              [
                ['india', 'Languages of India'],
                ['world', 'World languages'],
              ] as const
            ).map(([g, name]) => (
              <optgroup key={g} label={name}>
                {KH_VOICE_LANGUAGES.filter((l) => l.group === g).map((l) => (
                  <option key={l.tag} value={l.tag}>
                    {l.native === 'English' || l.native === l.name
                      ? l.name
                      : `${l.name} · ${l.native}`}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {foreign ? (
          <div>
            <span className="mb-1 flex items-center gap-1.5 text-meta font-semibold text-text-muted">
              <Languages className="size-3.5" /> Write the note in
            </span>
            <div
              role="group"
              aria-label="Write the note in"
              className="flex h-10 rounded-md border border-border bg-surface-raised p-0.5"
            >
              {[
                [false, language?.name.replace(/ \(.+\)$/, '') ?? 'The language I speak'],
                [true, 'English'],
              ].map(([v, name]) => (
                <button
                  key={String(v)}
                  type="button"
                  aria-pressed={english === v}
                  disabled={locked || (!!v && !canEnglish)}
                  onClick={() => pref({ english: v as boolean })}
                  className={cn(
                    'min-w-0 flex-1 truncate rounded px-2 text-label font-semibold disabled:opacity-60',
                    english === v
                      ? 'bg-accent text-accent-fg'
                      : 'text-text-muted enabled:hover:text-text',
                  )}
                  data-testid={v ? 'kh-voice-english' : 'kh-voice-asis'}
                >
                  {name}
                </button>
              ))}
            </div>
            {!canEnglish ? (
              <p className="mt-1 text-meta text-text-muted" data-testid="kh-voice-no-english">
                English notes from this language need Chrome on a computer, or your workspace’s
                translation server.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      {language?.varies ? (
        <p className="text-meta text-text-muted">
          Not every browser knows {language.name} yet. If yours doesn’t, you will see a message.
        </p>
      ) : null}
      {canServer && canBrowser ? (
        <label className="block">
          <span className="mb-1 block text-meta font-semibold text-text-muted">Listen with</span>
          <select
            className={selectCls}
            value={useServer ? 'server' : 'browser'}
            disabled={locked}
            onChange={(e) => pref({ browser: e.target.value === 'browser' })}
            data-testid="kh-voice-engine"
          >
            <option value="server">My workspace’s own speech server</option>
            <option value="browser">This browser (words show as you speak)</option>
          </select>
        </label>
      ) : null}

      {/* The microphone */}
      <div
        className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface-raised px-4 py-5"
        data-testid="kh-voice-stage"
        data-phase={phase}
      >
        <div className="flex items-center justify-center gap-4">
          {listening ? (
            <>
              <Round label="Pause" icon={Pause} onClick={() => void stop('paused')} />
              <span className="relative grid size-20 place-items-center">
                <span
                  aria-hidden
                  className={cn(
                    'absolute inset-0 rounded-full bg-danger/25 transition-transform duration-100',
                    level === null && 'motion-safe:animate-ping',
                  )}
                  style={level === null ? undefined : { transform: `scale(${1 + level * 0.6})` }}
                />
                <span className="relative grid size-16 place-items-center rounded-full bg-danger text-white">
                  <Mic className="size-7" aria-hidden />
                </span>
              </span>
              <Round label="Stop" icon={Square} onClick={() => void stop('review')} />
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void start()}
                disabled={busy}
                aria-label={text ? 'Go on speaking' : 'Start speaking'}
                className="grid size-16 place-items-center rounded-full bg-accent text-accent-fg shadow-md transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-accent/40 disabled:opacity-60"
                data-testid="kh-voice-start"
              >
                {phase === 'paused' ? <Play className="size-7" /> : <Mic className="size-7" />}
              </button>
              {phase === 'paused' ? (
                <Round label="Stop" icon={Square} onClick={() => setPhase('review')} />
              ) : null}
            </>
          )}
        </div>
        <p
          role="status"
          className="text-label font-semibold text-text"
          data-testid="kh-voice-status"
        >
          {phase === 'listening'
            ? 'Listening…'
            : phase === 'starting'
              ? 'Starting…'
              : phase === 'finishing'
                ? 'Writing your last words…'
                : phase === 'paused'
                  ? 'Paused. Correct the text, or go on speaking.'
                  : phase === 'review'
                    ? 'Check your note, then save it.'
                    : 'Press the microphone and speak'}
          {seconds ? (
            <span className="ms-2 tabular-nums text-text-muted" aria-hidden>
              {clock(seconds)}
            </span>
          ) : null}
        </p>
        {waiting && !failedClips ? (
          <p className="text-meta text-text-muted">Turning speech into text…</p>
        ) : null}
        {notice ? <p className="text-center text-meta text-text-muted">{notice}</p> : null}
        <p className="text-center text-meta text-text-muted">
          Say “new paragraph”, “bullet point”, “heading” or “question mark” to shape the note.
        </p>
      </div>

      {problem || (!canBrowser && servers && !canServer) ? (
        <Problem
          p={problem ?? unsupported()}
          onRetry={
            failedClips
              ? () => {
                  setProblem(null);
                  listener.current?.retry?.();
                }
              : undefined
          }
        />
      ) : null}
      {found ? (
        <p className="text-meta text-text-muted" data-testid="kh-voice-found">
          These are your words from last time. Save them, go on speaking, or start over.
        </p>
      ) : null}

      <div>
        <label
          htmlFor="kh-voice-text"
          className="mb-1 block text-meta font-semibold text-text-muted"
        >
          Your note {listening ? '(pause to edit)' : ''}
        </label>
        <textarea
          id="kh-voice-text"
          dir="auto"
          value={text}
          readOnly={locked}
          onChange={(e) => put(editVoice(notes.current, e.target.value))}
          placeholder="Your words show here."
          rows={7}
          className="w-full resize-y rounded-lg border border-border bg-surface p-3 text-body leading-relaxed text-text placeholder:text-text-subtle focus:outline-none focus:ring-2 focus:ring-accent/40"
          data-testid="kh-voice-text"
        />
        {interim ? (
          <p
            dir="auto"
            className="mt-1 text-label italic text-text-muted"
            data-testid="kh-voice-interim"
          >
            {interim}
          </p>
        ) : null}
      </div>

      {text && !locked && !onInsert ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-meta font-semibold text-text-muted">Title</span>
            <Input
              dir="auto"
              value={title}
              maxLength={200}
              placeholder={suggested || 'Untitled note'}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="kh-voice-title"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-meta font-semibold text-text-muted">Keep it in</span>
            <select
              className={selectCls}
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              data-testid="kh-voice-place"
            >
              <option value="">My Notes</option>
              {books.map((n) => (
                <optgroup key={n.itemId} label={n.title}>
                  {n.sections.map((s) => (
                    <option key={s.itemId} value={s.itemId}>
                      {s.title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      <div
        className="flex items-start gap-2 text-meta text-text-muted"
        data-testid="kh-voice-privacy"
      >
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        <div className="space-y-1">
          <p>
            SampConnect never keeps the sound, only the text you save.{' '}
            {useServer
              ? 'Your workspace’s own server turns it into text.'
              : local === 'available'
                ? 'Your voice stays on this device.'
                : 'Your browser’s own speech service turns it into text: in Chrome that is Google’s, in Edge Microsoft’s, in Safari Apple’s.'}
          </p>
          {local === 'downloadable' || local === 'installing' ? (
            <button
              type="button"
              disabled={local === 'installing' || locked}
              onClick={async () => {
                setLocal('installing');
                const ok = await installLocalSpeech(lang);
                if (gone.current) return;
                setLocal(ok ? 'available' : null);
                if (!ok) setNotice('This browser couldn’t get that language ready for use here.');
              }}
              className="font-semibold text-accent hover:underline disabled:no-underline"
              data-testid="kh-voice-local"
            >
              {local === 'installing'
                ? 'Getting the language ready…'
                : 'Keep my voice on this device (your browser downloads the language once)'}
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {text && !locked ? (
          <Button
            variant="ghost"
            onClick={startOver}
            className="me-auto"
            data-testid="kh-voice-over"
          >
            <RotateCcw /> Start over
          </Button>
        ) : null}
        <Button variant="ghost" onClick={onClose} disabled={locked}>
          Close
        </Button>
        <Button
          onClick={() => void save()}
          disabled={locked || !text.trim()}
          loading={saving}
          data-testid="kh-voice-save"
        >
          {onInsert ? 'Add to the note' : 'Save note'}
        </Button>
      </div>
    </div>
  );
}

const unsupported = () =>
  voiceProblem(
    'unsupported',
    desktopApp()
      ? 'The desktop app has no speech service of its own. Open SampConnect in Chrome, Edge or Safari to speak your notes.'
      : undefined,
  );

function Round({
  label,
  icon: Icon,
  onClick,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-16 flex-col items-center gap-1 text-meta font-semibold text-text"
      data-testid={`kh-voice-${label.toLowerCase()}`}
    >
      <span className="grid size-12 place-items-center rounded-full border border-border bg-surface hover:border-accent">
        <Icon className="size-5" />
      </span>
      {label}
    </button>
  );
}

function Problem({ p, onRetry }: { p: VoiceProblem; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3"
      data-testid="kh-voice-problem"
      data-code={p.code}
    >
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
      <div className="min-w-0 flex-1 text-label text-text">
        <p className="font-semibold">{p.title}</p>
        <p>{p.help}</p>
      </div>
      {onRetry ? (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
