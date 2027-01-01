/**
 * What it takes to connect each application (docs/applications.md → Connection guides). One
 * source for the "Add application" steps, the "Details needed" screen and the downloadable
 * checklist, so they never disagree.
 *
 * The facts for the Samp apps were read from each app's own sign-in code on the date in
 * `checkedOn`. When an app changes its sign-in, change its guide here. Nothing in a guide is a
 * secret, and nothing here says an app is connected: that only comes from a real sign-in.
 */

export type AppGuideKey =
  | 'sampforce'
  | 'sampcrew'
  | 'sampbidx'
  | 'sampcode'
  | 'samptrek'
  | 'talk2tax'
  | 'samp360diy'
  | 'madp'
  | 'sampbuzz'
  | 'other';

/**
 * - `ready`: fill in the details and Open signs people straight in. No development needed.
 * - `nearly`: the app accepts SampConnect sign-in, but its sign-in can only be started from its own
 *   page (people type their work email, never a password) until its team adds a start link.
 * - `needs_team`: the app can't accept SampConnect sign-in until its team adds it.
 * - `depends`: any other app; it depends on what that app supports.
 */
export type AppGuideSupport = 'ready' | 'nearly' | 'needs_team' | 'depends';

export const APP_GUIDE_SUPPORT_LABELS: Record<AppGuideSupport, string> = {
  ready: 'Ready to connect',
  nearly: 'Works, one step short of one click',
  needs_team: 'App team must add sign-in first',
  depends: 'Depends on the app',
};

/** Who has each detail: you type it, SampConnect makes it, you set it in the app, or its team builds it. */
export type AppDetailFrom = 'you' | 'sampconnect' | 'app_admin' | 'app_team';

export const APP_DETAIL_FROM_LABELS: Record<AppDetailFrom, string> = {
  you: 'You enter it',
  sampconnect: 'SampConnect gives it',
  app_admin: 'Set in the app by its admin',
  app_team: 'Ask the app’s team',
};

export interface AppDetail {
  detail: string;
  purpose: string;
  from: AppDetailFrom;
  where: string;
  required: boolean;
}

export interface AppGuide {
  key: AppGuideKey;
  name: string;
  support: AppGuideSupport;
  /** One plain sentence on what happens today. */
  summary: string;
  authType: 'oidc' | 'login_page';
  /** What the admin types in the first step. */
  addressExample: string;
  /** Extra detail the start link needs (the app's own name for the workspace). */
  workspace: { label: string; hint: string; example: string; pattern: string } | null;
  /** Paths on the app's address. `{workspace}` is replaced by the extra detail. */
  callbackPath: string | null;
  startPath: string | null;
  loginPath: string;
  /** Where in the app its admin pastes SampConnect's details, step by step. */
  steps: string[];
  details: AppDetail[];
  /** What the app's team must build before this is one click (empty = nothing). */
  teamMustBuild: string[];
  /** How the app matches a person to their account there. */
  account: string;
  troubleshooting: { problem: string; fix: string }[];
  /** The day the app's code was read; null for the general guide. */
  checkedOn: string | null;
}

const CHECKED = '2026-12-23';

const address = (name: string, example: string): AppDetail => ({
  detail: `${name} web address`,
  purpose: `The address people open ${name} at.`,
  from: 'you',
  where: `Copy it from the browser when you are in ${name}, for example ${example}.`,
  required: true,
});
const fromSampConnect: AppDetail[] = [
  {
    detail: 'Issuer URL',
    purpose: 'Tells the app that SampConnect is its sign-in server.',
    from: 'sampconnect',
    where: 'Shown in the Connect step with a Copy button.',
    required: true,
  },
  {
    detail: 'Client ID',
    purpose: 'Identifies this app to SampConnect.',
    from: 'sampconnect',
    where: 'Shown in the Connect step with a Copy button.',
    required: true,
  },
  {
    detail: 'Client secret',
    purpose: 'Proves the app’s server is really the app. Shown once, only its hash is kept.',
    from: 'sampconnect',
    where: 'Made in the Connect step. Paste it into the app straight away, never into a chat.',
    required: true,
  },
];
const callback = (path: string): AppDetail => ({
  detail: 'Callback (redirect) address',
  purpose: 'Where people return to after SampConnect confirms who they are.',
  from: 'sampconnect',
  where: `Filled in for you: the app’s address followed by ${path}.`,
  required: true,
});
const accounts = (name: string): AppDetail => ({
  detail: `An account in ${name} for each person`,
  purpose: `SampConnect proves who someone is; ${name} decides what they may do.`,
  from: 'app_admin',
  where: `In ${name}, with the same email address as in SampConnect.`,
  required: true,
});
const startLinkRequest = (name: string, what: string) =>
  `A sign-in start link (GET) in ${name}: ${what} It must begin ${name}’s existing single sign-on for that workspace and redirect the browser to SampConnect. Today the sign-in can only be started from ${name}’s own page.`;

