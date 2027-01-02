# Occasion themes and greeting

## Occasion themes

A light festive look that starts by itself around a festival or national day: a thin garland on the
top edge, a soft glow and a few slow pieces (snow, diyas, kites, petals, lanterns, fireworks...). On the phone the
flying pieces show on Home only, so they never cross the words of another screen.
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

A short film over the app (see [Welcome animation](#welcome-animation)), until it ends or until a
click, tap or key. The app loads behind it, so it never makes anyone wait.

| Moment                                            | Greets                         |
| ------------------------------------------------- | ------------------------------ |
| First sign-in after sign-up                       | The full introduction (always) |
| Sign-in                                           | Yes                            |
| Opening the app or its browser tab                | Yes                            |
| Desktop: reopening the window after closing it    | Yes                            |
| Phone: starting it, or back after 15 minutes away | Yes                            |
| Reload, moving between sections, a second tab     | No                             |

It uses the name, the time of day where the person is, a festival greeting on the day ("Merry
Christmas"), a note while a theme runs up to it ("Christmas is in 2 days"), and a welcome back after
three days or more away. Settings: Every time (default), Once a day, Off; Animated or Simple;
Welcome sound (off by default). "Show me" and "Show the full introduction" play it there.

Features the console can turn off: `personalisation.occasion_themes`, `personalisation.greeting`.

## Welcome animation

The same story on web, desktop and phone. Timing (`WELCOME_TIMELINES`), wording (`welcomePlan`) and
layout (`welcomeStage`) are in `packages/contracts/src/welcome.ts`, so the platforms can't drift.

1. A point of light draws the official logo, lands where the two people link arms, their heads pop up and sends out a ring of light.
2. First time only: "Welcome to SampConnect" and "Connect. Communicate. Collaborate. Celebrate."
3. The greeting with the person's name and photo.
4. Nine parts of SampConnect fly out of the logo and connect to it: messages, calls, posts, people,
   communities, calendar, games, streaks and apps.
5. First time only: "Your space. Your people. Your SampConnect."
6. The picture is drawn into the logo and the app opens through it.

| Welcome     | When (the first that fits)                                          | Length |
| ----------- | ------------------------------------------------------------------- | ------ |
| First       | First sign-in of this person on this device, and after sign-up      | 8.4 s  |
| Birthday    | Their own birthday, if they celebrate it in SampConnect             | 5 s    |
| Occasion    | A festival or special day, on the day                               | 4.8 s  |
| Achievement | New rank, milestone, level or year on SampConnect in the last week  | 5 s    |
| Returning   | Any other time; words follow the local time and change every time   | 4.4 s  |
| Calm        | Reduced motion on the device, or "Simple": one picture, no movement | 2.6 s  |

- **Never in the way:** Skip, a click or any key ends it in 0.3 s. A call that comes in ends it too.
  Birthday and achievement news is asked for while the logo draws; if it is late, the usual
  greeting plays.
- **Achievements** come from streaks and celebrations. One that was shown here is marked as seen, so
  the app doesn't celebrate it twice, and other full-screen moments wait until the welcome is over.
- **Sound** (`welcome.mp3`, from `scripts/make-ringtones.mjs --only=welcome`) follows mute, volume and
  quiet periods.
- **Performance:** web moves only `transform` and `opacity` in CSS; the phone runs everything from one
  clock on the UI thread. No new dependency.
- **Languages:** all sentences are in every language. Names in joined scripts (Arabic, Devanagari…)
  appear in one piece; right-to-left turns the sentences, not the picture.

Code: `apps/web/components/welcome/`, `apps/web/components/welcome-greeting.tsx`,
`apps/mobile/src/components/WelcomeShow.tsx`, `WelcomeGreeting.tsx`.
Tests: `packages/contracts/src/welcome.test.ts`, `apps/web/e2e/welcome.spec.ts`.
