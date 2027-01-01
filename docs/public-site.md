# Public site (landing, pricing, sign-in)

The pages people see before signing in: `/` (landing), `/pricing`, `/terms`, and the
sign-in pages (`/login`, `/register`, `/signup`, `/forgot-password`, `/reset-password`).

## Where things live

- `apps/web/components/public/`
  - `public-header.tsx` – sticky glass header: animated logo, links, language, light/dark
    switch, Theme picker, Sign in, Create workspace; phone menu.
  - `mode-toggle.tsx` – one-tap light/dark switch (also in the sign-in header).
  - `palette-strip.tsx` – all 22 palettes as swatches; a tap restyles the page.
  - `hero-scene.tsx` – the 3D hero (desktop chat window, phone call, floating icon tiles,
    orbit rings, official logo). Tilts with the mouse.
  - `landing-sections.tsx` – feature ribbon, features bento with small animated scenes,
    stats, "Make it yours" theme playground, security, closing banner.
  - `pricing.tsx` – plan cards from `GET /v1/billing/plans` (shared by `/` and `/pricing`);
    `pricing-page.tsx` – the Pricing page with FAQ.
  - `motion-bits.tsx` – `Reveal` (scroll-in), `useLoopStep`, `SpotCard`, `Face`.
- `apps/web/app/landing.css` – the `sc-l-*` animations.
- `apps/web/components/auth-shell.tsx` – sign-in pages (identity scenes stay as before; adds
  the light/dark switch, a Pricing link and floating 3D tiles around the card).

## Rules

- `/terms` and the words under the sign-up box come from `GET /v1/legal` ([legal texts](legal-texts.md)); never write them into a page.
- Only the official logo (`components/brand.tsx`). All artwork is SVG/CSS drawn here; no
  images or video to download.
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
