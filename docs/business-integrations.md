# Integrations (Business)

Module `business.integrations`. Code `apps/api/src/business/integrations/`, rules in
`packages/contracts/src/business-integrations.ts`, migration `239-business-integrations`, tests
`apps/api/test/business-integrations.test.ts`. Console limits: `maxForms`, `maxApiKeys`, `maxHooks`, and
the switch for webhooks also covers events.

Nothing here claims a ready-made connection to a named product. A business connects its own systems with
forms, an API and events.

## Enquiry forms

`/form/<key>`, as a link or inside the business's own website (iframe, only on the websites listed). Each
enquiry becomes a contact, nobody twice. When the email or phone is known already it is marked as a guess.
The box for offers is never ticked beforehand. Only ticking it is a yes.

## API

`/v1/business-api/*` with `Authorization: Bearer scb_…`. Managers make keys with single rights
(contacts, deals, products, orders, bookings, tickets), and an end date. A key is shown once and stored as
a hash, may make 120 requests a minute, and stops when the module or Business is taken away. Lists take
`limit`, `since` and `cursor`.

## Events

- Sent to https addresses of the business, signed like the webhooks of [automation.md](automation.md).
  Addresses inside a private network are refused. The server needs `FILES_URL_SECRET` to sign.
- Tried again after 1, 5, 30, 120 and 720 minutes. After 3 days without any success the address is switched
  off and the people of the module are told. Every try is listed with its reason and can be sent again.

## Links page

`/links/<address>`: everything of the business that is open right now (shop, bookings, chat, help, forms,
points, feedback). What is switched off disappears by itself.

Automation: **They send an enquiry form**. Phone: answer enquiries, share links, see events. Set-up is on the web.
