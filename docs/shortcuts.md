# Keyboard shortcuts & controls

Kunal (2026-12-18, games brief section 6): configurable keyboard shortcuts for the whole app and
for games, with a settings page, duplicate warnings, defaults, sync across devices, a key list
inside games and on-screen equivalents on touch screens.

## Where to find it

- **Settings → App and communication → Keyboard shortcuts** (`/app?s=settings-shortcuts`):
  every action with its key; **Edit** (press the new keys), **Reset**, **Remove**; a switch to
  turn all shortcuts off; **Restore all defaults**; a search box. App and Games tabs. In Games,
  **profiles per game category** (All games, Brain & puzzles, Trivia, Multiplayer, Strategy,
  Quick & casual, Team building): a category only stores the keys that differ from All games.
- **`?`** anywhere opens the key list. In a game it opens **Game keys** (that category's keys,
  only the actions the game on screen supports, then the app's). The keyboard button in the game
  header opens the same list (hidden on touch screens).

## Defaults

| App                     | Key            | Games            | Key           |
| ----------------------- | -------------- | ---------------- | ------------- |
| Open chats              | Alt+M          | Start / pause    | P             |
| Open notifications      | Alt+A          | Resume           | Shift+P       |
| Open contacts           | Alt+C          | Restart          | Shift+R       |
| Open games              | Alt+G          | Exit game        | Esc           |
| Open settings           | Alt+,          | Undo move        | Ctrl/⌘+Z      |
| Next / previous section | Alt+↓ / Alt+↑  | Use a hint       | H             |
| Switch Work \| Social   | Alt+W          | Full screen      | F             |
| New message             | Alt+N          | Mute / unmute    | M             |
| Search everything       | Ctrl/⌘+Shift+F | How to play      | I             |
| Quick switcher          | Ctrl/⌘+K       | Move             | Arrows        |
| Full screen             | Alt+Enter      | Rotate / drop    | R / D         |
| Close window or dialog  | Esc            | Select / confirm | Space / Enter |
| Show keyboard shortcuts | ?              |                  |               |

`Mod` in saved values is Ctrl on Windows/Linux and ⌘ on a Mac. Letters and digits match the
physical key (`KeyboardEvent.code`), so Option+letter on a Mac works.

## Rules

- **Never while typing.** In a text box, contenteditable or select only app keys with Ctrl/⌘,
  or with Alt on Windows/Linux (Alt+letter types nothing there; Option+letter does on a Mac), run.
  Game keys and bare keys like `?` never do. So Alt+G works from the focused chat box.
- **Never the browser's, the computer's or a screen reader's keys.** `reservedReason()` in
  `packages/contracts/src/shortcuts.ts` refuses new tabs/windows, reload, address bar, find,
  print, zoom, copy/paste, developer tools, Tab focus moves, Alt+←/→ (back/forward), tab
  switching (Ctrl/⌘/Alt+1-9), function keys, Ctrl+Alt (AltGr typing, screen readers), Insert.
  The recorder refuses them as you press them; the API refuses them too.
- **Keyboard-only use:** Enter/Space on a focused button, link or tab still press it (outside a
  game); Tab is never taken (it moves focus out of the key recorder).
- **Dialogs:** while a dialog or menu is open only Close runs (and a game never acts behind one).
- **Duplicates:** two actions of the same kind on one key are flagged at the top and on both
  rows ("Also used by …", with "Remove it there"). An app key that a game key also uses is a
  note only: inside a game the game's key wins. Close and Exit game share Esc by design.
- **Off switch** keeps your keys for later.

## Sync

`GET/PUT /v1/me/shortcuts` (`ShortcutPrefsSchema`: `enabled`, `bindings` = your changes,
`profiles[category]` = game keys per category; PUT replaces the value). Socket
`shortcuts:changed` reaches all your devices; the change is queued offline (engine action
`my-shortcuts`); this device keeps a copy in `localStorage` (`sampconnect.shortcuts`). Work and
the linked SampConnect Network account share one set (kept on the organization user, mirrored).

## For game screens (developers)

`apps/web/lib/shortcuts.tsx`:

```tsx
useShortcut('game.hint', () => (canHint ? showHint() : false)); // false = key not handled here
useShortcutMap(['game.up', 'game.down'], (id) => move(id)); // several actions, one handler
useShortcutClaim((e) => wantsTyped(e)); // keys the game needs as typed (word games)
useGameShortcutProfile(game.category); // use that category's keys
const [muted, toggleMute] = useGameMuted(); // game sound on/off ("M")
```

`apps/web/components/games/game-keys.tsx` → `useGameKeys({ category, onExit, onPause, onResume,
onRestart, onUndo, onHint, sound })` wires all game controls at once and returns the header
buttons (full screen, sound, key list) and `surfaceProps` (`data-game-surface`) for the game's
root. Pass only what the game can do: anything left out keeps its key free and is not listed.

Scenes (`games-scene.ts` `keys`) keep being written for the default keys: arrows, `' '`,
`Enter`, `r`. `SceneView` maps the person's Move / Rotate / Drop / Select / Confirm keys onto
them; other keys the scene maps (numbers, letters) reach the game as typed and win over a game
shortcut on the same key.

## Phone app

Not changed: the phone app has no hardware-keyboard shortcuts yet. Every game already has
on-screen buttons for the same controls (scene controls plus pause / restart / exit / full
screen in the game header).
