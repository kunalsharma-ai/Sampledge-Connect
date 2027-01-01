# How to connect all apps to SampConnect

Connect each app once to SampConnect. After that people sign in to SampConnect one time and open every connected app from **My Applications** without another password.

**Samp apps with one-click opening need only connection B.** Once an app's team has added one-click opening, its card in My Applications opens the person's own account with no setup in any company ([applications.md](applications.md) → One-click opening). Connection A stays for outside apps and for Samp apps that don't have it yet.

There are two separate connections. Most companies want both.

| Connection                                         | What people get                                                                          | Where it is set up                                           | Works with                  |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------- |
| **A. My Applications** (SampConnect opens the app) | An app card with **Open**. SampConnect tells the app who the person is.                  | SampConnect → Settings → My Applications, by the Super Admin | Every app                   |
| **B. Connected apps** (the app opens SampConnect)  | A SampConnect button inside the app, already signed in. Accounts are made automatically. | SampConnect Console → Connected apps, by the Console Admin   | Every Samp app (same steps) |

You don't connect SampForce to SampCrew, or SampCrew to Talk2Tax. Every app trusts SampConnect, so signing in to SampConnect is enough for all of them.

## What works today for each app

Checked in each app's code on 23 December 2026. None of this has been tried on your live servers yet, so run the test list at the end for each app.

| App                         | One click from My Applications? | What is still needed                                                                                       |
| --------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| SampForce                   | Yes                             | Only the setup below                                                                                       |
| SampBidx (bidding platform) | Yes                             | Only the setup below. One sign-in server is shared by the whole SampBidx installation                      |
| SampCrew                    | Almost                          | People type their work email on SampCrew's page, no password. Its team must add a start link for one click |
| Talk2Tax                    | Almost                          | The same, and your email domain must be verified in DNS                                                    |
| SampCode                    | Almost                          | Its team must add a start link for one click                                                               |
| SampTrek (SampTrek-E)       | No                              | Open shows SampTrek's own sign-in page until its team adds OpenID Connect sign-in                          |
| Samp360 DIY                 | No                              | Open shows its own sign-in page until its team adds the SampConnect connection and one-click opening       |
| MADP                        | No                              | The same. Its card starts for admins only                                                                  |
| SampBuzz                    | No                              | Open shows its start page until its team adds the connection, its own session and one-click opening        |
| Any other app               | Depends                         | One click if it supports OpenID Connect (OIDC) and has a start link. SAML is not supported                 |

Start with SampForce and SampBidx, then SampCrew, Talk2Tax and SampCode. Do SampTrek last.

## Before you start

Check these once. If one is missing, no app will connect.

1. **SampConnect is on a public https address**, for example `https://connect.yourcompany.com`. In `environment/api.env` on the server, `PUBLIC_WEB_URL` must be exactly that address. Restart SampConnect after changing it.
2. **This page opens from outside your office:** `https://connect.yourcompany.com/api/oidc/.well-known/openid-configuration`. It must show text that starts with `{"issuer":`.
3. **Every app is on its own https address** with a valid certificate. `localhost` and office-only addresses don't work.
4. **You are the right person.** For connection A you need to be a Super Admin, or an admin given _Integrations & connected apps_. For connection B you need to be a Console Admin.
5. **My Applications is in the company's plan.** If the menu entry is missing, a Console Admin turns on _My Applications_ for that company in the Console.
6. **Each person has an account in each app with the same email** as in SampConnect. SampConnect proves who they are. The app still decides what they may do.

SampConnect makes the three values that every app needs. You copy them **from SampConnect into the app**, never the other way round:

| Value         | Example                                    | Notes                                                                  |
| ------------- | ------------------------------------------ | ---------------------------------------------------------------------- |
| Issuer URL    | `https://connect.yourcompany.com/api/oidc` | The same for every app                                                 |
| Client ID     | `sc_…`                                     | Different for each app                                                 |
| Client secret | `scs_…`                                    | Shown once. Paste it straight into the app, never into a chat or email |

## Connection A: open an app from My Applications

These steps are the same for every app. What to type inside each app comes after them.

1. In SampConnect on the web, open **Settings → My Applications → Add application**. If the app already has a card, press **Set up** on it.
2. **App details:** choose the app and type its web address, exactly as people open it.
3. **Sign-in:** check the addresses SampConnect worked out, then press **Save and continue**.
4. **Connect:** copy the Issuer URL, Client ID and Client secret into the app. Keep this page open until they are saved there.
5. **Test:** press **Test connection**. Fix any line marked as failed.
6. Press **Open** on the same page and sign in once yourself. The card changes to **Connected** only after this real sign-in.
7. Go back to the list and press **Access** on the app. Choose everyone, selected people, groups or roles, or admins only. Then save.

