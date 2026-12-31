# Bookings (Business)

Business module **Bookings** (`business.bookings`): appointments, classes and reservations that
customers book on a page of the business. Console decides who has it and how many services a workspace
may have (`maxServices`, 100 unless changed, empty = no limit).

Not the personal booking links of docs/calendar.md: those make meetings with one colleague, these make
bookings with the business.

Code: `apps/api/src/business/bookings/`, rules shared with web and phone in
`packages/contracts/src/service-bookings.ts`, migration `236-service-bookings`, tests
`apps/api/test/service-bookings.test.ts`.

## Services and opening times

- A service has a length, time kept free after it, how often a start is offered, places at one time,
  a price (or "ask for the price"), a place (at the business, at the customer's address, by phone, or
  online with the business's own link) and, if wanted, its own times.
- **Who does it:** people who have Bookings. Then a time is offered only while one of them is free: other
  bookings, meetings, blocked time and days off count, and the booking keeps the time in their calendar.
  Without people, only the places are counted.
- Opening times can have several parts a day. Days off, notice, how far ahead, until when a customer may
  change it, and reminders are in the settings. Managers change services and settings.

## Free times

The server works them out in the time zone of the business, and checks again while booking, one booking
at a time per workspace. A visitor in another time zone reads their own time next to it. The team may
book outside the opening times, never a time that is taken.

## A booking

- Made by a guest, by somebody signed in to SampConnect, or written down by the team. One booking per
  `key`, however often it is sent. A customer can have at most 8 ahead.
- Steps: to confirm (only when the team wants to say yes itself; the time is kept meanwhile), confirmed,
  done, did not come, cancelled. "Did not come" is only shown to the team.
- `/bookings/<address>` answers only while the page is open and the workspace has the module;
  `?service=` opens one service. `/bookings/visit/<token>` needs only its signed link: details, calendar
  file, moving, cancelling, and the order to pay when there is one.
- The customer is told in their chat with the business when they booked signed in, else by email. When
  neither works, the history says so. An address or link is told once the booking is confirmed.
- Reminders go once each, only for confirmed bookings; moving a booking starts them again.
- **Paying:** a service can name a product. "Make an order" then makes an order (docs/shop.md), and its
  link shows on the customer's page.
- **CRM:** as with orders: signed in is sure, a typed email or phone is a guess, somebody new becomes a
  lead with source Bookings. Booking is never a yes to offers.
- **Automation:** Somebody books, A booking changes. **Business Inbox:** "Booking link" puts the page or
  one service into a reply.

Phone: list, one booking, a new booking, moving, sharing. Services, settings, numbers, export and times
outside the opening times are web only.

Not built: paying while booking, a waiting list, repeating bookings.
