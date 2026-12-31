# Loyalty & Feedback (Business)

Module `business.loyalty`. Code `apps/api/src/business/loyalty/`, rules in
`packages/contracts/src/loyalty.ts`, migration `238-loyalty`, tests `apps/api/test/loyalty.test.ts`.
Console limit `maxMembers` (10,000 unless changed).

## Points

- Points for money received on a completed order, a booking that took place, joining, and bringing a
  friend. What happened before the programme was switched on does not count. A refund takes points back.
- Levels go by all points ever earned and can collect faster. The factor of an order is fixed when its
  points are given.
- Rewards: a discount code for the shop (percent or amount, one order, only this customer) or a gift the
  team hands over. Cancelling gives the points back. Two requests at once can never spend points twice.
- A friend counts with their first completed purchase, and not when the contact is only a guess.
- Points can end after months without a purchase; the member sees the date.

## The card

`/points/<address>` to join, `/points/card/<token>` for the card. Whoever types an email never sees the
card on the screen: the link goes to that address, and the page answers the same for every address.
Somebody signed in to SampConnect finds their cards under their own account; when only the email fits, the
card is mailed. The welcome email is not sent to people who said no to messages.

## Feedback

- Asked after an order, booking, conversation or ticket: 1 to 5, or 0 to 10 (NPS). The same customer is not
  asked again for the days in the settings. An answer can be corrected for a day.
- `/feedback/<address>` is open to everybody. Name and email typed there are shown as "not checked" and are
  never joined to a contact.
- A low score tells the people of the module and waits until somebody looked after it.
- Automation: **They reach a loyalty level** and **They tell you how it was**.
- Phone: members, points, gifts, feedback. The programme and questions are set up on the web.