### SampForce

- **In SampConnect, step 2:** also type the _SampForce sign-in name_, a short name such as `mycompany`.
- **In SampForce**, as the owner or an administrator:
  1. Open Administration → Security → Single sign-on (OpenID Connect).
  2. Sign-in name: type the same name.
  3. Paste the Issuer URL, Client ID and Client secret.
  4. Allowed email domains: your company's domain, or leave it empty.
  5. Turn on single sign-on and press Save.
- New people: invite them in SampForce with the same email, or turn on _Add people on first sign-in_ there.

### SampBidx (bidding platform)

- **In the SampBidx Console**, as its administrator:
  1. Open the SampGuard page.
  2. Paste the Issuer URL, Client ID and Client secret.
  3. Press Test, turn sign-in on and save.
- **Be careful:** this setting is for every company on that SampBidx. If other companies already sign in through SampGuard, don't replace it. Ask the SampBidx team for a sign-in connection per company first.
- Someone without a SampBidx account gets a request that waits for approval.

### SampCrew

- **In SampCrew**, as the owner:
  1. Open Settings → Single sign-on and choose OpenID Connect.
  2. Paste the Issuer URL, Client ID and Client secret.
  3. Add your company's email domains.
  4. Run the test sign-in. SampCrew keeps single sign-on off until one succeeds.
  5. Switch single sign-on on.
- **Until the start link exists:** Open shows SampCrew's sign-in page. Type your work email and choose single sign-on.

### Talk2Tax

- **In Talk2Tax**, as an owner or admin:
  1. Open your organisation's Settings → Single sign-on.
  2. Paste the Issuer URL, Client ID and Client secret.
  3. Add your email domain. Talk2Tax shows a DNS TXT record.
  4. Add that record where your domain is managed. It can take up to an hour.
  5. Press Verify, turn single sign-on on and save.
- **Until the start link exists:** Open shows Talk2Tax's sign-in page. Type your work email there.

### SampCode

- **In SampCode**, as an administrator:
  1. Open the single sign-on settings and choose OpenID Connect.
  2. Paste the Issuer URL, Client ID and Client secret.
  3. Add your company's email domains (at least one).
  4. Turn single sign-on on and save.
- **Until the start link exists:** Open shows SampCode's sign-in page. Type your work email there.

### SampTrek (SampTrek-E)

- In SampConnect, type SampTrek's web address and finish the steps. There is nothing to paste.
- Open goes to SampTrek's own sign-in page. In SampTrek, Settings → Team lets people use Google, Microsoft or Zoho so they don't need a SampTrek password.
- The card says **Own sign-in page**. That is correct until SampTrek supports SampConnect sign-in.

### Any other app

Choose **Another application**, then one of these:

| The app                                                         | Choose in step 3                          | What you copy                                                                                                |
| --------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Has "Single sign-on", "SSO" or "OpenID Connect" in its settings | It accepts single sign-on                 | The three values into the app. Its callback address, and its start link if it has one, back into SampConnect |
| Is your own app, with no single sign-on                         | It is our own app, without single sign-on | The App ID and the _Check tickets_ address to your developers. Their launch address into SampConnect         |
| Has neither, or only SAML                                       | Not sure, or it has none                  | Nothing. Open goes to its own sign-in page                                                                   |

SampConnect never stores another app's password, so an app in the last row always asks for its own.

## Connection B: Connected apps (one code per app)

A Console Admin does this **once per app**. It covers every client company of that app. The steps are the same for SampForce, SampBidx, SampCrew and any app added later.

1. Open the **SampConnect Console** → **Connected apps**. Each app has a card.
2. On the app's card, press **Connect**. SampConnect shows one **connection code** (`scc1_…`). It holds this SampConnect's address and the app's key. It is shown once: copy it.
3. In the app's own Console, paste the code into the single **Connection code** box and press **Connect**:
   - **SampForce Console** → Connections → SampConnect.
   - Other apps: their Console's SampConnect box (each app team adds the paste box once).
4. Done. The app tells SampConnect its own web address by itself, so nobody types addresses. The card turns **Connected**.

