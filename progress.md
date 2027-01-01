# Progress: Samp360 DIY, MADP and SampBuzz in My Applications (branch claude/project-thread-vo1l42)

Done: official animated logos (web SVG, phone WebP, stills), starter entries for new and existing workspaces, Add application guides,
Console connections (Samp360 DIY, MADP team). Stacked on one-click opening (claude/project-thread-8kobsy). Docs: app-logos.md.
Decisions: MADP starts for admins only; its team connection is separate from the panel members' one; neither is on the public site.
Tests: api applications, samp-apps; contracts app-brands; web samp-app-logo. Pending: both apps' teams build their side; real phones.

# Progress: terms, offers, privacy and consent words (branch claude/project-thread-4wqvvj)

Done: texts in English and Hinglish (contracts legal-texts.ts), GET /v1/legal, draft and publish for MADP, migration 241; the box at
every sign-up, a line under sign-in and /terms, web and phone; the version somebody agreed to is kept. Docs: legal-texts.md.
Decisions: panel members' own terms unchanged (they get no business messages); a new version does not ask existing people again.
Tests: api/test/legal-texts, contracts legal-texts. Pending: a lawyer's check, the company's legal name, real phones.

# Progress: Business Stage 3 (branch claude/project-thread-k1zg7d)

Done, server, web and phone, one commit each: 1 reports (Excel, PDF, CSV, by email); 2 loyalty and feedback; 3 enquiry forms, API keys,
signed events, links page; 4 tickets, help articles, support page, roles with levels, approvals told, activity log. Console limits for
all. Migrations 237 to 240. Docs: business-reports, loyalty, business-integrations, support-tickets, business-roles.
Decisions: no named products claimed as connected; customers' names never in the activity log; giving access stays with the owner; an
answer that could not be sent says so; own roles, forms, keys and settings are web only. Advertisement Manager stays hidden, not built.
Tests: api business-reports, loyalty, business-integrations, support-tickets.
Pending: real phones, a real email provider, a webhook to a real outside address.

# Progress: Business Stage 2, bookings (branch claude/project-thread-k1zg7d)

Done, server, web and phone: services with length, places, price, people and own times; opening times and days off; public booking page
and the customer's own page (move, cancel, calendar file, order to pay); week, list, numbers, export; reminders; yes of the team if
wanted; order from a booking; two Automation triggers; Console limit; link in the Business Inbox; bookings in the CRM. Migration 236,
which also rebuilds two CRM indexes of 234 (stability test on main). Docs: bookings.md.
Decisions: free times only from the server, one lock per workspace; the team may book outside opening times, never twice; "did not
come" is never told to the customer; no payment while booking, an order is made from it; booking is not a yes to offers.
Tests: api/test/service-bookings. Pending: real phones, a real email provider. This completes stage 2; next: stage 3.

# Progress: Business Stage 2, catalogue, shop page, orders and payments (branch claude/project-thread-k1zg7d)

Done, server, web and phone: products and services with choices, stock, pictures, collections, coupons; public shop page with cart and
wishlist; orders of guests, of people signed in and written down by the team; steps, invoice, returns, refunds on record, numbers,
export; Razorpay and Stripe (the business's own account); three Automation triggers; Console limits. Migration 235. Docs: shop.md.
Decisions: SampConnect never holds or moves money; paid online only when the service confirms; ordering is not a yes to offers.
Tests: api/test/shop. Pending: a real Razorpay and Stripe account, real phones; next PR: bookings with their triggers.

# Progress: Business Stage 2, Automation Studio and CRM additions (branch claude/project-thread-k1zg7d)

Done, server, web and phone: 11 new triggers, 7 new steps (wait for them, conversation steps, add to CRM, start workflow, webhook),
versions, retries, Console limits; CRM reports, forecast, duplicates and merge, export (web), birthdays, lost reasons. Migration 234.
Decisions: people outside the CRM go through workflows without names until they write; webhooks https only, signed, managers only.
Tests: api automation-studio, crm-tools. Docs: automation.md, business.md.
Pending: real phones; next PR: catalogue, orders and bookings with their triggers.

# Progress: Business Stage 2, chatbot, website chat and live support (branch claude/project-thread-k1zg7d)

Done, server, web and phone: chatbot builder (canvas and list, try it, versions), the same chatbot on SampConnect and on websites,
website chat for guests and for people with an account, allowed websites, live support in the Business Inbox (stages, Taking chats,
take over, hand back, assignment notices), Console limits. Migration 233. Docs: chatbot.md, website-chat.md.
Decisions: no AI, only published texts; guests are never matched by a typed email, only by signing in; text and links, no files yet.
Tests: api/test/business-support, contracts chatbot.
Pending: real websites and phones.

# Progress: Business Stage 1, broadcasts inside SampConnect (branch claude/project-thread-24npt2)

Done, server, web and phone: SampConnect as a broadcast channel, audiences from your own network (numbers only), offers only after
a yes, "ask first", up to 10 clickable buttons with counted answers, batches, up to 3 reminders, "finished" for surveys, Stop and
Offers in the chat and in My Safety & Privacy, replies in the Business Inbox, daily limit and "everyone" in Console. Migration 232.
Docs: broadcasts.md → SampConnect, Batches, Reminders, Finished.
Decisions: a business never sees who is in an audience; group members are no source; text only on the Connect side.
Tests: api/test/business-network, broadcasts, client-inbox.
Pending: Stage 3 (reports, integrations).

# Progress: an app in the chat switch only when both have an account (branch claude/project-thread-os4e4x)

Done: server, web and phone offer and take an app only when both people have an active account in it. Kunal 2026-12-31;
replaces "every app the other person uses" of 2026-12-28. Docs: app-chats.md. Tests: api/test/app-chats.test.ts,
mobile appChats.test.ts. Pending: deploy.

# Progress: Daily News, more of it (branch claude/project-thread-m7pypi)

Done, web (full app and panels): 7 days instead of 24 hours, the last day on top and "Earlier this week" below; stories in other
languages in a section of their own, not translated; more sources (Factly, GOV.UK, European Commission, US State Department,
Federal Reserve, FDA, more of The Conversation). Still only in memory. No migration. Docs: learning-hub.md → News.
Decisions (Kunal 2026-12-30): 7 days, all languages, new sources that need no permission.
Tests: api/test/learning-news, contracts learning-online, e2e learning-library (news).
Pending: more news from India needs a publisher's permission.

# Progress: Network, pick your look (branch claude/network-looks)

Done, web, full app and panels: nine looks for the Network (Spotlight, Gallery, Side by Side, Classic, Orbit, Deck, World, Story,
Quick List), chosen by every member and kept with the account; one colour per look; the coloured shelves are gone. No migration.
Docs: discovery.md → Looks.
Decisions (Kunal 2026-12-30): few colours; the member chooses; Spotlight is the default; no points for it.
Tests: contracts/network-look, e2e/connect; looked at in the full app and in a panel, computer and phone size, light and dark.
Pending: the phone app (its Network is a screen of its own).

# Progress: Daily News, country filter and no stored news (branch claude/project-thread-m7pypi)

Done, web (full app and panels): country filter with flags and search, default country, 14 categories, language, publisher and
search together, 30-minute refresh, strict 24 hours, credits for every publisher. Nothing about news is stored; saved news, news
notes and news history ended. Migration 203. Docs: learning-hub.md → News.
Tests: api/test/learning-news, contracts learning-online, e2e learning-library (news).
Decisions (Kunal 2026-12-30): zero storage; only sources that are free and need no permission, always named; PIB stays off.
Pending: Global Voices in other languages and NASA pictures could not be reached from the workspace; look at Console, News, Sources.

# Progress: Network, the redesign of People (branch claude/project-thread-l4st38)

Done, web and phone: People is now Network (discovery cards, profiles, My Network), privacy for each part of a profile with a
preview, "ask for a message", mutual connections, weekly limits, spam protection, Console → Network settings. Migration 173.
Docs: network.md → The Network section.
Decisions (Kunal 2026-12-29): everybody is listed, with their own privacy; no roles, workspaces or work titles in social profiles.
20 requests a week, from Monday, India time; withdrawn ones count; declining is silent.
Tests: api/test/network-redesign (the 15 scenarios), social-sphere, panel-network; looked at on web, tablet, phone size, phone app, Console.
Pending: real phones (new phone build); translations of the new texts.

# Progress: Voice notes in the Knowledge Hub (branch claude/project-thread-imma9v)

Done: speak a note on web and phone (81 languages and variants, start, pause, stop, correct, save), tidy text, English notes, optional own
Whisper server with language detection. No migration. Docs: knowledge-hub.md → Voice notes.
Tests: contracts/knowledge-voice, api/test/knowledge-voice, e2e/knowledge-voice.
Decisions: the browser's and phone's own recognition first (free); no sound is stored; the dialog says who hears it.
Pending: real microphones, Safari, Edge and phones, each language; new phone build.

# Progress: Connect for MADP's panels (branch claude/panel-network-base)

Done, part 1: members of MADP's panels (`PANEL_NETWORK`), run only by MADP: one account per person, states (notice, join,
opt-out, guardian), a closed list of routes, messages only between connections, 1 MB files, no calls, the teen side.
Migration 171. Docs: panel-network.md. Tests: api/test/panel-network, api/src/panel-network.
Decisions (Kunal 2026-12-28): 16 sections with fixed names; T2O and MFR adults listed after a notice, MHO by joining.
Also done: the web view with the 16 sections, paged directory, Vibe, Publish, Communities, reports and numbers for MADP.
Done, part 2 (Kunal 2026-12-29): one Network for members, workspaces and personal accounts, rules per person instead of per
installation; People → Everyone (names A to Z, letter bar, one-tap Connect), the same list in the panels' dashboards. Test: api/test/panel-open.
Done, part 3 (Kunal 2026-12-29, no server work): Console → Connected apps → MADP gives one code; no variables, no second web
container. Test: api/test/madp-link.
Pending: Everyone in the phone app (it finds members by search already); erasure; a load test.

