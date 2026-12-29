'use client';
import * as React from 'react';
import {
  AlertTriangle,
  Apple,
  Gamepad2,
  Globe,
  Keyboard,
  Lightbulb,
  Monitor,
  Pencil,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  ALL_GAMES_PROFILE,
  DEFAULT_SHORTCUT_PREFS,
  HUB_CATEGORIES,
  SHORTCUT_ACTIONS,
  SHORTCUT_GROUPS,
  comboFromEvent,
  findShortcutConflicts,
  reservedReason,
  resolveShortcuts,
  shortcutAction,
  shortcutScope,
  type ShortcutActionId,
  type ShortcutPrefs,
  type ShortcutScope,
} from '@sampledge/contracts';
import { Button, Switch, cn } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { isConnect } from '@/lib/connect-mode';
import { isMac, openShortcutHelp, useShortcutPrefs, useShortcutSync } from '@/lib/shortcuts';
import { Keys } from './keys';
import { openShortcutTour, resetShortcutTips } from './shortcut-tips';

const PROFILES = [
  { id: ALL_GAMES_PROFILE, title: 'All games', emoji: '🎮' },
  ...HUB_CATEGORIES.map((c) => ({
    id: c.id as string,
    title: c.title as string,
    emoji: c.emoji as string,
  })),
];

/** Sections and buttons that a panel does not have. */
const NOT_IN_PANELS =
  /^(call\.|chat\.(attach|voice|video)|app\.(contacts|calls|calendar|tasks|files|feed|apps|switchSide)$)/;

/**
 * Settings → Keyboard shortcuts & controls (docs/shortcuts.md): every action with its key, and
 * Edit (press the new keys), Reset and Remove. Keys used twice are flagged on both rows and at
 * the top, browser and system keys are refused as you press them, and game keys can differ per
 * game category. Saved to the account and synced to your other devices.
 */