Lost the code or think it leaked? Press **New connection code** on the card and paste the new one. The old code stops working.

From then on the app creates each client's SampConnect organization and accounts by itself. Nobody registers.

**No duplicate accounts.** One email is one SampConnect account:

- If the company already uses SampConnect and the app proves the owner's email, and that email is the owner (or a company-domain admin, verified) of exactly one SampConnect organization, the app joins that organization. Everyone keeps their account and chats.
- A company that was already made twice by an older version is put together by itself the next time the app syncs, under the same proof. Otherwise the Console asks once under **Connected apps → Here twice** or **Same company?** ([company-chat.md](company-chat.md)).
- New people in the app (for example a new SampForce member) get a SampConnect account with the same email within a minute.

**Network.** Every person of a company that an app links is listed in **Network**, unless the company has chosen its own Network setting.

**Giving apps while creating a client.** In **New client**, the first step asks for the Super Admin _and_ which Samp apps the company gets. Tick them there. Each ticked app waits until that app adds the company with the same Super Admin email, then it links by itself. There is no second place to visit.

**Older keys.** A key made before connection codes still works. Pasting a code is the new way; the old address + key fields stay under **Advanced** in SampForce.

**A client with its own copy of a Samp app**, on its own server and web address: **Connected apps → the app → More → Client with its own copy**. Type the client's name, press **Make a code**, and the client pastes it once in its copy. The app's shared connection and every other client stay as they are. Clients on your own installation need nothing. Because that server is not ours, what it says about an email is not taken as proof: it never joins an existing organization by itself, a Console Admin answers **Same company?** once.

**A client's own app or website (not a Samp app):** connect it while creating the client, under **New client → Connect app**, or later on the client's page. You send the client one line ([client-apps.md](client-apps.md)).

**What the full SampConnect shows when an app opens it:** choose it per app with **Features** ([app-layout.md](app-layout.md)).

**MADP team** is for the people who work in MADP, so they open it from My Applications. **MADP** has a second card in the same place, with the same kind of code. It opens SampConnect to the members of its panels,
not to companies: [panel-network.md](panel-network.md) → Setting it up.

**An app that is not in the list yet:** add it under **Connected apps → Samp apps → Add an app**, with its name, logo, colour and sound ([app-chats.md](app-chats.md) → Adding an app).

**One company in several Samp apps:** it shares one SampConnect organization, so its people can chat with each other. When the second app creates the company, the SampConnect Console asks once under **Connected apps → Same company?** ([company-chat.md](company-chat.md)). A company that already has two separate organizations stays as it is.

**People created this way have no SampConnect password.** They enter through SampForce or SampCrew. To use the phone app or another browser, they press **Forgot password** once on the SampConnect sign-in page and choose one. This needs email sending to be set up.

## Every space: where it works

| Space                 | My Applications        | What to know                                                                     |
| --------------------- | ---------------------- | -------------------------------------------------------------------------------- |
| Work side             | Yes                    | It is in the Work menu                                                           |
| Connect (social) side | Not shown              | Press **Work** at the top. It is the same account, so you don't sign in again    |
| Business side         | Not shown              | Press **Work**                                                                   |
| Organization account  | Yes                    | Each company connects its own apps. Connecting one company never affects another |
| Personal account      | No                     | It needs an organization account. A personal account has no company apps         |
| Several organizations | Yes, one list for each | Open the app from the company it belongs to                                      |
| Guests                | Only if chosen         | "Everyone" doesn't include guests. Add a guest by name under Access              |

| Device                       | Opening apps                                                                                                                        | Setting up apps |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Web browser                  | Yes, in a new tab                                                                                                                   | Yes             |
| Phone app                    | Yes: **Me → My Apps**. The app opens in the phone's browser, already signed in where one click is supported                         | No, use the web |
| Desktop app                  | Yes, in your normal browser. If that browser isn't signed in to SampConnect, it asks once                                           | Yes             |
| Inside SampForce or SampCrew | Open SampConnect in its own tab first (in SampCrew: **Open full SampConnect**). A sign-in inside the panel doesn't reach other tabs | Use the web     |

| Who                        | What they do                                            |
| -------------------------- | ------------------------------------------------------- |
| Console Admin              | Server address, plan, connection B                      |
| Super Admin of the company | Connection A, and who can open each app                 |
| Admin                      | The same, only if given _Integrations & connected apps_ |
| Member                     | Presses **Open**. Nothing to set up                     |

## Test list

Do this for each app, first as yourself and then as an ordinary member.

