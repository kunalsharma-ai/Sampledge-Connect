# Select all and copying (web and desktop app)

Ctrl+A (⌘A on a Mac) and copying work like WhatsApp and Teams: only real text is highlighted
and copied, never the app's menus, tabs and buttons.

**While [copy protection](copy-protection.md) is on (the default), Ctrl+A and copying work in
messages and text fields only.** What is said below about other panes (Calls, Tasks, Settings)
applies when a Console Admin has switched it off.

## What a person sees

- **Ctrl+A selects the pane you are in**, not the whole page: an open dialog, the chat
  messages (click in the conversation first), a code block, or the current section (Calls,
  Tasks, Settings...). The side menu, top bar, section tabs and filter chips are never selected.
- **The highlight follows your theme**: a soft wash of the current accent colour (palette,
  light/dark and section colours). Inside message bubbles it uses the text colour so it shows on
  any bubble colour.
- **Not selectable**: buttons, tabs, chips and badges, menus, toolbars, avatars and initials,
  icons, pictures, video and other app chrome. Text inside a clickable row stays selectable where
  it is information (the call log rows: name, outcome, time).
- **A pill appears after Ctrl+A**: "All text in Calls selected · 79 words · only text is
  copied", with **Copy** (Ctrl+C) and **Clear** (Esc). After copying it turns into "Copied ·
  79 words" for a moment. Copying a normal mouse selection shows the same "Copied" pill.
- **Clean clipboard**: copied text is plain text, one line per block, with hidden helper text
  (screen-reader labels, decorations) and non-selectable parts left out ("Kabir Mehta / Missed ·
  Video / 11:38 AM").
- **Text fields are untouched**: in the composer, search boxes and any other field, Ctrl+A and
  copy behave exactly as before. During a pane Select all, fields in that pane are left out.

## For developers

- `apps/web/lib/select-all.ts`: scope finding (`findSelectScope`), text extraction
  (`extractSelectedText`), key check, cleaning. Unit tests in `select-all.test.ts`.
- `apps/web/components/select-all.tsx`: the one global listener (mounted in `providers.tsx`)
  and the pill.
- `apps/web/app/globals.css` → "Selection": the `::selection` colours and the `user-select`
  rules. Mark a new pane with `data-select-scope` (and `data-select-label` for the pill), make
  extra chrome unselectable with `data-chrome` or Tailwind `select-none`, and opt text back in
  with `data-selectable` (e.g. a button that holds information worth copying). `data-no-copy`
  leaves an element out of copies while keeping it selectable.
- The workspace section body is the default pane (`data-select-scope="section"`).
- e2e: `apps/web/e2e/select-all.spec.ts`. On the phone only messages can be copied
  (copy-protection.md).
