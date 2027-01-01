# Public site (landing, pricing, sign-in)

The pages people see before signing in: `/` (landing), the pages about the app (`/discover`,
`/features`, `/communication`, `/networking`, `/communities`, `/gaming`, `/digital-notebook`,
`/e-books`, `/learning`, `/why-sampconnect`, `/ecosystem`), `/pricing`, `/terms`, and the sign-in
pages (`/login`, `/register`, `/signup`, `/forgot-password`, `/reset-password`).

## Where things live

- `apps/web/components/site/` – the cinematic pages (2027)
  - `home-page.tsx` – the order of the home page. `app/page.tsx` counts games, languages, themes
    and palettes from the product on the server and hands them over.
  - `film.tsx` – the opening film: one day with real people. It starts on a photo of eight friends,
    arm in arm like the two people of the logo. Scrolling pulls the camera back until the photo is
    the post in the feed on a laptop (`SHOT` and `POST` are the places of both), with the phone
    beside it. Six parts of the day follow (`DAY`), each with its own screens and photo. The row
    of little people at the bottom are buttons for the parts; "Skip the film" is always there.
  - `together.tsx` – why it is different: eight separate apps become one.
  - `worlds.tsx` – five worlds (`WORLDS`), each with its own colours and real screens.
  - `pages.ts` – the list of all pages with address, title, description and texts. A new page
    about the app starts here; `app/(site)/[page]/page.tsx` shows it.
  - `site-page.tsx` – the frame of every page (path, H1, buttons, "Up next", closing);
    `feature-page.tsx` – the seven feature pages; `openings.tsx` – the moving scene at the top of
    each; `discover-page.tsx`, `features-page.tsx`, `why-page.tsx`, `ecosystem-page.tsx`.
  - `ecosystem.ts` – the other products. A product gets a link only when its address is known.
  - `closing.tsx` – friends at sunset, the scene that ends a page.
  - `phone.tsx`, `screens.ts` – `Phone`, `Laptop` and `Photo`, and the list of real screens and
    photos with their descriptions.
  - `page-film.tsx` – `SiteLink` and the film between pages. Use `SiteLink` with `film="Name"`
    for a link from one public page to another; `PageFilm` sits once in the root layout.
- `apps/web/app/site.css` – the `sc-film`, `sc-world`, `sc-together`, `sc-closing`, `sc-phone`
  and `sc-laptop` styles. `apps/web/app/site-pages.css` – the other pages; `[data-page]` holds the
  colours of each. A page that uses them has `sc-site` on its outer element (headings in Lexend).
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
- Only the official logo (`components/brand.tsx`). Screens are real screens of the app.
  Photos show real people and have a free licence (see Photos). They are company for the words:
  never give a person in a photo a name, a quote or a review.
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
- Words and screens never share a place: the film measures its tallest text in the language on
  screen and puts the screens below it (phones) or beside it (wide windows).
- The film between pages never takes a press, gives up after 3.5 seconds and is off with reduced
  motion. Back and forward never play it.
- Checks: `apps/web/e2e/public-site.spec.ts`.

## Screens

`apps/web/public/site/screens/<name>.avif` and `.webp` (phone, 640 x 1385) and
`apps/web/public/site/desk/<name>.avif` and `.webp` (computer, 1440 x 900). They are photographs of
the running app with a demo company ("Riverside Studio"). Its people are invented; their profile
pictures are free-licence portraits. To replace one: take the screen at 390 x 844 or 1440 x 900 at
double density, save both formats, raise `?v=` in `screens.ts`. Retake a screen when the part of
the app it shows changes. When `desk/feed` changes, measure `POST` in `film.tsx` again.

## Photos

`apps/web/public/site/photos/`. Cropped and resized, nothing else changed.

- CC0, from Wikimedia Commons (earlier Unsplash imports): phone (rawpixel), campfire (Phil
  Coffman), talk (Alexis Brown), reading and sofa (Josh Applegate), cafe (Brooke Cagle), dock.
- Unsplash licence (free for commercial use, no credit needed), photo ids: friends
  1529156069898-49953e39b3ac, wall 1517486808906-6ca8b3f04846, hat 1491438590914-bc09fcaaf77a,
  table 1543269865-cbf427effbad, office 1600880292203-757bb62b4baf, hikers
  1539635278303-d4002c07eae3, street 1536010305525-f7aa0834e2c7, sunset
  1511988617509-a57c8a288659, window 1573497491208-6b1acb260507, laptop 1516534775068-ba3e7458af70.
- `faces/` – the portraits of the demo company, also Unsplash licence.
- `books/` – covers from the app's own free library.
