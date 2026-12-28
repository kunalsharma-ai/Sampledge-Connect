# What "Open full SampConnect" shows, per app

Kunal, 2026-12-28: "Open full SampConnect" in any connected app opens the whole SampConnect, Work and Connect with every
section. Console Admins can hide features for that app and bring them back. Hiding counts **only in the tab that app
opened**: SampConnect opened on its own still shows everything.

## For the Console Admin

- **Samp apps:** Platform configuration → Partner links → the app → Full SampConnect → **Features**. Choose _All clients_
  or one client. A client with its own setting no longer follows the one for all clients, until _Same as all clients_.
- **One client:** Organizations → the client → App connections → **Features** beside the app. This is also where a
  client's own app has its setting.

There you can hide a section, hide the whole Connect side, **Bring everything back**, or stop the app from opening the
full SampConnect. Changes show at once in open tabs. Nothing is deleted.

Messages stays on, and so does MySpace while Connect shows. Business is not listed: it shows only to people with a
Business seat. To take a feature away from a client everywhere, use the client's Features & limits
([feature-allocation.md](feature-allocation.md)): this page's switches are menu settings, not permissions.

## How it works

- `app_layouts` (migration 162): `<app>|*` for every client, `<app>|<tenantId>` for one. The app is a Samp app's key or
  `client-app:<id>`. No row means everything shows.
- A full launch from a Samp app carries `from=<app>` in the launch address. The web keeps it for the tab
  (`openedFrom` in `apps/web/lib/workplace.ts`), asks `GET /v1/me/app-layout?from=` and leaves the hidden sections out of
  everything that reads the menu settings (`withAppLayout`).
- Switched off, `POST /v1/integration/launch` with mode `full` answers 403, and the button in a client's own app is not
  there the next time the page opens. The small panel inside the app keeps working.
- A client's own app opens `/open-full/<public id>`. The person uses their own SampConnect sign-in there, asked once per
  browser. The client's key for automatic sign-in never opens the full SampConnect, which holds personal chats too.
- `GET/PUT /v1/platform/app-layouts/:app`, `DELETE …/clients/:tenantId`. For all clients it needs the partner links
  right, for one client the organizations right. Audited as `platform.app_layout_changed`.

Tests: `apps/api/test/app-layouts.test.ts`, contracts `app-layout.test.ts`, web `e2e/client-app.spec.ts`.
