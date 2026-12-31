# Business roles, approvals and activity

Code: `packages/contracts/src/business-roles.ts`, `apps/api/src/business/business-access.service.ts`,
`business.guard.ts`, `apps/api/src/business/activity/`.

## Roles

- Each section has a level: **Look** (sees everything in it, changes nothing), **Work** (the daily work),
  **Manage** (also settings, approving, exports, refunds).
- Ready roles: Business administrator, Marketing manager, Campaign manager, Sales manager, Sales, Support
  manager, Support, Analyst. A workspace can make 20 of its own. Changing a role changes everybody who has it,
  at once and on every device.
- Settings → Business access: a role for each person, or section by section. Own roles are made on the web.
- **The server decides.** `BusinessGuard` refuses every change by somebody who may only look, whatever a
  screen shows. A role never gives more than Console allowed the workspace.
- Giving Business to people stays with the owner and whoever has `business.manage`. No Business role can do
  it, not even the administrator. Channel passwords stay with the owner too.
- People who had Business before roles existed keep exactly what they could do.

## Approvals

A broadcast that needs approval (docs/broadcasts.md) tells the managers of Broadcasts, and the answer tells
whoever made it. Only managers can approve.

## Activity

Analytics & Reports → Activity, for people who manage that section: who changed what, by section and person,
kept for 365 days. Written by one interceptor for every changing route; a test fails when a new route has no
words in `BUSINESS_ACTIVITY` (use `null` for something not worth a line).

**No customers in it:** only what the business named itself (a campaign, a role, a product) is written by
name. Orders and tickets appear by number. Everything else about a customer has no name at all, because the log
outlives a contact that is deleted.