export function ShortcutsSettings() {
  const t = useT();
  const save = useShortcutSync();
  const { prefs } = useShortcutPrefs();
  const [scope, setScope] = React.useState<ShortcutScope>('app');
  const [profile, setProfile] = React.useState(ALL_GAMES_PROFILE);
  const [query, setQuery] = React.useState('');
  const [editing, setEditing] = React.useState<ShortcutActionId | null>(null);
  const [error, setError] = React.useState<{ id: ShortcutActionId; text: string } | null>(null);
  // Which keyboard the keys are drawn for: this computer's by default, the other on request.
  const [mac, setMac] = React.useState(false);
  React.useEffect(() => setMac(isMac()), []);
  const [tipsReset, setTipsReset] = React.useState(false);

  const keys = React.useMemo(() => resolveShortcuts(prefs, profile), [prefs, profile]);
  const base = React.useMemo(() => resolveShortcuts(prefs), [prefs]);
  const conflicts = React.useMemo(() => findShortcutConflicts(keys, prefs.off), [keys, prefs.off]);
  const clashOf = (id: ShortcutActionId) => conflicts.find((c) => c.actions.includes(id));
  const inProfile = scope === 'game' && profile !== ALL_GAMES_PROFILE;
  const own = (id: ShortcutActionId): Record<string, string | null> | undefined =>
    inProfile && id.startsWith('game.') ? prefs.profiles[profile] : prefs.bindings;
  const changed = (id: ShortcutActionId) => {
    const o = own(id);
    return !!o && Object.hasOwn(o, id);
  };

  /** Sets (string), removes (null) or resets (undefined) keys in the list being edited. */
  const write = (changes: [ShortcutActionId, string | null | undefined][]) => {
    const next: ShortcutPrefs = {
      ...prefs,
      bindings: { ...prefs.bindings },
      profiles: { ...prefs.profiles },
    };
    for (const [id, value] of changes) {
      const target =
        inProfile && id.startsWith('game.')
          ? (next.profiles[profile] = { ...(next.profiles[profile] ?? {}) })
          : next.bindings;
      if (value === undefined) delete target[id];
      else target[id] = value;
    }
    if (inProfile && !Object.keys(next.profiles[profile] ?? {}).length)
      delete next.profiles[profile];
    save(next);
  };

  const record = (id: ShortcutActionId, e: React.KeyboardEvent) => {
    // Tab still moves the focus (keyboard-only use); leaving the field stops recording.
    if (e.key === 'Tab') return;
    e.preventDefault();
    e.stopPropagation();
    const combo = comboFromEvent(e.nativeEvent, isMac());
    if (!combo) return; // a modifier on its own: wait for the key
    const why = reservedReason(combo);
    if (why) return setError({ id, text: t(why) });
    setError(null);
    setEditing(null);
    write([[id, combo]]);
  };

  const q = query.trim().toLowerCase();
  const actions = SHORTCUT_ACTIONS.filter(
    (a) =>
      (!isConnect() || !NOT_IN_PANELS.test(a.id)) &&
      shortcutScope(a.id) === scope &&
      (!q || `${a.label} ${a.hint} ${keys[a.id] ?? ''}`.toLowerCase().includes(q)),
  );
  const clashes = conflicts.filter(
    (c) => c.kind === 'clash' && c.actions.some((a) => shortcutScope(a) === scope),
  );
  const anyChange =
    Object.keys(prefs.bindings).length > 0 ||
    Object.keys(prefs.profiles).length > 0 ||
    prefs.off.length > 0 ||
    !prefs.enabled ||
    !prefs.toasts ||
    !prefs.tips;
  const setOn = (id: ShortcutActionId, on: boolean) =>
    save({ ...prefs, off: on ? prefs.off.filter((x) => x !== id) : [...prefs.off, id] });

  return (
    <div className="mt-5 flex flex-col gap-4" data-testid="shortcuts-settings">
      <section className="overflow-hidden rounded-2xl border border-border bg-[linear-gradient(135deg,color-mix(in_srgb,var(--sc-color-accent)_14%,transparent),transparent_60%)] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-fg shadow-md">
            <Keyboard className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-label text-text">{t('Use keyboard shortcuts')}</p>
            <p className="text-meta text-text-subtle">
              {t(
                'Keys never fire while you type, and never take your browser’s or computer’s own keys.',
              )}
            </p>
          </div>
          <Switch
            checked={prefs.enabled}
            onChange={(v) => save({ ...prefs, enabled: v })}
            label={t('Use keyboard shortcuts')}
            data-testid="shortcuts-enabled"
          />
        </div>
        <div className="mt-3 grid gap-2 border-t border-border/60 pt-3 sm:grid-cols-2">
          <label className="flex items-center gap-3 text-label text-text">
            <span className="min-w-0 flex-1">
              {t('Show a pop-up when a shortcut runs')}
              <span className="block text-meta text-text-subtle">
                {isConnect()
                  ? t('A short note with what the key did.')
                  : t('Keys that end or decline a call always ask first.')}
              </span>
            </span>
            <Switch
              checked={prefs.toasts}
              onChange={(v) => save({ ...prefs, toasts: v })}
              label={t('Show a pop-up when a shortcut runs')}
              data-testid="shortcuts-toasts"
            />
          </label>
          <label className="flex items-center gap-3 text-label text-text">
            <span className="min-w-0 flex-1">
              {t('Show tips on each screen')}
              <span className="block text-meta text-text-subtle">
                {t('Once per screen, on computers with a keyboard.')}
              </span>
            </span>
            <Switch
              checked={prefs.tips}
              onChange={(v) => save({ ...prefs, tips: v })}
              label={t('Show tips on each screen')}
              data-testid="shortcuts-tips"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => openShortcutHelp('app')}>
            <Keys combo={keys['app.shortcuts']} size="sm" /> {t('Keys for this screen')}
          </Button>
          {isConnect() ? null : (
            <Button size="sm" variant="secondary" onClick={() => openShortcutTour()}>
              <Lightbulb /> {t('Show the tour')}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={tipsReset || !prefs.tips}
            onClick={() => {
              resetShortcutTips();
              setTipsReset(true);
            }}
          >
            {tipsReset ? t('Tips will show again') : t('Show tips again')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!anyChange}
            onClick={() => save(DEFAULT_SHORTCUT_PREFS)}
            data-testid="shortcuts-restore-all"
          >
            <RotateCcw /> {t('Restore all defaults')}
          </Button>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex rounded-full border border-border bg-surface-sunken p-1"
          role="tablist"
        >
          {(
            [
              ['app', 'App', Keyboard],
              ['game', 'Games', Gamepad2],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={scope === id}
              onClick={() => {
                setScope(id);
                setEditing(null);
              }}
              className={cn(
                'flex items-center gap-1.5 rounded-full px-4 py-1.5 text-label transition-colors',
                scope === id
                  ? 'bg-accent text-accent-fg shadow-sm'
                  : 'text-text-muted hover:text-text',
              )}
            >
              <Icon className="size-4" aria-hidden /> {t(label)}
            </button>
          ))}
        </div>
        <div
          className="flex rounded-full border border-border bg-surface-sunken p-1"
          role="group"
          aria-label={t('Show keys for')}
        >
          {(
            [
              [false, 'Windows / Linux', Monitor],
              [true, 'Mac', Apple],
            ] as const
          ).map(([m, label, Icon]) => (
            <button
              key={label}
              type="button"
              aria-pressed={mac === m}
              onClick={() => setMac(m)}
              data-testid={m ? 'shortcuts-platform-mac' : 'shortcuts-platform-pc'}
              className={cn(
                'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-meta transition-colors',
                mac === m ? 'bg-surface text-text shadow-sm' : 'text-text-muted hover:text-text',
              )}
            >
              <Icon className="size-3.5" aria-hidden /> {t(label)}
            </button>
          ))}
        </div>
        <label className="ms-auto flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-surface px-3 sm:max-w-64">
          <Search className="size-4 shrink-0 text-text-subtle" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Find a shortcut')}
            aria-label={t('Find a shortcut')}
            className="min-w-0 flex-1 bg-transparent text-label text-text outline-none placeholder:text-text-subtle"
          />
        </label>
      </div>

      {scope === 'game' ? (
        <div>
          <p className="mb-2 text-meta text-text-subtle">
            {t(
              'Each kind of game can have its own keys. Anything you leave alone follows All games.',
            )}
          </p>
          <div
            className="scroll-fade-x flex gap-2 overflow-x-auto pb-1"
            data-testid="shortcut-profiles"
          >
            {PROFILES.map((p) => {
              const on = profile === p.id;
              const custom = p.id !== ALL_GAMES_PROFILE && !!prefs.profiles[p.id];
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setProfile(p.id);
                    setEditing(null);
                  }}
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-label transition-all',
                    on
                      ? 'border-accent bg-accent/15 text-text shadow-sm'
                      : 'border-border bg-surface text-text-muted hover:border-border-strong hover:text-text',
                  )}
                >
                  <span aria-hidden>{p.emoji}</span> {t(p.title)}
                  {custom ? (
                    <span className="size-1.5 rounded-full bg-accent" aria-label={t('Changed')} />
                  ) : null}
                </button>
              );
            })}
          </div>
          {inProfile && prefs.profiles[profile] ? (
            <Button
              size="sm"
              variant="ghost"
              className="mt-1"
              onClick={() => {
                const { [profile]: _drop, ...rest } = prefs.profiles;
                save({ ...prefs, profiles: rest });
              }}
            >
              <RotateCcw /> {t('Make this the same as All games')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {clashes.length ? (
        <div
          className="flex items-start gap-2 rounded-xl border border-warning/50 bg-warning/10 p-3 text-label text-text"
          role="status"
          data-testid="shortcut-conflicts"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <div>
            {t('Some keys are used twice. Only one of the actions will run:')}
            <ul className="mt-1 space-y-0.5 text-meta text-text-muted">
              {clashes.map((c) => (
                <li key={c.combo} className="flex flex-wrap items-center gap-1.5">
                  <Keys combo={c.combo} size="sm" />
                  {c.actions.map((a) => t(shortcutAction(a)?.label ?? a)).join(' · ')}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {!prefs.enabled ? (
        <p className="rounded-xl border border-border bg-surface-sunken p-3 text-meta text-text-muted">
          {t('Shortcuts are off. Your keys are kept for when you turn them back on.')}
        </p>
      ) : null}

      {SHORTCUT_GROUPS.filter((g) => g.scope === scope).map((g) => {
        const list = actions.filter((a) => a.group === g.id);
        if (!list.length) return null;
        return (
          <section key={g.id} className={cn(!prefs.enabled && 'opacity-60')}>
            <h2 className="mb-2 text-meta font-semibold uppercase tracking-wide text-text-subtle">
              {t(g.label)}
            </h2>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
              {list.map((a) => {
                const id = a.id as ShortcutActionId;
                const key = keys[id];
                const fixed = !!(a as { fixed?: boolean }).fixed;
                const on = fixed || !prefs.off.includes(id);
                const clash = clashOf(id);
                const isEditing = editing === id;
                const others = clash?.actions.filter((x) => x !== id) ?? [];
                return (
                  <li
                    key={id}
                    className={cn(
                      'flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 transition-colors sm:px-4',
                      isEditing && 'bg-accent/10',
                      !on && 'bg-surface-sunken/60',
                    )}
                    data-testid={`shortcut-row-${id}`}
                  >
                    <div className="min-w-0 flex-1 basis-44">
                      <p className="flex flex-wrap items-center gap-1.5 text-label text-text">
                        {t(a.label)}
                        {fixed ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-surface-sunken px-1.5 py-0.5 text-[10px] font-semibold uppercase text-text-subtle">
                            <Globe className="size-3" aria-hidden /> {t('Browser')}
                          </span>
                        ) : null}
                        {!on ? (
                          <span className="rounded-full bg-surface-sunken px-1.5 py-0.5 text-[10px] font-semibold uppercase text-text-subtle">
                            {t('Off')}
                          </span>
                        ) : null}
                        {changed(id) ? (
                          <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase text-accent">
                            {t('Changed')}
                          </span>
                        ) : null}
                      </p>
                      {a.hint ? <p className="text-meta text-text-subtle">{t(a.hint)}</p> : null}
                      {clash && others.length ? (
                        <p
                          className={cn(
                            'mt-0.5 flex flex-wrap items-center gap-1 text-meta',
                            clash.kind === 'clash' ? 'text-warning' : 'text-text-subtle',
                          )}
                        >
                          <AlertTriangle className="size-3.5" aria-hidden />
                          {clash.kind === 'clash'
                            ? t('Also used by {names}', {
                                names: others
                                  .map((o) => t(shortcutAction(o)?.label ?? o))
                                  .join(', '),
                              })
                            : t('Also {names} in the app: in a game, the game’s key wins', {
                                names: others
                                  .map((o) => t(shortcutAction(o)?.label ?? o))
                                  .join(', '),
                              })}
                          {clash.kind === 'clash' ? (
                            <button
                              type="button"
                              className="font-semibold underline underline-offset-2"
                              onClick={() =>
                                write(
                                  others
                                    .filter((o) => shortcutScope(o) === shortcutScope(id))
                                    .map((o) => [o, null]),
                                )
                              }
                            >
                              {t('Remove it there')}
                            </button>
                          ) : null}
                        </p>
                      ) : null}
                      {error?.id === id ? (
                        <p className="mt-0.5 text-meta text-danger" role="alert">
                          {error.text}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isEditing ? (
                        <button
                          type="button"
                          autoFocus
                          data-shortcut-recorder
                          onKeyDown={(e) => record(id, e)}
                          onBlur={() => setEditing(null)}
                          className="h-8 min-w-36 animate-pulse rounded-lg border-2 border-dashed border-accent bg-surface px-3 text-meta font-semibold text-accent outline-none"
                          aria-label={t('Press the new keys for {name}', { name: t(a.label) })}
                        >
                          {t('Press the keys…')}
                        </button>
                      ) : key ? (
                        <Keys combo={key} mac={mac} className={cn(!on && 'opacity-50')} />
                      ) : (
                        <span className="text-meta italic text-text-subtle">{t('No key')}</span>
                      )}
                    </div>
                    {fixed ? (
                      <span className="w-[7.5rem] text-end text-[11px] text-text-subtle">
                        {t('Can’t be changed')}
                      </span>
                    ) : (
                      <div className="flex items-center gap-0.5">
                        <Switch
                          checked={on}
                          onChange={(v) => setOn(id, v)}
                          label={t('Use the key for {name}', { name: t(a.label) })}
                          disabled={!prefs.enabled}
                          data-testid={`shortcut-on-${id}`}
                        />
                        {isEditing ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => setEditing(null)}
                          >
                            {t('Cancel')}
                          </Button>
                        ) : (
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label={t('Change the key for {name}', { name: t(a.label) })}
                            title={t('Change')}
                            disabled={!prefs.enabled || !on}
                            onClick={() => {
                              setError(null);
                              setEditing(id);
                            }}
                            data-testid={`shortcut-edit-${id}`}
                          >
                            <Pencil />
                          </Button>
                        )}
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t('Reset {name}', { name: t(a.label) })}
                          title={inProfile ? t('Same as All games') : t('Default')}
                          disabled={!changed(id) || !prefs.enabled}
                          onClick={() => write([[id, undefined]])}
                        >
                          <RotateCcw />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t('Remove the key for {name}', { name: t(a.label) })}
                          title={t('Remove')}
                          disabled={!key || !prefs.enabled}
                          onClick={() => write([[id, null]])}
                        >
                          <X />
                        </Button>
                      </div>
                    )}
                    {inProfile && id.startsWith('game.') && !changed(id) ? (
                      <p className="basis-full text-[11px] text-text-subtle sm:hidden">
                        {t('Same as All games')} {base[id] ? `(${base[id]})` : ''}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {scope === 'app' ? (
        <p className="text-meta text-text-subtle">
          {t(
            'Keys show up in button tips and menus, and work only where that button is on your screen. On phones and tablets every action is a button or a swipe instead.',
          )}
        </p>
      ) : null}
      {scope === 'game' ? (
        <p className="text-meta text-text-subtle">
          {t(
            'On phones and tablets every game has on-screen buttons for the same controls. Letters a word game needs go to the game while you play it.',
          )}
        </p>
      ) : null}
    </div>
  );
}