/** What a Samp app's team builds for one-click opening (docs/applications.md → One-click opening). */
const ONE_CLICK_REQUEST =
  'One-click opening: the address /sampconnect/open, which takes SampConnect’s one-time code and starts the person’s normal session. SampConnect’s docs/applications.md describes it.';

const COMMON_TROUBLE = [
  {
    problem: 'Test connection says the app can’t reach SampConnect',
    fix: 'The app’s server must be able to open the Issuer URL over the internet. A localhost or office-only address can’t work.',
  },
  {
    problem: 'The app says the callback or redirect address is wrong',
    fix: 'The app’s web address in SampConnect must be exactly the one people use, including https:// and without an extra www.',
  },
  {
    problem: 'It worked before and now says the client is not valid',
    fix: 'The client secret was replaced. Make a new one in SampConnect and paste it into the app again.',
  },
];

export const APP_GUIDES: AppGuide[] = [
  {
    key: 'sampforce',
    name: 'SampForce',
    support: 'ready',
    summary:
      'SampForce already accepts SampConnect sign-in. Two details from you, three values pasted into SampForce, and Open goes straight in.',
    authType: 'oidc',
    addressExample: 'https://app.sampforce.com',
    workspace: {
      label: 'SampForce sign-in name',
      hint: 'A short name for your workspace. If SampForce doesn’t have one yet, choose it here and enter the same one in SampForce.',
      example: 'mycompany',
      pattern: '^[a-z0-9][a-z0-9-]{2,62}$',
    },
    callbackPath: '/api/v1/auth/sso/callback',
    startPath: '/api/v1/auth/sso/start?workspace={workspace}',
    loginPath: '/login',
    steps: [
      'Easiest: in SampForce a Super Admin opens Integrations, then SampConnect, and presses Connect SampConnect. SampForce sets up this entry, the sign-in name and the secret by itself: nothing to type here.',
      'By hand instead: open SampForce as a Super Admin and go to Integrations, then SampConnect, then Single sign-on.',
      'Sign-in name: type the same name you entered here.',
      'Paste the Issuer URL, Client ID and Client secret from SampConnect.',
      'Allowed email domains: your company’s domain, or leave it empty.',
      'Turn on single sign-on and press Save. SampForce checks SampConnect as it saves.',
    ],
    details: [
      address('SampForce', 'https://app.sampforce.com'),
      {
        detail: 'SampForce sign-in name',
        purpose: 'Tells SampForce which client workspace to open. This is the workspace mapping.',
        from: 'you',
        where:
          'SampForce → Integrations → SampConnect → Single sign-on → Sign-in name (filled in by itself when SampForce connects).',
        required: true,
      },
      ...fromSampConnect,
      callback('/api/v1/auth/sso/callback'),
      accounts('SampForce'),
      {
        detail: 'Role in SampForce (Super Admin, Admin or Member)',
        purpose: 'What each person sees after signing in.',
        from: 'app_admin',
        where:
          'Stays in SampForce, on each person’s membership. SampConnect does not change it. New people added on first sign-in join as Members.',
        required: true,
      },
      {
        detail: 'Single sign-on in the SampForce plan',
        purpose: 'SampForce refuses the sign-in when its plan leaves this out.',
        from: 'app_admin',
        where: 'SampForce Console → plan features → Single sign-on and SCIM (on by default).',
        required: true,
      },
      {
        detail: 'Sign-out address',
        purpose: 'Would sign people out of SampForce when they sign out of all apps.',
        from: 'app_team',
        where:
          'SampForce has none today, so signing out of SampConnect does not end an open SampForce session.',
        required: false,
      },
    ],
    teamMustBuild: [],
    account:
      'The first time, SampForce finds the person by their email in that workspace; after that by their permanent SampConnect ID. Someone who was not invited is refused unless “Add people on first sign-in” is on.',
    troubleshooting: [
      {
        problem: 'SampForce doesn’t know this sign-in name',
        fix: 'Use the same sign-in name on both sides, and check that single sign-on is turned on and saved in SampForce.',
      },
      {
        problem: 'SampForce says you were not invited',
        fix: 'Invite the person in SampForce with the same email as in SampConnect, or turn on “Add people on first sign-in”.',
      },
      ...COMMON_TROUBLE,
    ],
    checkedOn: CHECKED,
  },
  {
    key: 'sampbidx',
    name: 'SampBidx',
    support: 'ready',
    summary:
      'SampBidx has one sign-in server for the whole installation, set in its Console. If that is SampConnect, Open goes straight in.',
    authType: 'oidc',
    addressExample: 'https://sampbidx.sampledge.com',
    workspace: null,
    callbackPath: '/api/auth/sso/sampguard/callback',
    startPath: '/api/auth/sso/sampguard/start',
    loginPath: '/login',
    steps: [
      'Open the SampBidx Console as its administrator and choose SampGuard.',
      'Paste the Issuer URL, Client ID and Client secret from SampConnect.',
      'Press Test: SampBidx reads SampConnect’s details and keys.',
      'Turn sign-in on and save.',
    ],
    details: [
      address('SampBidx', 'https://sampbidx.sampledge.com'),
      ...fromSampConnect,
      callback('/api/auth/sso/sampguard/callback'),
      accounts('SampBidx'),
      {
        detail: 'SampBidx Console access',
        purpose: 'The sign-in server is one setting for every company on that SampBidx.',
        from: 'app_team',
        where:
          'Only the people who run SampBidx have it. Don’t replace SampGuard there if other companies already use it.',
        required: true,
      },
      {
        detail: 'Workspace level and role',
        purpose: 'What each person sees after signing in.',
        from: 'app_admin',
        where: 'Stays in SampBidx, on each person’s account.',
        required: true,
      },
    ],
    teamMustBuild: [
      'Only if several companies share one SampBidx: a sign-in connection for each company (as SampForce has), instead of one for the whole installation.',
    ],
    account:
      'The first time, SampBidx links an existing account with the same confirmed email; after that by the permanent SampConnect ID. Someone without an account gets a sign-up request that waits for approval.',
    troubleshooting: [
      {
        problem: 'SampBidx says sign-in is unavailable',
        fix: 'In the SampBidx Console, press Test on the SampGuard page and turn sign-in on.',
      },
      {
        problem: 'SampBidx says the account is pending',
        fix: 'The person has no SampBidx account with that email yet. Approve the request or invite them.',
      },
      ...COMMON_TROUBLE,
    ],
    checkedOn: CHECKED,
  },
  {
    key: 'sampcrew',
    name: 'SampCrew',
    support: 'nearly',
    summary:
      'SampCrew accepts SampConnect sign-in. Until its team adds a start link, Open shows SampCrew’s sign-in page: people type their work email there, never a password.',
    authType: 'oidc',
    addressExample: 'https://app.crew.sampledge.com',
    workspace: null,
    callbackPath: '/sso/callback',
    startPath: null,
    loginPath: '/login',
    steps: [
      'Open SampCrew as the owner and go to Settings, then Single sign-on.',
      'Choose OpenID Connect and paste the Issuer URL, Client ID and Client secret from SampConnect.',
      'Add your company’s email domains. Only those addresses can sign in.',
      'Run the test sign-in. SampCrew keeps single sign-on off until one succeeds.',
      'Switch single sign-on on.',
    ],
    details: [
      address('SampCrew', 'https://app.crew.sampledge.com'),
      ...fromSampConnect,
      callback('/sso/callback'),
      {
        detail: 'Company email domains',
        purpose: 'SampCrew finds the workspace from the email domain and refuses any other.',
        from: 'app_admin',
        where: 'SampCrew → Settings → Single sign-on → Domains.',
        required: true,
      },
      accounts('SampCrew'),
      {
        detail: 'Employee record and HR role',
        purpose: 'What each person sees after signing in.',
        from: 'app_admin',
        where: 'Stays in SampCrew. New people can be added on first sign-in if you allow it there.',
        required: true,
      },
      {
        detail: 'Sign-in start link',
        purpose: 'Makes Open go straight in, without the sign-in page.',
        from: 'app_team',
        where: 'SampCrew doesn’t have one yet; see “What the team must build”.',
        required: false,
      },
    ],
    teamMustBuild: [startLinkRequest('SampCrew', 'for example /sso/start?domain=mycompany.com.')],
    account:
      'By confirmed email at one of the workspace’s domains, then by the permanent SampConnect ID.',
    troubleshooting: [
      {
        problem: 'SampCrew says the domain is not one of the workspace’s',
        fix: 'Add the person’s email domain under Settings → Single sign-on in SampCrew.',
      },
      ...COMMON_TROUBLE,
    ],
    checkedOn: CHECKED,
  },
  {
    key: 'talk2tax',
    name: 'Talk2Tax',
    support: 'nearly',
    summary:
      'Talk2Tax accepts SampConnect sign-in once you prove you own your email domain. Until its team adds a start link, people type their work email on its page, never a password.',
    authType: 'oidc',
    addressExample: 'https://talk2tax.mycompany.com',
    workspace: null,
    callbackPath: '/api/session/sso/callback',
    startPath: null,
    loginPath: '/login/sso',
    steps: [
      'Open Talk2Tax as an owner or admin and go to your organisation’s Settings, then Single sign-on.',
      'Paste the Issuer URL, Client ID and Client secret from SampConnect.',
      'Add your email domain. Talk2Tax shows a DNS TXT record; whoever manages your domain adds it.',
      'Press Verify when the record is live (it can take up to an hour).',
      'Turn single sign-on on and save.',
    ],
    details: [
      address('Talk2Tax', 'https://talk2tax.mycompany.com'),
      ...fromSampConnect,
      callback('/api/session/sso/callback'),
      {
        detail: 'Verified email domain (DNS TXT record)',
        purpose: 'Talk2Tax only accepts people at a domain you have proved is yours.',
        from: 'app_admin',
        where: 'Talk2Tax shows the record. Your domain’s DNS provider is where it is added.',
        required: true,
      },
      accounts('Talk2Tax'),
      {
        detail: 'Role in the organisation',
        purpose: 'What each person sees after signing in.',
        from: 'app_admin',
        where:
          'Stays in Talk2Tax. New people can join as Accountant, Approver, Viewer or Employee; owners and admins are always invited.',
        required: true,
      },
      {
        detail: 'Sign-in start link',
        purpose: 'Makes Open go straight in, without the sign-in page.',
        from: 'app_team',
        where: 'Talk2Tax doesn’t have one yet; see “What the team must build”.',
        required: false,
      },
    ],
    teamMustBuild: [
      startLinkRequest('Talk2Tax', 'for example /login/sso/start?domain=mycompany.com.'),
    ],
    account: 'By email at one of the organisation’s verified domains.',
    troubleshooting: [
      {
        problem: 'Talk2Tax says single sign-on is not set up for your domain',
        fix: 'The domain isn’t verified yet, or single sign-on is off. Check both in Talk2Tax → Settings → Single sign-on.',
      },
      ...COMMON_TROUBLE,
    ],
    checkedOn: CHECKED,
  },
  {
    key: 'sampcode',
    name: 'SampCode',
    support: 'nearly',
    summary:
      'SampCode accepts SampConnect sign-in. Until its team adds a start link, Open shows SampCode’s sign-in page: people type their work email there, never a password.',
    authType: 'oidc',
    addressExample: 'https://platform.sampledge.com',
    workspace: null,
    callbackPath: '/api/auth/sso/callback',
    startPath: null,
    loginPath: '/login',
    steps: [
      'Open SampCode as an administrator and go to the single sign-on settings.',
      'Choose OpenID Connect and paste the Issuer URL, Client ID and Client secret from SampConnect.',
      'Add your company’s email domains (at least one).',
      'Turn single sign-on on and save.',
    ],
    details: [
      address('SampCode', 'https://platform.sampledge.com'),
      ...fromSampConnect,
      callback('/api/auth/sso/callback'),
      {
        detail: 'Company email domains',
        purpose: 'SampCode finds the organization from the email domain and refuses any other.',
        from: 'app_admin',
        where: 'SampCode → single sign-on settings.',
        required: true,
      },
      accounts('SampCode'),
      {
        detail: 'Sign-in start link',
        purpose: 'Makes Open go straight in, without the sign-in page.',
        from: 'app_team',
        where: 'SampCode doesn’t have one yet; see “What the team must build”.',
        required: false,
      },
    ],
    teamMustBuild: [
      startLinkRequest('SampCode', 'for example /api/auth/sso/start?domain=mycompany.com.'),
    ],
    account:
      'By email at one of the organization’s domains, then by the permanent SampConnect ID. The plan must include single sign-on.',
    troubleshooting: [
      {
        problem: 'SampCode says you don’t have an account yet',
        fix: 'Add the person in SampCode, or choose a role for new people in its single sign-on settings.',
      },
      ...COMMON_TROUBLE,
    ],
    checkedOn: CHECKED,
  },
  {
    key: 'samptrek',
    name: 'SampTrek',
    support: 'needs_team',
    summary:
      'SampTrek signs people in with Google, Microsoft or Zoho only, so it can’t use SampConnect sign-in yet. Until its team adds that, Open goes to SampTrek’s own sign-in page.',
    authType: 'login_page',
    addressExample: 'https://samptrek.sampledge.com',
    workspace: null,
    callbackPath: null,
    startPath: null,
    loginPath: '/login',
    steps: [
      'Enter SampTrek’s web address here. Open then goes to its sign-in page.',
      'If your company uses Google, Microsoft or Zoho, turn that on in SampTrek under Settings, then Team, so nobody types a SampTrek password.',
    ],
    details: [
      address('SampTrek', 'https://samptrek.sampledge.com'),
      accounts('SampTrek'),
      {
        detail: 'Support for a custom OpenID Connect provider',
        purpose: 'Lets SampTrek accept SampConnect sign-in.',
        from: 'app_team',
        where: 'SampTrek doesn’t have this yet; see “What the team must build”.',
        required: true,
      },
    ],
    teamMustBuild: [
      'A fourth sign-in provider beside Google, Microsoft and Zoho: “Custom (OpenID Connect)”, with Issuer URL, Client ID and Client secret for each organization.',
      'Accept sign-in tokens signed with ES256. SampTrek accepts only RS256 today.',
      'A start link for it, such as /api/v1/auth/sso/custom/start?org=mycompany, and a matching callback address.',
    ],
    account: 'By email inside the organization, then by the provider’s permanent ID.',
    troubleshooting: [
      {
        problem: 'Open shows a sign-in page',
        fix: 'That is expected until SampTrek accepts SampConnect sign-in.',
      },
      ...COMMON_TROUBLE.slice(0, 1),
    ],
    checkedOn: CHECKED,
  },
  {
    key: 'samp360diy',
    name: 'Samp360 DIY',
    support: 'needs_team',
    summary:
      'Samp360 DIY has its own sign-in with a two-step code. Until its team adds one-click opening, Open goes to that sign-in page.',
    authType: 'login_page',
    addressExample: 'https://samp360.mycompany.com',
    workspace: null,
    callbackPath: null,
    startPath: null,
    loginPath: '/login',
    steps: [
      'Enter Samp360 DIY’s web address here. Open then goes to its sign-in page.',
      'Once its team has added one-click opening: SampConnect Console → Connected apps → Samp360 DIY → Connect, and paste the code once in Samp360 DIY. The card then opens signed in by itself, for every company.',
    ],
    details: [
      address('Samp360 DIY', 'https://samp360.mycompany.com'),
      accounts('Samp360 DIY'),
      {
        detail: 'Role in Samp360 DIY',
        purpose: 'What each person sees after signing in.',
        from: 'app_admin',
        where: 'Stays in Samp360 DIY, under Users. SampConnect does not change it.',
        required: true,
      },
      {
        detail: 'SampConnect connection and one-click opening',
        purpose: 'Makes Open go straight in, without the sign-in page.',
        from: 'app_team',
        where: 'Samp360 DIY doesn’t have these yet; see “What the team must build”.',
        required: false,
      },
    ],
    teamMustBuild: [
      'The SampConnect connection: a place to paste the connection code, and sending its companies and people to SampConnect.',
      ONE_CLICK_REQUEST,
    ],
    account:
      'With one-click opening: the account Samp360 DIY itself sent to SampConnect for that person, never a guess from an email. A click never creates an account.',
    troubleshooting: [
      {
        problem: 'Open shows a sign-in page',
        fix: 'That is expected until Samp360 DIY has one-click opening and is connected in the Console.',
      },
    ],
    checkedOn: '2027-01-01',
  },
  {
    key: 'madp',
    name: 'MADP',
    support: 'needs_team',
    summary:
      'MADP has its own sign-in with a two-step code, for the people who run the panels. Until its team adds one-click opening, Open goes to that sign-in page.',
    authType: 'login_page',
    addressExample: 'https://madp.mycompany.com',
    workspace: null,
    callbackPath: null,
    startPath: null,
    loginPath: '/login',
    steps: [
      'Enter MADP’s web address here. Open then goes to its sign-in page.',
      'Only admins see this card at the start. Use Access to choose exactly who works in MADP.',
      'Once its team has added one-click opening: SampConnect Console → Connected apps → MADP team → Connect, and paste the code once in MADP. This is separate from the connection that opens SampConnect to the panels’ members.',
    ],
    details: [
      address('MADP', 'https://madp.mycompany.com'),
      accounts('MADP'),
      {
        detail: 'Role and sections in MADP',
        purpose: 'What each person sees after signing in.',
        from: 'app_admin',
        where: 'Stays in MADP, under Users. SampConnect does not change it.',
        required: true,
      },
      {
        detail: 'Team connection and one-click opening',
        purpose: 'Makes Open go straight in, without the sign-in page.',
        from: 'app_team',
        where: 'MADP doesn’t have these yet; see “What the team must build”.',
        required: false,
      },
    ],
    teamMustBuild: [
      'A second SampConnect connection, for MADP’s own team: a place to paste its code, and sending the team’s accounts to SampConnect. The members’ connection stays as it is.',
      ONE_CLICK_REQUEST,
    ],
    account:
      'With one-click opening: the account MADP itself sent to SampConnect for that person, never a guess from an email. A click never creates an account.',
    troubleshooting: [
      {
        problem: 'Open shows a sign-in page',
        fix: 'That is expected until MADP has one-click opening and its team is connected in the Console.',
      },
      {
        problem: 'Someone doesn’t see the MADP card',
        fix: 'It starts for admins only. Add the person under Access.',
      },
    ],
    checkedOn: '2027-01-01',
  },
  {
    key: 'sampbuzz',
    name: 'SampBuzz',
    support: 'needs_team',
    summary:
      'SampBuzz has no password sign-in of its own; it relies on a separate sign-in server. Until its team adds one-click opening, Open goes to its start page.',
    authType: 'login_page',
    addressExample: 'https://buzz.mycompany.com',
    workspace: null,
    callbackPath: null,
    startPath: null,
    loginPath: '/',
    steps: [
      'Enter SampBuzz’s web address here. Open then goes to its start page.',
      'Once its team has added one-click opening: SampConnect Console → Connected apps → SampBuzz → Connect, and paste the code once in SampBuzz. The card then opens signed in by itself, for every company.',
    ],
    details: [
      address('SampBuzz', 'https://buzz.mycompany.com'),
      {
        detail: 'A membership in SampBuzz',
        purpose: 'Only members of a SampBuzz workspace can open it.',
        from: 'app_admin',
        where: 'In SampBuzz, under Members. Use each person’s work email.',
        required: true,
      },
      {
        detail: 'Level and permissions in SampBuzz',
        purpose: 'What each person may publish, approve and manage.',
        from: 'app_admin',
        where: 'Stays in SampBuzz, under Members. SampConnect does not change it.',
        required: true,
      },
      {
        detail: 'SampConnect connection and one-click opening',
        purpose: 'Makes Open go straight in.',
        from: 'app_team',
        where: 'SampBuzz doesn’t have these yet; see “What the team must build”.',
        required: false,
      },
    ],
    teamMustBuild: [
      'The SampConnect connection: a place to paste the connection code, and sending its workspaces and members to SampConnect.',
      'A normal session of its own, kept on its server. Today it only accepts tokens from a separate sign-in server.',
      ONE_CLICK_REQUEST,
    ],
    account:
      'With one-click opening: the account SampBuzz itself sent to SampConnect for that person, never a guess from an email. A click never creates an account.',
    troubleshooting: [
      {
        problem: 'Open shows “Sign in” or “sign-in is not configured”',
        fix: 'That is expected until SampBuzz has one-click opening and is connected in the Console.',
      },
    ],
    checkedOn: '2027-01-01',
  },
  {
    key: 'other',
    name: 'Another application',
    support: 'depends',
    summary:
      'Any other app, yours or from another company. If it accepts OpenID Connect sign-in, Open goes straight in.',
    authType: 'oidc',
    addressExample: 'https://app.example.com',
    workspace: null,
    callbackPath: null,
    startPath: null,
    loginPath: '',
    steps: [
      'Open the app’s admin settings and look for Single sign-on, SSO or OpenID Connect.',
      'Paste the Issuer URL, Client ID and Client secret from SampConnect.',
      'Copy the app’s callback (redirect) address into SampConnect, exactly as shown.',
      'If the app shows a sign-in start link, copy that too. It is what makes Open one click.',
      'Turn single sign-on on in the app and save.',
    ],
    details: [
      address('The app’s', 'https://app.example.com'),
      {
        detail: 'Does it support OpenID Connect (OIDC) sign-in?',
        purpose: 'Decides whether Open can go straight in.',
        from: 'app_team',
        where:
          'Its help pages under “Single sign-on”, or ask its support team. Some apps include it only in higher plans. SAML-only apps are not supported yet.',
        required: true,
      },
      ...fromSampConnect,
      {
        detail: 'Callback (redirect) address',
        purpose: 'Where people return to after SampConnect confirms who they are.',
        from: 'app_team',
        where: 'Shown on the app’s single sign-on settings page. It must match exactly.',
        required: true,
      },
      {
        detail: 'Sign-in start link',
        purpose: 'Makes Open go straight in. Without it, Open shows the app’s home page.',
        from: 'app_team',
        where: 'Often called “Initiate login URL” or “SSO login URL”.',
        required: false,
      },
      accounts('the app'),
      {
        detail: 'Sign-out address (back-channel logout)',
        purpose: 'Signs people out of the app when they sign out of all apps.',
        from: 'app_team',
        where: 'Only some apps have one.',
        required: false,
      },
      {
        detail: 'API address',
        purpose: 'Only so Test connection can also check that the app’s API answers.',
        from: 'app_team',
        where: 'The app’s developer documentation. No API key is needed for signing in.',
        required: false,
      },
    ],
    teamMustBuild: [
      'If it is your own app and it has no single sign-on: accept OpenID Connect sign-in (authorization code with PKCE), or the simpler Signed launch. Both are described in docs/applications.md, with a working example app.',
    ],
    account:
      'It depends on the app. Most match the email the first time. Ask them to use the permanent ID (“sub”) after that, because emails can change.',
    troubleshooting: [
      {
        problem: 'The app only offers SAML',
        fix: 'SampConnect doesn’t offer SAML yet. Choose “Not sure, or it has none”: Open goes to the app’s own sign-in page.',
      },
      ...COMMON_TROUBLE,
    ],
    checkedOn: null,
  },
];

