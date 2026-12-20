'use client';
import * as React from 'react';
import { Gamepad2, Keyboard, Lightbulb, Settings2 } from 'lucide-react';
import {
  SHORTCUT_ACTIONS,
  SHORTCUT_GROUPS,
  HUB_CATEGORIES,
  resolveShortcuts,
  shortcutScope,
  type ShortcutActionId,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import {
  shortcutWorksNow,
  useActiveShortcuts,
  useShortcutHelp,
  useShortcutPrefs,
} from '@/lib/shortcuts';
import { Keys } from './keys';
import { openShortcutTour } from './shortcut-tips';

/**
 * The list of keys (Ctrl/⌘ + / or "?" anywhere, or the keyboard button in a game). It lists only
 * keys that do something on the screen you are on (a button you can't use has no key here), plus
 * the browser's own typing keys. In a game it shows that game's keys first.
 */
export function ShortcutHelpDialog({ onOpenSettings }: { onOpenSettings: () => void }) {
  const t = useT();
  const [open, setOpen] = useShortcutHelp();
  const { prefs, profile } = useShortcutPrefs();
  const active = useActiveShortcuts();
  const keys = React.useMemo(() => resolveShortcuts(prefs, profile), [prefs, profile]);
  // What works is read when the list opens: the screen behind it doesn't change meanwhile.
  const [working, setWorking] = React.useState<Set<string>>(new Set());
  React.useEffect(() => {
    if (open)
      setWorking(
        new Set(
          SHORTCUT_ACTIONS.filter((a) => shortcutWorksNow(a.id as ShortcutActionId)).map(
            (a) => a.id,
          ),
        ),
      );
  }, [open]);
  const inGame = open === 'game';
  const category = HUB_CATEGORIES.find((c) => c.id === profile);
  const groups = SHORTCUT_GROUPS.filter((g) => inGame || g.scope === 'app').sort(
    (a, b) => (a.scope === 'game' ? 0 : 1) - (b.scope === 'game' ? 0 : 1),
  );
  return (
    <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(false)}>
      <DialogContent
        title={inGame ? t('Game keys') : t('Keyboard shortcuts')}
        description={
          !prefs.enabled
            ? t('Shortcuts are turned off. Turn them on in Settings → Keyboard shortcuts.')
            : inGame && category
              ? t('Your keys for {kind} games.', { kind: t(category.title) })
              : t(
                  'Keys that work on this screen. Keys with Ctrl, ⌘ or Alt also work while you type.',
                )
        }
        className="w-[min(640px,calc(100vw-2rem))]"
      >
        <div className="grid gap-5 sm:grid-cols-2" data-testid="shortcut-help">
          {groups.map((g) => {
            const list = SHORTCUT_ACTIONS.filter(
              (a) =>
                a.group === g.id &&
                keys[a.id as ShortcutActionId] &&
                ((a as { fixed?: boolean }).fixed ||
                  (!prefs.off.includes(a.id) &&
                    (shortcutScope(a.id) === 'app'
                      ? working.has(a.id)
                      : active.has(a.id as ShortcutActionId)))),
            );
            if (!list.length) return null;
            return (
              <section key={g.id}>
                <h3 className="mb-1.5 flex items-center gap-1.5 text-meta font-semibold uppercase tracking-wide text-text-subtle">
                  {g.scope === 'game' ? (
                    <Gamepad2 className="size-3.5" aria-hidden />
                  ) : (
                    <Keyboard className="size-3.5" aria-hidden />
                  )}
                  {t(g.label)}
                </h3>
                <ul className="space-y-1">
                  {list.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-center justify-between gap-3 rounded-lg px-2 py-1 text-label text-text odd:bg-surface-sunken/60"
                    >
                      <span className="min-w-0 truncate">{t(a.label)}</span>
                      <Keys combo={keys[a.id as ShortcutActionId]} size="sm" />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {!inGame ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setOpen(false);
                openShortcutTour();
              }}
            >
              <Lightbulb /> {t('Show the tour')}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setOpen(false);
              onOpenSettings();
            }}
          >
            <Settings2 /> {t('Change keys')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
