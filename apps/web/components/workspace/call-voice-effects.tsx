'use client';
import * as React from 'react';
import { AudioLines, Check, Pause, Play, RotateCcw, Save, Star, Trash2, X } from 'lucide-react';
import type { Room } from 'livekit-client';
import {
  NORMAL_VOICE,
  VOICE_CUSTOM_MAX,
  VOICE_PRESETS,
  VOICE_PRESET_NAME_MAX,
  VOICE_SLIDER_INFO,
  isNormalVoice,
  newVoicePresetId,
  pushVoiceRecent,
  voicePreset,
  type VoiceEffectSettings,
} from '@sampledge/contracts';
import { Button, Switch, cn } from '@sampledge/ui';
import {
  VoiceGraph,
  loadPitchWorklet,
  meterLevel,
  originalMic,
  setVoiceEffect,
  useVoiceEffect,
  voiceChangerSupported,
  voiceContext,
  voiceEffectActive,
  voiceProcessor,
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
  mine: boolean;
}

type Filter = 'all' | 'favourites' | 'recent' | 'mine';

const MY_COLORS = ['#0f766e', '#134e4a'] as const;

/**
 * The Voice effects panel inside a call (voice and video). Compact: it opens above its button
 * like the other call menus and never covers the video grid. Cards switch the effect live;
 * the switch at the top turns the effect off (normal voice) and on again instantly.
 */
