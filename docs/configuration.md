# Drafts, preview, saved versions and going back

Console → System management → **Drafts & versions**. Prepare changes to plans, features and
menus without anyone seeing them, look at the result as one workspace, publish everything
together, and go back if it was a mistake.

## Draft

- **Save as draft** stands next to Save in the plan studio, in Feature management ("Change them
  together", for everyone or for plans) and in Sections & menus. A draft is checked like a normal
  save, but changes nothing for anyone.
- There is one draft, shared by all Console Admins. Each setting is in it once: drafting it again
  adds to what is there (or replaces it, on the plan and menu pages, which offer **Go on editing
  them**). A setting drafted back to what is live leaves the draft.
- If someone changes a drafted setting on its own page meanwhile, the draft says so and can't be
  published until an admin chooses **Use the draft's** or removes it.
- Changes for one client are always saved straight away: they are not part of the draft.

## Preview

Choose a workspace and a role, or a plan for personal accounts. It shows the menu now and after,
and every feature that is gained, lost or limited differently. The same engine that decides what
people get works it out (plan, add-ons, the client's own rules, the workspace's rules for that
role, features needing each other). It reads rules only, never anything people wrote. Rules for a
single person or group are not included.

## Saved versions

A version is a copy of the console's settings at one moment. One is saved by itself before every
publish and before going back; admins with "Running the platform" can also save one by hand. The
newest 100 are kept: the oldest automatic ones go first, those saved by hand stay until deleted.

| Part                                                 | Going back                  |
| ---------------------------------------------------- | --------------------------- |
| Plan features and limits, feature settings, the menu | Yes, needs `billing.manage` |
| Content rules                                        | Yes, needs `content.manage` |
| Storage defaults, workspace sign-up                  | Yes, needs `orgs.manage`    |
| Health alerts                                        | Yes, needs `system.manage`  |
| Role permissions, safety settings                    | Only to compare             |

**Compare with now** lists what going back would change; choose the parts to bring back.

What keeps it safe:

- Publishing and going back call the same services as saving each page by hand, so permission
  checks, validation, history, audit and live updates are the same. All parts are checked before
  the first one changes.
- What roles may do and the safety settings may have been tightened for a reason, so a version
  never brings them back. Any other change that gives people access they don't have now is marked
  **Gives access**, and the confirmation says how many there are.
- Never in a version: integration settings and keys, prices and payments, Console Admins, people,
  and clients with their own rules. The days after which drafts and archived posts are removed are
  left out too, so going back can't delete anything.
- Plans and features deleted since stay deleted, new ones stay as they are, and there is always
  still a default plan where there is one now.
- If settings change between looking and confirming, nothing happens and the page asks to look
  again. Only one publish or restore runs at a time.
- If one part fails halfway, the version saved just before is there to go back to, and what was
  already published shows as "Already set this way" in the draft.

## For developers

`apps/api/src/system/system-config.service.ts` (reading, publishing, restoring, preview) and
`config-state.ts` (comparing and combining, no database). Collections `platform_config_drafts` and
`platform_config_versions` (migration 146). To add a part: `CONFIG_PARTS` and `CONFIG_PART_INFO` in
contracts, then `live()` and `apply()` in the service. Never add anything secret to `live()`.

Audit: `platform.system_config_drafted`, `_draft_removed`, `_published`, `_saved`, `_restored`,
`_deleted`, next to each part's own entry.
