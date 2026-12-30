# Game guests

A host can invite friends without an account to one game room by link. They open it in a browser, type
a name and play. Computers can fill the other seats.

For players who have an account but don't know each other, see [multiplayer.md](multiplayer.md).

## What a guest can do

Join that one room, play their own turns, use that room's chat, practise against the computer while
waiting, and leave. Nothing else: no directory, no other chats, no points, no leaderboard. They see
player names, never accounts. Drawing (Sketch and guess) and brain battles are not open to guests.

## Security

- Link: `<web>/g/<room>.<signature>`, an HMAC over the workspace, room and a nonce. It runs out after 1, 6
  or 24 hours. "New link" or "Switch off" ends the old one at once.
- Joining gives the browser its own key for its seat. The server keeps only a hash.
- Limits per address: 600 requests a minute, 20 joins in 10 minutes; 12 messages in 20 seconds.
- Names go through the player-name filter. The host can remove a guest.
- `/g/` pages send `noindex` and no referrer. Links and joins are in the audit log.
- Owner switch: Game settings → guest links.

The signing key comes from `FILES_URL_SECRET`. Without it, links stop working when the API restarts.

Guest chat is part of the room (last 60 messages) and goes when the room does.

Code: contracts `game-guests.ts`, API `games-hub/game-guests.*`, web `app/g/[token]`,
`components/games/guest-*.tsx`, phone `components/games/GuestLink.tsx`. Test `game-guests.test.ts`.
