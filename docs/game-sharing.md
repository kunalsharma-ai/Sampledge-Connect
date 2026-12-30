# Sharing scores and achievements

Share a result, badge, streak, weekly place, record or certificate to WhatsApp, LinkedIn, Facebook, X,
Telegram, email, the phone's own share menu, or as a link or picture.

- The server builds the card from verified results. The device only says which one.
- A card holds the game, the result, the date and, if the person wants it, their player name. Never the
  company, email, photo, full name or opponents.
- `/share/<16 random characters>` is the public page, `/share/<code>/opengraph-image` the picture
  that link previews show. The picture is cached for an hour.
- "Close this link" ends it. My Gaming Profile → Statistics → Links I’ve shared lists them all.
- Certificates need a win in that game. They name the hardest level won.
- Owner switch: Game settings → sharing. Off also closes existing links until it is on again.
- No social account is connected and nothing is posted for the person: the app opens the network's own
  share page.

API: `GET|POST /v1/games/shares`, `DELETE /v1/games/shares/:code`, public `GET /v1/game-share/:code`.
Migration `136-game-shares`, audit `games.result_shared`, test `game-shares.test.ts`.
