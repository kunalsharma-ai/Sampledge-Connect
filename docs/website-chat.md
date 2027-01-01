# Business → Website Chat

A chat button for the business's own websites. Visitors need no account. Chats arrive in the Business
Inbox, answered first by a chatbot when one is chosen (docs/chatbot.md).

## Setting it up

1. Business → Website Chat → _Add a website_: a name and its address.
2. Paste the line it gives before `</body>`:
   `<script src="https://<SampConnect>/webchat.js" data-chat="<key>" async></script>`
3. Choose colour, position, light or dark, title, logo, words on the button, greeting, away message,
   chatbot, whether to ask for name and email, and enquiry categories. Changes show at once.

Open hours are those of the Business profile. Without a website, share the chat as a page (`/w/<key>`).
`window.SampConnectChat.open()` and `.close()` do what the button does.

**Allowed websites**: `example.com` also covers `www.example.com`; `*.example.com` covers every
subdomain; `localhost:3000` is for testing. Browsers refuse to show the chat anywhere else
(`frame-ancestors`, set per chat in `apps/web/proxy.ts`).

A website whose own Content Security Policy is strict has to allow the SampConnect address in
`script-src` and `frame-src`.

## Visitors

- **Guests**: their browser makes a random key and keeps it; the server stores only its hash. A visitor
  is one client in the inbox, however often they come back, for 30 days after their last visit. No
  account is made. Name and email are what they typed, and the inbox says so.
- **Continue with my SampConnect account**: opens a window on SampConnect's own address, says what the
  business will see, and hands a one-time code (2 minutes) to the chat. The chat moves into the person's
  chat with the business, the guest and the person become one client, and both places show the same
  messages from then on. Nothing is linked by a typed email.
- _Start a new chat_ forgets the visitor on that browser.

The chat runs in a frame on SampConnect's address, so the website can't read it. It asks the server for
news every few seconds while it is open and somebody is expected to answer, less and less often when nothing
happens, and never while the tab is hidden.

**Limits** (per address): 240 openings and 90 checks a minute, 20 messages a minute, 20 new visitors an
hour, plus the workspace's daily number of new chats from the Console.

"Read" under a message means the visitor's open chat fetched it; "Sent" means it is waiting for them.

## Where things are

- Visitor side: `apps/web/public/webchat.js` (the line), `public/webchat/` (the chat, no framework),
  `app/w/[key]/`.
- API: `/v1/webchat/:key…` (public), `/v1/business/webchat` (settings),
  `apps/api/src/business/support/webchat.service.ts`. Inbox channel `website`.
- Web: `components/business/webchat-screen.tsx`. Phone: `app/business/webchat.tsx` (on, off, sharing).

## On our own website

The public SampConnect website shows a Website Chat inside its own support panel, with the same frame
([public site](public-site.md#support)). On our own address the chat also says how many answers are
new (`webchat:fresh`), and `webchat:full` with `bare` hides its close button.
