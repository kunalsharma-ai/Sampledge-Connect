# Occasion themes and greeting

## Occasion themes

A light festive look that starts by itself around a festival or national day: a thin garland on the
top edge, a soft glow and a few slow pieces (snow, diyas, kites, petals, lanterns, fireworks...).
There are 23 occasions in `packages/contracts/src/seasons.ts`; the drawings are small SVG shapes in
`packages/design-tokens/src/season-art.ts`, shared by web, desktop and phone. No image downloads.

- **When:** 7 days before to 7 days after by default. When two overlap, the closest day wins
  (Christmas gives way to New Year on 29 December). National days and regional festivals start only
  for people who follow that country in [My Calendar](my-calendy.md).
- **Never in the way:** it takes no clicks or touches, sits under dialogs, menus and calls, moves
  only with transform and opacity, and is halved on small screens. On the phone it keeps out of
  calls, stories, reels and games. With reduced motion nothing moves.
- **Each person** (Appearance → _Occasion themes & greeting_; phone: Settings → Appearance):
  Automatic, I choose, or Off; animation Full, Calm (garland and glow only) or Still; _Match app
  colours_ (off by default) wears the occasion's palette while it lasts. The person's own colours
  stay saved, and a company's brand colours are never replaced. Synced to all devices.
- **Console Admin** (Platform configuration → _Occasion themes_, permission `content.manage`): on or
  off for everyone, the default days before and after (0 to 30), and per occasion its own days or
  off. Open apps follow at once; the change is in the audit log. `GET`/`PUT /v1/platform/seasons`.

## Greeting

"Good evening, Kunal!" over the app for about three seconds, or until a tap or key. The app loads
behind it, so it never makes anyone wait.

| Moment                                            | Greets                               |
| ------------------------------------------------- | ------------------------------------ |
| First sign-in after sign-up                       | "Welcome to SampConnect, …" (always) |
| Sign-in                                           | Yes                                  |
| Opening the app or its browser tab                | Yes                                  |
| Desktop: reopening the window after closing it    | Yes                                  |
| Phone: starting it, or back after 15 minutes away | Yes                                  |
| Reload, moving between sections, a second tab     | No                                   |

It uses the name, the time of day where the person is, a festival greeting on the day ("Merry
Christmas"), a note while a theme runs up to it ("Christmas is in 2 days"), and a welcome back after
three days or more away. Settings: Every time (default), Once a day, Off; Animated or Simple.

Features the console can turn off: `personalisation.occasion_themes`, `personalisation.greeting`.