# Progress: Final PR for 29 December, everything together (branch claude/project-thread-7qnj2y, PR #471)

Done: #464, #466 to #470 and #472 in one branch; names follow the brief; face filters follow the Console feature
`calls.backgrounds`; Vibe Live, Community Hub and avatar screens fixed at phone width; Greetings without a saved avatar.
Left out: #465 (panels) and the Dependabot updates.
Pending: real phones, Safari and Firefox; new phone build; build jitsi-web again.

# Progress: Solar Explorer and World Explorer, full screen (branch claude/project-thread-9cxb6w)

Done: both explorers fill the screen on web and phone; menu, card, panel and rows float in one grid and can all be
hidden; tours, sky colours, country markers, population towers, facts with sources for all 250 places. No migration.
Docs: learning-hub.md → Full screen, solar-system.md → Screen. Tests: contracts learning.test.ts, e2e learning-*.
Pending: real phones.

# Progress: My Learning Hub, 18 subjects and a new first page (branch claude/project-thread-j6t373)

Done: 18 subjects (facts, illustration to move, readings, infographic, word cards, quiz, quick session, journey with
certificate), Fact of the day, weekly challenge, opt-in Knowledge leaderboard, Picked for you, share cards, new first page, new
name. Migration 171. Docs: learning-hub.md. Tests: contracts learning*.test.ts, api/test/learning, e2e learning-subjects.
Decisions: the leaderboard is off until a person joins; journeys give a certificate that says it is no accredited qualification.
Pending: a person who knows each subject should read the texts once; real phones; full-screen world and Solar System are another thread.

# Progress: Face filters for live and video calls (branch claude/project-thread-1zpnpb)

Done: 71 face filters, 9 new looks, one Filters panel on web and phone, both call engines, guest page, ringing screen,
VibeLive (`LiveEffectsButton`), favourites on the account, private preview, battery saver. No migration, no switch.
Docs: camera-filters.md. Tests: contracts/camera-filters, web/camera-look, filters/quality, api/call-backgrounds, e2e/camera-filters.
Decisions: what is worn is never saved; the phone uses pictures of the web's models; a live background is for that broadcast only.
Pending: VibeLive's stage and setup screens mount the button in their own redesign; build jitsi-web again; try on real phones (iPhone code not compiled yet).

# Progress: VibeLive alerts, asking to watch, richer comments (branch claude/project-thread-0rjuvu)

Done, web and phone: live card with Join in every account, alert choices and a bell per person, Ask to watch, invite
while on air, any emoji as reaction (also on comments), stickers, GIFs, pictures, @names and comment filters, live
numbers, achievement pictures, new live screen. Migration 172. Docs: vibelive.md.
Tests: api/test/live.test.ts, contracts live.test.ts.
Decision: "Others may ask to watch" starts on for followers and connections; the host can switch it off.
Pending: camera filters (own thread fills components/live/live-effects.tsx and LiveEffects.tsx); real phones, Safari, Firefox.

# Progress: Community Hub and Social Studio (branch claude/project-thread-rb7hck)

