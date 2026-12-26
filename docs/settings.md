# Settings: one place for everything that sets the app up

Kunal (2026-12-16): sections that don't directly serve daily work (integrations, billing and
plans, branding, workspace admin, security and compliance, storage, connections, communication
and notification settings, appearance...) live in **one Settings area** with clear groups, not
in the Work or Social menu. Nothing was removed: every screen is still there, one tap into
Settings.

## Groups

| Group                 | Tabs (web)                                                                                                                                 | Who sees them                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| Your account          | Account and profile (profile, plan and usage) · Status and privacy · Sign-in and security                                                  | Everyone                                                  |
| App and communication | Appearance and language · Notifications and sounds · Calls (ringtones, Test calls) · Keyboard shortcuts · Chats · Storage · Connected apps | Everyone                                                  |
| Workspace             | Workspace admin · Integrations · My Applications · Billing and plans · Branding · Security and compliance                                  | Owner; delegated Super Admins per power; compliance roles |
| Help                  | Help and guides                                                                                                                            | Everyone                                                  |

Who sees a workspace tab did **not** change: the tabs keep `ownerOnly` + `needs`
(docs/workspace-admins.md, PR #217, #189) and `complianceOnly`, and the API still refuses
everyone else. A member sees only their own groups. AI Assistant moved into Settings → Workspace
too (Kunal 2026-12-16), with the same access (owner, or `ai.use`/`ai.manage` given); AI model
settings are in Settings → Integrations.

## Links, notifications, refresh

Each tab is its own section id (`settings`, `settings-notifications`, `integrations`, `billing`,
`admin`, `compliance`, `storage`, `chat-management`, `help`...), with `parent: 'settings'` in
`apps/web/components/workspace/modules.ts`. So `/app?s=billing`, `setModule('integrations')`,
the "Upgrade" event, notification targets, Back/Forward and a refresh all open the right tab,
and the address bar keeps it. "Test calls" from a failed call opens `settings-calls` and runs
the test; the social sign-in return opens `settings-security`. Settings is on both Work and
Social (opening it never flips the side).

Web code: `PERSONAL_SETTINGS`, `WORKSPACE_SETTINGS`, `SETTINGS_GROUPS`, `settingsTabs()` in
`modules.ts`; `SettingsFrame` (grouped side list with "Find a setting", chips on narrow windows)
and `SettingsPanel` (your own settings) in `components/workspace/settings-screen.tsx`. The old
Settings dialog is gone.

## Phone

`/settings` (`apps/mobile/src/app/settings/index.tsx`) is the hub with the same groups and a
"Find a setting" box; every row opens its existing screen, so old routes
(`/settings/notifications`, `/admin/integrations`, `/compliance`...) and notification links
still work. Workspace rows use the same checks as before (`canAdmin`, `useComplianceMe`) and
open in your organization when SampConnect Network is on screen. More and Me no longer list
admin areas or a long settings list: they have one **Settings** row (the Me header gear opens it
too). `/admin`, `/compliance` and `/my-integrations` count as shared screens for Work | Social.

## Call recordings, transcripts and notes

Recording calls as audio, video and text with consent, notes, the Recordings & transcripts tab of Calls and Settings → Call recording: see [call-records.md](call-records.md).

## Keyboard shortcuts

Settings → Keyboard shortcuts (`settings-shortcuts`): your own keys for the app and games, synced. See [shortcuts.md](shortcuts.md).

## Iconverse Studio

Settings → Iconverse Studio (`settings-icons`): your own icons for every section and button, theme packs, saved collections, and the workspace's rules for them. See [iconverse.md](iconverse.md).
