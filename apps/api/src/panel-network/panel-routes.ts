import {
  JOB_LOGO_MAX_BYTES,
  PANEL_STATUS_MAX_BYTES,
  type ConnectSection,
} from '@sampledge/contracts';

/**
 * Everything an installation for panel members answers (docs/panel-network.md → Routes). It is a
 * list of what is allowed: a route that is not here does not exist, so a feature added to
 * SampConnect later stays closed until someone decides otherwise. Calls, call records, sign-up,
 * passwords, invitations, posts and communities made by members are missing on purpose, not by
 * accident.
 *
 * `:x` is one part of the address, `**` anything below it.
 */
interface PanelRoute {
  methods: string;
  path: string;
  /** A list: one of them is enough. */
  section?: ConnectSection | readonly ConnectSection[];
  /** `all`: also before joining. `teen`: also in the small teen side. */
  open?: 'all' | 'teen';
  /** The part of the address (1 = "v1") that names a person: must be an accepted connection. */
  connectedTo?: number;
  /** The largest upload; 1 MB for every other route. */
  maxBytes?: number;
}

const READ = 'GET';
const ANY = 'GET POST PUT PATCH DELETE';

const ROUTES: PanelRoute[] = [
  // Signed in, whatever the state.
  { methods: 'POST', path: '/v1/auth/logout', open: 'all' },
  { methods: READ, path: '/v1/me', open: 'all' },
  { methods: READ, path: '/v1/me/entitlements', open: 'all' },
  { methods: 'GET PUT', path: '/v1/me/appearance', open: 'all' },
  { methods: 'GET PUT', path: '/v1/me/language', open: 'all' },
  { methods: 'GET POST', path: '/v1/system/**', open: 'all' },
  { methods: 'GET POST', path: '/v1/panel-network/me/**', open: 'all' },
  { methods: 'GET', path: '/v1/panel-network/me', open: 'all' },
  { methods: 'POST', path: '/v1/client-errors', open: 'all' },
  // The chat with the panel's own team is always there, also before joining.
  { methods: READ, path: '/v1/me/ready-lines', open: 'all' },
  { methods: READ, path: '/v1/connect/support', open: 'all' },
  { methods: 'GET POST', path: '/v1/connect/support/:panel', open: 'all' },
  { methods: 'POST', path: '/v1/connect/support/:panel/files', open: 'all' },
  { methods: 'PUT', path: '/v1/connect/support/:panel/messages/:id/reaction', open: 'all' },
  { methods: 'PUT', path: '/v1/connect/support/:panel/messages/:id/vote', open: 'all' },
  { methods: READ, path: '/v1/connect/support/:panel/files/:id', open: 'all' },
  { methods: 'GET POST', path: '/v1/connect/grievances', open: 'all' },
  { methods: READ, path: '/v1/safety/me', open: 'all' },

  // The account, notifications and safety.
  { methods: 'PATCH', path: '/v1/me/profile' },
  { methods: 'GET PATCH', path: '/v1/me/profile/full' },
  // Your own profile, seen as a member or as a connection.
  { methods: READ, path: '/v1/me/profile/preview' },
  // Work, Social and Spare time, and who has the blue tick.
  { methods: READ, path: '/v1/me/profile/completion' },
  { methods: 'POST', path: '/v1/me/profile/completion/celebrated' },
  { methods: 'GET PUT DELETE', path: '/v1/me/profile/draft' },
  // Basic information, attributes and the status badge.
  { methods: 'GET PATCH', path: '/v1/me/basics' },
  { methods: READ, path: '/v1/me/basics/history' },
  { methods: READ, path: '/v1/me/profile/identity' },
  { methods: 'PUT', path: '/v1/me/profile/attributes' },
  { methods: 'POST', path: '/v1/me/profile/attributes/:id/verify' },
  { methods: 'PUT DELETE', path: '/v1/me/profile/badge' },
  { methods: READ, path: '/v1/profiles/complete' },
  { methods: 'PUT DELETE', path: '/v1/me/avatar' },
  { methods: 'PUT DELETE', path: '/v1/me/banner' },
  { methods: 'PUT', path: '/v1/me/banner/image' },
  // Avatar & Cover Studio: your older pictures, favourites and recent designs.
  { methods: READ, path: '/v1/me/look' },
  { methods: 'PUT', path: '/v1/me/look/favourites' },
  { methods: READ, path: '/v1/me/look/items/:id/image' },
  { methods: 'POST', path: '/v1/me/look/items/:id/wear' },
  { methods: 'PATCH DELETE', path: '/v1/me/look/items/:id' },
  // One's own 2D full-body characters.
  { methods: 'GET POST', path: '/v1/me/characters' },
  { methods: 'PATCH DELETE', path: '/v1/me/characters/:id' },
  { methods: 'GET PUT', path: '/v1/me/status' },
  { methods: 'PUT', path: '/v1/me/dnd-schedule' },
  { methods: 'GET PUT', path: '/v1/me/presence-settings' },
  { methods: 'GET PUT', path: '/v1/me/notification-prefs', open: 'teen' },
  { methods: 'GET PUT', path: '/v1/me/chat-prefs' },
  // How chats and the whole app look: for all chats, for one, one's own themes and pictures.
  { methods: 'GET PUT DELETE', path: '/v1/me/chat-theme' },
  { methods: 'DELETE', path: '/v1/me/chat-theme/chats' },
  { methods: 'PUT DELETE', path: '/v1/me/chat-theme/chats/:id' },
  { methods: 'PUT', path: '/v1/me/chat-theme/favourites' },
  { methods: 'PUT DELETE', path: '/v1/me/chat-themes/:id' },
  { methods: 'POST', path: '/v1/me/chat-theme-images' },
  { methods: 'GET PUT', path: '/v1/me/zone-themes' },
  { methods: 'PUT DELETE', path: '/v1/me/zone-themes/:id' },
  { methods: 'GET PUT', path: '/v1/me/shortcuts' },
  { methods: READ, path: '/v1/me/app-layout' },
  { methods: READ, path: '/v1/me/icons' },
  { methods: 'PUT DELETE', path: '/v1/me/icons/collections/:id' },
  { methods: ANY, path: '/v1/notifications' },
  { methods: ANY, path: '/v1/notifications/**' },
  { methods: ANY, path: '/v1/push/**' },
  { methods: 'GET DELETE', path: '/v1/devices/**' },
  { methods: READ, path: '/v1/devices' },
  { methods: READ, path: '/v1/presence' },
  { methods: ANY, path: '/v1/safety/**' },
  { methods: 'GET POST', path: '/v1/security/links/check' },
  { methods: READ, path: '/v1/security/links/settings' },
  { methods: 'POST', path: '/v1/security/acknowledge' },
  { methods: 'POST', path: '/v1/security/reports' },
  { methods: READ, path: '/v1/security/mine' },
  { methods: READ, path: '/v1/security/policy' },

  // Network.
  { methods: 'GET PATCH', path: '/v1/network/me' },
  // You, your connections and the people you wrote with: never the whole network.
  { methods: READ, path: '/v1/users' },
  { methods: READ, path: '/v1/users/:id' },
  { methods: READ, path: '/v1/profiles/:id' },
  { methods: READ, path: '/v1/profiles/:id/**' },
  { methods: 'POST', path: '/v1/network/reports' },
  { methods: READ, path: '/v1/network/blocks' },
  { methods: 'PUT DELETE', path: '/v1/network/blocks/:id' },
  { methods: 'PUT DELETE', path: '/v1/network/muted/:id' },
  { methods: 'PUT DELETE', path: '/v1/network/restricted/:id' },
  { methods: READ, path: '/v1/connect/people', section: 'network' },
  { methods: READ, path: '/v1/connect/people/setup', section: 'network' },
  { methods: READ, path: '/v1/connect/people/options', section: 'network' },
  { methods: 'GET POST', path: '/v1/network/saved-searches' },
  { methods: 'DELETE', path: '/v1/network/saved-searches/:id' },
  {
    methods: READ,
    path: '/v1/network/config',
    section: ['network', 'live-now', 'rewards-benefits'],
  },

  // Jobs: open to every member, text only; the one file is the logo of a company (docs/jobs.md).
  { methods: 'GET POST', path: '/v1/jobs', section: 'jobs' },
  { methods: READ, path: '/v1/jobs/setup' },
  { methods: READ, path: '/v1/jobs/home', section: 'jobs' },
  { methods: READ, path: '/v1/jobs/recommended', section: 'jobs' },
  { methods: 'GET PUT', path: '/v1/jobs/wishes', section: 'jobs' },
  { methods: READ, path: '/v1/jobs/options', section: 'jobs' },
  { methods: READ, path: '/v1/jobs/mine', section: 'jobs' },
  { methods: 'GET POST', path: '/v1/jobs/companies', section: 'jobs' },
  { methods: 'POST', path: '/v1/jobs/companies/look', section: 'jobs' },
  {
    methods: 'POST',
    path: '/v1/jobs/companies/logo',
    section: 'jobs',
    maxBytes: JOB_LOGO_MAX_BYTES,
  },
  { methods: 'PUT DELETE', path: '/v1/jobs/companies/:id', section: 'jobs' },
  { methods: 'GET PUT', path: '/v1/jobs/drafts', section: 'jobs' },
  { methods: 'DELETE', path: '/v1/jobs/drafts/:id', section: 'jobs' },
  { methods: 'GET PATCH', path: '/v1/jobs/applications', section: 'jobs' },
  { methods: 'GET PATCH', path: '/v1/jobs/applications/:id', section: 'jobs' },
  { methods: 'POST', path: '/v1/jobs/applications/:id/messages', section: 'jobs' },
  { methods: 'PUT', path: '/v1/jobs/applications/:id/tags', section: 'jobs' },
  { methods: 'POST', path: '/v1/jobs/applications/:id/notes', section: 'jobs' },
  { methods: 'DELETE', path: '/v1/jobs/applications/:id/notes/:note', section: 'jobs' },
  { methods: 'POST', path: '/v1/jobs/applications/:id/interviews', section: 'jobs' },
  {
    methods: 'PATCH DELETE',
    path: '/v1/jobs/applications/:id/interviews/:interview',
    section: 'jobs',
  },
  { methods: 'PATCH DELETE', path: '/v1/jobs/comments/:id', section: 'jobs' },
  { methods: 'POST', path: '/v1/jobs/comments/:id/like', section: 'jobs' },
  { methods: 'GET PUT DELETE', path: '/v1/jobs/:id', section: 'jobs' },
  { methods: 'POST', path: '/v1/jobs/:id/state', section: 'jobs' },
  { methods: 'POST', path: '/v1/jobs/:id/save', section: 'jobs' },
  { methods: 'POST', path: '/v1/jobs/:id/share', section: 'jobs' },
  { methods: 'POST DELETE', path: '/v1/jobs/:id/apply', section: 'jobs' },
  { methods: 'POST', path: '/v1/jobs/:id/comments/open', section: 'jobs' },
  { methods: 'GET POST', path: '/v1/jobs/:id/comments', section: 'jobs' },

  // Community Posts: MADP writes, members read and answer in words (docs/community-posts.md).
  { methods: READ, path: '/v1/community-posts', section: 'community-posts' },
  { methods: READ, path: '/v1/community-posts/setup' },
  { methods: 'POST', path: '/v1/community-posts/seen', section: 'community-posts' },
  {
    methods: 'PUT',
    path: '/v1/community-posts/communities/:id/follow',
    section: 'community-posts',
  },
  { methods: 'DELETE', path: '/v1/community-posts/comments/:id', section: 'community-posts' },
  { methods: READ, path: '/v1/community-posts/:id', section: 'community-posts' },
  { methods: 'PUT', path: '/v1/community-posts/:id/reaction', section: 'community-posts' },
  { methods: 'PATCH', path: '/v1/community-posts/:id/mine', section: 'community-posts' },
  { methods: 'GET POST', path: '/v1/community-posts/:id/comments', section: 'community-posts' },
  { methods: 'POST', path: '/v1/community-posts/:id/share', section: 'community-posts' },

  // Rewards & Benefits: MADP puts everything there (docs/rewards-benefits.md). Adults only.
  { methods: READ, path: '/v1/benefits', section: 'rewards-benefits' },
  { methods: 'POST', path: '/v1/benefits/agree', section: 'rewards-benefits' },
  { methods: 'POST', path: '/v1/benefits/rewards/:id/take', section: 'rewards-benefits' },
  { methods: 'POST', path: '/v1/benefits/games/:id/play', section: 'rewards-benefits' },
  // What somebody already has stays open to them.
  { methods: READ, path: '/v1/benefits/plays' },
  { methods: 'POST', path: '/v1/benefits/plays/:id/scratch' },
  { methods: READ, path: '/v1/benefits/mine' },
  { methods: 'POST', path: '/v1/benefits/mine/:id/open' },
  { methods: 'POST', path: '/v1/benefits/mine/:id/copied' },
  { methods: 'POST', path: '/v1/benefits/mine/:id/help' },
  { methods: 'PUT', path: '/v1/benefits/mine/:id/used' },

  { methods: READ, path: '/v1/network/active', section: 'network' },
  // LIVE NOW (docs/live-now.md), and what its cards need where Network itself is off.
  { methods: READ, path: '/v1/network/live-now', section: 'live-now' },
  { methods: READ, path: '/v1/network/live-now/beat', section: 'live-now' },
  { methods: READ, path: '/v1/network/live-now/pulse', section: 'live-now' },
  { methods: READ, path: '/v1/network/people/:id/mutual', section: ['network', 'live-now'] },
  { methods: READ, path: '/v1/network/requests/history', section: 'network' },
  { methods: READ, path: '/v1/network/discover', section: 'network' },
  { methods: READ, path: '/v1/network/discover/typeahead', section: 'network' },
  { methods: READ, path: '/v1/network/search', section: 'network' },
  { methods: ANY, path: '/v1/network/recent-searches', section: 'network' },
  { methods: ANY, path: '/v1/network/recent-searches/:id', section: 'network' },
  { methods: READ, path: '/v1/network/suggestions', section: 'network' },
  { methods: 'DELETE', path: '/v1/network/suggestions/:id', section: 'network' },
  { methods: READ, path: '/v1/network/shelves', section: 'network' },
  { methods: READ, path: '/v1/network/people/:id', section: ['network', 'live-now'] },
  { methods: 'GET POST', path: '/v1/network/requests', section: ['network', 'live-now'] },
  { methods: 'DELETE', path: '/v1/network/requests/:id', section: ['network', 'live-now'] },
  { methods: 'POST', path: '/v1/network/requests/:id/respond', section: ['network', 'live-now'] },
  { methods: READ, path: '/v1/network/connections' },
  { methods: 'DELETE', path: '/v1/network/connections/:id', section: 'network' },
  { methods: READ, path: '/v1/network/follows', section: 'network' },
  // People only: what is followed there are profiles, and following opens no chat.
  { methods: 'PUT DELETE', path: '/v1/network/follows/user/:id', section: 'network' },
  { methods: ANY, path: '/v1/network/follow-requests', section: 'network' },
  { methods: ANY, path: '/v1/network/follow-requests/**', section: 'network' },

  // The 24-hour status: yours, and those of people you are connected with. No comments (they would
  // reach people who are not connected), sharing, groups or other durations.
  { methods: 'GET POST', path: '/v1/network/statuses', section: 'network' },
  { methods: READ, path: '/v1/network/statuses/discover', section: 'network' },
  { methods: 'GET PUT', path: '/v1/network/status-settings', section: 'network' },
  { methods: 'POST', path: '/v1/network/status-media', section: 'network' },
  { methods: 'GET PATCH DELETE', path: '/v1/network/statuses/:id', section: 'network' },
  { methods: 'PUT', path: '/v1/network/statuses/:id/view', section: 'network' },
  { methods: READ, path: '/v1/network/statuses/:id/viewers', section: 'network' },
  { methods: 'PUT DELETE', path: '/v1/network/statuses/:id/like', section: 'network' },
  { methods: 'PUT DELETE', path: '/v1/network/statuses/:id/reaction', section: 'network' },
  { methods: 'POST', path: '/v1/network/statuses/:id/reply', section: 'messages' },
  // Its photo or video: a ticket for one comes only from status-media above.
  {
    methods: 'PUT',
    path: '/v1/uploads/:id/content',
    section: 'network',
    maxBytes: PANEL_STATUS_MAX_BYTES,
  },
  { methods: 'POST', path: '/v1/uploads/:id/complete', section: 'network' },

  // Messages between two connected people: words, reactions, stickers, greeting cards, polls and
  // games. Files sent before they were taken out can still be opened; there is no way to add one.
  // No groups or scheduled messages. Each of the two can download the chat. A theme "for both" is never a picture, and there is
  // no route for a shared background, which would be one.
  { methods: 'GET POST', path: '/v1/conversations', section: 'messages' },
  { methods: READ, path: '/v1/conversations/deleted', section: 'messages' },
  { methods: 'POST', path: '/v1/conversations/delete-for-me', section: 'messages' },
  { methods: 'POST', path: '/v1/conversations/my-pins', section: 'messages' },
  { methods: 'POST', path: '/v1/conversations/my-archive', section: 'messages' },
  { methods: READ, path: '/v1/conversations/my-archive/search', section: 'messages' },
  { methods: 'POST', path: '/v1/conversations/my-favourites', section: 'messages' },
  { methods: READ, path: '/v1/conversations/:id', section: 'messages' },
  { methods: 'GET POST', path: '/v1/conversations/:id/export', section: 'messages' },
  { methods: 'GET POST', path: '/v1/conversations/:id/messages', section: 'messages' },
  { methods: 'POST', path: '/v1/conversations/:id/clear', section: 'messages' },
  { methods: 'POST', path: '/v1/conversations/:id/delete-for-me', section: 'messages' },
  { methods: 'PUT', path: '/v1/conversations/:id/my-view', section: 'messages' },
  { methods: 'PUT', path: '/v1/conversations/:id/notify-level', section: 'messages' },
  { methods: 'PUT DELETE', path: '/v1/conversations/:id/theme', section: 'messages' },
  { methods: 'POST', path: '/v1/conversations/:id/polls', section: 'messages' },
  { methods: 'GET POST', path: '/v1/conversations/:id/games', section: 'messages' },
  { methods: 'GET PUT', path: '/v1/messages/:id/poll/vote', section: 'messages' },
  { methods: 'PATCH', path: '/v1/messages/:id/poll', section: 'messages' },
  { methods: 'POST', path: '/v1/messages/:id/poll/close', section: 'messages' },
  { methods: 'POST', path: '/v1/messages/:id/game', section: 'messages' },
  // A Loop component somebody outside the panels sent: members work on it, but send none themselves.
  { methods: 'POST', path: '/v1/messages/:id/loop', section: 'messages' },
  { methods: READ, path: '/v1/messages/:id/loop/history', section: 'messages' },
  { methods: READ, path: '/v1/messages/:id/loop/mine', section: 'messages' },
  { methods: READ, path: '/v1/messages/:id/loop/responses', section: 'messages' },
  { methods: READ, path: '/v1/greetings/policy', section: 'messages' },
  { methods: 'PATCH DELETE', path: '/v1/messages/:id', section: 'messages' },
  { methods: 'PUT DELETE', path: '/v1/messages/:id/bookmark', section: 'messages' },
  { methods: READ, path: '/v1/messages/:id/edits', section: 'messages' },
  { methods: READ, path: '/v1/messages/:id/reactions', section: 'messages' },
  { methods: 'PUT DELETE', path: '/v1/messages/:id/reactions/:emoji', section: 'messages' },
  { methods: READ, path: '/v1/messages/:id/seen', section: 'messages' },
  { methods: 'POST', path: '/v1/messages/delete', section: 'messages' },
  { methods: 'POST', path: '/v1/messages/receipts', section: 'messages' },
  { methods: 'POST', path: '/v1/sync', section: 'messages' },
  { methods: READ, path: '/v1/message-editing', section: 'messages' },
  { methods: READ, path: '/v1/file-sharing', section: 'messages' },
  { methods: READ, path: '/v1/bookmarks', section: 'messages' },
  { methods: READ, path: '/v1/attachments/:id', section: 'messages' },
  { methods: READ, path: '/v1/attachments/:id/url', section: 'messages' },
  { methods: 'POST', path: '/v1/attachments/urls', section: 'messages' },

  // My Space.
  { methods: READ, path: '/v1/network/home', section: 'my-space' },
  { methods: READ, path: '/v1/network/myspace', section: 'my-space' },

  // My Calendar: your own events. World events are read-only (nobody publishes one here).
  { methods: READ, path: '/v1/calendy', section: 'my-calendar' },
  { methods: READ, path: '/v1/calendy/seasons', section: 'my-calendar' },
  { methods: 'PUT', path: '/v1/calendy/prefs', section: 'my-calendar' },
  { methods: ANY, path: '/v1/calendy/events', section: 'my-calendar' },
  { methods: ANY, path: '/v1/calendy/events/**', section: 'my-calendar' },
  { methods: READ, path: '/v1/calendy/world/**', section: 'my-calendar' },
  { methods: 'PUT', path: '/v1/calendy/world/events/:id/me', section: 'my-calendar' },
  { methods: 'GET POST', path: '/v1/calendy/files', section: 'my-calendar' },
  { methods: READ, path: '/v1/calendy/files/:id', section: 'my-calendar' },

  // Your own reminders, shown in the calendar.
  { methods: 'GET POST', path: '/v1/reminders', section: 'my-calendar' },
  { methods: 'PATCH DELETE', path: '/v1/reminders/:id', section: 'my-calendar' },

  { methods: READ, path: '/v1/journey', section: 'my-journey' },
  { methods: ANY, path: '/v1/journey/**', section: 'my-journey' },

  // Streaks & Rewards: no public posts or comments.
  { methods: READ, path: '/v1/streaks/**', section: 'streaks-rewards' },
  { methods: 'POST', path: '/v1/streaks/checkin', section: 'streaks-rewards' },
  { methods: 'POST', path: '/v1/streaks/:kind/restore', section: 'streaks-rewards' },
  { methods: 'POST DELETE', path: '/v1/streaks/break', section: 'streaks-rewards' },
  { methods: 'POST', path: '/v1/streaks/celebrations/seen', section: 'streaks-rewards' },
  { methods: 'PUT', path: '/v1/streaks/locker', section: 'streaks-rewards' },
  { methods: 'PUT', path: '/v1/streaks/prefs', section: 'streaks-rewards' },
  // The wallet of Rewards & Benefits shows the same history.
  {
    methods: READ,
    path: '/v1/rewards/transactions',
    section: ['streaks-rewards', 'rewards-benefits'],
  },
  { methods: READ, path: '/v1/rewards/**', section: 'streaks-rewards' },
  { methods: 'POST', path: '/v1/rewards/unlock', section: 'streaks-rewards' },

  { methods: ANY, path: '/v1/avatar-studio/**', section: 'avatar-studio' },
  // Avatars on show: one's own, the gallery and other people's profiles.
  { methods: ANY, path: '/v1/shown-avatars', section: 'avatar-studio' },
  { methods: ANY, path: '/v1/shown-avatars/**', section: 'avatar-studio' },

  // Celebration: a wish is written text, so only between connections.
  { methods: READ, path: '/v1/celebrations/policy', section: 'celebration' },
  { methods: 'PUT', path: '/v1/celebrations/prefs', section: 'celebration' },
  { methods: READ, path: '/v1/celebrations/me/**', section: 'celebration' },
  { methods: READ, path: '/v1/celebrations/birthdays', section: 'celebration' },
  { methods: READ, path: '/v1/celebrations/birthdays/:id', section: 'celebration' },
  {
    methods: 'POST',
    path: '/v1/celebrations/birthdays/:id/wishes',
    section: 'celebration',
    connectedTo: 4,
  },
  { methods: 'POST', path: '/v1/celebrations/birthdays/:id/remind', section: 'celebration' },
  { methods: 'PUT', path: '/v1/celebrations/wishes/:id/reaction', section: 'celebration' },
  { methods: 'PUT', path: '/v1/celebrations/wishes/:id/hidden', section: 'celebration' },
  { methods: 'DELETE', path: '/v1/celebrations/wishes/:id', section: 'celebration' },
  { methods: 'POST', path: '/v1/celebrations/wishes/:id/report', section: 'celebration' },
  { methods: READ, path: '/v1/celebrations/achievements', section: 'celebration' },
  { methods: READ, path: '/v1/celebrations/achievements/user/:id', section: 'celebration' },

  // Insights: your own numbers.
  { methods: READ, path: '/v1/network/insights', section: 'insights' },
  { methods: 'POST', path: '/v1/network/insights/events' },
  { methods: READ, path: '/v1/network/insights/report', section: 'insights' },
  { methods: READ, path: '/v1/network/insights/hub/access', section: 'insights' },
  { methods: READ, path: '/v1/network/insights/hub/sections/:id', section: 'insights' },
  { methods: ANY, path: '/v1/network/insights/hub/goals', section: 'insights' },
  { methods: ANY, path: '/v1/network/insights/hub/goals/**', section: 'insights' },

  // Games against the computer, also for teens.
  { methods: 'GET POST', path: '/v1/games/solo', section: 'games', open: 'teen' },
  { methods: 'GET PUT', path: '/v1/games/solo/:id', section: 'games', open: 'teen' },
  { methods: 'POST', path: '/v1/games/solo/:id/finish', section: 'games', open: 'teen' },
  { methods: 'POST', path: '/v1/games/solo/:id/restart', section: 'games', open: 'teen' },
  // The rest of Games, without any chat (it would reach people who are not connected).
  // Playing with people one doesn't know (docs/multiplayer.md). Which of the two sections a game
  // belongs to, and that only listed adults come in, is checked for every match itself.
  { methods: READ, path: '/v1/games/my-ranks' },
  { methods: READ, path: '/v1/games/match' },
  { methods: READ, path: '/v1/games/match/**' },
  { methods: 'POST', path: '/v1/games/match/**' },
  // Cups for everybody (docs/game-tournaments.md → Open cups): also checked for themselves.
  { methods: 'GET POST', path: '/v1/games/tournaments' },
  { methods: READ, path: '/v1/games/tournaments/:id' },
  { methods: 'POST', path: '/v1/games/tournaments/:id/:action' },
  { methods: READ, path: '/v1/games/seasons/current' },
  { methods: READ, path: '/v1/games/**', section: 'games' },
  { methods: 'POST', path: '/v1/games/challenges', section: 'games' },
  { methods: 'POST', path: '/v1/games/quick', section: 'games' },
  { methods: 'POST', path: '/v1/games/rooms', section: 'games' },
  { methods: 'POST', path: '/v1/games/rooms/:id/actions', section: 'games' },
  { methods: 'POST', path: '/v1/games/rooms/:id/report', section: 'games' },
  { methods: 'PUT', path: '/v1/games/me/favourites', section: 'games' },
  { methods: 'PUT', path: '/v1/games/me/prefs', section: 'games' },
  // The name other players see instead of who somebody is; checked like the chat of a match.
  { methods: 'PUT', path: '/v1/games/me/name' },
  { methods: 'POST', path: '/v1/games/missions/claim', section: 'games' },
  { methods: 'POST', path: '/v1/games/mystery/open', section: 'games' },
  { methods: 'POST', path: '/v1/games/feed/:id/cheer', section: 'games' },
  { methods: 'POST', path: '/v1/games/matches/:id/dispute', section: 'games' },
  { methods: 'PUT', path: '/v1/games/trophies/showcase', section: 'games' },

  // Rankings (docs/rankings.md). Strangers stay players to each other; nothing here carries a text.
  { methods: READ, path: '/v1/rankings', section: 'rankings' },
  { methods: READ, path: '/v1/rankings/**', section: 'rankings' },
  { methods: 'PUT', path: '/v1/rankings/prefs', section: 'rankings' },
  { methods: 'PUT', path: '/v1/rankings/people/:id/follow', section: 'rankings' },
  { methods: 'POST', path: '/v1/rankings/people/:id/cheer', section: 'rankings' },
  { methods: READ, path: '/v1/brain/overview', section: 'brain-arena' },
  { methods: READ, path: '/v1/brain/daily', section: 'brain-arena' },
  { methods: 'POST', path: '/v1/brain/daily/claim', section: 'brain-arena' },
  { methods: READ, path: '/v1/brain/history', section: 'brain-arena' },
  { methods: READ, path: '/v1/brain/board', section: 'brain-arena' },
  { methods: READ, path: '/v1/brain/performance/me', section: 'brain-arena' },
  { methods: READ, path: '/v1/brain/performance/overview', section: 'brain-arena' },
  { methods: READ, path: '/v1/brain/performance/leaderboard', section: 'brain-arena' },
  { methods: 'PUT', path: '/v1/brain/performance/prefs', section: 'brain-arena' },

  // My Library: what one reads, what one explores, and what both share (the look, one's own list).
  { methods: ANY, path: '/v1/learning/news', section: 'knowledge-hub' },
  { methods: ANY, path: '/v1/learning/news/**', section: 'knowledge-hub' },
  { methods: ANY, path: '/v1/learning/books', section: 'knowledge-hub' },
  { methods: ANY, path: '/v1/learning/books/**', section: 'knowledge-hub' },
  { methods: ANY, path: '/v1/learning/library', section: 'knowledge-hub' },
  { methods: ANY, path: '/v1/learning/library/**', section: 'knowledge-hub' },
  { methods: 'POST', path: '/v1/learning/notes/own', section: 'my-notes' },
  ...['desk', 'follow', 'notes', 'notes/**', 'lists', 'lists/**'].map((p): PanelRoute => ({
    methods: ANY,
    path: `/v1/learning/${p}`,
    section: 'knowledge-hub',
  })),
  { methods: READ, path: '/v1/learning/kept', section: 'my-notes' },
  { methods: ANY, path: '/v1/learning/universe', section: 'language-universe' },
  { methods: ANY, path: '/v1/learning/universe/**', section: 'language-universe' },
  {
    methods: ANY,
    path: '/v1/learning/**',
    section: ['discovery-hub', 'knowledge-hub', 'language-universe'],
  },
];