export const appGuide = (key: string | null | undefined): AppGuide =>
  APP_GUIDES.find((g) => g.key === key) ?? APP_GUIDES[APP_GUIDES.length - 1]!;

/** "app.sampforce.com/login " → "https://app.sampforce.com"; null when it isn't an address. */
export function cleanAppAddress(raw: string): string | null {
  const v = raw.trim();
  if (!v || /\s/.test(v)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password) return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    return u.origin;
  } catch {
    return null;
  }
}

export interface AppGuideAddresses {
  websiteUrl: string;
  loginUrl: string;
  redirectUri: string | null;
  initiateLoginUri: string;
}

/** Every address an app needs, worked out from the two details the admin typed. */
export function guideAddresses(
  guide: AppGuide,
  origin: string,
  workspace: string,
): AppGuideAddresses {
  const at = (path: string) =>
    origin + path.replace('{workspace}', encodeURIComponent(workspace.trim().toLowerCase()));
  return {
    websiteUrl: origin,
    loginUrl: guide.loginPath ? at(guide.loginPath) : '',
    redirectUri: guide.callbackPath ? at(guide.callbackPath) : null,
    initiateLoginUri: guide.startPath ? at(guide.startPath) : '',
  };
}

/** The workspace name saved inside a start link made by guideAddresses (to show it again). */
export function guideWorkspaceOf(guide: AppGuide, initiateLoginUri: string): string {
  if (!guide.workspace || !initiateLoginUri) return '';
  try {
    return new URL(initiateLoginUri).searchParams.get('workspace') ?? '';
  } catch {
    return '';
  }
}
