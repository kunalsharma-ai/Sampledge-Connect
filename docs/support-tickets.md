# Tickets & Help (Business)

Module `business.support`. Code `apps/api/src/business/tickets/`, rules in
`packages/contracts/src/tickets.ts`, migration `240-support-tickets`, tests
`apps/api/test/support-tickets.test.ts`. Console limit `maxArticles` (300 unless changed).

Not the Help center of SampConnect itself ([help-center.md](help-center.md)): these are the customers of a
business.

## Tickets

- They come from the support page, from a conversation of the Business Inbox, or are written down by the
  team. A contact and a conversation show their tickets.
- Steps: new, open, waiting for the customer, solved, closed. Solved tickets close after the days in the
  settings; until then the customer can open them again by answering.
- **Due times** per priority, for the first answer and for solving, in hours of the clock (nights and weekends
  too). A ticket is never late while it waits for the customer. Late ones tell whoever has them, and the
  person chosen in the settings.
- A category can belong to somebody. Otherwise whoever answers first has the ticket. **Escalate** gives it
  to somebody else with high priority and a reason only the team sees.
- Notes for the team never appear on the page of the customer.
- **Files:** pictures and PDF up to 10 MB, five at a time. The bytes are checked, not the name, and they
  pass the same security check as every upload. They count towards the storage of the owner.

## What the customer sees

- `/support/<address>`: announcements, questions and answers, articles with search, and a form.
- `/support/ticket/<token>`: their ticket. The link is the key. "I lost my link" answers the same for every
  address and mails the link only when there is a ticket.
- They hear of an answer by email, or in their chat with the business when they wrote signed in. If it could
  not be sent, the team reads that next to the answer. It is never shown as delivered.

## Help articles

Article, question and answer, or announcement (with a last day). Plain text with `## ` for headings and
`- ` for lists, never HTML. "Only for the team" stays inside. Everybody with the module writes; only managers
put something online.

Reports: tickets new, solved, answered in time, time to solve, opened again. Feedback can be asked after a
ticket. Phone: tickets, answers, notes, escalating, reading and sharing articles; files, writing articles
and settings are on the web.
