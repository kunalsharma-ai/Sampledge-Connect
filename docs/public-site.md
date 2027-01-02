# Public site (landing, pricing, sign-in)

The pages people see before signing in: `/` (landing), the three worlds (`/work`, `/connect`,
`/business`), the pages about the app (`/discover`, `/about`, `/broadcasting`, `/automation`,
`/avatar-studio`, `/jobs`, `/features`, `/communication`, `/networking`, `/communities`, `/gaming`, `/digital-notebook`,
`/e-books`, `/learning`, `/why-sampconnect`, `/ecosystem`), the help pages (`/help`, `/faqs`,
`/contact`, `/safety`), `/pricing`, `/terms`, and the sign-in
pages (`/login`, `/register`, `/signup`, `/forgot-password`, `/reset-password`).

## Where things live

- `apps/web/components/site/` – the cinematic pages (2027)
  - `home-page.tsx` – the order of the home page: film, universe, tour, Work, Connect, Business,
    showcase, who it is for, trust, closing. `app/page.tsx` counts the games on the server.
  - `film.tsx` – the opening film: seven scenes told like stories in a chat app. Status rings fill
    as it plays (press one to jump), messages and reactions arrive on a photo, then the real
    screen of it (`SCENES`). The promise stands beside it as three message bubbles. About 25 seconds, once per visit
    (`sampconnect.film` in the session). "Skip the film" is always there. A slow connection, data
    saving or reduced motion gets the last scene at once.
  - `universe.tsx` – twelve parts around the logo; a press shows the real screen.
  - `home-stories.tsx` (Connect as moments), `home-command.tsx` (Business, how the parts hang
    together), `trust.tsx` (what protects you: only what the app really does).
  - `world-features.ts` – every feature of SampConnect (`WORLD_FEATURES`), each in one of three
    worlds: Work, Connect or Business. The tour, the moving ribbon and the world pages all read
    this list. **A new feature starts here**: name, one line, two sentences, a real screen.
  - `home-tour.tsx` – the chat-like tour. Every answer is written by us and says so; "Ask a real
    person" opens the support. It must never pretend to be a person or an assistant.
  - `home-pillar.tsx`, `home-tiles.tsx` – one world: screens that change, and six small scenes.
  - `home-spots.tsx` – closer looks (Avatar Studio, games, jobs, notes, learning) and who it is for.
  - `home-motion.tsx` – `MotionStage` (pause), `Live` (moves only while on screen), `useTurns`.
  - `world-page.tsx` – `/work`, `/connect`, `/business`: the world and all of its features.
  - `together.tsx` – why it is different: eight separate apps become one.
  - `pages.ts` – the list of all pages with address, title, description and texts. A new page
    about the app starts here; `app/(site)/[page]/page.tsx` shows it.
  - `site-page.tsx` – the frame of every page (path, H1, buttons, "Up next", closing);
    `feature-page.tsx` – the feature pages; `openings.tsx` – the moving scene at the top of
    each; `discover-page.tsx`, `features-page.tsx`, `why-page.tsx`, `about-page.tsx`,
    `ecosystem-page.tsx`, `safety-page.tsx`.
  - `ecosystem.ts` – the other products. A product gets a link only when its address is known.
  - `closing.tsx` – friends at sunset, the scene that ends a page.
  - `phone.tsx`, `screens.ts` – `Phone`, `Laptop`, `Window` and `Photo`, and the list of real screens and
    photos with their descriptions.
  - `page-film.tsx` – `SiteLink` and the film between pages. Use `SiteLink` with `film="Name"`
    for a link from one public page to another; `PageFilm` sits once in the root layout.
- `apps/web/app/site.css` – the fonts and the `sc-together`, `sc-closing`, `sc-phone`
  and `sc-laptop` styles. `apps/web/app/site-pages.css` – the other pages; `[data-page]` holds the
  colours of each. `apps/web/app/home.css` – the home page and the worlds (`hp-`, `ht-`);
  `[data-w]` holds the colours of each world. A page that uses them has `sc-site` on its outer
  element.
  `apps/web/app/home-scenes.css` – film (`fl-`), universe (`uv-`), moments (`st-`), command centre
  (`cc-`), showcase (`sw-`), who it is for (`wf-`), trust (`tr-`).
