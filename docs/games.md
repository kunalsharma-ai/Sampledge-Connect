# Games in chats

People can play games together inside any one-to-one chat or group, on web and phone, in work
and personal accounts alike. Tap the game controller in the message box (web) or **+ → Games**
(phone), pick a game, and the invite appears in the chat as a game card.

## The games

| Game                | Players | Notes                                                                                                                                   |
| ------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Tic-tac-toe         | 2       | Three in a row.                                                                                                                         |
| Rock Paper Scissors | 2       | Picks stay secret until both chose. First to 3.                                                                                         |
| Connect Four        | 2       | 7 × 6 board.                                                                                                                            |
| Chess               | 2       | Full rules: castling, en passant, promotion, check, checkmate, stalemate, fifty-move rule, threefold repetition, insufficient material. |
| Checkers            | 2       | English draughts: compulsory captures, multi-jumps, kings. Draw after 40 moves each without a capture.                                  |
| Dots and Boxes      | 2–4     | 4 × 4 boxes for two, 5 × 5 for more. Closing a box earns another turn.                                                                  |
| Quiz Battle         | 2–8     | 7 questions from 77. Right answer +10, first right answer +5. The host can move on when someone is slow.                                |
| Guess the Word      | 2–6     | Hidden word with a hint; a hit scores and keeps the turn; solving earns a bonus; 6 misses ends it.                                      |
| Memory Match        | 2–4     | 16 cards (20 for 3–4 players). A pair keeps the turn.                                                                                   |

All content (questions, words, card faces, art) is original to SampConnect.

## How a game runs

- **Invite.** In a one-to-one chat the other person is challenged. In a group you can challenge
  chosen people or leave it open to anyone in the chat.
- **Start.** A challenge starts as soon as everyone challenged accepts (or the game is full). An
  open game starts when it is full, or when the host taps **Start now**. Declining by everyone
  challenged ends the invite; the host can cancel before it starts.
- **Play.** The card shows whose turn it is ("Your move" stands out). Only legal moves are
  accepted; a stale tap is refused with "The game moved on".
- **Finish.** The card shows the result, and a result line is posted in the chat
  ("🏆 Kunal beat Sara at Chess (checkmate)"). Anyone can **Resign** (or **Leave** in 3+ player
  games, which ends it on the current scores).
- **Rematch.** Any player taps **Rematch**: a new game with the same players, asking the others
  to accept. Asking twice gives the same rematch.
- **Leaderboard.** Games → **In this chat** shows games being played, recent games and the
  chat's wins, draws and losses.

## How it is built

- Rules: `packages/contracts/src/games-rules.ts` (+ `games-chess.ts`, `games-content.ts`), pure
  state machines shared by the server and both apps. `games.ts` holds the catalogue, wire
  schemas and the lifecycle (`applyGameAction`).
- A game rides on its own message, like a poll. The full record (including secrets such as the
  hidden word, the card deck, quiz answers and unrevealed picks) is stored in the message's
  `game` field and **never sent**. Apps get the public view in `metadata.game` (`gameOf(m)`), so
  no app database change was needed and older apps show the invite as text.
- API (`apps/api/src/games`): `POST /v1/conversations/:id/games` (idempotent on
  clientMessageId), `POST /v1/messages/:id/game` with `action` = join, decline, start, cancel,
  move (with `version`) or resign, and `GET /v1/conversations/:id/games` (games + standings).
  Every change runs under the conversation lock, bumps `changeSequence` and broadcasts
  `message:updated`, so moves are live on every device and offline devices catch up through
  sync. Moves need a connection (buttons say so offline).
- When a game starts, the other players get an in-app notification and push ("Chess: game on").
  The invite itself notifies like any message (invited people are mentioned).
- Plans: feature `messaging.games` (Games in chats) in the feature catalogue gates creating games.
- Game invites can't be edited or forwarded.
