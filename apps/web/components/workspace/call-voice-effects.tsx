'use client';
import * as React from 'react';
import { AudioLines, Mic, Play, RotateCcw, Save, Square, Star, Trash2, X } from 'lucide-react';
import type { Room } from 'livekit-client';
import {
  NORMAL_VOICE,
  VOICE_CUSTOM_MAX,
  VOICE_GROUPS,
  VOICE_PRESETS,
  VOICE_PRESET_NAME_MAX,
  VOICE_SLIDER_INFO,
  isNormalVoice,
  newVoicePresetId,
  pushVoiceRecent,
  voicePreset,
  type VoiceEffectSettings,
  type VoiceGroupId,
} from '@sampledge/contracts';
import { Button, Switch, cn } from '@sampledge/ui';
import {
  VoiceGraph,
  loadVoiceEngine,
  meterLevel,
  originalMic,
  setVoiceEffect,
  useRoomVoice,
  useVoiceEffect,
  voiceChangerSupported,
  voiceContext,
  voiceEffectActive,
  voiceProcessor,
  type VoiceControl,
} from '@/lib/voice-changer';
import { useVoiceEffectPrefs } from '@/lib/voice-effect-prefs';

/** One card on the panel: a built-in effect or one of my own presets. */
interface Card {
  id: string;
  name: string;
  description: string;
  emoji: string;
  colors: readonly [string, string];
  settings: VoiceEffectSettings;
  group: VoiceGroupId | null;
  mine: boolean;
}

type Filter = 'all' | VoiceGroupId | 'favourites' | 'recent' | 'mine';

const MY_COLORS = ['#0f766e', '#134e4a'] as const;

/** The Voice effects panel of a SampConnect call (voice and video). */
export function VoiceEffectsPanel({ room, close }: { room: Room; close: () => void }) {
  return <VoicesPanel control={useRoomVoice(room)} close={close} />;
}

/**
 * Every voice, grouped, each with its own play button to hear it first. Inside a call it opens
 * above its button like the other call menus and never covers the video grid. Cards switch the
 * voice live; the switch at the top turns the effect off (normal voice) and on again instantly.
 */
