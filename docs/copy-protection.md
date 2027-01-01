# Copy protection

Kunal's rule (2027-01-01): no copy and paste anywhere in the app except messages. On for everyone;
a Console Admin can switch it off under **Security & compliance → Sign-in & copy protection**
(`system.manage`, in the audit). Every open app follows at once.

## What works and what doesn't

| Works as usual                                                                                                      | Stopped while it is on                                                                                            |
| ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Selecting and copying messages: chats, groups, live and game chat, the Client Inbox, support tickets, the assistant | Selecting, copying or dragging out any other text, link or picture: lists, profiles, posts, notes, reports, calls |
| Typing, copying, cutting and pasting in every text field (the message box, sign-in, search, settings)               | The browser's right-click menu outside messages and text fields                                                   |
| Password managers, keyboard use, focus and screen readers                                                           | Ctrl+A outside messages and text fields                                                                           |
| Copy buttons for links, keys, codes and your own share texts; key and code values can also be selected              | Copy buttons for page content: call transcripts, a contact's phone number                                         |
| The app's own Print buttons (calendar, reports, orders); downloads a person is allowed to make                      | Ctrl+P and the browser's own Print: an empty sheet                                                                |
| Marking book text in the Learning Hub for highlights and notes                                                      | Copying that book text, also where the book's own rule would allow it                                             |

On the phone most text was never selectable. Notes, transcripts, comments, event details, reports
and console records no longer are either; **Copy** in a message's menu stays.

## What it can't do

It discourages copying; it is not a lock. Nothing in a browser stops screenshots, a photo of the
screen, screen readers' own copy commands, browser extensions, or someone who uses the developer
tools, switches JavaScript off or reads the network traffic. What a person may see at all is
decided by the server's permissions, and this changes nothing there.

## For developers

- `apps/web/lib/copy-protection.ts`: the state (`<html data-copy-open>` = off, remembered per
  browser; protected until the server says otherwise), `MESSAGES`, `mayCopy`, `useCopyProtected`,
  `printPage`.
- `apps/web/app/globals.css` → "Copy protection" stops selecting and printing;
  `components/copy-guard.tsx` stops copying, the right-click menu and dragging;
  `select-all.tsx` keeps Ctrl+A to messages ([select-all.md](select-all.md)).
- **A new list of messages** needs `role="log"` or `data-messages`. **A value to copy** goes in
  `<code>` or gets `select-all`. **A button that copies page content** hides with
  `useCopyProtected()`. **A Print button** calls `printPage()`.
- Phone: `PageText` (components/Text.tsx) for page text; `<Text selectable>` only for values to copy.
- API: `GET, PUT /v1/platform/copy-protection` (console); `copyProtection` in `/v1/system/status` and
  `/v1/system/notices`; live as `system:changed`. Stored in `platform_settings` (`copy-protection`, migration 242).
- Tests: `e2e/select-all.spec.ts`, `test/system-notices.test.ts`.