export function VoiceEffectsPanel({ room, close }: { room: Room; close: () => void }) {
  const state = useVoiceEffect(room);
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
          : cards;

  const pick = (c: Card) => {
    void setVoiceEffect(room, {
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
    void setVoiceEffect(room, {
      presetId: 'custom',
      label: base && base.id !== 'normal' ? `${base.name} (adjusted)` : 'Custom voice',
      settings,
      on: !isNormalVoice(settings),
    });
  };
  const resetSliders = () => {
    const base = voicePreset(state.presetId) ?? null;
    if (base) pick({ ...base, mine: false });
    else void setVoiceEffect(room, { settings: NORMAL_VOICE, presetId: 'normal', on: false });
  };
  const saveMine = (name: string) => {
    const id = newVoicePresetId();
    save((p) => ({
      ...p,
      custom: [...p.custom, { id, name: name.trim(), emoji: '✨', settings: state.settings }],
      recents: pushVoiceRecent(p.recents, id),
    }));
    void setVoiceEffect(room, { presetId: id, label: name.trim() });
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
          onChange={(on) => void setVoiceEffect(room, { on })}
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

      <LevelMeters room={room} />

      <div
        className="flex gap-1.5 scroll-fade-x overflow-x-auto"
        role="tablist"
        aria-label="Show effects"
      >
        {(
          [
            ['all', 'All'],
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
            ? 'Tap the star on an effect to keep it here.'
            : filter === 'recent'
              ? 'Effects you use show up here.'
              : 'Adjust the sliders below and save them as your own preset.'}
        </p>
      ) : (
        <div className="grid grid-cols-4 gap-1.5" data-testid="voice-effects-cards">
          {shown.map((c) => {
            const selected = state.presetId === c.id;
            const fav = prefs.favourites.includes(c.id);
            return (
              <div key={c.id} className="relative">
                <button
                  onClick={() => pick(c)}
                  disabled={!supported && c.id !== 'normal'}
                  aria-pressed={selected}
                  data-testid={`voice-effect-${c.id}`}
                  title={c.description}
                  style={{
                    backgroundImage: `linear-gradient(135deg, ${c.colors[0]}, ${c.colors[1]})`,
                  }}
                  className={cn(
                    'flex h-[62px] w-full flex-col items-start justify-between rounded-xl p-2 text-left shadow-md ring-2 transition-transform hover:-translate-y-px disabled:opacity-40',
                    selected ? 'ring-white' : 'ring-transparent',
                  )}
                >
                  <span className="text-[19px] leading-none" aria-hidden>
                    {c.emoji}
                  </span>
                  <span
                    className={cn(
                      'w-full truncate text-[11px] font-semibold drop-shadow',
                      c.mine && 'pr-4',
                    )}
                  >
                    {c.name}
                  </span>
                </button>
                {selected ? (
                  <Check className="pointer-events-none absolute left-1/2 top-1.5 size-3.5 -translate-x-1/2 text-white" />
                ) : null}
                {c.id !== 'normal' ? (
                  <button
                    onClick={() => toggleFavourite(c.id)}
                    aria-label={
                      fav ? `Remove ${c.name} from favourites` : `Add ${c.name} to favourites`
                    }
                    aria-pressed={fav}
                    className="absolute right-1 top-1 rounded-full p-1 hover:bg-black/20"
                  >
                    <Star
                      className={cn(
                        'size-3.5',
                        fav ? 'fill-[#fde047] text-[#fde047]' : 'text-white/70',
                      )}
                    />
                  </button>
                ) : null}
                {c.mine ? (
                  <button
                    onClick={() => removeMine(c.id)}
                    aria-label={`Delete my preset ${c.name}`}
                    className="absolute bottom-1 right-1 rounded-full p-1 text-white/70 hover:bg-black/20 hover:text-white"
                  >
                    <Trash2 className="size-3" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <VoicePreview room={room} settings={state.settings} />

      <div className="rounded-xl border border-white/10">
        <button
          className="flex w-full items-center justify-between px-3 py-2 text-label"
          onClick={() => setAdjust((a) => !a)}
          aria-expanded={adjust}
          data-testid="voice-effects-adjust"
        >
          Adjust: pitch, depth, echo…
          <span className="text-meta text-white/60">{adjust ? 'Hide' : 'Show'}</span>
        </button>
        {adjust ? (
          <div className="flex flex-col gap-2 border-t border-white/10 px-3 py-2">
            {VOICE_SLIDER_INFO.map((s) => {
              const v = state.settings[s.key];
              const id = `voice-slider-${s.key}`;
              return (
                <div key={s.key} className="grid grid-cols-[96px_1fr_44px] items-center gap-2">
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

/**
 * Before-and-after preview: records a 4-second sample from the microphone into memory, then
 * plays it untouched or through the effect. The sample never leaves this device and is thrown
 * away when the panel closes. While it plays, the microphone is paused so nobody in the call
 * hears the speakers.
 */
function VoicePreview({ room, settings }: { room: Room; settings: VoiceEffectSettings }) {
  const [phase, setPhase] = React.useState<'idle' | 'recording' | 'ready' | 'playing'>('idle');
  const [left, setLeft] = React.useState(0);
  const [note, setNote] = React.useState<string | null>(null);
  const sample = React.useRef<AudioBuffer | null>(null);
  const stopPlay = React.useRef<(() => void) | null>(null);
  React.useEffect(
    () => () => {
      stopPlay.current?.();
      sample.current = null;
    },
    [],
  );
  if (!voiceChangerSupported() || typeof MediaRecorder === 'undefined') return null;

  const record = async () => {
    setNote(null);
    const track = originalMic(room);
    if (!track || !room.localParticipant.isMicrophoneEnabled) {
      setNote('Unmute your microphone to record a sample.');
      return;
    }
    setPhase('recording');
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(new MediaStream([track]));
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise<void>((r) => (rec.onstop = () => r()));
    rec.start();
    for (let s = 4; s > 0; s--) {
      setLeft(s);
      await new Promise((r) => setTimeout(r, 1000));
    }
    rec.stop();
    await done;
    try {
      const ctx = voiceContext();
      const bytes = await new Blob(chunks, { type: rec.mimeType }).arrayBuffer();
      sample.current = await ctx.decodeAudioData(bytes);
      setPhase('ready');
    } catch {
      setNote('Couldn’t read the sample. Try again.');
      setPhase('idle');
    }
  };

  const play = async (after: boolean) => {
    const buf = sample.current;
    if (!buf) return;
    stopPlay.current?.();
    const ctx = voiceContext();
    if (ctx.state === 'suspended') await ctx.resume();
    const wasOn = room.localParticipant.isMicrophoneEnabled;
    if (wasOn) await room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
    const src = new AudioBufferSourceNode(ctx, { buffer: buf });
    let graph: VoiceGraph | null = null;
    if (after) {
      graph = new VoiceGraph(ctx, src, await loadPitchWorklet(ctx));
      graph.set(settings, true);
      graph.output.connect(ctx.destination);
    } else src.connect(ctx.destination);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (timer) clearTimeout(timer);
      stopPlay.current = null;
      try {
        src.stop();
      } catch {
        /* ended */
      }
      src.disconnect();
      graph?.dispose();
      if (wasOn) void room.localParticipant.setMicrophoneEnabled(true).catch(() => undefined);
      setPhase('ready');
    };
    stopPlay.current = finish;
    // Let echoes and reverb ring out before the microphone comes back.
    src.onended = () => (timer = setTimeout(finish, after ? 1200 : 50));
    setPhase('playing');
    src.start();
  };

  return (
    <div className="rounded-xl border border-white/10 px-3 py-2" data-testid="voice-preview">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-label">Before / after</span>
        {phase === 'recording' ? (
          <span className="flex items-center gap-1.5 text-meta text-[#ff8a8a]">
            <span className="size-2 animate-pulse rounded-full bg-[#ff6b6b]" /> Speak now… {left}
          </span>
        ) : phase === 'playing' ? (
          <Button size="sm" variant="secondary" onClick={() => stopPlay.current?.()}>
            <Pause className="size-3.5" /> Stop
          </Button>
        ) : (
          <>
            {phase === 'ready' ? (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void play(false)}
                  data-testid="voice-preview-before"
                >
                  <Play className="size-3.5" /> Before
                </Button>
                <Button size="sm" onClick={() => void play(true)} data-testid="voice-preview-after">
                  <Play className="size-3.5" /> After
                </Button>
              </>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              className="text-white/80 hover:bg-white/10 hover:text-white"
              onClick={() => void record()}
              data-testid="voice-preview-record"
            >
              {phase === 'ready' ? 'Record again' : 'Record 4 s sample'}
            </Button>
          </>
        )}
      </div>
      <p className="mt-1 text-[11px] text-white/50">
        {note ??
          'The sample stays in this tab and is deleted when you close the panel. Your mic pauses while it plays.'}
      </p>
    </div>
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
