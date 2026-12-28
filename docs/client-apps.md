# The chat inside a client's own app

Kunal, 2026-12-28: connect SampConnect to each client's own app, simply, while creating the client.

## For the Console Admin

1. **Organizations → New client.** The last step, **Connect app**, asks where the client uses the chat:
   - **In SampConnect only:** nothing to connect.
   - **In their own app or website:** type its name and web address.
   - **In a Samp app:** pick it. It connects by itself, see below.
2. Press **Create client**. For their own app you get **one line**. Copy it or email it to the client.
3. The person who looks after the client's app pastes the line just before `</body>`. The Console changes from
   _Waiting_ to _Connected_ by itself when somebody opens the page.

Clients you already have: open the client and press **Connect app** under **App connections**. There you also change the
address, show the line again, turn the chat off or remove it. A client can have ten apps. Nothing here touches another
client.

A new or changed address can take a minute to work.

## For the client

```html
<script src="https://connect.example.com/chat.js" data-client="…" defer></script>
```

A chat button appears at the bottom right. Each member of the client's workspace signs in once, in a window of
SampConnect's own, and stays signed in there. They see chats, groups, calls, contacts and meetings of their
organization, never the personal side. The client adds its people in SampConnect as always.

**Open full SampConnect** at the top of the chat opens the whole SampConnect in a tab. What shows there is chosen in the
Console ([app-layout.md](app-layout.md)).

- `SampConnect.open()` and `SampConnect.close()` open and close it from the app's own buttons.
- A site with a Content-Security-Policy allows the SampConnect address in `script-src` and `frame-src`. A site with
  `Cross-Origin-Opener-Policy: same-origin` uses automatic sign-in, because that setting can cut off the sign-in window.
- This is for web apps. A client's phone app can use it only where it shows web pages.

## Automatic sign-in (optional, needs a developer)

Whoever is signed in to the client's app is signed in to the chat.

1. Console → the client → **Show line → Sign people in automatically → Make a key** (`ck_…`, shown once). It stays on
   the client's server. It can sign in every member of that client, so treat it like a password.
2. The app answers `POST /chat-sign-in` for its signed-in person with what SampConnect says:

   ```js
   app.post('/chat-sign-in', requireLogin, async (req, res) => {
     const r = await fetch('https://connect.example.com/api/v1/client-apps/launch', {
       method: 'POST',
       headers: {
         authorization: `Bearer ${process.env.SAMPCONNECT_KEY}`,
         'content-type': 'application/json',
       },
       body: JSON.stringify({ email: req.user.email }), // from your own session, never from the page
     });
     res.status(r.status).json(await r.json());
   });
   ```

3. Add `data-sign-in="/chat-sign-in"` to the line.

The email must be an active member of the client's workspace; nobody is created this way. If it fails, the person can
still sign in with the button.

## A Samp app

The client waits in the Console until that app adds a client with **the same Super Admin email**. Then the two are one
organization, with nothing to type. Only an exact match, for one waiting client, joins by itself. A similar name or the
same mail domain is asked under Connected apps → _Same company?_ ([company-chat.md](company-chat.md)). The app needs its
own key once (Connected apps).

## How it is kept safe

- `client_apps` has one row per connection: client, address, public id, switch, hash of the key.
- The browser shows SampConnect only inside the saved addresses (with and without `www.`) of switched-on connections of
  active clients: they are added to `GET /v1/public/embed-origins` (`apps/web/proxy.ts`). The id in the line is public
  and opens nothing by itself.
- `/embed/<id>` is the frame. Passwords are typed only in `/connect-app/<id>`, a window on SampConnect's own address,
  which is never handed to another site: the one-use code goes to SampConnect's own address only.
- Only a member of that client gets a code (`POST /v1/client-apps/{id}/approve`), and only from a full session. The code
  works once, for a minute, and gives a workplace session ([sampcrew-partner.md](sampcrew-partner.md)).
- Suspending or archiving the client stops its apps too. Every change is in the Console's and the client's audit log.
- Turning a connection off removes the chat from that app. People stay signed in to SampConnect elsewhere.
