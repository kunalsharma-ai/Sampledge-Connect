# Celebrations: birthdays, wishes and achievements

Birthdays, birthday wishes, greeting cards made in a studio, a one-day birthday takeover and
achievements (added by people or awarded as milestones). Works in both the work account and the
personal SampConnect Network account, on the web and on the phone.

## What people see

- **Birthday reminders.** On the day (and the day before, if on) everyone who may see the person's
  birthday gets a notification: “🎉 Today is Kunal’s birthday! Let’s make their day special.
  Would you like to send them birthday wishes?” and “🎂 Kunal’s birthday is coming up tomorrow.”
  It arrives at the organization's reminder hour **in the recipient's own time zone**, once
  (`birthday_notices` is unique per recipient, person, year and kind), and only if the recipient
  has reminders on and hasn't muted that person. Push follows the person's push setting.
- **Six ways to celebrate** (notification, profile, birthday page): send wishes, personalised
  card, share a greeting outside SampConnect (WhatsApp, SMS, email, X, LinkedIn, Facebook,
  Telegram; the phone uses the system share sheet), video message (opens your chat with them;
  the wall only says one was sent), special celebration (cake, toast, song, trophy) and remind me
  later (3 hours, or 9:00 on the day from the upcoming list). After sending: “Your birthday
  wishes have been sent successfully!”
- **Greeting studio.** Seven templates (Premium, Professional, Fun & Creative, Animated, Elegant
  Minimal, Colorful, Corporate) plus the organization's own; three colour sets each; title,
  message, stickers, animation, optional photo (web). The card art is one shared SVG
  (`birthdayCardSvg` in design-tokens), so web and phone draw the same card. Web can download it
  as a PNG.
- **Birthday page and wishes wall.** Hero with the person's photo in a birthday frame, wish
  counter and wishers, the cards strip and the wall (messages, cards, reactions ❤️ 🎉 🥳 😂 🙏 👏).
  The birthday person can hide or remove any wish; anyone can report one. At most 5 wishes per
  person per year; the birthday person is notified once per well-wisher.
- **Wished birthdays leave Home.** Once you wish someone (on their page, in the greeting
  studio, or by sending a Birthday greeting card in your direct chat with them), their
  birthday item and their row in the Birthdays today card leave your Home on every device. A
  wish made offline hides it at once and is sent on reconnect. The chat card counts as a wish
  without being posted on their wall (`birthday_notices` kind `chat-wish`). The birthday stays
  in Celebrations and in notification history, and comes back only next year.
- **Takeover.** For the birthday person, Home opens with confetti, balloons and “🎂 Happy
  Birthday, Kunal! Today is all about celebrating you! …” for the celebration window (from local
  midnight, 24/48/72 hours by policy), then disappears on its own. It changes no settings.
- **Badge and frame.** While celebrating, the person shows a 🎂 badge and a party frame in
  birthday lists, on Home cards and on their profile (with a Celebrate button for others).
- **Achievements.** Title, description, date, category, optional certificate image (web) and
  visibility (Everyone, Connections, Only me). Shown as a year timeline on profiles and in
  Celebrations. **Milestones** are awarded automatically (profile half/complete, first message,
  100 and 1,000 messages, first/10/50 connections, 1/3/5-year anniversaries, birthday star,
  celebration champion); people choose who sees them or remove them.
- **Celebrations screen** (web module, phone More → Celebrations): stats, today/tomorrow/soon,
  month calendar and full list, achievements and personal settings.

## Privacy

- Only the day and month are ever shown. Who may see a birthday at all is the profile
  birthday privacy (PR #149); `celebrateMine: false` turns everything off for that person.
- Wall visibility (everyone, connections, only me) and who may post (everyone, connections,
  nobody) are personal settings. People who wished always see their own wishes.
- Work accounts: the audience is the organization or the same department (admin choice).
  Network: connections only.
- No money or benefits are ever awarded automatically. Admins may show a rewards note (for
  example “Birthday leave: ask HR”) on the birthday person's own page.

## Admin (Administration → Celebrations)

`tenant.celebrationPolicy` (`CelebrationPolicySchema`): birthdays on/off, reminder hour, day-before
reminder, push, work audience, celebration length, takeover, wall, video wishes, themes, hidden
templates and custom templates, achievements on/off, hidden and custom categories (new badges),
milestones on/off and per rule, rewards note. Reported wishes are reviewed there (remove or
dismiss). Needs `themes.manage` for rules and `members.manage` for reports. The SampConnect
Network uses the defaults.

## API (`/v1/celebrations`, allowed in the Network)

| Route                                                                                                | What                                                 |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `GET policy` · `PUT prefs` · `PUT admin/policy`                                                      | rules and personal settings                          |
| `GET me/today?tz=` · `GET me/activity`                                                               | takeover state (learns your time zone) and dashboard |
| `GET birthdays` · `GET birthdays/:userId`                                                            | upcoming list, a birthday page                       |
| `POST birthdays/:userId/wishes` · `POST birthdays/:userId/remind`                                    | wish (idempotent `clientId`), remind                 |
| `PUT wishes/:id/reaction` · `PUT wishes/:id/hidden` · `DELETE wishes/:id` · `POST wishes/:id/report` | wall                                                 |
| `GET admin/reports` · `POST admin/reports/:id`                                                       | moderation                                           |
| `POST images`                                                                                        | card photo or certificate (data URL, 900 KB)         |
| `GET achievements` · `GET achievements/user/:userId` · `POST`/`PATCH`/`DELETE achievements[/:id]`    | achievements                                         |

Notification kinds `birthday_today`, `birthday_tomorrow`, `birthday_wish`, `achievement` have no
conversation: `actorId` is the birthday person, the well-wisher or you. Push data has
`type: 'celebration'`, `kind` and `userId`. A 5-minute sweep (Redis lock `celebrations:sweep`)
sends reminders; milestone checks are throttled per person.

## Sync

Realtime `celebration:changed` `{scope, userId?}` and `tenant:updated` area `celebrations`.
Every change is queued (web: engine action queue, keys `celebr|…`; phone: `celebrations.act`
actions), so wishes, reactions and achievements made offline are sent in order when the
connection returns, exactly once. Reads are cached per path for offline viewing.

## Code

Contracts `packages/contracts/src/celebrations.ts`; card art
`packages/design-tokens/src/birthday-cards.ts`; API `apps/api/src/celebrations/`; migration
`072-celebrations`; web `apps/web/components/celebrations/`, `apps/web/lib/celebrations.ts`;
phone `apps/mobile/src/components/Celebrations.tsx`, `src/state/useCelebrations.ts`,
`src/app/birthday/`, `src/app/celebrations/`, `src/app/admin/celebrations.tsx`.
