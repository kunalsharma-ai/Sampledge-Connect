# Language Universe

Courses to learn a language with, the fourth part of **My Library** (`languages`), the same code in the full
app, on the phone page and inside the panels. A learner picks the language to learn and the language the
explanations are in, any one to any other that has a published course.

## Rules

- **Checked before it is seen.** Everything taught is an entry that goes draft → review → approved → published.
  The admin who approved an entry can't publish it. Members read a copy taken at the moment of publishing
  (`live`), so a later change stays hidden until it went the same way.
- **Nothing empty.** A language without a published course is not offered, only voted for. The course page
  shows the lessons that exist and no placeholders for others.
- **Voices say what they are.** `native`: a native speaker. `computer`: a computer voice somebody approved.
  `device`: the voice of the learner's own device. The label is beside every play button.
- **No made-up scores.** Speaking is listen, repeat, and hear yourself. The recording never leaves the page.
  The optional speech check compares the text the browser understood with the sentence and says so; it is
  not called pronunciation assessment and gives no points. It is off (`policy.speechCheck`), because Chrome
  sends the sound to Google.
- **Points once.** `LU_XP` is given by the server, once per lesson, test and day. Repeating trains and earns
  nothing. The answers are judged on the server; XP has no link to SampCoin.
- **Private.** Who learns what is only theirs. MADP sees totals. A report shows its words, never its writer.
- **No paid service.** Nothing is called outside: no translation, speech or AI service.

## Entries

`packages/contracts/src/language-universe.ts` holds every shape (`LU_DATA`). An entry is `lang:kind:key`:

| Kind                         | What it holds                                                                                                                          |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `course`                     | Units with lessons in order. Its key is its level (`a1`…`c2`)                                                                          |
| `lesson`                     | Keys of words, sentences, a grammar topic, a conversation, a reading. `test: true` is a test                                           |
| `word`, `sentence`           | The text, its meaning, how it sounds, topic, tone, other right spellings; a word also type, gender, IPA, when to use it and an example |
| `grammar`, `talk`, `reading` | An explanation with examples, a conversation, a text, with questions                                                                   |
| `lab`                        | One meaning and the natural ways to say it, with when                                                                                  |

The same meaning has the same key in every language (`thanks` is Merci in French and Gracias in Spanish). So
the meaning of a word in a new base language comes from that language's own entry, and a tenth language can be
learned from the nine others without writing anything twice. `mean` is the fallback.

Questions are made from the entries (`questions.ts`): choose, listen, put in order, write, fill in, answer in a
conversation. Only `quiz` is written by hand.

## Adding a language, a level or a lesson

No code. In MADP → SampConnect → Language Universe: add the language, then write entries one by one, import a
sheet of words and sentences (CSV) or a whole course (JSON, `format: "language-universe/1"`), have them checked,
publish the lessons and last the course.

## Prepared drafts

`apps/api/src/learning/languages/prepared` has A1 for English, Hindi, French and Spanish: 435 words, 332
sentences, 14 grammar topics, 7 conversations, 5 readings, 6 Translation Lab entries, 36 lessons and 6 tests in
each. MADP loads them as drafts, never over something that is there. They were written with the help of AI and
**no speaker has checked them yet**; their source line says so. The sound help (IPA, Devanagari, English
letters) is made by `scripts/languages/make-sounds.py` with eSpeak NG.

## Before the check

Members see only what is published, with one exception that MADP switches for each language: **Beta**
(`POST admin/languages/beta`). English, Hindi, French and Spanish start with it on, also before their drafts are loaded. Then members also see entries nobody has checked; the language, its course page and
"Continue learning" say "Beta", and the course page says that no teacher has checked the lessons yet. Nothing counts
as checked by it. The label goes away by itself when every entry of the level is published. Without Beta, a prepared
language stands under "Coming first" in Explore and on Home.

`POST admin/languages/course` (`lang`, `to`: `review`, `approved` or `published`, and `level` if only one) moves everything of a language
that is ready for the step. The rules are the same as for one entry; another admin still has to publish.

## API

Members, `/v1/learning/universe` (needs `learning.hub`): `GET /`, `PATCH prefs`, `POST votes`, `POST reports`,
`POST saved`, `POST rounds`, `POST rounds/:id/answers`, `POST rounds/:id/finish`, `POST cards/:item`,
`GET courses/:lang`, `courses/:lang/cards`, `courses/:lang/words`, and the public `GET audio/:id` for approved
voices.

Cards come back after 0, 1, 3 or 7 days or more, by how well they were known (`book.ts`).

## MADP

`/v1/panel-network/admin/languages`, MADP's key only: the overview, `PUT policy`, `PUT language`, entries,
`POST move`, `publish`, `take-off`, `import` (200 entries a request, `dry` only looks), `GET export`,
`POST prepared/:lang`, voices (at most 900 KB, six for each entry), reports and history. Who may do which step
is decided in MADP (its `docs/LANGUAGE_UNIVERSE.md`); the two-person rule is kept here.

A panel can switch it off alone with the section `language-universe`.

## Not there yet

- A2 to C2, and courses for the other languages of the list. They can be voted for.
- Recordings of native speakers. Until one is added, the device's voice is used and named.
- Speaking inside the panels: they open SampConnect without the microphone, so there it is listen and repeat.
- The React Native app has no screens of its own for it.

## Tests

`apps/api/test/language-universe.test.ts` (rules, points, cards, publishing, import),
`apps/api/test/language-prepared.test.ts` (the drafts), `apps/web/e2e/languages.spec.ts` (a lesson in the
browser; needs `PANEL_NETWORK_KEY`).
