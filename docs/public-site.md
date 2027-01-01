# Public site (landing, pricing, sign-in)

The pages people see before signing in: `/` (landing), `/pricing`, `/terms`, and the
sign-in pages (`/login`, `/register`, `/signup`, `/forgot-password`, `/reset-password`).

## Where things live

- `apps/web/components/site/` – the cinematic pages (2027)
  - `home-page.tsx` – the order of the home page. `app/page.tsx` counts games, languages, themes
    and palettes from the product on the server and hands them over.
  - `film.tsx` – the opening film: one shot of a day. The two dots are the two people of the logo;
    the gold one becomes the sun, the green one the moon, and the phone between them shows a real
    screen for each part of the day (`DAY`). Scrolling moves the time, the people on the hill are
    the buttons for it, and "Skip the film" is always there.
  - `together.tsx` – why it is different: eight separate apps become one.
  - `worlds.tsx` – five worlds (`WORLDS`), each with its own colours and real screens.
  - `closing.tsx` – the night scene that ends a page (home and pricing).
  - `phone.tsx`, `screens.ts` – the phone and the list of real screens with their descriptions.
  - `page-film.tsx` – `SiteLink` and the film between pages. Use `SiteLink` with `film="Name"`
    for a link from one public page to another; `PageFilm` sits once in the root layout.
- `apps/web/app/site.css` – the `sc-film`, `sc-world`, `sc-together`, `sc-closing` and `sc-phone`
  styles. A page that uses them has `sc-site` on its outer element (headings in Lexend).
- `apps/web/components/public/`
  - `public-header.tsx` – sticky header: animated logo, links, language, light/dark switch, Theme
    picker, Sign in, Join SampConnect; menu below 1280 px. `solid` when it stands over a scene.
  - `mode-toggle.tsx` – one-tap light/dark switch (also in the sign-in header).
  - `palette-strip.tsx` – all 22 palettes as swatches; a tap restyles the page.
  - `landing-sections.tsx` – numbers, the company section with small animated scenes, the
    Sampledge suite, "Make it yours" theme playground, security.
  - `pricing.tsx` – plan cards from `GET /v1/billing/plans` (shared by `/` and `/pricing`);
    `pricing-page.tsx` – the Pricing page with FAQ.
  - `motion-bits.tsx` – `Reveal` (scroll-in), `useLoopStep`, `SpotCard`, `Face`.
- `apps/web/app/landing.css` – the `sc-l-*` animations.
- `apps/web/components/auth-shell.tsx` – sign-in pages (identity scenes stay as before; adds
  the light/dark switch, a Pricing link and floating 3D tiles around the card).

## Rules

- `/terms` and the words under the sign-up box come from `GET /v1/legal` ([legal texts](legal-texts.md)); never write them into a page.
- Only the official logo (`components/brand.tsx`). Artwork is SVG/CSS drawn here. The only
  pictures are real screens of the app; no stock photos.
- A feature is named on the site only when a person can use it today. Say "in beta" where the app
  does. Numbers are counted from the code, never typed.
- SEO is part of building, not a job for later: every new page, section or text follows the same
  standards at once (one H1, headings in order, a title and description of its own, a clean
  address, links that say where they go, a description for every picture).
- Copy must match what the product does. Plans, prices, trials and seat limits come only
  from the published plans; the middle card is highlighted visually with no "most popular"
  claim.
- Every look chosen before sign-in (light/dark, palette, Theme picker) is kept on the device
  and saved to the account at sign-in (`APPEARANCE_UNSYNCED_KEY`).
- Animations use transform/opacity only and stop under `prefers-reduced-motion` and
  Settings → Appearance → Motion: reduced. Scenes hold on their final frame.
- All text goes through `t()`. Labels kept in tables are listed in
  `packages/i18n/dynamic-keys.json`; translations follow in the i18n batches.
- Sign-in, sign-up and closed sign-up logic is unchanged; only presentation lives here.

## Motion

- The words of the first view are there at first paint; only the scene around them moves.
- The film holds still, one part under the other, with reduced motion and in windows lower than
  540 px. The condition is written twice: `components/site/motion.ts` and `app/site.css`.
- Words and phone never share a place: the film measures its tallest text in the language on
  screen and puts the phone below it (phones) or beside it (wide windows).
- The film between pages never takes a press, gives up after 3.5 seconds and is off with reduced
  motion. Back and forward never play it.
- Checks: `apps/web/e2e/public-site.spec.ts`.

## Screens

`apps/web/public/site/screens/<name>.avif` and `.webp`, 640 x 1385, 30 to 50 KB. They are
photographs of the running app on a phone-sized window with a demo company ("Riverside Studio",
invented people with 3D avatars, no real photos). To replace one: take the screen at 390 x 844 at
double density, save both formats at 640 x 1385, raise `?v=` in `screens.ts`. Retake a screen when
the part of the app it shows changes.
