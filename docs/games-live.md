# Live games

Puck Clash and Robo Ring: both players act at the same moment. They are matched, rated, rewarded
and shown like every other game two can play (docs/multiplayer.md); only the play itself is
different.

## Who decides

The server. A device sends what its player's hands do (`game-live:input`: where the mallet should
go, or a direction and buttons), never a position, a hit or a score. The rules are one simulation
in equal steps, 60 a second, in `packages/contracts/src/games-live.ts`. It uses no chance: the same
start and the same input always give the same match.

`GameLiveService` (API) runs a match on one API process: the first that hears from a player takes a
lock in Redis (`gl:own:…`, 3.5 s, renewed every second). Other processes hand their players' input
on to it. Both players get a picture 20 times a second (`game-live:state`), only by seat number.

The room keeps the score, not the play: it is written 3 seconds after the start, at every goal or
round, every 8 seconds and at the end. If the process stops, the next one goes on from that score
and clock. From the first write on, leaving is losing. Nothing moves before the 3, 2, 1 of a match is over.

## Slow or lost connections

- The device plays the last picture on to "now" with its own input, so your own mallet or robot
  answers at once. When the server's next picture differs, the difference fades out.
- Nothing heard from a player for 2.5 seconds: the match stands still for both, with a countdown.
  After 20 seconds in total they lose ("lost the connection"). If both are gone, the score stands.
- A match is over after 6 minutes, whatever happens.

## Screens

`mountLive` in `packages/game-boards` draws both games for the web, the panels and the phone app
(in its WebView). Mouse, touch and keyboard work; phones get buttons for Robo Ring. "Less movement"
in Look and sound, and the system setting, take the shaking away.

**Practise first** on the game's page plays against the computer on the device alone, with six
levels. Nothing is sent, and it gives no points and no ranking.

Viewers of a match see its live score, not the play.

## Limits

- Accounts only, two players: guests by link can't join these games.
- An API process gives every match about 60 small steps a second. Ask for more replicas before
  many hundreds of matches run at the same moment.