/** Answered without a session: opening Connect, keeping it open, files by signed link, health. */
const PUBLIC: PanelRoute[] = [
  { methods: 'POST', path: '/v1/auth/launch/exchange' },
  { methods: 'POST', path: '/v1/auth/refresh' },
  { methods: READ, path: '/v1/avatar-share/:code' },
  { methods: READ, path: '/v1/public/embed-origins' },
  { methods: READ, path: '/v1/avatars/:tenant/:key' },
  { methods: READ, path: '/v1/files/:tenant/:id' },
  { methods: READ, path: '/v1/community-posts/media/:id' },
  { methods: READ, path: '/v1/jobs/logos/:key' },
  { methods: READ, path: '/v1/benefits/pictures/:id' },
  { methods: READ, path: '/v1/benefits/partner/:key' },
  { methods: READ, path: '/v1/chat-theme-images/:tenant/:key' },
  { methods: READ, path: '/v1/learning/news/pictures/:id' },
  { methods: READ, path: '/v1/learning/universe/audio/:id' },
  { methods: READ, path: '/v1/learning/books/pictures/:id' },
  { methods: READ, path: '/v1/learning/earth/pictures/:layer' },
  { methods: READ, path: '/v1/system/status' },
  { methods: READ, path: '/health/**' },
];