- [ ] The discovery page from "Before you start" opens on a phone using mobile data.
- [ ] Test connection shows no failed line.
- [ ] Open signs you in, and the card says Connected.
- [ ] The name and email inside the app are yours.
- [ ] An ordinary member can open the app without its password.
- [ ] A person you blocked under Access doesn't see the card.
- [ ] Open works from the phone app.
- [ ] Open works from the desktop app.
- [ ] Settings → My Applications → Access history shows the sign-in.
- [ ] Connection B only: the SampConnect button in SampForce or SampCrew opens the right person's chats.

**Signing out:** _Sign out of all apps_ ends the sign-ins SampConnect gave out. An app without a sign-out address, such as SampForce, can stay open until you sign out there too.

## If something goes wrong

| What you see                                         | What to do                                                                                                            |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| My Applications is not in the menu                   | Switch to the Work side. If it is still missing, the Console Admin adds it to the plan                                |
| "This SampConnect only answers on this computer"     | `PUBLIC_WEB_URL` is missing or is localhost. Set the public https address and restart                                 |
| The app can't reach SampConnect                      | Open the discovery page from outside. Check DNS, the certificate and the firewall                                     |
| Callback or redirect address is wrong                | The app's address in SampConnect must match exactly: https, no extra `www`, same port                                 |
| "The app sent a different Client ID"                 | Copy the Client ID from SampConnect into the app again                                                                |
| It worked before, now the client is not valid        | The secret was replaced. Make a new one in SampConnect and paste it into the app                                      |
| SampForce doesn't know this sign-in name             | Use the same sign-in name on both sides, and save with single sign-on turned on                                       |
| The app says you have no account or were not invited | Add the person in the app with the same email as in SampConnect                                                       |
| "Belongs to the … workspace"                         | Sign in to that company in SampConnect, then open the app again                                                       |
| "This link has expired"                              | Go back to My Applications and press Open again                                                                       |
| Card stays on Pending verification                   | Nobody has finished a real sign-in yet. Press Open and complete it                                                    |
| SampConnect stays blank inside SampForce or SampCrew | Press Test connection in the app's Console (it re-sends its address), or add it under Connected apps → the app → More |

## What to ask the app teams for

Send this to each team. It is what turns "almost" into one click.

**SampCrew, Talk2Tax and SampCode:** add a sign-in start link, a normal GET address that begins the existing single sign-on for one company and redirects to SampConnect.

| App      | Suggested start link                       |
| -------- | ------------------------------------------ |
| SampCrew | `/sso/start?domain=mycompany.com`          |
| Talk2Tax | `/login/sso/start?domain=mycompany.com`    |
| SampCode | `/api/auth/sso/start?domain=mycompany.com` |

SampConnect adds `iss`, `client_id` and `target_link_uri` to that address. The app must check that `iss` is the saved Issuer URL. When it is ready, open the app's setup in SampConnect → Sign-in → **Change these addresses**, paste the full link in _Sign-in start link_, save and test.

**SampTrek:** add a custom OpenID Connect provider for each organization (Issuer URL, Client ID, Client secret), accept tokens signed with ES256, and add a start link and callback address.

**Your own apps:** use the authorization code flow with PKCE (S256), and match people by `sub`, not only by email. `docs/applications.md` in the SampConnect code has the full details and `scripts/sso-example-app.mjs` is a working example. In SampConnect, **Settings → My Applications → Details needed** gives a PDF checklist for each app.

## Short version in Hinglish

1. Pehle SampConnect ko public https address par chalaiye aur `PUBLIC_WEB_URL` sahi set kijiye.
2. **Settings → My Applications → Add application** kholiye, app chuniye aur uska web address daliye.
3. SampConnect teen cheezein dega: Issuer URL, Client ID, Client secret. Inhe us app ki Single sign-on settings mein paste kijiye.
4. **Test connection** dabaiye, phir **Open** se ek baar khud sign in kijiye. Card **Connected** ho jayega.
5. **Access** mein chuniye kaun app khol sakta hai.
6. SampForce aur SampBidx abhi one click mein khulte hain. SampCrew, Talk2Tax aur SampCode mein sirf work email likhna hoga, password nahi. SampTrek ka apna sign-in page khulega.
7. SampForce ya SampCrew ke andar SampConnect dikhana ho, to Console → **Connected apps** mein app ke card par **Connect** dabaiye, connection code copy karke us app ke Console mein paste kijiye.