export function VoicesPanel({ control, close }: { control: VoiceControl; close: () => void }) {
  const { state } = control;
  const preview = useVoicePreview(control);
  const { prefs, save } = useVoiceEffectPrefs();
  const [filter, setFilter] = React.useState<Filter>('all');
  const [adjust, setAdjust] = React.useState(false);
  const [naming, setNaming] = React.useState<string | null>(null);
  const active = voiceEffectActive(state);
  const supported = voiceChangerSupported();

  const cards: Card[] = React.useMemo(
    () => [
      ...VOICE_PRESETS.map((p) => ({ ...p, mine: false })),
      ...prefs.custom.map((c) => ({
        id: c.id,
        name: c.name,
        description: 'My preset',
        emoji: c.emoji,
        colors: MY_COLORS,
        group: null,
        settings: c.settings,
        mine: true,
      })),
    ],
    [prefs.custom],
  );
  const byId = (id: string) => cards.find((c) => c.id === id);
  const shown =
    filter === 'favourites'
      ? prefs.favourites.map(byId).filter((c): c is Card => !!c)
      : filter === 'recent'
        ? prefs.recents.map(byId).filter((c): c is Card => !!c)
        : filter === 'mine'
          ? cards.filter((c) => c.mine)
          : filter === 'all'
            ? cards
            : cards.filter((c) => c.group === filter);

  const pick = (c: Card) => {
    control.set({
      presetId: c.id,
      label: c.id === 'normal' ? 'Normal voice' : c.name,
      settings: c.settings,
      on: !isNormalVoice(c.settings),
    });
    if (c.id !== 'normal') save((p) => ({ ...p, recents: pushVoiceRecent(p.recents, c.id) }));
  };
  const toggleFavourite = (id: string) =>
    save((p) => ({
      ...p,
      favourites: p.favourites.includes(id)
        ? p.favourites.filter((f) => f !== id)
        : [id, ...p.favourites],
    }));
  const slide = (patch: Partial<VoiceEffectSettings>) => {
    const settings = { ...state.settings, ...patch };
    const base = voicePreset(state.presetId);
    control.set({
      presetId: 'custom',
      label: base && base.id !== 'normal' ? `${base.name} (adjusted)` : 'Custom voice',
      settings,
      on: !isNormalVoice(settings),
    });
  };
  const resetSliders = () => {
    const base = voicePreset(state.presetId) ?? null;
    if (base) pick({ ...base, mine: false });
    else control.set({ settings: NORMAL_VOICE, presetId: 'normal', on: false });
  };
  const saveMine = (name: string) => {
    const id = newVoicePresetId();
    save((p) => ({
      ...p,
      custom: [...p.custom, { id, name: name.trim(), emoji: '✨', settings: state.settings }],
      recents: pushVoiceRecent(p.recents, id),
    }));
    control.set({ presetId: id, label: name.trim() });
    setNaming(null);
  };
  const removeMine = (id: string) =>
    save((p) => ({ ...p, custom: p.custom.filter((c) => c.id !== id) }));

  return (
    <div className="flex flex-col gap-3" data-testid="voice-effects-panel">
      <div className="flex items-start gap-2">
        <AudioLines className="mt-0.5 size-5 shrink-0 text-[#a5b4fc]" />
        <div className="min-w-0 flex-1">
          <p className="text-label font-semibold">Voice effects</p>
          <p className="text-meta text-white/60">
            Changed on this device only. No AI, nothing recorded or uploaded.
          </p>
        </div>
        <Switch
          checked={state.on && !isNormalVoice(state.settings)}
          disabled={!supported || isNormalVoice(state.settings)}
          onChange={(on) => control.set({ on })}
          label={active ? 'Turn voice effect off' : 'Turn voice effect on'}
          data-testid="voice-effects-switch"
        />
        <button
          onClick={close}
          aria-label="Close voice effects"
          className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white"
        >
          <X className="size-4" />
        </button>
      </div>

      {!supported ? (
        <p className="rounded-lg border border-warning/40 bg-warning/15 px-3 py-2 text-meta text-[#FCD58A]">
          This browser can’t change voices. Use a current Chrome, Edge, Firefox or Safari.
        </p>
      ) : null}
      {state.error ? (
        <p className="rounded-lg border border-warning/40 bg-warning/15 px-3 py-2 text-meta text-[#FCD58A]">
          {state.error}
        </p>
      ) : null}

      <div
        className={cn(
          'flex items-center gap-2 rounded-xl border px-3 py-2 text-meta',
          active ? 'border-[#a78bfa]/50 bg-[#7c3aed]/20' : 'border-white/10 bg-white/5',
        )}
        data-testid="voice-effects-status"
        role="status"
      >
        <span
          className={cn('size-2 shrink-0 rounded-full', active ? 'bg-[#c4b5fd]' : 'bg-white/40')}
        />
        <span className="min-w-0 flex-1 truncate">
          {active ? (
            <>
              Others hear: <b>{state.label}</b>
            </>
          ) : state.on || isNormalVoice(state.settings) ? (
            'Others hear your normal voice'
          ) : (
            <>
              Effect paused: <b>{state.label}</b>. Others hear your normal voice
            </>
          )}
        </span>
        {active ? (
          <button
            className="shrink-0 rounded-md bg-white/10 px-2 py-0.5 font-semibold hover:bg-white/20"
            onClick={() => pick({ ...VOICE_PRESETS[0]!, mine: false })}
            data-testid="voice-effects-normal"
          >
            Normal voice
          </button>
        ) : null}
      </div>

      {control.room ? <LevelMeters room={control.room} /> : null}

      <PreviewBar preview={preview} settings={state.settings} />

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Show voices">
        {(
          [
            ['all', 'All'],
            ...VOICE_GROUPS.map((g) => [g.id, g.name] as const),
            [
              'favourites',
              `Favourites${prefs.favourites.length ? ` ${prefs.favourites.length}` : ''}`,
            ],
            ['recent', 'Recent'],
            ['mine', `My presets${prefs.custom.length ? ` ${prefs.custom.length}` : ''}`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={filter === k}
            onClick={() => setFilter(k)}
            data-testid={`voice-group-${k}`}
            className={cn(
              'shrink-0 rounded-full px-2.5 py-1 text-meta',
              filter === k
                ? 'bg-white text-[#111827]'
                : 'bg-white/10 text-white/80 hover:bg-white/20',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="py-3 text-center text-meta text-white/60">
          {filter === 'favourites'
            ? 'Tap the star on a voice to keep it here.'
            : filter === 'recent'
              ? 'Voices you use show up here.'
              : 'Adjust the sliders below and save them as your own preset.'}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2" data-testid="voice-effects-cards">
          {shown.map((c, i) => (
            <React.Fragment key={c.id}>
              {filter === 'all' && c.id !== 'normal' && c.group !== shown[i - 1]?.group ? (
                <p className="col-span-2 mt-1 text-meta font-semibold text-white">
                  {VOICE_GROUPS.find((g) => g.id === c.group)?.name ?? 'My presets'}
                  <span className="ml-1.5 font-normal text-white/60">
                    {VOICE_GROUPS.find((g) => g.id === c.group)?.hint}
                  </span>
                </p>
              ) : null}
              <VoiceCard
                card={c}
                selected={state.presetId === c.id}
                playing={preview.playing === c.id}
                favourite={prefs.favourites.includes(c.id)}
                disabled={!supported}
                onPick={() => pick(c)}
                onPreview={() => void preview.play(c.id, c.settings)}
                onFavourite={() => toggleFavourite(c.id)}
                onDelete={c.mine ? () => removeMine(c.id) : undefined}
              />
            </React.Fragment>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-white/10">
        <button
          className="flex w-full items-center justify-between px-3 py-2 text-label"
          onClick={() => setAdjust((a) => !a)}
          aria-expanded={adjust}
          data-testid="voice-effects-adjust"
        >
          Adjust: pitch, size, echo…
          <span className="text-meta text-white/60">{adjust ? 'Hide' : 'Show'}</span>
        </button>
        {adjust ? (
          <div className="flex flex-col gap-2 border-t border-white/10 px-3 py-2">
            {VOICE_SLIDER_INFO.map((s) => {
              const v = state.settings[s.key];
              const id = `voice-slider-${s.key}`;
              return (
                <div key={s.key} className="grid grid-cols-[104px_1fr_44px] items-center gap-2">
                  <label htmlFor={id} className="text-meta text-white/80" title={s.help}>
                    {s.label}
                  </label>
                  <input
                    id={id}
                    data-testid={id}
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={1}
                    value={v}
                    disabled={!supported}
                    onChange={(e) => slide({ [s.key]: Number(e.target.value) })}
                    onDoubleClick={() => slide({ [s.key]: s.key === 'intensity' ? 100 : 0 })}
                    className="h-1.5 w-full cursor-pointer accent-[#a78bfa] disabled:cursor-not-allowed"
                  />
                  <span className="text-right text-meta tabular-nums text-white/60">
                    {s.min < 0 && v > 0 ? `+${v}` : v}
                    {s.unit === '%' ? '%' : ''}
                  </span>
                </div>
              );
            })}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                size="sm"
                variant="ghost"
                className="text-white/80 hover:bg-white/10 hover:text-white"
                onClick={resetSliders}
              >
                <RotateCcw className="size-3.5" /> Reset
              </Button>
              {naming === null ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={
                    isNormalVoice(state.settings) || prefs.custom.length >= VOICE_CUSTOM_MAX
                  }
                  onClick={() => setNaming('')}
                  data-testid="voice-effects-save"
                >
                  <Save className="size-3.5" /> Save as my preset
                </Button>
              ) : (
                <form
                  className="flex min-w-0 flex-1 items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (naming.trim()) saveMine(naming);
                  }}
                >
                  <input
                    autoFocus
                    value={naming}
                    maxLength={VOICE_PRESET_NAME_MAX}
                    onChange={(e) => setNaming(e.target.value)}
                    placeholder="Name, e.g. My podcast voice"
                    aria-label="Preset name"
                    data-testid="voice-effects-name"
                    className="min-w-0 flex-1 rounded-md border border-white/15 bg-white/10 px-2 py-1 text-meta text-white placeholder:text-white/40"
                  />
                  <Button size="sm" type="submit" disabled={!naming.trim()}>
                    Save
                  </Button>
                </form>
              )}
            </div>
            {prefs.custom.length >= VOICE_CUSTOM_MAX ? (
              <p className="text-meta text-white/50">
                You can keep {VOICE_CUSTOM_MAX} presets. Delete one to save another.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Two live bars: my microphone, and what the others hear after the effect. */
function LevelMeters({ room }: { room: Room }) {
  const youRef = React.useRef<HTMLSpanElement>(null);
  const othersRef = React.useRef<HTMLSpanElement>(null);
  const state = useVoiceEffect(room);
  React.useEffect(() => {
    let raf = 0;
    let own: { src: MediaStreamAudioSourceNode; an: AnalyserNode } | null = null;
    const ctx = voiceChangerSupported() ? voiceContext() : null;
    const ownMeter = () => {
      const track = originalMic(room);
      if (!ctx || !track) return null;
      if (!own) {
        const src = new MediaStreamAudioSourceNode(ctx, { mediaStream: new MediaStream([track]) });
        const an = new AnalyserNode(ctx, { fftSize: 512 });
        src.connect(an);
        own = { src, an };
      }
      return own.an;
    };
    const tick = () => {
      const g = voiceProcessor(room)?.graph;
      const muted = !room.localParticipant.isMicrophoneEnabled;
      const you = muted
        ? 0
        : g
          ? meterLevel(g.inputMeter)
          : (() => {
              const a = ownMeter();
              return a ? meterLevel(a) : 0;
            })();
      const others = muted ? 0 : g ? meterLevel(g.outputMeter) : you;
      if (youRef.current) youRef.current.style.width = `${Math.round(you * 100)}%`;
      if (othersRef.current) othersRef.current.style.width = `${Math.round(others * 100)}%`;
      raf = requestAnimationFrame(tick);
    };
    if (ctx?.state === 'suspended') void ctx.resume().catch(() => undefined);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      own?.src.disconnect();
    };
  }, [room, state.on]);
  const muted = !room.localParticipant.isMicrophoneEnabled;
  return (
    <div
      className="flex flex-col gap-1.5"
      aria-label="Audio level"
      data-testid="voice-effects-meter"
    >
      {(
        [
          ['Your mic', youRef, 'bg-[#34d399]'],
          ['Others hear', othersRef, 'bg-[#a78bfa]'],
        ] as const
      ).map(([label, ref, color]) => (
        <div key={label} className="grid grid-cols-[76px_1fr] items-center gap-2">
          <span className="text-[11px] text-white/60">{label}</span>
          <span className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <span
              ref={ref}
              className={cn('block h-full rounded-full transition-[width] duration-75', color)}
              style={{ width: 0 }}
            />
          </span>
        </div>
      ))}
      {muted ? <p className="text-[11px] text-white/50">Your microphone is muted.</p> : null}
    </div>
  );
}

const SAMPLE_URL = '/voice-effects/sample.mp3';
let sampleClip: Promise<AudioBuffer> | null = null;
/** The built-in spoken sentence (docs/calls.md → Voice effects says whose voice it is). */
function builtInSample(): Promise<AudioBuffer> {
  sampleClip ??= fetch(SAMPLE_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`sample ${r.status}`);
      return r.arrayBuffer();
    })
    .then((b) => voiceContext().decodeAudioData(b))
    .catch((e: unknown) => {
      sampleClip = null;
      throw e;
    });
  return sampleClip;
}

interface Preview {
  phase: 'idle' | 'recording' | 'playing';
  /** The card (or 'before' / 'after') that is playing. */
  playing: string | null;
  left: number;
  note: string | null;
  /** Previews use my own recorded voice instead of the built-in sentence. */
  mine: boolean;
  record: () => Promise<void>;
  useSample: () => void;
  /** Plays the sentence through a voice, only on this device. Again = stop. */
  play: (id: string, settings: VoiceEffectSettings) => Promise<void>;
  stop: () => void;
}

/**
 * "Hear it first": plays a sentence through a voice on this device only. The sentence is a
 * built-in one, or four seconds of my own voice, kept in memory and thrown away when the panel
 * closes. While it plays, the call's microphone is paused so nobody hears the speakers.
 */
function useVoicePreview(control: VoiceControl | null): Preview {
  const [phase, setPhase] = React.useState<Preview['phase']>('idle');
  const [playing, setPlaying] = React.useState<string | null>(null);
  const [left, setLeft] = React.useState(0);
  const [note, setNote] = React.useState<string | null>(null);
  const [own, setOwn] = React.useState<AudioBuffer | null>(null);
  const stopRef = React.useRef<(() => void) | null>(null);
  const run = React.useRef(0);
  const target = React.useRef(control);
  target.current = control;

  const stop = React.useCallback(() => {
    run.current++;
    stopRef.current?.();
    stopRef.current = null;
    setPlaying(null);
    setPhase((p) => (p === 'playing' ? 'idle' : p));
  }, []);
  React.useEffect(
    () => () => {
      run.current++;
      stopRef.current?.();
      stopRef.current = null;
    },
    [],
  );

  const record = async () => {
    stop();
    setNote(null);
    const mic = await target.current?.openMic().catch(() => null);
    if (!mic) {
      setNote('Unmute your microphone to try voices with your own voice.');
      return;
    }
    const at = run.current;
    setPhase('recording');
    try {
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(new MediaStream([mic.track]));
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise<void>((r) => (rec.onstop = () => r()));
      rec.start();
      for (let s = 4; s > 0; s--) {
        setLeft(s);
        await new Promise((r) => setTimeout(r, 1000));
      }
      rec.stop();
      await done;
      const bytes = await new Blob(chunks, { type: rec.mimeType }).arrayBuffer();
      const buf = await voiceContext().decodeAudioData(bytes);
      if (run.current === at) setOwn(buf);
    } catch {
      setNote('Couldn’t read the recording. Try again.');
    } finally {
      mic.close();
      setPhase('idle');
    }
  };

  const play = async (id: string, settings: VoiceEffectSettings) => {
    const again = playing === id;
    stop();
    if (again) return;
    const at = run.current;
    setNote(null);
    setPlaying(id);
    setPhase('playing');
    let release: () => void = () => undefined;
    try {
      const ctx = voiceContext();
      if (ctx.state === 'suspended') await ctx.resume();
      const changed = !isNormalVoice(settings);
      const [buf, ok] = await Promise.all([
        own ?? builtInSample(),
        changed ? loadVoiceEngine(ctx) : Promise.resolve(true),
      ]);
      if (!ok) throw new Error('voice engine unavailable');
      if (run.current !== at) return;
      release = (await target.current?.holdMic()) ?? release;
      if (run.current !== at) {
        release();
        return;
      }
      const src = new AudioBufferSourceNode(ctx, { buffer: buf });
      const graph = changed ? new VoiceGraph(ctx, src, settings) : null;
      (graph?.output ?? src).connect(ctx.destination);
      let timer: ReturnType<typeof setTimeout> | null = null;
      stopRef.current = () => {
        if (timer) clearTimeout(timer);
        src.onended = null;
        try {
          src.stop();
        } catch {
          /* ended */
        }
        graph?.dispose();
        src.disconnect();
        release();
      };
      // Let echoes and reverb ring out before the microphone comes back.
      src.onended = () => (timer = setTimeout(stop, changed ? 1000 : 50));
      src.start();
    } catch {
      release();
      if (run.current === at) {
        stop();
        setNote('Couldn’t play the preview. Check your connection and try again.');
      }
    }
  };

  return {
    phase,
    playing,
    left,
    note,
    mine: !!own,
    record,
    useSample: () => {
      stop();
      setOwn(null);
    },
    play,
    stop,
  };
}

/** Which sentence the play buttons use, and before / after for the voice I'm using now. */
function PreviewBar({ preview, settings }: { preview: Preview; settings: VoiceEffectSettings }) {
  const canRecord = voiceChangerSupported() && typeof MediaRecorder !== 'undefined';
  return (
    <div className="rounded-xl border border-white/10 px-3 py-2" data-testid="voice-preview">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-label">
          <Play className="mr-1 inline size-3.5 fill-current" aria-hidden />
          {preview.mine ? 'Previews use your voice' : 'Press play to hear a voice first'}
        </span>
        {preview.phase === 'recording' ? (
          <span className="flex items-center gap-1.5 text-meta text-[#ff8a8a]">
            <span className="size-2 animate-pulse rounded-full bg-[#ff6b6b]" /> Speak now…{' '}
            {preview.left}
          </span>
        ) : (
          <>
            {preview.mine ? (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void preview.play('before', NORMAL_VOICE)}
                  data-testid="voice-preview-before"
                >
                  {preview.playing === 'before' ? 'Stop' : 'Before'}
                </Button>
                <Button
                  size="sm"
                  onClick={() => void preview.play('after', settings)}
                  data-testid="voice-preview-after"
                >
                  {preview.playing === 'after' ? 'Stop' : 'After'}
                </Button>
                <button
                  className="text-meta text-white/70 underline-offset-2 hover:underline"
                  onClick={preview.useSample}
                >
                  Use the sample voice
                </button>
              </>
            ) : null}
            {canRecord ? (
              <Button
                size="sm"
                variant="ghost"
                className="text-white/80 hover:bg-white/10 hover:text-white"
                onClick={() => void preview.record()}
                data-testid="voice-preview-record"
              >
                <Mic className="size-3.5" />
                {preview.mine ? 'Record again' : 'Try with my voice'}
              </Button>
            ) : null}
          </>
        )}
      </div>
      <p className="mt-1 text-[11px] text-white/60" role={preview.note ? 'status' : undefined}>
        {preview.note ??
          'Only you hear previews. Your mic pauses while they play, and recordings are never saved.'}
      </p>
    </div>
  );
}

/** One voice: tap the card to use it, the round button to hear it first. */
function VoiceCard({
  card: c,
  selected,
  playing,
  favourite,
  disabled,
  onPick,
  onPreview,
  onFavourite,
  onDelete,
}: {
  card: Card;
  selected: boolean;
  playing: boolean;
  favourite: boolean;
  disabled: boolean;
  /** Missing outside a call: tapping the card plays it. */
  onPick?: () => void;
  onPreview: () => void;
  onFavourite: () => void;
  onDelete?: () => void;
}) {
  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-xl text-white shadow-md ring-2 transition-transform motion-safe:hover:-translate-y-px',
        selected ? 'ring-white' : 'ring-transparent',
      )}
      style={{ backgroundImage: `linear-gradient(135deg, ${c.colors[0]}, ${c.colors[1]})` }}
    >
      {/* Keeps white text readable on the light ends of the gradients. */}
      <span className="absolute inset-0 bg-black/30" aria-hidden />
      <button
        onClick={onPick ?? onPreview}
        disabled={disabled && c.id !== 'normal'}
        aria-pressed={onPick ? selected : undefined}
        aria-label={`${c.name}. ${c.description}`}
        data-testid={`voice-effect-${c.id}`}
        className="relative flex h-[76px] w-full items-center gap-2 pl-2.5 pr-11 text-left disabled:opacity-40"
      >
        <span className="text-[24px] leading-none" aria-hidden>
          {c.emoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold leading-tight">{c.name}</span>
          <span className="line-clamp-2 text-[11px] leading-snug text-white/90">
            {c.description}
          </span>
        </span>
      </button>
      <button
        onClick={onPreview}
        disabled={disabled}
        aria-label={playing ? `Stop ${c.name}` : `Hear ${c.name}`}
        data-testid={`voice-hear-${c.id}`}
        className="absolute bottom-1.5 right-1.5 flex size-8 items-center justify-center rounded-full bg-white/90 text-[#111827] shadow hover:bg-white disabled:opacity-40"
      >
        {playing ? (
          <Square className="size-3 fill-current" />
        ) : (
          <Play className="size-3.5 translate-x-px fill-current" />
        )}
      </button>
      {c.id !== 'normal' ? (
        <button
          onClick={onFavourite}
          aria-label={
            favourite ? `Remove ${c.name} from favourites` : `Add ${c.name} to favourites`
          }
          aria-pressed={favourite}
          className="absolute right-2 top-1.5 rounded-full p-1 hover:bg-black/20"
        >
          <Star
            className={cn('size-3.5', favourite ? 'fill-[#fde047] text-[#fde047]' : 'text-white')}
          />
        </button>
      ) : null}
      {onDelete ? (
        <button
          onClick={onDelete}
          aria-label={`Delete my preset ${c.name}`}
          className="absolute bottom-2 right-11 rounded-full p-1 text-white/80 hover:bg-black/20 hover:text-white"
        >
          <Trash2 className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

/** Settings → Calls: listen to every voice and star the ones to keep, without being in a call. */
export function CallVoicesCard() {
  const { prefs, save } = useVoiceEffectPrefs();
  const preview = useVoicePreview(null);
  const [group, setGroup] = React.useState<VoiceGroupId>('smooth');
  return (
    <section className="mt-6 rounded-xl border border-border p-4" data-testid="call-voices-card">
      <div className="mb-3 flex items-start gap-3">
        <AudioLines className="mt-0.5 size-4 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-label text-text">Call voices</p>
          <p className="mt-0.5 text-meta text-text-subtle">
            {VOICE_PRESETS.length - 1} voices you can talk with in voice and video calls. Listen
            here and star your favourites, then pick one during a call with the Voice effects
            button. Every call starts with your normal voice.
          </p>
        </div>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Voice groups">
        {VOICE_GROUPS.map((g) => (
          <button
            key={g.id}
            role="tab"
            aria-selected={group === g.id}
            onClick={() => setGroup(g.id)}
            className={cn(
              'rounded-full px-3 py-1 text-meta',
              group === g.id
                ? 'bg-accent text-accent-fg'
                : 'bg-surface-2 text-text-subtle hover:text-text',
            )}
          >
            {g.name}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {VOICE_PRESETS.filter((v) => v.group === group).map((v) => (
          <VoiceCard
            key={v.id}
            card={{ ...v, mine: false }}
            selected={false}
            playing={preview.playing === v.id}
            favourite={prefs.favourites.includes(v.id)}
            disabled={!voiceChangerSupported()}
            onPreview={() => void preview.play(v.id, v.settings)}
            onFavourite={() =>
              save((p) => ({
                ...p,
                favourites: p.favourites.includes(v.id)
                  ? p.favourites.filter((f) => f !== v.id)
                  : [v.id, ...p.favourites],
              }))
            }
          />
        ))}
      </div>
      {preview.note ? (
        <p className="mt-2 text-meta text-warning" role="status">
          {preview.note}
        </p>
      ) : null}
    </section>
  );
}

/** Small chip for the call header while my voice is changed; tap to go back to normal. */
export function VoiceEffectChip({ room }: { room: Room }) {
  const state = useVoiceEffect(room);
  if (!voiceEffectActive(state)) return null;
  return (
    <button
      onClick={() => void setVoiceEffect(room, { on: false })}
      className="flex max-w-44 items-center gap-1.5 truncate rounded-full bg-[#7c3aed] px-2.5 py-1 text-meta font-semibold text-white"
      data-testid="voice-effect-chip"
      title="Your voice is changed. Click for your normal voice."
    >
      <AudioLines className="size-3.5 shrink-0" />
      <span className="truncate">{state.label}</span>
      <X className="size-3 shrink-0 opacity-80" />
    </button>
  );
}
