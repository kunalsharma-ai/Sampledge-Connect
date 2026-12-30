# Rewards & Benefits

What SampConnect points can be used for (Kunal, 2026-12-30): a **Points Wallet**, gift vouchers and coupons, offers of partners, scratch cards, a wheel, and **My Rewards**. It is a section of its own (`benefits`) on the web, on the phone and in the panels. Adults only.

**Everything in it is set in MADP**, under Rewards & Benefits: categories, brands, rewards, prices, codes, stock, scratch cards, wheels, chances, limits, countries, texts and terms. Nothing is written in the code, and a brand shows up only when MADP put a reward of it there. A new kind of benefit is a new category; no build is needed.

The engine runs here, next to the points: MADP reaches SampConnect with its key, SampConnect never calls MADP. So stock, codes and draws are decided in one place at the moment somebody taps, also while MADP is being restarted.

## Switches

All off when it is new. `enabled` opens the section, `redeem` lets people take something, `chance` opens scratch cards and wheels (see below). When `enabled` goes on for the first time, that moment is kept as the start: points earned from then on count fully, older ones up to `oldPoints`.

## Wallet

The points are the ones of [streaks.md](streaks.md); there is no second balance. `RewardsService.usable()` works out what can be used here: `min(available, new + min(old, oldPoints) − used here)`. Levels and rankings follow earned points, so using points never lowers them.

## Offers

An offer is a gift card, percent off, a fixed amount off, buy one get one, cashback or a partner deal. It has a drawing and two colours, or a picture that MADP put up. It can have a smallest order, a most it takes off, dates for taking it and other dates for using it, a word on the card (members only, limited time), and `first`: only for somebody who never took a reward.

- **Draft, live, paused, archived.** Never switched on is a draft. Switched off later is paused: what people have stays theirs.
- **Coming soon.** `teaser` shows an offer or a game before it opens; nobody can take it before.
- **For whom.** Everybody, or MADP's neutral groups (`g3`), people who come from no panel, and chosen people. MADP never offers a group that says something about somebody's health. Somebody an offer is not for never sees it: it is not in the answer, and taking it answers 404.
- **Campaigns** hold offers and games together, with a banner and dates. A campaign that is off closes everything in it.
- **One notice** can go out when an offer opens, once, to the people it is for. MADP asks for it on each offer; it is off by itself.

## Taking a reward

`POST /v1/benefits/rewards/:id/take {clientId, points}`. `points` is the price on the person's screen: a changed price is asked again.

1. One row per person (`rb_members.busyUntil`) lets one thing happen at a time.
2. The order is written down (`pending`), then a piece of stock is taken, then the points, then it is `ready`, or `waiting` when somebody has to look at it. Every step counts once by its key, so the same tap sent twice, two taps at once or a restart never pays or gives twice. A step that fails gives everything back (`failed`).
3. A job finishes what was cut off, runs vouchers out after their last day and reminds people before.

Waiting orders are decided in MADP. The checks: delivered by hand, costs many points, several people from one address in a day, came in from another country than the profile says. Nobody is accused; the person reads that it is being checked.

Usually one for each person (`perPerson`, 1 from the start). Only the price of the offer is taken, and that offer is then done for this person.

**Issued, viewed, used are three things**, each with its own time on the order: `issuedAt` when it became theirs, `viewedAt` when they opened the code or the link, `copiedAt`, `usedAt` when they say so, `confirmedAt` when the shop or the partner says so (MADP uploads the references, or the partner calls its address with `?ref=RB-…`). Only the last one is proof; after it the person can't take “used” back.

A person can ask about one reward (**Get help**); the question and the answer stand on the order, and MADP answers under Requests & history.

Codes are stored encrypted, found again by a keyed hash (a code can be put up once, for one reward), and shown only to the person who has it, on a request of its own that is never cached. MADP sees the last four characters.

## Spin and scratch

Turn modes: `milestone` (a turn opens each time somebody earned so many points; none are taken), `free` (one a day, a week or a month), `activity` (a day with so many finished activities), `campaign` (only the turns everybody gets once) and `points` (a turn costs points). Every mode can have `bonus` turns on top, once for each person. Kunal chose the first one, at 10,000 points.

A part gives a reward, points or nothing, and says so. Points that are won go into the ledger as `prize`: they can be used, but they raise no level and no ranking. A part has its own chance, limit, dates and switch.

The server draws with `crypto.randomInt` over the parts that can come up for this person now: switched on, in stock, below their own limit (`most`), allowed in the country. Those are also the chances on the screen. What was drawn, the number and the weights are kept on the turn. A scratch card is decided when it is given and sends no result until it is scratched; its prize shows up nowhere before that.

**It stays closed until a lawyer has said yes.** Draws for prizes are regulated differently in every country and state, and the app stores have rules too. MADP can switch it on only with a note who checked it and when, and only for countries that are listed. Places inside a country can stay closed (Tamil Nadu is on the list from the start, with its larger cities, because panels send a city and no state), and everybody in that country confirms once that they don't live there.

## The wheel

The drawing is in the contracts (`benefit-art.ts`), the same on the web, on the phone and in MADP's preview: a stand with the rim, the disc that turns, and the gloss, the hub and the pointer. The parts look the same size; under the wheel stands the real chance of each one. The app asks the server first and turns the wheel to the part it answered (`wheelStop`), faster and then slower (`wheelTurn`). It ticks while it turns, unless somebody switched the sound off. Without movement (the device's or the app's setting) it stands on the result at once.

## Partners

A `link` reward opens the partner's address, marked as an affiliate link when it is one. `{click}` in the address becomes a number for that click; the partner gets no name and no id of a person. A partner reports a result by calling the address MADP shows (`GET /v1/benefits/partner/:key?click=`), or MADP uploads the numbers.

## Notices

`benefit_order` (yours is ready, waiting, not delivered, running out) and `benefit_news` (a turn opened, a reward came into reach, something new). The second kind can be switched off by everybody under Notifications → New rewards. A new reward is announced only when somebody presses the button for it in MADP.

## Data

Migrations `200-rewards-benefits` and `201-premium-rewards` (offers, audiences, campaigns, steps; rewards from before become gift cards or deals): `rb_settings`, `rb_categories`, `rb_brands`, `rb_rewards`, `rb_codes`, `rb_games`, `rb_campaigns`, `rb_pictures`, `rb_orders`, `rb_plays`, `rb_clicks`, `rb_members`. Points move in `reward_ledger` with `item: "benefit:…"`. Erasing an account deletes its orders, turns and clicks; its codes stay used up. Tests: `apps/api/test/benefits.test.ts`.

## Screens

- **Web and panels:** `apps/web/components/benefits/` (`benefits-screen`, `parts`, `orders`, `turn`, `wheel`, `benefits.css`), client in `apps/web/lib/benefits.ts`.
- **Phone:** `apps/mobile/src/app/benefits/index.tsx`, `src/components/benefits/`, client in `src/lib/benefits.ts`. Everything opens in one sheet, a turn over the whole screen, because iOS can't put a second one up while the first goes away.
- The menu shows the section only when `NetworkConfig.benefits` (or `section.benefits` of the Network link) is true, so it appears once MADP switches it on.