Done: Teams & Channels is Community Hub, Publishing is Social Studio (web and phone, addresses unchanged). Hub: company
cover, urgent notices that stay until read, launches/milestones/celebrations, files, emoji and nine reactions in comments,
link cards, "Who can do what". Studio: overview, library, adapt, where it fits, calendar with moving, categories,
approval by a colleague, analytics with "Unavailable". Migration 171. Docs: community-hub.md, company-social.md,
social-publishing.md. Tests: api/test/social-studio, community-*, company-social; contracts/social-studio.
Decisions: the company's space reuses the same screens (`SocialSpaceProvider`); no paid service added.
Pending: real platform connections need app keys and live accounts; a check on real phones.

# Progress: 3D Avatar Studio (branch claude/project-thread-vuojxa)

Done: realistic full-body 3D avatars (people, face, hair, beards, clothes, extras, prints, poses, expressions, places),
live studio, greetings with own words, pictures in chats, comments, lists and status, camera-off avatar in calls and
VibeLive; web and phone. No migration. Docs: avatar-studio.md → 3D avatars, avatar-3d-assets.md (all CC0).
Tests: contracts avatar3d.test.ts, api/test/avatar-studio.test.ts.
Decisions: a drawn avatar changes only when its owner saves the 3D one; pictures are drawn on the viewer's device.
Pending: real phones and graphics cards, avatar as a moving camera picture (after the camera filters PR), translations.

# Progress: Connected apps, one code per app (branch claude/project-thread-uvbtuk)

Done: Console tab "Connected apps" (was Partner links): a card per app, Connect gives one connection code `scc1_`
(address + key), the app adds its own web address (`PUT /v1/partner/me/origins`). An app's made double of a company is
put together by itself once the owner is proved (company-doubles `putTogetherByItself`). Linked companies list all
members in Network unless they chose their own setting. New client asks for apps next to the Super Admin (`apps`).
No migration. Docs: connecting-apps.md (Connection B), company-chat.md. Tests: api/test/connected-apps, client-apps.
Decisions: old keys keep working; the auto put-together keeps the proof rules of ADR 0213 (SampForce side).
Pending: SampBidx, SampCrew, SampTrek add the code paste box on their side; live server rebuild.

# Progress: threat protection for files and links (branch claude/project-thread-oft7mi)