- **The colours are fixed and come from the official logo**: green (#0b7a54), gold (#ffcb45),
  orange (#ffab45) and mint (#a9f0cd), with dark green letters. No dark blue and no violet.
  `.sc-site` sets the app's own `--sc-color-*` names to them, `.sc-day` inside it is the light
  version. A section alternates between the two. The app's palettes do not restyle the website;
  people see them in "Make it yours" on `/features`.
- **It looks like a chat.** Headings are message bubbles (`.sc-say`, `.is-own` for the answer from
  the other side), `.sc-wall` lays the chat wallpaper (`public/site/chat-wallpaper.svg`, kept in `site.css` as `--wallpaper`) under a section,
  and the steps of a page are messages that arrive beside the phone.
- **Letters follow the subject**: Fredoka for headings, DM Sans for text, Righteous for games,
  Caveat for the notebook. All are files in `public/fonts/studio/`.
- Buttons are `.nx-btn`, the main one `.nx-btn--main`. No glowing borders and no icons that float
  about without a meaning.
- **Nothing may cover anything.** The page is at most 1600 px wide with an empty margin; the
  support button stands in that margin, and in the header below 1280 px. Look at a changed page at
  360, 390, 820, 1280, 1366, 1536, 1920 and 2560 px.
- `apps/web/components/public/`
  - `public-header.tsx` – sticky header; `site-menu.ts` holds its menus (Work, Connect, Business,
    Features: three columns of links, a line for each, and a real screen that changes with the
    link under the pointer). Below 1280 px it is one sheet. Styles: `app/site-header.css`.
  - `mode-toggle.tsx` – one-tap light/dark switch (sign-in pages).
  - `landing-sections.tsx` – feature tiles and the "Make it yours" playground of `/features`.
  - `pricing-page.tsx`, `pricing.tsx` – plan cards and comparison from `GET /v1/public/plans`, with a FAQ.
  - `motion-bits.tsx` – `Reveal` (scroll-in), `useLoopStep`, `SpotCard`, `Face`.
- `apps/web/app/landing.css` – the `sc-l-*` animations.
- `apps/web/components/auth-shell.tsx` – sign-in pages: beside the form stands a photo with real
  screens (`auth/identity-scenes.tsx`), one scene for a workspace and one for a personal account.
  The form itself keeps the visitor's theme and the pickers.

## Rules

- `/terms` and the words under the sign-up box come from `GET /v1/legal` ([legal texts](legal-texts.md)); never write them into a page.
- Only the official logo (`components/brand.tsx`). Screens are real screens of the app.
  Photos show real people and have a free licence (see Photos). They are company for the words:
  never give a person in a photo a name, a quote or a review.
- A feature is named on the site only when a person can use it today. Say "in beta" where the app
  does. Numbers are counted from the code, never typed.
- Treat SEO as a core part of website development, not a post-development activity. Every new page,
  section, service, product, blog, landing page or content update must follow the established SEO
  standards automatically. The standards are under [Search engines](#search-engines).
- Copy must match what the product does. Plans, prices, trials and seat limits come only
  from the published plans; the middle card is highlighted visually with no "most popular"
  claim.
- Sign-in and sign-up wear the green look (light on a new device) until somebody picks another one:
  `signed-out-look.ts` lends the Emerald palette and saves nothing.
- Every look chosen on the sign-in pages (light/dark, palette, Theme picker) is kept on the device
  and saved to the account at sign-in (`APPEARANCE_UNSYNCED_KEY`).
- Animations use transform/opacity only and stop under `prefers-reduced-motion` and
  Settings → Appearance → Motion: reduced. Scenes hold on their final frame.
- All text goes through `t()`. Labels kept in tables are listed in
  `packages/i18n/dynamic-keys.json`; translations follow in the i18n batches.
- Sign-in, sign-up and closed sign-up logic is unchanged; only presentation lives here.

## Website settings

Console → Platform configuration → Website (`components/platform/website-tab.tsx`,
`GET/PUT /v1/platform/site`, permission `integrations.manage`, in the audit log). The public pages
read `GET /v1/site` through `lib/site/settings.ts` and are made again at most a minute after a
change. Nothing invented stands in for an empty field: no email, no link, no chat.

| Part                    | What it changes                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Support                 | the chat, the support page for requests, when you answer                                                                                          |
| Contact details         | `/contact` and the company in the structured data                                                                                                 |
| Product links           | `/ecosystem`; a product without an address is shown without a link                                                                                |
| Search engines: pages   | title, description, keywords, shared title, text and picture description, original address (canonical), hidden from search, extra structured data |
| Search engines: website | the official address, Search Console, Bing, Analytics, Tag Manager                                                                                |
| Redirects               | 301 from an old address to a new one; app addresses can't be taken                                                                                |

## Support

The button in the corner (`components/site/support.tsx`, panel in `support-panel.tsx`) is on every
public page. `openSupport('chat')` opens it from anywhere. It offers the answers of the app's own
help (`HELP_FAQS`, [Help Centre](help-center.md)), then people:

- **Chat** is the [Website Chat](website-chat.md) of the support team's own workspace. The team
  answers in its Business Inbox (assign, notes, hand on, close). Conversations are kept, an
  answer shows a number on the button. "Somebody is here now" is the real presence of the team.
- **Requests** and problem reports become tickets on the team's support page
  ([Tickets](support-tickets.md)), and the visitor gets a page to follow them.

To set it up once: make a workspace for the support team and turn Business on; Business → Website
Chat → add this website, leave the chatbot empty and write a subtitle that is true (the first one
promises an answer within minutes); Business → Tickets & Help → turn the support page on and add
categories; then put the chat key and the page's address in Console → Website → Support. Until
then the panel shows answers and the contact page only.

## Search engines

`lib/site/seo-pages.ts` lists every public page with its title, description, kind, share picture and
parent. `lib/site/seo.ts` makes the head (`pageMetadata`), the structured data (`graphOf`) and uses
what the Console says instead where it is set. `<SiteExtras path>` adds the data, the support button
and measuring. `app/sitemap.ts` and `app/robots.ts` follow the same list.

A new public page:

1. Add it to `components/site/pages.ts` (pages about the app, help pages) or to `seo-pages.ts`, with
   a title of its own (up to 65 letters with the name) and a description (90 to 165).
2. Use `SitePageFrame`, or call `pageMetadata('/path')` and put `<SiteExtras path="/path" />`.
3. One H1, headings in order, links that say where they go, a description for every picture that
   tells something.
4. Take its picture: `node scripts/site-share-pictures.mjs <page>`.
5. Link to it from the menu, the footer or a page that is near in meaning.

`lib/site/seo-pages.test.ts` fails when a page is missing, two pages share a title or description, a
length is wrong, a picture is missing, or the data claims something the page does not show.

- Structured data: Organization, WebSite, WebPage (FAQPage on `/faqs`, ContactPage on `/contact`),
  SoftwareApplication on `/` and `/discover`, BreadcrumbList. The Console refuses ratings and
  reviews in extra data. Google shows no FAQ box for a site like this one; the data only helps to
  understand the page.
- Languages change on the same address, so there is no hreflang. It needs an address per language.
- Personal links and the app itself say `noindex` (`next.config.ts`). `robots.txt` leaves them open,
  because a crawler has to read the page to see that.
- Old names (`/faq`, …) go to the new page with 301 (`next.config.ts`); the Console adds
  more (`proxy.ts`). Unknown addresses answer 404 with a page that helps on.
- The image is built where nobody knows the Console. `instrumentation.ts` asks for every page once
  after a start, so that visitors and crawlers get the real address, chat and words.

## Measuring

Analytics or Tag Manager load only when an id is in the Console and the visitor said yes
(`components/site/measure.tsx`). Until then nothing from Google is asked for, and the security
header does not allow it. Inside the app it is never allowed.

## Motion

- The words of the first view are there at first paint; only the scene around them moves.
- "Pause motion" stops everything that repeats on the home page; a scene also rests while it is
  off screen. With reduced motion nothing moves and every word is there.
- The film between pages never takes a press, gives up after 3.5 seconds and is off with reduced
  motion. Back and forward never play it.
- Checks: `apps/web/e2e/public-site.spec.ts`.

## Screens

`apps/web/public/site/screens/<name>.avif` and `.webp` (phone, 640 x 1385) and
`apps/web/public/site/desk/<name>.avif` and `.webp` (computer, 1440 x 900). They are photographs of
the running app with a demo company ("Riverside Studio"). Its people are invented; their profile
pictures are free-licence portraits. To replace one: take the screen at 390 x 844 or 1440 x 900 at
double density, save both formats, raise `?v=` in `screens.ts`. Retake a screen when the part of
the app it shows changes.

## Photos

`apps/web/public/site/photos/`. Cropped and resized, nothing else changed.

- CC0, from Wikimedia Commons (earlier Unsplash imports): phone (rawpixel), campfire (Phil
  Coffman), talk (Alexis Brown), reading (Josh Applegate), cafe (Brooke Cagle), dock.
- Unsplash licence (free for commercial use, no credit needed), photo ids: wall 1517486808906-6ca8b3f04846, hat 1491438590914-bc09fcaaf77a,
  table 1543269865-cbf427effbad, hikers
  1539635278303-d4002c07eae3, street 1536010305525-f7aa0834e2c7, sunset
  1511988617509-a57c8a288659, window 1573497491208-6b1acb260507, laptop 1516534775068-ba3e7458af70,
  highfive 1600880292203-757bb62b4baf, skyline 1529156069898-49953e39b3ac, shopkeeper
  1556740738-b6a63e27c4df, counter 1556742049-0cfed4f6a45d, laugh 1543269865-cbf427effbad,
  developer 1551434678-e076c223a692, feast 1528605248644-14dd04022da1, crew
  1522071820081-009f0129c71c. The three of the first view also have a small size (`-s`).
  Film and stories: f-open 1616587226157-48e49175ee20, f-friends 1607748862156-7c548e7e98f4, f-team
  1552664730-d307ca884978, f-creator 1492691527719-9d1e07e534b4, f-shop 1556740738-b6a63e27c4df,
  f-job 1551836022-d5d88e9218df, beach 1511895426328-dc8714191300, audience
  1540575467063-178a50c2df87, dusk 1529333166437-7750a6dd5a70, students 1522202176988-66273c2fd55f,
  devs 1531482615713-2afd69097998, lounge 1557804506-669a67965ba0, interview
  1573497620053-ea5300f94f21.
- `faces/` – the portraits of the demo company, also Unsplash licence.
- `books/` – covers from the app's own free library.