/** MADP and the panels, each with its own key (checked in the controller). */
const SERVICES: PanelRoute[] = [
  { methods: 'POST', path: '/v1/panel-network/launch' },
  { methods: 'POST', path: '/v1/panel-network/news' },
  { methods: 'POST', path: '/v1/panel-network/push' },
  { methods: ANY, path: '/v1/panel-network/admin/**' },
];

/** Refused although a wider line above would let them through. */
const NEVER = [
  /^\/v1\/(calls|call-records|call-notes)(\/|$)/,
  /^\/v1\/games\/(admin|shares|teams)(\/|$)/,
  // These two answer without a session elsewhere, so they must not slip in under a wider line.
  /^\/v1\/safety\/(portal|appeals\/public)(\/|$)/,
  /^\/v1\/calendy\/world\/public(\/|$)/,
];

interface Compiled extends PanelRoute {
  re: RegExp;
  verbs: Set<string>;
}
const compile = (r: PanelRoute): Compiled => ({
  ...r,
  verbs: new Set(r.methods.split(' ')),
  re: new RegExp(
    `^${r.path
      .split('/')
      .map((s) => (s === '**' ? '.+' : s.startsWith(':') ? '[^/]+' : s.replace(/[.]/g, '\\.')))
      .join('/')}$`,
  ),
});
const MEMBER = ROUTES.map(compile);
const OPEN = PUBLIC.map(compile);
const SERVICE = SERVICES.map(compile);

/** The path as the lists write it: no /api, no question mark, no trailing or doubled slash. */
export function routePath(url: string): string {
  const p = url
    .split('?')[0]!
    .replace(/\/{2,}/g, '/')
    .replace(/^\/api(?=\/)/, '');
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
}

const find = (list: Compiled[], method: string, path: string) => {
  const m = method.toUpperCase() === 'HEAD' ? 'GET' : method.toUpperCase();
  return list.find((r) => r.verbs.has(m) && r.re.test(path)) ?? null;
};

export function memberRoute(method: string, path: string): PanelRoute | null {
  // An escaped slash or dot would be read differently here than by the router.
  if (/%2f|%5c|%2e/i.test(path) || path.includes('/..') || NEVER.some((r) => r.test(path)))
    return null;
  return find(MEMBER, method, path);
}

/** Whether this installation has the route at all, whoever asks. */
export function panelRouteExists(method: string, path: string): boolean {
  return !!(memberRoute(method, path) || find(OPEN, method, path) || find(SERVICE, method, path));
}