Done: one server-side gate for every file and link (type, macros, archives, PDF, QR, links, ClamAV), quarantine,
incidents, decisions, roles, Security Command Center in the Console, Threat protection in Settings, warnings and "where
does this link go?" on web and phone, `clamav` service. Migration 170. Docs: security.md.
Tests: api/test/security-gate.test.ts, api/src/security/*.test.ts.
Decision (Kunal 2026-12-28): built-in checks until ClamAV first answers; from then on no file passes without its scan.
Decisions: malware can't be released by anyone; workspaces can only be stricter; no outside service is on by default.
Pending: start `clamav` on the live server; Web Risk and VirusTotal need live keys to be tried; no sandbox.

# Progress: Safety & Misconduct Control Center (branch claude/project-thread-m8xfzy)

Done, part 1 of 3: 3 warnings (amber, orange, red, acknowledged), then 2 days, 7 days, then a Console Admin; every
section checked; pictures, videos and documents checked on our server; Unblock user and Reset strikes. Migration 164.
Docs: safety.md. Tests: api/test/trust-safety, safety-media; engine/disguise.test.ts.
Decisions (Kunal 2026-12-28): 2 and 7 day suspensions open by themselves; the permanent step waits for a Console Admin.
Done, part 2 of 3: "Your Safety Matters" notice (Block, Report, Block & Report, Dismiss), My Safety & Privacy, who can
reach me, new Console numbers and filters. Migration 165. Tests: api/test/safety-protection.
Done, part 3 of 3: "Suspended by SampConnect": five statuses on photos, names, profiles and chats, notices to the people
who wrote with the person, approved reason, announcement by a Console Admin; Activate / Deactivate for any account at any time. No migration. Tests: api/test/account-status.
Pending: real phones, real mail, native-speaker review of the lists.

# Progress: VibeLive on weak and missing networks (branch claude/project-thread-g76luh)

Done: works on a company network without internet (the phone app asked an outside address before); Data saver, Sound
only and automatic fallback; weak and lost connection notices; comments, plans, rooms and registrations wait for the
connection; lists readable offline. Web and phone. No migration. Docs: vibelive.md → Weak networks.
Tests: contracts live-offline.test.ts.
Pending: real phones on a real weak network, Safari and Firefox.

# Progress: Teams & Channels community hub (branch claude/project-thread-lvmbbf)

Done, stage 1 of 5, web and phone: channel pages, five kinds, create in steps, Discover, follow, company feed with
posts, polls, reactions, comments, shares, drafts and saved, notifications, reported posts, menu settings.
Migration 164. Docs: community-hub.md. Tests: contracts community-hub.test.ts, api community-hub.test.ts.
Decisions: a channel is the existing chat plus a page; internal channels, the feed and social accounts are three parts.
Stage 2, web and phone: announcement centre (10 kinds, chosen teams and people, confirming, readers, reminders, end), scheduled
posts, events from the shared calendar with ratings. Migration 165. Tests: api community-announcements.test.ts.
Stage 3, web and phone: company social accounts on the Publishing engine (`company: true`), approval, calendar, company page,
posts shown in a channel. Migration 166. Docs: company-social.md. Tests: api company-social.test.ts.
Stage 4, web and phone: moderation (queue, hide, remove, limits, rules, history), channel analytics with Excel and PDF, search,
channels named in posts. Migration 167. Tests: api community-care.test.ts.
Stage 5, web and phone: leaderboard with points and badges, campaigns with ideas and results, channel library. Migration 168.
Tests: api community-engage.test.ts, community-roles.test.ts (every route as ten kinds of account). `community.manage` now
needs the Super Admin's switch: before, every admin had it.
Pending: real platform keys to try a real connection. A check on real phones.

# Progress: notifications for every Work section (branch claude/project-thread-4m9uw1)

Done: tasks, requests, projects, boards, Knowledge Hub, recordings, minutes and app access send a card in the chat with
the person plus a named notification (pop-up, bell, push); news about them alerts only. Web and phone. No migration.
Docs: notifications.md → Work sections. Tests: api/test/work-notifications.test.ts.
Decisions: more than 25 people at once get the notification without a card; taking away a note is silent.
Pending: a push on a real phone.

# Progress: Creative Studio (branch claude/project-thread-r3893m)

Done: stage 1, emoji library on web and phone (2D, 3D, animated; search, tones, recents, favourites, collections,
movements, words). No migration. Docs: creative-studio.md. Tests: contracts creative.test.ts, api creative.test.ts,
offline engine.test.ts.
Decisions: MIT artwork only (Microsoft Fluent Emoji); every studio message is `metadata.creative` with a plain text
version written by the server; preferences live in the synced appearance.
Stage 2, stickers: 354 animated stickers in 20 packs, sticker maker, My stickers. Migration 163.
Stage 3, cards: 106 occasions, about 790 designs in 9 styles, 3D openings, music, writer, creator, My templates. No migration.
Decisions: a card is checked data drawn by script-free CSS (contracts card-art.ts), the same on web and phone.
Stage 4, HTML cards: ten layouts for every occasion, upload (HTML, CSS, pictures, ZIP), editing without code, code editor,
email download. New in contracts: parse5, fflate (already used by the API). No migration.
Decisions: HTML is cleaned by allow-list on the server, shown only in a sandboxed frame without scripts; links are left out.
Stage 5a, sending: many chats at once, scheduled cards, email, public links (/card/<code>), picture/GIF/video, drafts, sent and
shared shelves, company strip with an admin rule. Migration 164. Web and phone; the phone makes files with the page /card/maker.
Fixed: personal accounts were refused `/v1/creative` (saving own stickers and cards).
Stage 5b, Console library: occasions, designs and stickers added while everything runs, live on web and phone. No migration.
Decisions: one small list every app fetches when the studio opens; an occasion is words plus a look, its cards draw themselves.
Pending: picture, GIF and video on a real iPhone and Android phone.

# Progress: one account and "Send to" any app (branch claude/project-thread-os4e4x)

Done: a company already in SampConnect is recognised when its Samp app joins (one Console confirmation, no second
accounts); "Here twice" puts existing doubles together; the chat switch offers every app the other person uses.
Docs: company-chat.md, app-chats.md. Tests: api/test/company-doubles.test.ts, app-chats.test.ts.
Decisions: the organization made in SampConnect stays; names and mail never join anything by themselves.
Checked by reading: SampForce and SampBidx (main, 2026-12-28) need no change.
Pending: deploy, then press Same company in the Console for the live company.

# Progress: what the full SampConnect shows, per app (branch claude/project-thread-4yrtjs)

Done: Features switches per connected app (all clients or one), live in open tabs; "Open full SampConnect" button in
clients' own apps; the full tab no longer keeps the panel's short menu. Migration 162. Docs: app-layout.md.
Decision (Kunal 2026-12-28): hiding counts only in the tab opened from that app.
Pending: try it on the live SampForce. The phone app is unchanged: apps open SampConnect in the browser.

# Progress: a client's own app, connected from New client (branch claude/project-thread-4yrtjs)

Done: New client → Connect app (SampConnect only, own app or website, Samp app), one line per client (`/chat.js`),
App connections card on every client's page, email with the line, automatic sign-in with a key. Migration 161.
Docs: client-apps.md. Tests: api/test/client-apps.test.ts, contracts client-apps.test.ts, web/e2e/client-app.spec.ts.
Decisions: the client's own team only, not website visitors; one address and switch per connection; passwords are
typed only in SampConnect's own window; Samp apps join by the Super Admin's exact email.
Pending: try it on a live client site. Not built: chat for a client's customers, native phone apps of clients.

# Progress: Learning Hub (branch claude/project-thread-52d06l)

Done: all six phases. Globe, 250 country pages, regions, 32,000 cities; library of about 13,500 things
with sources; science topics, space, facts; quizzes marked by the server, paths, badges, My learning;
one design and animation system; console desk (look, articles, corrections, usage, coverage); phone
through a safe bridge. Migration 160. Docs: learning-hub.md.
Tests: contracts learning and learning-library, api learning.test.ts, mobile learnBridge, web/e2e
learning-hub.spec.ts.
Decisions: Connect side only; no home country and one neutral map; facts are files, not requests;
Wikidata instead of UNESCO's list (not free to copy); no exchange rates without a checked live source.
Pending: check on real phones and the installed desktop app.

# Progress: VibeLive, live broadcasts on Connect (branch claude/project-thread-g76luh)

Done, all phases, web and phone: live, comments, reactions, real counts, guests, spotlight, moderators,
questions, screen sharing, polls, quizzes, battles, plans, rooms, recording with consent, replays, Explore,
creator pages with earned badges, numbers, reports, Console. Migration 159. Docs: vibelive.md.
Tests: api/test/live.test.ts, contracts live*.test.ts, mobile lib/liveLink.test.ts.
Decisions: LiveKit from calls is reused; counts come from the video server, never from an app; limits
start at 3 broadcasts x 100 viewers, 720p, 2 hours; recording is off until the Console turns it on.
Pending: real phones, load test. Not built: handing the host role over, a delivery network, iPhone
screen sharing.

# Progress: My Journey (branch claude/project-thread-wt8t2j)

Done: habits, Goal Studio, planner, calendar, streaks, focus, garden, balance, Future Me, vision
boards, journal, challenges, sharing and groups, achievements, analytics, reports, My Year, settings;
web and phone, MySpace widget, My Calendar layer, reminders, Console limits. Migration 160-my-journey.
Docs: my-journey.md. Tests: api/test/journey.test.ts, contracts journey-logic and journey-view.
Decisions: private by default, never readable by admins or the Console; belongs to the network
identity; streak days are only protected when the person asks; no AI.
Pending: check on real phones; home-screen widgets need a native build.

# Progress: Games and Brain Arena transformation (branch claude/project-thread-pem6y2)

Done: Festive Catch fixed and rebuilt; look settings (3D/2D, quality, music, calm); chess in 3D and 2D with 256
puzzles; Logo Challenge, typed flags, flag streaks, nine more brain games; ten levels, eight skills and the
Gaming & Brain Performance Dashboard; seven races, four action games, eight sports (all 3D and 2D) and Mahjong
Pairs; 3D labels and row, newest featured games. Web and phone.
Docs: games-hub.md, games-racing.md, games-action.md, games-sports.md, games-ai.md, games-adventure.md,
brain-logos.md, brain-performance.md (Levels and skills, Dashboard).
Then (Kunal: every game in 3D and 2D): a 3D table for all scene games, exhibits for flags, globe and
keyboard, stadium, cricket ground and strip, 3D for the adventure and salon games, 2D for the three
WebGL games, all of it in the phone app too. Docs: games-hub.md → 3D and 2D.
Tests: web games-in-3d; contracts games-table-pictures, games-_, brain-_; api games-hub, brain-performance, brain-games.
Decisions: 3D scenes load only when used; the device plays and the server replays the log once; games with
others are arenas (same course, best checked result); no migration.
Pending: check on real phones; side-by-side live racing would need a server that runs the race.

# Progress: A separate chat for each Samp app (branch claude/project-thread-os4e4x)

Done: switch with app logos in a chat (SampConnect, shared apps, Social), one chat per app, app filters and badges in the
list, notifications and calls that name the app, only the app's own chats inside an app; web and phone. Migration 159. Apps with name, logo, colour and sound from the
Console (new ones need no code; migration 160); animation and sound on every switch.
Docs: app-chats.md. Switch rule: messages out, logo alone, messages in; one sound at a time.
Tests: api/test/samp-apps.test.ts, api/test/app-chats.test.ts, contracts app-chats.test.ts, mobile appChats.test.ts, web/e2e/chat-modes.spec.ts.
Decisions: separate histories, not one mixed timeline; old chats go to the app both people use; no app picked and no chat
yet means SampConnect-only; groups and channels stay outside apps.
Pending: check on real phones and inside each live Samp app.

# Progress: Phone app redesign (branch claude/project-thread-jezn0r)

Done: stages 1-6 in docs/mobile-parity.md (tabs + Connect hub, speed, chats and calls, notification
filters, Projects, polish, regression in the web preview).
Decisions: Connect only filters, it never switches sides; a call lives outside its screen.
Pending: real Android and iPhone; system call screen; Jitsi calls can't be minimised.

# Progress: Vivid Analytics & Insights on Connect (branch claude/project-thread-kooerw)

Done: own colours per section, moving hero with a headline and live changes, count-up tiles, "What
changed", goals strip, a card for every section, curved charts, new join card; web and phone, light and
dark, reduced motion. Docs: insights.md → Design. Tests: contracts insights-hub, tokens section-identity.
Decisions: no new figures or API; meetings left the Connect Calls section (work figure); the words are
worked out in contracts for both apps.
Pending: check on real phones.

# Progress: Trinity Theme Studio (branch claude/project-thread-emn26f)

Done: a look of its own for the menu, the lists and the open page, on web, installed desktop app and
phone, in Work, Connect and Business; 30 themes, 36 three-panel combinations, a designer with live
preview, places (whole app, side, layout, section), My Themes, organization themes and rules.
Docs: trinity-themes.md.
Tests: design-tokens zones, contracts trinity, api zone-themes, web/e2e/trinity-themes.spec.ts,
mobile lib/zones and sync/actions.
Decisions: part of the existing appearance (no migration, off until chosen); contrast is corrected
automatically; the right panel also draws chats unless a chat has its own theme; on the phone each
screen takes the look of the panel it is on a computer, and moving backgrounds stand still.
Pending: check on real phones and the installed desktop app.

# Progress: Your Voice feedback hub (branch claude/project-thread-8qd5hf)

Done: Your Voice section, feedback shortcut on every screen, team desk for workspaces and for the
console, IdeaSphere, ratings, numbers, settings; web and phone. Migration 158. Docs: your-voice.md.
Tests: api/test/voice.test.ts, contracts voice.test.ts, mobile voiceSection.test.ts.
Decisions: submissions and Help questions are one record; ideas are public only with the author's yes
and the team's approval; on the phone's tab screens the shortcut is in the Create (+) sheet.
Pending: check on real phones; numbers and settings are web only.

# Progress: Switch layout and switch sounds (branch claude/project-thread-kljzon)

Done: Work, Connect and Business share the switch equally on web and phone, so the highlight never
covers a neighbour (any width, language, right-to-left); one original sound per side, with a Switch
sounds setting. Docs: navigation.md → Switch layout, Switch sounds.
Tests: web/e2e/side-switch.spec.ts, contracts notification-studio.test.ts.
Decisions: equal shares instead of a wider open side; sounds are on by default, follow mute and
volume, and never play during a call.
Pending: listen on real phones.

# Progress: Global events, clock and world clock in My Calendar (branch claude/project-thread-tc2hwq)

Done: shared events (public, organization, department, team, chosen people) as one record each,
publishing, Worldwide tab, holidays by country, answers, comments, follows, live chat cards, public
page /e/<id>, eight views, drag to move, six clock styles, world clock, files, Console and
organization rules; web and phone. Migration 154. Docs: global-calendar.md.
Tests: api/test/global-calendar.test.ts, contracts world-events and world-clock, e2e a11y.
Decisions: built into My Calendar, not a new section; members' public events wait for approval in the
console; private events live in their own collection and can't be published.
Pending: check on real phones and the installed desktop app. The phone's web preview build needs a
fix of its own (expo-system-ui with react-native-web 0.22, already so on main).

# Progress: Full Console Admin control (branch claude/project-thread-vrp18a)

Done: on top of #400 and #401: organization lifecycle (terminate, lockdown), users and any role from the
console, locks the client can't undo, denied permissions, sessions, password rules, teams, subscription
actions, read-only preview, emergency feature switch, dashboard, exports, chained audit log; web, phone
and desktop. Migration 153. Docs: console-control.md. Tests: api/test/console-control.test.ts.
Decisions: replaces "the console never sets roles"; a preview never shows private content; a locked
down organization stays locked after reinstate or restore.
Pending: check on real phones and the installed desktop app; verified email for personal sign-up.

# Progress: One hierarchy, user capacity and archive (branch claude/project-thread-pyvv6e)

Done: Console admin, Super admin, Admin, Member everywhere (`orgRoleOf`); one total number of users;
Delete archives clients and users, permanent deletion only from the archive; admins of chosen teams;
one Users directory on web and phone; migration 151 with a way back. Docs: hierarchy.md.
Tests: api/test/hierarchy.test.ts, contracts hierarchy.test.ts.
Decisions: the console keeps account safety actions and naming a new primary super admin for recovery,
never roles; guests are outside accounts, not a role; Business seats stay a subscription limit.
Pending: check on real phones; role changes inside SampForce and SampCrew live in their own code.

# Progress: Email templates (branch claude/project-thread-4kr7of, on top of qziag7)

Done: mail/layout.ts (one layout), mail-art.ts + assets/email (29 pictures, sent inside the email),
templates.ts (34 kinds with samples), campaign-mail.ts, Console → Email (SMTP) → Templates with
preview and test send. Docs: email.md → Templates. Tests: templates.test.ts, account-email.test.ts.
Decisions: no new emails were added; meeting reminders and booking emails are now logged as "Meeting".
Pending: look at them in real Gmail and Outlook; emails are English only.

# Progress: SMTP, account invitations, Console Admin naming (branch claude/project-thread-qziag7)

Done: mail/ (smtp.ts checks, mailer.service delivery log + retries, account-mail templates), Console →
Email (SMTP), invitations/ (one-time activation links for every new account), /activate, resend and
cancel on web and phone, no temporary passwords for new accounts, platform role = Console Admin.
Migration 152. Docs: email.md (super-admin.md is now console-admin.md). Tests: account-email.test.ts.
Decisions: "Connected" only after a real email was accepted; the link is shown only if email failed.
Pending: bounce feed; join with the hierarchy branch (call invitations.create after addPerson).

# Progress: Plan expiry (branch claude/project-thread-wlufq3)

Done: contracts plan-expiry.ts (rules, stages, planExpiryOf, what stays open), api/src/plan-expiry
(service, controller, 5-minute sweep), lock checked in AuthGuard + message:send, migration 151, partner
`PUT /v1/partner/orgs/{id}/plan`, web PlanExpiryGate (reminder, expired, read-only bar, Welcome back),
Console tab Plan expiry. Docs: docs/plan-expiry.md. Tests: api/test/plan-expiry.test.ts,
contracts plan-expiry.test.ts. Screens: /mnt/project-files/sampconnect/plan-expiry/.
Decisions: only hand-assigned plans with an end date and SampForce dates lock (not Stripe, trials);
default read only after 7 grace days; support chats (partner support or a chat with a guest) stay open.
Pending: SampForce side sending plan dates; Expo expired card; real-phone check.

# Progress: Analytics & Insights redesign (branch claude/project-thread-obe4qd)

Done: hub API (/v1/network/insights/hub), 16 sections on web and phone, daily summaries
(insight_days, migration 150), smart insights with evidence, goals, report builder with
background PDF/Excel/CSV and print, saved setups, group reports, workspace rules, audit entries.
Files: contracts/insights-hub.ts (catalogue), api/src/insights/_, web and phone
components/insights/_, docs/insights.md, api/test/insights-hub.test.ts.
Decisions: no message text is ever kept or returned; streaks and rewards are only read through
their services; no percentage against zero; screen time is not counted.
Pending: check on real phones.

# Progress: Reliable voice and video calls (branch claude/project-thread-vz0j0q)

Done: call lifecycle rules in contracts call-lifecycle.ts; server (one call per person, first device
answers, dead calls closed before redial, `/calls/ringing`, room reopened after a media server restart);
web lib/calls.tsx + call-session.ts + call-pending.tsx; phone state/calls.ts, useCallMedia.ts,
PendingCall.tsx, socket reconnects after a server restart. Docs: calls.md (Call lifecycle),
call-status.md, call-history.md. Tests: calls.test.ts, call-lifecycle.spec.ts, phone calls.test.ts.
Decisions: ending is final; a reload or lost connection keeps the seat for 30 seconds.
Pending: check on real iPhone and Android devices.

# Progress: Add applications in five steps (branch claude/project-thread-8rjlfc)

Done: contracts application-guides.ts (facts per app, read from their code 2026-12-23), statuses
config_required/pending, API checkSignInStart + email_verified + first-time hint + checklist PDF, web
app-wizard/app-guides/app-parts, launcher Set up/Manage, phone statuses and messages.
Tests: contracts application-guides, API application-connect (+ applications, stage2).
Decisions: SampConnect issues client ID/secret; Connected only after a real sign-in; no passwords.
Pending (other repos): GET start link in SampCrew, Talk2Tax, SampCode; custom OIDC in SampTrek.

# Progress: SampForce partner link (branch claude/project-thread-3qtgma)

Done: partner keys (Console -> SampForce link), partner API /v1/partner (orgs, people bulk,
idempotent, link by email), launch codes (/v1/integration/launch + /launch page, fragment only),
frame-ancestors per request in apps/web/proxy.ts (csp.ts shared with next.config), unread count
posted to the embedding page, migration 141-partners, docs/sampforce-partner.md, test/partner.test.ts.
Decisions: SampForce owns identities/roles, SampConnect owns messages; partner never reads chats;
removed people are deactivated, never deleted; launch sessions exempt from two-step like SSO.
Pending: import of SampForce's old chat history; adopting a pre-existing SampConnect org.

# Progress: Recording requests that work (branch claude/project-thread-vaw1dk)

Done: personal accounts could ask to record but every answer got 403 (network-gate.ts); a server
recorder that doesn't answer no longer re-asks (the asker's browser takes over); request card on top
of pop-ups with errors shown; request history, statuses, reasons, joiners asked, consent withdrawn;
web and phone. Tests: apps/api/test/call-record-requests.test.ts, two and three person browser runs.
Docs: call-records.md (Recording requests). Screenshots /mnt/project-files/recording-requests/.
Decisions: recordings of personal accounts can't be shared beyond the call.
Pending: check on real phones.

# Progress: Overlaps, performance, menu order (branch claude/project-thread-9ln0je)

Done: batched sync + one unread watcher + typing store + windowed timeline + older-message loading;
migration 134-lookup-indexes (37 partial indexes MongoDB could not use); own menu order per person
(contracts menu-order.ts, web dialog, phone arrange-menu, console Business side); sliding switch and
Business animation; slim Contacts header; smaller (i); header strip that covers nothing; phone text
squeeze; own colours for 11 sections; motion 15.0.3 (15.0.2 crashed layout animations). Docs:
navigation.md, messaging.md, monitoring.md, offline-sync-protocol.md.
Decisions: order only sorts, never grants; phone bottom bar tabs are fixed.
Pending: native device check; the console switch for `personalisation.menu_order` arrives with #364.

# Progress: Knowledge Hub redesign, safe saving and sharing (branch claude/project-thread-yo3l6x)

Done: root causes of vanishing notes (docs/knowledge-hub.md → Nothing gets lost); contracts
knowledge-merge/-templates/-export.ts; API knowledge-access/-sharing/-export services, migration
134-knowledge-sharing; web lib/knowledge-saver.ts, new hub, editor tools, sharing, comments, live
co-editing, 42 templates, downloads; phone shared notes, sharing, comments, refused text kept.
Tests: contracts, API knowledge-sharing, web knowledge-saver, e2e knowledge-hub.spec.ts.
Decisions: no Yjs or paid service (server-side three-way merge); private until shared; admins never
see notes. Pending: DOCX import, tags UI, native device check on phone.

# Progress: Game statistics, new games, guests, sharing, guide (branch claude/project-thread-7r6fkl)

Done: verified statistics (outcome per score, migration 135); eight games (games-adventure.ts,
games-style.ts, packages/game-boards); Ludo Royal 3D; 1 to 3 computers in rooms; guest links
(game-guests._, /g/); sharing (game-shares._, migration 136, /share/); Game guide (game-guide.ts).
Web and phone. Docs: games-hub.md, games-adventure.md, game-guests.md, game-sharing.md, game-guide.md.
Screenshots /mnt/project-files/game-stats-new-games/screenshots/.
Decisions: the server never simulates a game live; guests earn no points; share cards are snapshots.
Pending: check on real phones; computers in arena races; 3D Ludo in the phone app.

# Progress: My Calendar, occasion themes, launch greeting (branch claude/project-thread-7bn9v2)

Done: contracts special-days(-dates).ts, calendy.ts, calendy-view.ts, seasons.ts, welcome.ts; API
calendy/ (events, invites, skip, prefs, reminder sweep, console seasons policy), migration 134; web
components/calendy, components/seasons, lib/calendy.ts, lib/seasons.ts, Appearance and console tabs,
greeting on open (lib/remember-me.ts), desktop reopen signal; phone app/my-calendy/_,
components/Calendy.tsx, SeasonLayer.tsx, settings/occasions.tsx, state/useCalendy.ts,
state/seasons.tsx, notification target column (v25). Tests: contracts calendy.test.ts, API
test/calendy.test.ts, web remember-me.test.ts, phone notification tests.
Docs: docs/my-calendy.md, docs/occasion-themes.md. Screenshots /mnt/project-files/my-calendy/screenshots/.
Decisions: own section apart from Calendar & Meetings; always the work account when there is one;
special-day dates are an offline table to 2035; the console never sees anyone's events.
Pending: native device check on phone; new desktop build for the reopen greeting; drop `planned`/
`enforcement: 'catalogue'` on the calendar._ and personalisation.* features when that branch merges.

# Progress: Teams-style message translation (branch claude/project-thread-0zr5am)

Done: contracts translation.ts; API translation/ (LibreTranslate or AI model engine in Integrations,
encrypted cache migration 130, dedupe, rate limit, access checks); prefs /v1/me/translation synced
(web queue, phone outbox); web TranslationBar + Settings → Translation; phone long-press Translate,
TranslationLine, settings screen. Old "Show message language" toggle replaced. Docs: docs/translation.md.
Pending: real LibreTranslate run (models need internet: argos-net.com/huggingface.co); native device check.

# Progress: Loop components (branch claude/project-thread-hhpovi)

Done: contracts loop.ts (15-type registry, ops reducer with per-field versions, templates, overlay,
permissions); API loop/ (ops under lock + CAS, history, mine, form responses, due/vote reminders,
notifyLoop, migration 130), send/forward/edit guards, feature messaging.loop; web composer + cards +
settings + history (components/loop/*); offline outbox loop; phone composer screen app/loop/new.tsx,
LoopCard/LoopEditor, loop.ops queued action + overlay. Tests: contracts loop.test.ts, API
test/loop-components.test.ts. Docs: docs/loop-components.md. Screenshots /mnt/project-files/loop-components/.
Decisions: server-authoritative ops + per-field versions (not CRDT); one component per message.
Pending: native device check on phone; column totals; @mentions inside components.

# Progress: Temporary messages (branch claude/project-thread-l73jtc)

Done: contracts temporary-messages.ts (+ GONE error), API sealing in message.mapper, temporary.ts +
temporary-messages.service.ts (view/close/keep, session-bound file links, end on sweep),
notifications notifyTemporary, search/files/AI/bookmark/forward/edit guards; offline engine +
web composer picker/pill, bubble, viewer (components/workspace/temporary.tsx); phone sheet, bubble,
viewer (components/TemporaryMessage.tsx), outbox + transport. Tests: apps/api/test/temporary-messages.test.ts,
contracts temporary-messages.test.ts. Docs: docs/temporary-messages.md.
Pending: native device check of the phone viewer; scheduled sends can't be temporary.

# Progress: App-wide stability audit (branch claude/project-thread-oxpkcl)

Done: crawled 39 sections + 21 Settings tabs (desktop/tablet/phone, both themes) and 9 user
journeys; server sweeps now index-served (migration 114, query $type fixes); runJob metrics for
background jobs; POST /v1/client-errors + section error boundary + app error page; presence
grace marker (Offline after reload); network gate allows /v1/rewards; one network link per page;
NetworkDb kept open (DatabaseClosedError); Search opens in work account; phone profile form
grid; 30 sections lazy-loaded (6.7 MB → 5.65 MB script). Tests: test/stability.test.ts,
presence reload case, src/health/jobs.test.ts. Docs: monitoring.md, navigation.md, presence.md.
Report: /mnt/project-files/stability-audit/report.md.
Pending: phone native app device test; bundle still 5.65 MB (chat dialogs/games content in main).

# Progress: Platform safety (branch claude/project-thread-pckmkw)

Done: contracts safety.ts; API safety/ (engine, seed, service, admin, gate, controller, migration 111,
test/safety.test.ts); checks in messages, polls, status, posts, comments, profiles, group names;
Console → Platform safety (web components/platform/safety.tsx); web chat block notice, report in
work chats, Account standing, sign-in appeal; phone standing screen, blocked bubble, report, appeal.
Docs: docs/safety.md. Pending (stage 2): workspace powers, broadcasts/meeting chat, file content checks.

# Progress: Text & Status Studio (branch claude/project-thread-6cijnz)

Done (stage 1): contracts text-studio.ts (fonts, fills, animations, effects, templates, design
schema), packages/text-studio (canvas renderer, GIF/PNG/JPG/video export, phone WebView runtime),
API /v1/studio + status `design` + plan checks (migration 110), web studio editor + Status tab +
viewer, phone studio screen + New status + viewer, tests. Docs: docs/text-studio.md.
Pending: stage 2 = Announcements/Broadcasts/Posts use the editor; stage 3 = app-wide theme admin.

# Progress: CareerSpace + SocialSphere (branch claude/project-thread-pzaxdl)

Done (stage 1): contracts (profile.ts modes/projects/awards, identity.ts), API (rich-profile
controller routes, migration 105, AI profile-writer, test/profile-identity.test.ts), web
(identity-toggle, career-space, career-editor, profile-page/editor), phone (IdentityToggle,
CareerSpaceView, CareerSections editor, edit.tsx tabs career/modes). Docs: docs/identity.md.

Done (follow-ups): own cover/link/look per side; SocialSphere (contracts social-sphere.ts, API
social-sphere/ + migration 106 + test/social-sphere.test.ts, web social-sphere.tsx +
lib/social-sphere.ts, phone profile/SocialSphereView.tsx); external accounts split by side with
per-handle audience (contracts profile.ts SOCIAL_NETWORK_SIDE, web/phone SocialLinksEditor).

Pending: 3 recommendations/privacy dashboard, 4 insights/share/cross-post,
5 Profile Complete + Identity Verified. Avatar Studio avatar per side after PR #235.

# Progress: Game resume + clickable Rewards & Streaks (branch claude/project-thread-h310v5)

Done: contracts games-resume.ts (soloProgress), rewards.ts, streaks login kind + points items;
API append-only solo saves + GET /v1/games/solo + restart, RewardsService (wallet, ledger,
redeem, details, days, badges, check-in, referral), migration 111, test/rewards-resume.test.ts;
web continue-playing.tsx, play.tsx auto-save, streaks/details.tsx (Rewards tab, detail sheets);
phone ContinuePlaying.tsx, games/play.tsx auto-save, streaks/Details.tsx, daily check-in.
Decision (Kunal): points redeem only for cosmetic items + streak freezes; level never drops.
Docs: docs/games-hub.md → Resume, docs/streaks.md → Rewards wallet, Streak details.
Pending ideas: phone local backup of moves (web has one), referral link UI on Rewards.

## Phase 2: game chat, difficulty rewards, company ranking (2026-12-17)

- Done: contracts games-rewards.ts; GameRewardsService (console versions) + GameRanksService (boards, titles, profile, alerts); chat per game via ConversationsService.gameChat; migration 112; tests api/test/game-rewards-ranks.test.ts + contracts games-rewards.test.ts; web company-board.tsx, game-chat.tsx, platform/game-rewards.tsx; phone CompanyBoard.tsx, games/ranks.tsx, games/player/[id].tsx; docs/games-hub.md.
- Decisions: one wallet (score points = reward total = ledger credit, own 600/day cap); rules platform-wide, versioned; boards from game_scores (Redis cache + version bump); chat = public channel per game.
- Pending: phone mute filter in chat screen; PR #257 safety engine hook for chat reports.

# Progress: My Applications + SSO (branch claude/project-thread-xwnw8s)

Done (stage 1): contracts applications.ts; API applications/ (registry, access rules, Test
connection, OIDC provider with PKCE/refresh rotation/logout, phone hand-off), migration 118,
test/applications.test.ts; web My Applications (Work) + Settings → My Applications + /oidc pages;
phone Me → My Apps; scripts/sso-example-app.mjs; docs/applications.md.
Stage 1 merged (PR #277). Stage 2 done: signed launch (/oidc/launch + /oidc/launch/verify),
back-channel logout on sign-out/access loss, 30-minute health checks with history, 90-day key
rotation; test/applications-stage2.test.ts. No password vault (by design). Each Samp app team
must still register (OIDC client or signed launch) on its own side.

# Progress: Complete keyboard shortcuts system (branch claude/project-thread-6ihybw, phase 2)

Done: contracts registry (go-to/here/chat/call/browser groups, where/danger/quiet/fixed, prefs off/toasts/tips);
web lib/shortcuts.tsx (data-shortcut buttons, availability, confirm-before-danger, ran pill store);
components/shortcuts/shortcut-tips.tsx (pill, confirm, tips, tour); tooltips/palette/+ menu show keys;
Settings center per-key switches, Win/Linux vs Mac view, toasts/tips toggles. Tests: contracts, API
test/shortcuts.test.ts, e2e/shortcuts.spec.ts. Docs: docs/shortcuts.md.
Pending: phone app unchanged (touch); more screens can opt in with data-shortcut.

# Progress: Real streak and rewards engine (branch claude/project-thread-pykzf3)

Done: contracts engagement.ts (Console rules) + streaks.ts (break, freeze, restore, ranks); API
streaks.service.ts (SampConnect streak, breaks, sweep, challenges, boards, moments), engagement
services, wallet expiry, hooks in calls/tasks/approvals, migration 146; web flame/moment/journey,
Console engagement.tsx; phone Flame/Moments/Journey. Tests: contracts engagement, API engagement.
Decisions: activity streaks are separate from the SampConnect streak; a check-in alone doesn't keep
it; ranks are permanent; outages protect days; points buy only looks and freezes.
Pending: company settings on the phone (owners use web); check on real devices.

# Progress: StreakSphere (branch claude/project-thread-n9wgkt)

Done: contracts streak-social.ts; API people.service.ts (one visibility rule) + social.service.ts
(feed, reactions, comments, duels, compare, tracking, reports), boards per category, migration 155;
web components/streaks/{sphere,boards,achiever,duels,link-card}.tsx; phone Sphere/Boards/Duels +
app/streaks/{person,share}.tsx; Console engagement-social.tsx. Tests: contracts, API streak-social.
Decisions: default visibility Public for whoever never chose (Console can change it); privacy is
checked on read; Wellness category off until a verified wellness activity exists.
Pending: check on real devices; company settings on the phone (owners use web).

# Progress: Iconverse Studio (branch claude/project-thread-rdtp81)

Done: icon registry (contracts iconverse*.ts), library + drawing styles (design-tokens icon-*.ts), API
src/icons + migration 156, web components/iconverse, phone settings/icons + IconView + Symbols shim, docs/iconverse.md.
Decisions: choice lives in appearance.icons (one sync); packs reach section icons only; uploads keep shapes, never the file.
Pending: check on real devices; uploading from the phone (uploaded icons already work there).

# Progress: Trust & Safety (branch claude/project-thread-m8xfzy)

Done: contracts safety.ts; API src/safety (three stages, lock, appeals, notices), migration 163-trust-safety,
partner/partner-safety.service.ts (signed notices to Samp apps), org-merge carries locks; web components/safety,
/appeal, Console platform/safety*.tsx; phone components/safety; docs/safety.md.
Decisions: a 48-hour suspension stays locked until a Console Admin approves (Kunal); ambiguous words are held, not punished.
Pending: SampForce and the other apps build their receiving side; native-speaker review of the lists; real phones.

# Progress: Solar System & Space (branch claude/project-thread-966xnu)

Done: category `solar` in the Learning Hub: 3D solar system with real positions, 8 tabs per planet, Sun, moons, small and
dwarf worlds, Milky Way, universe, missions, distances, comparison, discover, 4 quizzes, 2 badges, 1 path; flat map without
3D; Console numbers for moons and missions; phone through /world. Docs: solar-system.md.
Tests: contracts learning-solar, web solar-sky, api learning, web/e2e learning-solar.spec.ts.
Decisions: overview is never called true to scale; facts are files with source and day; points, saved things and badges are
the Learning Hub's own; maps only from NASA, USGS and Solar System Scope (CC BY 4.0).
Pending: real phones.
