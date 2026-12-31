# Loading

SampConnect shows that it is working in one way: the official logo, from `packages/ui/src/components/loader.tsx`
(asked by Kunal on 2026-12-31). Future screens use the same parts, never a spinner of their own.

| Use                                              | Part                                            |
| ------------------------------------------------ | ----------------------------------------------- |
| Beside words, on a picture, a small wait         | `LogoSpinner`                                   |
| A button that is busy                            | `<Button loading>`                              |
| A page, section, window or card with nothing yet | `LogoLoader` (`size`, `row`, `silent`)          |
| A list or card whose shape is known              | `Skeleton`                                      |
| Loading, failed with "Try again", and content    | `Loadable`                                      |
| A whole screen state with a title                | `StateView`                                     |
| Opening the app                                  | `BrandLoader` (the logo with the line below it) |

- Quick work shows nothing: the logo comes after 180 ms, in CSS. `now` leaves that out where the page would
  be empty.
- After ten seconds `LogoLoader` says that the connection may be slow.
- Data that is there stays on the screen while newer data comes (`docs/speed.md` → Coming back).
- An error always has a way on: give `StateView state="error"` an `action`, or `Loadable` an `onRetry`.
- Only `transform` and `opacity` move, and "reduce motion" holds it still.
- An organization with its own brand gets a plain sign instead of our logo (`sc-sign`, `sc-unsign`).
- Icons that turn because of what they mean (refresh, a message being sent) stay as they are.
