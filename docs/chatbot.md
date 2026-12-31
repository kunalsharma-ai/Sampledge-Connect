# Business → Chatbot and live support

A chatbot answers people who write to the business with questions they click, and hands over to a
person of the team when they need one. The same chatbot can answer on SampConnect and on websites
(docs/website-chat.md). There is no AI in it: people get exactly the texts the business published.

Modules `business.chatbot` and `business.webchat`, off until the Console turns them on. The Console
also sets how many chatbots, how many websites and how many new website chats a day (10, 5 and 2000
unless changed). Everything arrives in the Business Inbox, so its rules on who sees what apply.

## Building one

Start from a ready-made flow (welcome and applications, common questions, collect enquiries, blank).
Texts only the business can write are in `[brackets]`; a chatbot with one of them left can't be
published, so nobody ever reads an example.

| Step                      | What it does                                                                 |
| ------------------------- | ---------------------------------------------------------------------------- |
| Message                   | Text, up to 3 links, clickable choices, and words that lead to it when typed |
| Ask for an answer         | Name, email, phone or a free answer; checked, kept with the client           |
| If / else                 | Has an account, open now, somebody is there, or an earlier answer            |
| Connect with an executive | Hands over to everyone or one team, with a priority                          |
| Finish                    | Says goodbye and marks the chat as resolved                                  |

- **Canvas** (drag steps, drag from a dot to connect) or **List** (the same with menus, for the
  keyboard and small screens). Undo, Tidy up, and _Try it_, which plays the draft on this device
  with nothing sent.
- **Settings**: the "I still need help – Connect with an Executive" choice under every question,
  the texts for handing over, being away, not understanding and closing, after how many
  misunderstood answers it hands over by itself, and one reminder for people who stop answering.
- Drafts save by themselves. Two people editing: the later one is told to reload, nothing is
  overwritten. _Publish_ makes a version (the last 50 are kept, any can be used again). A chat that is going
  on finishes with the version it started with.
- Links are sent as links. Files can't be attached yet; link to them.

`runBot` in `packages/contracts/src/chatbot.ts` is the whole engine: a pure function used by the server
and by _Try it_. It always ends in a question, a goodbye or a person, never in silence.

## On SampConnect

"Answers on SampConnect" chooses the one chatbot for people who write to the business account. The chat
link (`/b/<key>`) opens that chat, greeted by the chatbot. Choices are the clickable buttons of
docs/broadcasts.md → SampConnect. Stop and Block work as in any chat with a business.

## Live support

- **Stages**: With the chatbot, New, Assigned, Open, Waiting for User, Waiting for Executive, Snoozed,
  Resolved, Closed. They follow from who wrote last, who has it and its status (`supportStage`).
- Chats the chatbot answers are only in the "With the chatbot" view, and nobody is notified about them.
- **Handing over**: the client's name, their last words and the conversation go to people who are
  _Taking chats_ (a switch in the inbox, on by default), or to the one who has it. Auto-assign gives it
  to the one with the fewest open chats when it is on in the inbox settings.
- **Take over** stops the chatbot and gives you the chat; a reply from the team stops it as well. **Hand back to
  chatbot** starts it again from the first message.
- When nobody is taking chats or the business is closed, people read the away text, and the chat waits.
- Internal notes, teams, priorities, reassigning and the full history are the Business Inbox's own
  (docs/client-inbox.md).
- A chat nobody answers for 24 hours is closed by itself.

Phone: stages, take over, hand back, Taking chats, chatbot on and off with numbers. Steps are built on
the web.

## Where things are

- Contracts: `chatbot.ts`, `webchat.ts`, `client-inbox.ts`.
- API: `apps/api/src/business/support/`, migration `233-business-support`, tests
  `apps/api/test/business-support.test.ts`.
- Web: `components/business/chatbot-screen.tsx`, `chatbot-canvas.tsx`, `components/workspace/inbox/`.
- Phone: `app/business/chatbot.tsx`, `app/(tabs)/inbox.tsx`, `app/inbox/[id].tsx`.
