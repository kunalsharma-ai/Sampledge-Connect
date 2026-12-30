# Live games

Everybody acts at the same moment:

| Game              | Players | Won by                                         |
| ----------------- | ------- | ---------------------------------------------- |
| Puck Clash        | 2       | seven goals, or more when two minutes are over |
| Robo Ring         | 2       | two rounds                                     |
| Grid Rivals       | 2 to 8  | first over the line after three laps           |
| Last Bot Standing | 2 to 8  | two rounds, or the most of five                |

They are matched, rated, rewarded and shown like every other game (docs/multiplayer.md); only the
play itself is different. With more than two they are played in Battle Rooms.

## Who decides

The server. A device sends what its player's hands do (`game-live:input`: where the mallet should
go, or a direction and buttons), never a position, a hit or a score. The rules are one simulation
in equal steps, 60 a second, in `packages/contracts/src/games-live.ts` (with `-base`, `-grid`
and `-bots`). It uses no chance: the same start and the same input always give the same match. The
circuit of a race, and who starts in front, are drawn when the room is made (`track`).

`GameLiveService` (API) runs a match on one API process: the first that hears from a player takes a
lock in Redis (`gl:own:…`, 3.5 s, renewed every second). Other processes hand their players' input
on to it. The players get a picture 20 times a second (`game-live:state`), only by seat number.

The room keeps the score, not the play: it is written 3 seconds after the start, at every goal or
round, every 8 seconds and at the end. If the process stops, the next one goes on from that score
and clock. From the first write on, leaving is losing. Nothing moves before the 3, 2, 1 of a match is over.

## Slow or lost connections

- The device plays the last picture on to "now" with its own input, so your own mallet or robot
  answers at once. When the server's next picture differs, the difference fades out.
- Nothing heard from a player for 2.5 seconds: the match stands still for both, with a countdown.
  After 20 seconds in total they lose ("lost the connection"). If both are gone, the score stands.
- Grid Rivals and Last Bot Standing don't stand still: who falls silent does nothing meanwhile, and
  is out after 20 seconds in total. Who leaves is out at once. The others play on; the last one left
  wins. At the start the game waits up to 6 seconds for everybody.
- A match is over after 6 minutes, whatever happens.

## Screens

`mountLive` in `packages/game-boards` draws the games for the web, the panels and the phone app
(in its WebView). Mouse, touch and keyboard work; phones get buttons, and a stick for Last Bot Standing. "Less movement"
in Look and sound, and the system setting, take the shaking away.

**Practise first** on the game's page plays against the computer on the device alone, with six
levels; races and bots against three computers. Nothing is sent, and it gives no points and no ranking.

Viewers of a match see its live score, not the play.

## Limits

- Accounts only: guests by link can't join these games.
- An API process gives every match about 60 small steps a second. Ask for more replicas before
  many hundreds of matches run at the same moment.
