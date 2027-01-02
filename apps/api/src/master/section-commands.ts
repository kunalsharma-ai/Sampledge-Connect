import {
  POST_CAPS,
  SECURITY_RULES,
  VOICE_STAGE_LABELS,
  isLinkRule,
  type SecurityRule,
} from '@sampledge/contracts';
import { WorldModerationService } from '../calendy/world-moderation.service.js';
import { SeasonsService } from '../calendy/seasons.service.js';
import { CalendarPolicyService } from '../calendy/calendar-policy.service.js';
import { AppError } from '../common/errors.js';
import { GameRewardsService } from '../games-hub/game-rewards.service.js';
import { HealthAlertsService } from '../health/health-alerts.service.js';
import { JourneyPolicyService } from '../journey/journey-policy.service.js';
import { LiveConsoleService } from '../live/live-console.service.js';
import { ModerationService } from '../network/moderation.service.js';
import { NetworkSettingsService } from '../network/network-settings.service.js';
import { SampAppsService } from '../partner/samp-apps.service.js';
import { ContentPolicyService } from '../posts/content-policy.service.js';
import { SafetyAdminService } from '../safety/safety-admin.service.js';
import { SecurityAdmin } from '../security/security-admin.service.js';
import { PlatformStorageController } from '../storage/storage.controller.js';
import { EngagementAdminService } from '../streaks/engagement-admin.service.js';
import { SystemConfigService } from '../system/system-config.service.js';
import { VoiceDeskService } from '../voice/voice-desk.service.js';
import { VoiceIdeasService } from '../voice/voice-ideas.service.js';
import type { Command, Run } from './commands.js';
import {
  NOTE,
  WHY,
  area,
  becomes,
  choice,
  is,
  number,
  raw,
  str,
  text,
  yesNo,
  type Field,
  type Params,
  type Scalar,
} from './fields.js';
import {
  ACCOUNT,
  APPEAL,
  CASE,
  CATEGORY,
  EVENT,
  FILE_ACTION,
  GB,
  LANGUAGE,
  LINK_ACTION,
  PUBLISH,
  QUALITY,
  REPORT,
  SEVERITY,
  SOUND,
} from './section-words.js';

const SAFETY = 'users.safety.write';
const SECURITY = 'settings.security.write';
const NETWORK = 'users.network.write';
const CONTENT = 'settings.content.write';
const APPS = 'integrations.write';

const lines = (v: Scalar | undefined) => [
  ...new Set(
    str(v)
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];
const int = (key: string, label: string, min: number, max: number, help?: string) =>
  number(key, label, { required: true, min, max, from: key, ...(help ? { help } : {}) });
const check = (key: string, label: string) => yesNo(key, label, { from: key });
/** What the form sent, over what is there: every input that is a number or a switch. */
const on = (p: Params, ...keys: string[]) =>
  Object.fromEntries(keys.map((k) => [k, p[k] ?? false])) as Record<string, boolean>;
const gone = (field: string, label: string) => (now: Params) =>
  [[field, label, now[field] ?? null, null]] as [string, string, Scalar, Scalar][];

// ─── safety ─────────────────────────────────────────────────────────────────

const UNTIL = {
  day: '1 day',
  two: '2 days',
  week: '7 days',
  month: '30 days',
  open: 'Until we decide',
};
const HOURS: Record<keyof typeof UNTIL, number | undefined> = {
  day: 24,
  two: 48,
  week: 168,
  month: 720,
  open: undefined,
};
const READ = area('reason', 'Reason', {
  required: true,
  help: 'At least 3 characters. Kept with the account.',
});
const person = (id: string) => id.split(':') as [string, string];
const act = (
  type: string,
  label: string,
  action: string,
  c: Partial<Command> & { body?: (p: Params) => object } = {},
): Command => {
  const { body, ...rest } = c;
  return {
    type: `safety.${type}`,
    label,
    scope: SAFETY,
    target: 'safety-accounts',
    fields: [READ],
    ...rest,
    run: ({ use, ctx, id, p }) =>
      use(SafetyAdminService).actOnAccount(ctx, ...person(id), {
        action,
        note: str(p.reason),
        ...body?.(p),
      }),
  };
};
const banned = (now: Params) => now.banned === true;
const openCase = is(CASE.open, CASE.in_review, CASE.escalated);
const caseAct = (
  type: string,
  label: string,
  action: string,
  c: Partial<Command> = {},
): Command => ({
  type: `case.${type}`,
  label,
  scope: SAFETY,
  target: 'safety-cases',
  when: openCase,
  fields: [NOTE],
  ...c,
  run: ({ use, ctx, id, p }) =>
    use(SafetyAdminService).actOnCase(ctx, id, { action, note: str(p.reason) }),
});
const ON_PERSON = {
  warn: 'Warn them',
  restrict_publishing: 'Stop them from publishing',
  restrict_messaging: 'Stop them from writing messages',
  suspend: 'Suspend them',
  ban: 'Block them for good',
};
const openAppeal = is(APPEAL.submitted, APPEAL.under_review, APPEAL.info_required);
const appeal = (
  type: string,
  label: string,
  decision: string,
  c: Partial<Command> = {},
): Command => ({
  type: `appeal.${type}`,
  label,
  scope: SAFETY,
  target: 'safety-appeals',
  when: openAppeal,
  fields: [area('note', 'What the person reads', { required: true })],
  ...c,
  run: ({ use, ctx, id, p }) =>
    use(SafetyAdminService).decideAppeal(ctx, id, {
      decision,
      note: str(p.note),
      clearRecord: p.clearRecord ?? false,
    }),
});
const wordFields = [
  text('term', 'Word', { required: true, from: 'term' }),
  choice('language', 'Language', LANGUAGE, { required: true, from: 'language' }),
  choice('category', 'About', CATEGORY, { required: true, from: 'category' }),
  choice('severity', 'Severity', SEVERITY, { required: true, from: 'severity' }),
  area('variants', 'Other spellings', { help: 'One on each line', from: 'variants' }),
  check('enabled', 'On'),
  check('exact', 'Only exactly like this'),
  check('targeted', 'Only when aimed at someone'),
  check('contextSensitive', 'Fine in some contexts, such as medical ones'),
  text('note', 'Note', { from: 'note' }),
];
const wordBody = (p: Params) => ({
  term: p.term,
  language: raw(LANGUAGE, p.language ?? null),
  category: raw(CATEGORY, p.category ?? null),
  severity: Number(raw(SEVERITY, p.severity ?? null)),
  variants: lines(p.variants),
  note: str(p.note),
  ...on(p, 'enabled', 'exact', 'targeted', 'contextSensitive'),
});

// ─── rules ──────────────────────────────────────────────────────────────────

const ruleOf =
  (list: string, scope: string) =>
  (key: string, fields: Field[], run: Command['run'], more: Partial<Command> = {}): Command => ({
    type: `${list.replace('-rules', '')}-rule.${key}`,
    label: 'Change',
    scope,
    target: list,
    when: (now) => now.key === key,
    fields,
    ...more,
    run,
  });
const safetyRule = ruleOf('safety-rules', SAFETY);
const networkRule = ruleOf('network-rules', NETWORK);
const contentRule = ruleOf('content-rules', CONTENT);
const securityRule = ruleOf('security-rules', SECURITY);

const saveSafety = async (
  { use, ctx }: Run,
  change: (
    s: Awaited<ReturnType<SafetyAdminService['getSettings']>>['settings'],
  ) => Record<string, unknown>,
) => {
  const service = use(SafetyAdminService);
  const { settings } = await service.getSettings(ctx);
  return service.setSettings(ctx, { ...settings, ...change(settings) });
};
type Policy = Awaited<ReturnType<SecurityAdmin['platformPolicy']>>['policy'];
const saveSecurity = async ({ use, ctx }: Run, change: (p: Policy) => Record<string, unknown>) => {
  const service = use(SecurityAdmin);
  const { policy } = await service.platformPolicy(ctx);
  return service.savePlatformPolicy(ctx, { ...policy, ...change(policy) });
};
type Network = Awaited<ReturnType<NetworkSettingsService['view']>>['settings'];
const saveNetwork = async ({ use, ctx }: Run, change: (s: Network) => Record<string, unknown>) => {
  const service = use(NetworkSettingsService);
  const { settings } = await service.view(ctx);
  return service.set(ctx, { ...settings, ...change(settings) }, null);
};
/** One website at a time, so that a list too long for a form is never cut short. */
const websites = (key: 'blocked' | 'trusted', add: boolean): Command => ({
  ...securityRule(
    key,
    [text('website', 'Website', { required: true, help: 'Such as example.com' })],
    (r) =>
      saveSecurity(r, (p) => {
        const name = key === 'blocked' ? 'blockedDomains' : 'trustedDomains';
        const site = str(r.p.website).trim().toLowerCase();
        const has = p[name].includes(site);
        if (has === add)
          throw new AppError(
            'VALIDATION_FAILED',
            add ? 'This website is already on the list' : 'This website is not on the list',
          );
        return { [name]: add ? [...p[name], site] : p[name].filter((d) => d !== site) };
      }),
  ),
  type: `security-rule.${key}-${add ? 'add' : 'remove'}`,
  label: add ? 'Add a website' : 'Remove a website',
});

const appFields = [
  text('name', 'Name', { required: true, from: 'name' }),
  text('color', 'Colour', { required: true, help: 'Such as #0ea5e9', from: 'color' }),
  choice('sound', 'Sound', SOUND, { required: true, from: 'sound' }),
];
const event = (
  type: string,
  label: string,
  action: string,
  when: NonNullable<Command['when']>,
  c: Partial<Command> = {},
): Command => ({
  type: `event.${type}`,
  label,
  scope: CONTENT,
  target: 'calendar-events',
  when,
  ...c,
  run: ({ use, ctx, id, p }) =>
    use(WorldModerationService).decide(ctx, id, { action, reason: str(p.reason) }, null),
});
const report = (
  type: string,
  label: string,
  action: string,
  c: Partial<Command> & { fits?: (now: Params) => boolean } = {},
): Command => {
  const { fits, ...rest } = c;
  return {
    type: `report.${type}`,
    label,
    scope: NETWORK,
    target: 'network-reports',
    fields: [NOTE],
    when: (now) => now.status === REPORT.open && (fits?.(now) ?? true),
    ...rest,
    run: ({ use, ctx, id, p, once }) =>
      use(ModerationService).platformAct(ctx, id, {
        clientActionId: once,
        action,
        note: str(p.reason),
      }),
  };
};
const incident = (
  type: 'release' | 'confirm' | 'rescan',
  label: string,
  can: string,
  c: Partial<Command> = {},
): Command => ({
  type: `incident.${type}`,
  label,
  scope: SECURITY,
  target: 'security-incidents',
  fields: [NOTE],
  when: (now) => now[can] === true,
  ...c,
  run: ({ use, ctx, id, p }) =>
    use(SecurityAdmin).decide(ctx, 'platform', id, { action: type, note: str(p.reason) }),
});
const idea = (
  type: string,
  label: string,
  states: string[],
  body: (p: Params) => object,
  c: Partial<Command> = {},
): Command => ({
  type: `idea.${type}`,
  label,
  scope: 'tickets.write',
  target: 'ideas',
  when: is(...states),
  ...c,
  run: async ({ use, ctx, id, p }) => {
    const desk = { scope: 'platform', ctx, manage: true } as const;
    const r = await use(VoiceIdeasService).moderate(desk, id, body(p), null);
    if (r.before.state !== r.after.state)
      await use(VoiceDeskService).noteIdea(desk, r.after.submissionId, r.after.state === 'live');
  },
});
const storageOf = { own: 'A limit of its own', none: 'No limit', default: 'The same as others' };
const bytes = (v: Scalar | undefined) => (typeof v === 'number' ? Math.round(v * GB) : null);

/** Changes in SampConnect's other Console sections; the lists are in section-lists.ts. */
export const sectionCommands: Command[] = [
  // ── Safety ────────────────────────────────────────────────────────────────
  act('warn', 'Warn', 'warn', {
    description: 'They see an official warning, and it counts.',
    when: (now) => !banned(now),
  }),
  act('restrict', 'Stop publishing or messages', '', {
    when: (now) => !banned(now),
    fields: [
      choice('what', 'What', { restrict_publishing: 'Publishing', restrict_messaging: 'Messages' }, { required: true }), // prettier-ignore
      number('hours', 'For how many hours', { required: true, min: 1, max: 8760 }),
      READ,
    ],
    body: (p) => ({
      action: p.what === 'Publishing' ? 'restrict_publishing' : 'restrict_messaging',
      hours: p.hours,
    }),
  }),
  act('suspend', 'Suspend', 'suspend', {
    description: 'They can’t use SampConnect for this time. They may appeal.',
    sensitive: true,
    when: (now) => !banned(now),
    fields: [
      choice('until', 'For', UNTIL, { required: true }),
      choice('category', 'What the person reads as the reason', CATEGORY, { required: true }),
      READ,
    ],
    effect: becomes(ACCOUNT.suspended),
    body: (p) => {
      const until = raw(UNTIL, p.until ?? null);
      return {
        hours: until && HOURS[until],
        noEnd: until === 'open',
        category: raw(CATEGORY, p.category ?? null),
      };
    },
  }),
  act('ban', 'Block for good', 'ban', {
    sensitive: true,
    when: (now) => !banned(now),
    effect: becomes(ACCOUNT.banned),
  }),
  act('lift', 'End the restriction', 'lift', {
    when: (now) => !banned(now) && now.limited === true,
    fields: [READ, yesNo('clearRecord', 'It was a mistake: the violations no longer count')],
    body: (p) => ({ clearRecord: p.clearRecord ?? false }),
  }),
  act('reactivate', 'Give the account back', 'reactivate', {
    when: banned,
    fields: [READ, yesNo('clearRecord', 'It was a mistake: the violations no longer count')],
    effect: becomes(ACCOUNT.reactivated),
    body: (p) => ({ clearRecord: p.clearRecord ?? false }),
  }),
  act('reset', 'Start warnings from zero', 'reset_strikes', {
    when: (now) => Number(now.warnings) > 0,
    effect: (now) => [['warnings', 'Warnings that count', now.warnings ?? null, 0]],
  }),
  act('note', 'Add a note', 'note', { description: 'Only the SampConnect team sees it.' }),

  caseAct('dismiss', 'Nothing wrong', 'dismiss', { effect: becomes(CASE.dismissed) }),
  caseAct('allow', 'Allow it', 'approve_content', {
    description: 'What waited may be sent or opened now.',
    when: (now) => openCase(now) && now.source === 'Waits to be allowed',
    effect: becomes(CASE.dismissed),
  }),
  caseAct('escalate', 'Mark as urgent', 'escalate', {
    when: is(CASE.open, CASE.in_review),
    effect: becomes(CASE.escalated),
  }),
  {
    ...caseAct('person', 'Act on the person', ''),
    sensitive: true,
    when: (now) => openCase(now) && !!now.person && now.source !== 'Asked for help',
    fields: [
      choice('action', 'What', ON_PERSON, { required: true }),
      number('hours', 'For how many hours', { help: 'Not for a warning or a block for good. Empty: the usual time.', min: 1, max: 8760 }), // prettier-ignore
      READ,
    ],
    effect: becomes(CASE.actioned),
    run: ({ use, ctx, id, p }) =>
      use(SafetyAdminService).actOnCase(ctx, id, {
        action: raw(ON_PERSON, p.action ?? null),
        note: str(p.reason),
        ...(p.hours ? { hours: p.hours } : {}),
      }),
  },

  appeal('review', 'Start looking at it', 'review', {
    when: is(APPEAL.submitted),
    fields: [],
    effect: becomes(APPEAL.under_review),
  }),
  appeal('ask', 'Ask for more information', 'ask', { effect: becomes(APPEAL.info_required) }),
  appeal('accept', 'Accept and give access back', 'accept', {
    sensitive: true,
    fields: [
      area('note', 'What the person reads', { required: true }),
      yesNo('clearRecord', 'It was a mistake: the violations no longer count'),
    ],
    effect: becomes(APPEAL.approved),
  }),
  appeal('reject', 'Reject', 'reject', { sensitive: true, effect: becomes(APPEAL.rejected) }),

  {
    type: 'word.create',
    label: 'Add a word',
    scope: SAFETY,
    target: null,
    list: 'safety-words',
    fields: wordFields.map(({ from: _, ...f }) => f),
    run: ({ use, ctx, p }) => use(SafetyAdminService).addTerm(ctx, wordBody(p)),
  },
  {
    type: 'word.update',
    label: 'Edit',
    scope: SAFETY,
    target: 'safety-words',
    fields: wordFields,
    run: ({ use, ctx, id, p }) => use(SafetyAdminService).editTerm(ctx, id, wordBody(p)),
  },
  {
    type: 'word.delete',
    label: 'Delete',
    scope: SAFETY,
    target: 'safety-words',
    sensitive: true,
    effect: gone('term', 'Word'),
    run: ({ use, ctx, id }) => use(SafetyAdminService).deleteTerm(ctx, id),
  },
  {
    type: 'exception.create',
    label: 'Always allow a phrase',
    scope: SAFETY,
    target: null,
    list: 'safety-exceptions',
    fields: [
      text('phrase', 'Phrase', { required: true }),
      choice('language', 'Language', LANGUAGE, { required: true }),
      text('note', 'Note'),
    ],
    run: ({ use, ctx, p }) =>
      use(SafetyAdminService).addAllow(ctx, { ...p, language: raw(LANGUAGE, p.language ?? null) }),
  },
  {
    type: 'exception.delete',
    label: 'Remove',
    scope: SAFETY,
    target: 'safety-exceptions',
    effect: gone('phrase', 'Phrase'),
    run: ({ use, ctx, id }) => use(SafetyAdminService).deleteAllow(ctx, id),
  },
  safetyRule(
    'checks',
    [check('enabled', 'Check what people write and send')],
    (r) => saveSafety(r, () => on(r.p, 'enabled')),
    {
      sensitive: true,
      warn: (_, p) => (p.enabled ? [] : ['Nothing is checked or held back while this is off.']),
    },
  ),
  safetyRule(
    'enforcement',
    [
      check('automatic', 'Suspend automatically'),
      int('warnings', 'Warnings before the first suspension', 0, 10),
      int('suspendHours', 'First suspension, hours', 1, 8760),
      int('repeatSuspendHours', 'Later suspensions, hours', 1, 8760),
      int('reviewAfterSuspensions', 'Suspensions after which a person decides', 2, 20),
      int('windowDays', 'Violations count for, days', 1, 730),
      check('approve', 'A Console Admin has to end every suspension'),
      check('criticalLock', 'Lock at once for the worst violations'),
      check('appeals', 'People may appeal'),
    ],
    (r) =>
      saveSafety(r, (s) => ({
        enforcement: {
          ...s.enforcement,
          warnings: r.p.warnings,
          suspendHours: r.p.suspendHours,
          repeatSuspendHours: r.p.repeatSuspendHours,
          reviewAfterSuspensions: r.p.reviewAfterSuspensions,
          windowDays: r.p.windowDays,
          restore: r.p.approve ? 'console' : 'auto',
          ...on(r.p, 'automatic', 'criticalLock', 'appeals'),
        },
      })),
  ),
  safetyRule(
    'retention',
    [
      int('evidenceDays', 'Texts of closed cases, days', 7, 3650),
      int('recordsDays', 'Violations and history, days', 30, 3650),
    ],
    (r) =>
      saveSafety(r, () => ({
        retention: { evidenceDays: r.p.evidenceDays, recordsDays: r.p.recordsDays },
      })),
    { sensitive: true, description: 'What is older is deleted.' },
  ),

  // ── Dangerous files and links ─────────────────────────────────────────────
  incident('release', 'It is safe', 'canRelease', {
    description: 'It can be opened again.',
    sensitive: true,
    effect: becomes('Released'),
  }),
  incident('confirm', 'It is dangerous', 'canConfirm', {
    description: 'It is blocked for everyone and taken back where it was sent.',
    sensitive: true,
    effect: becomes('Confirmed threat'),
  }),
  incident('rescan', 'Scan again', 'canRescan'),
  securityRule(
    'links',
    [
      check('scan', 'Check links before they are delivered'),
      check('warn', 'Ask before an unknown website opens'),
      check('reports', 'People can report links'),
      int('keepDays', 'Keep records, days', 30, 1095),
    ],
    (r) =>
      saveSecurity(r, () => ({
        links: { keepDays: r.p.keepDays, ...on(r.p, 'scan', 'warn', 'reports') },
      })),
  ),
  ...(['file', 'link'] as const).map((kind): Command => {
    const actions = kind === 'file' ? FILE_ACTION : LINK_ACTION;
    return {
      type: `security-rule.${kind}`,
      label: 'Change',
      scope: SECURITY,
      target: 'security-rules',
      when: (now) => now.kind === kind,
      fields: [choice('value', 'What happens', actions, { required: true, from: 'value' })],
      run: (r) => {
        const key = r.id.replace(/^rule\./, '') as SecurityRule;
        if (!(key in SECURITY_RULES) || isLinkRule(key) !== (kind === 'link'))
          throw new AppError('VALIDATION_FAILED', 'Unknown rule');
        return saveSecurity(r, (p) => ({
          rules: { ...p.rules, [key]: raw(actions, r.p.value ?? null) },
        }));
      },
    };
  }),
  websites('blocked', true),
  websites('blocked', false),
  websites('trusted', true),
  websites('trusted', false),

  // ── Network ───────────────────────────────────────────────────────────────
  report('dismiss', 'Nothing wrong', 'dismiss', { effect: becomes(REPORT.dismissed) }),
  report('remove', 'Remove it', 'remove_content', {
    sensitive: true,
    fits: (now) => now.removable === true,
    effect: becomes(REPORT.actioned),
  }),
  report('suspend-person', 'Suspend the person', 'suspend_user', {
    description: 'They lose SampConnect Network until you restore them.',
    sensitive: true,
    fits: (now) => now.hasPerson === true,
    effect: becomes(REPORT.actioned),
  }),
  report('suspend-community', 'Suspend the community', 'suspend_community', {
    sensitive: true,
    fits: (now) => now.hasCommunity === true,
    effect: becomes(REPORT.actioned),
  }),
  {
    type: 'network.restore',
    label: 'Restore',
    scope: NETWORK,
    target: 'network-suspensions',
    effect: gone('suspendedAt', 'Suspended since'),
    run: ({ use, ctx, id }) => {
      const [kind, who] = person(id);
      const service = use(ModerationService);
      return kind === 'user' ? service.restoreUser(ctx, who) : service.restoreCommunity(ctx, who);
    },
  },
  {
    type: 'network.pause',
    label: 'Pause connection requests',
    scope: NETWORK,
    target: 'network-alerts',
    fields: [number('days', 'For how many days', { required: true, min: 1, max: 365 })],
    run: ({ use, ctx, p, now }) =>
      use(NetworkSettingsService).pause(ctx, str(now.userId), { days: p.days }, null),
  },
  {
    type: 'network.unpause',
    label: 'Allow requests again',
    scope: NETWORK,
    target: 'network-alerts',
    when: (now) => !!now.pausedUntil,
    effect: gone('pausedUntil', 'Requests paused until'),
    run: ({ use, ctx, now }) =>
      use(NetworkSettingsService).pause(ctx, str(now.userId), { days: 0 }, null),
  },
  networkRule(
    'section',
    [check('enabled', 'On for everyone'), text('title', 'Name in the menu', { required: true, from: 'title' })], // prettier-ignore
    (r) => saveNetwork(r, () => ({ name: r.p.title, ...on(r.p, 'enabled') })),
    { sensitive: true },
  ),
  networkRule(
    'weekly',
    [check('on', 'Limit connection requests'), int('limit', 'Requests a week', 0, 1000)],
    (r) => saveNetwork(r, (s) => ({ weekly: { ...s.weekly, limit: r.p.limit, ...on(r.p, 'on') } })),
  ),
  networkRule(
    'spam',
    [
      check('on', 'On'),
      int('askAgainDays', 'Days before asking the same person again', 0, 365),
      int('perHour', 'Requests in one hour', 1, 200),
      int('sameMessage', 'The same message to so many people a day', 0, 100, '0: not checked'),
      int('declines', 'Shown as unusual after so many refusals in 30 days', 1, 500),
    ],
    (r) =>
      saveNetwork(r, () => ({
        antiSpam: {
          askAgainDays: r.p.askAgainDays,
          perHour: r.p.perHour,
          sameMessage: r.p.sameMessage,
          declines: r.p.declines,
          ...on(r.p, 'on'),
        },
      })),
  ),

  // ── Content and rewards ───────────────────────────────────────────────────
  {
    type: 'live.stop',
    label: 'Stop the broadcast',
    scope: CONTENT,
    target: 'live-broadcasts',
    sensitive: true,
    fields: [WHY],
    effect: gone('title', 'Live now'),
    run: ({ use, ctx, id, p }) =>
      use(LiveConsoleService).stop(ctx, id, { reason: str(p.reason) }, null),
  },
  {
    type: 'live.suspend',
    label: 'Stop, and don’t allow this person to go live',
    scope: CONTENT,
    target: 'live-broadcasts',
    sensitive: true,
    fields: [WHY],
    effect: gone('host', 'May go live'),
    run: ({ use, ctx, p, now }) =>
      use(LiveConsoleService).suspend(ctx, str(now.hostId), { suspended: true, reason: str(p.reason) }, null), // prettier-ignore
  },
  {
    type: 'live.allow',
    label: 'Allow again',
    scope: CONTENT,
    target: 'live-suspensions',
    effect: gone('at', 'Not allowed since'),
    run: ({ use, ctx, id }) => use(LiveConsoleService).suspend(ctx, id, { suspended: false }, null),
  },
  event('approve', 'Approve', 'approve', is(EVENT.review, EVENT.refused, EVENT.removed), {
    description: 'Everyone can see it.',
    effect: becomes(EVENT.live),
  }),
  event('refuse', 'Refuse', 'refuse', is(EVENT.review), {
    fields: [area('reason', 'Reason', { help: 'The organizer reads it.' })],
    effect: becomes(EVENT.refused),
  }),
  event('remove', 'Take down', 'remove', is(EVENT.live), {
    sensitive: true,
    fields: [area('reason', 'Reason', { help: 'The organizer reads it.' })],
    effect: becomes(EVENT.removed),
  }),
  event(
    'keep',
    'Reports are unfounded',
    'dismiss_reports',
    (now) => now.status === EVENT.live && Number(now.reports) > 0,
    {
      // prettier-ignore
      effect: (now) => [['reports', 'Reports', now.reports ?? null, 0]],
    },
  ),
  event(
    'feature',
    'Put on the front page',
    'feature',
    (now) => now.status === EVENT.live && !now.featured,
    {
      // prettier-ignore
      effect: () => [['featured', 'On the front page', false, true]],
    },
  ),
  event('unfeature', 'Take off the front page', 'unfeature', (now) => now.featured === true, {
    effect: () => [['featured', 'On the front page', true, false]],
  }),
  ...[true, false].map((approve): Command => ({
    type: approve ? 'streak.give-back' : 'streak.refuse',
    label: approve ? 'Give the streak back' : 'Refuse',
    scope: CONTENT,
    target: 'streak-requests',
    fields: [text('note', 'Note')],
    effect: () => [['status', 'Request', 'Waiting', approve ? 'Given back' : 'Refused']],
    run: ({ use, ctx, id, p }) =>
      use(EngagementAdminService).decide(ctx, id, { approve, ...p }, null),
  })),
  {
    type: 'rewards.pause',
    label: 'Pause rewards',
    description: 'Streaks go on, points stop.',
    scope: CONTENT,
    target: 'reward-accounts',
    when: is('Active'),
    fields: [area('reason', 'Reason', { required: true, help: 'At least 5 characters.' })],
    effect: becomes('Paused'),
    run: ({ use, ctx, id, p }) =>
      use(EngagementAdminService).suspend(ctx, ...person(id), { suspended: true, reason: str(p.reason) }, null), // prettier-ignore
  },
  {
    type: 'rewards.allow',
    label: 'Allow rewards again',
    scope: CONTENT,
    target: 'reward-accounts',
    when: is('Paused'),
    fields: [area('reason', 'Reason', { required: true, help: 'At least 5 characters.' })],
    effect: becomes('Active'),
    run: ({ use, ctx, id, p }) =>
      use(EngagementAdminService).suspend(ctx, ...person(id), { suspended: false, reason: str(p.reason) }, null), // prettier-ignore
  },
  {
    type: 'rewards.points',
    label: 'Correct points',
    scope: CONTENT,
    target: 'reward-accounts',
    fields: [
      number('points', 'Points', { required: true, help: 'A minus takes them away' }),
      area('reason', 'Reason', { required: true, help: 'The person sees it in their history.' }),
    ],
    run: ({ use, ctx, id, p }) => use(EngagementAdminService).correct(ctx, ...person(id), p, null),
  },
  ...(['hide', 'keep', 'restore'] as const).map((action): Command => ({
    type: `achievement.${action}`,
    label: { hide: 'Hide it', keep: 'Nothing wrong', restore: 'Show it again' }[action],
    scope: CONTENT,
    target: 'achievement-reports',
    when: is(action === 'restore' ? 'Hidden' : 'Open'),
    fields: [text('note', 'Note')],
    effect: becomes({ hide: 'Hidden', keep: 'Closed', restore: 'Shown' }[action]),
    run: ({ use, ctx, id, p, now }) =>
      use(EngagementAdminService).decideReport(
        ctx,
        id,
        { target: now.what === 'Comment' ? 'comment' : 'post', action, ...p },
        null,
      ),
  })),
  contentRule(
    'storage',
    [
      number('workspaceGb', 'For an organization (GB)', { min: 0, help: 'Leave empty for no limit', from: 'workspaceGb' }), // prettier-ignore
      number('personalGb', 'For a personal account (GB)', { min: 0, help: 'Leave empty for no limit', from: 'personalGb' }), // prettier-ignore
    ],
    ({ use, ctx, p }) =>
      use(PlatformStorageController).setDefaults(ctx, {
        workspaceBytes: bytes(p.workspaceGb),
        personalBytes: bytes(p.personalGb),
      }),
    { description: 'Organizations with a limit of their own keep it.' },
  ),
  {
    type: 'organisation.storage',
    label: 'Change storage',
    scope: 'clients.write',
    target: 'organisations',
    fields: [
      choice('kind', 'Storage', storageOf, { required: true }),
      number('gb', 'Limit (GB)', { min: 1, help: 'Only for a limit of its own' }),
    ],
    run: ({ use, ctx, id, p }) => {
      const kind = raw(storageOf, p.kind ?? null);
      if (kind === 'own' && !p.gb) throw new AppError('VALIDATION_FAILED', 'Enter the limit in GB');
      return use(PlatformStorageController).set(ctx, id, {
        capacityBytes: kind === 'own' ? bytes(p.gb) : null,
        useDefault: kind === 'default',
      });
    },
  },
  contentRule(
    'posts',
    [
      int('text', 'Characters in a post', 100, POST_CAPS.text),
      int('articleText', 'Characters in an article', 1000, POST_CAPS.articleText),
      int('media', 'Pictures in a post', 2, POST_CAPS.media),
      int('hashtags', 'Hashtags', 0, POST_CAPS.hashtags),
      int('imageMb', 'Largest picture (MB)', 1, POST_CAPS.fileMb.image),
      int('videoMb', 'Largest video (MB)', 1, POST_CAPS.fileMb.video),
      int('audioMb', 'Largest sound (MB)', 1, POST_CAPS.fileMb.audio),
      int('documentMb', 'Largest document (MB)', 1, POST_CAPS.fileMb.document),
      check('scheduling', 'Posts can be planned'),
      check('stories', 'Posts can be shared as a story'),
    ],
    async ({ use, ctx, p }) => {
      const service = use(ContentPolicyService);
      const { policy } = await service.view(ctx);
      return service.set(
        ctx,
        {
          ...policy,
          limits: { text: p.text, articleText: p.articleText, media: p.media, hashtags: p.hashtags }, // prettier-ignore
          fileMb: { image: p.imageMb, video: p.videoMb, audio: p.audioMb, document: p.documentMb },
          scheduling: { ...policy.scheduling, enabled: p.scheduling ?? false },
          storiesFromPosts: p.stories ?? false,
        },
        null,
      );
    },
  ),
  contentRule(
    'live',
    [
      check('enabled', 'People can go live'),
      int('maxConcurrent', 'Broadcasts at the same time', 1, 100),
      int('maxViewers', 'Viewers of one broadcast', 2, 3000),
      int('maxMinutes', 'Longest broadcast, minutes', 5, 720),
      choice('maxQuality', 'Best quality', QUALITY, { required: true, from: 'maxQuality' }),
      int('maxGuests', 'Guests on screen', 0, 8),
      check('publicAllowed', 'For everyone, not only for a group'),
      check('recording', 'Broadcasts can be recorded'),
      int('keepRecordingDays', 'Keep recordings, days', 1, 3650),
      int('keepCommentsDays', 'Keep comments, days', 1, 365),
    ],
    async ({ use, ctx, p }) => {
      const service = use(LiveConsoleService);
      const { settings } = await service.view(ctx);
      return service.setSettings(
        ctx,
        { ...settings, ...p, ...on(p, 'enabled', 'publicAllowed', 'recording') },
        null,
      );
    },
    {
      warn: (now, p) =>
        Number(p.maxConcurrent) * Number(p.maxViewers) >
        Number(now.maxConcurrent) * Number(now.maxViewers)
          ? ['More viewers need more of your server’s internet connection.']
          : [],
    },
  ),
  contentRule(
    'calendar',
    [
      choice('admins', 'Events of admins are public', PUBLISH, { required: true, from: 'admins' }),
      choice('members', 'Events of members are public', PUBLISH, { required: true, from: 'members' }), // prettier-ignore
      choice('personal', 'Events of personal accounts are public', PUBLISH, { required: true, from: 'personal' }), // prettier-ignore
      int('perDay', 'Public events of one person a day', 1, 100),
      check('publicComments', 'Comments on public events'),
      check('holidays', 'Show public holidays'),
    ],
    ({ use, ctx, p }) =>
      use(CalendarPolicyService).setPlatform(
        ctx,
        {
          admins: raw(PUBLISH, p.admins ?? null),
          members: raw(PUBLISH, p.members ?? null),
          personal: raw(PUBLISH, p.personal ?? null),
          perDay: p.perDay,
          ...on(p, 'publicComments', 'holidays'),
        },
        null,
      ),
  ),
  contentRule(
    'seasons',
    [
      check('enabled', 'On'),
      int('daysBefore', 'Days before', 0, 30),
      int('daysAfter', 'Days after', 0, 30),
    ],
    async ({ use, ctx, p }) => {
      const service = use(SeasonsService);
      const { policy } = await service.view(ctx);
      return service.set(ctx, { ...policy, ...p, ...on(p, 'enabled') }, null);
    },
  ),
  contentRule(
    'games',
    [
      check('enabled', 'Games give rewards'),
      int('dailyCap', 'Most in a day', 10, 100_000),
      int('weeklyCap', 'Most in a week', 10, 500_000),
      text('note', 'Note', { help: 'Kept in the history.' }),
    ],
    async ({ use, ctx, p }) => {
      const service = use(GameRewardsService);
      const { config } = (await service.view(ctx)).current;
      return service.set(
        ctx,
        {
          config: {
            ...config,
            defaults: { ...config.defaults, ...on(p, 'enabled') },
            dailyCap: p.dailyCap,
            weeklyCap: p.weeklyCap,
          },
          ...(p.note ? { note: p.note } : {}),
        },
        null,
      );
    },
    { description: 'From now on. What people have earned stays theirs.' },
  ),
  contentRule(
    'streaks',
    [
      check('enabled', 'On'),
      int('overallNeeds', 'Different activities a day for the main streak', 1, 5),
      int('dailyCap', 'Most points in a day', 10, 10_000),
      int('weekCap', 'Most points in a week', 10, 500_000),
      int('monthCap', 'Most points in a month', 10, 2_000_000),
      check('freeze', 'A streak can be frozen'),
      check('recovery', 'A lost streak can come back'),
      check('redeem', 'Points can be spent'),
      text('note', 'Note', { help: 'Kept in the history.' }),
    ],
    async ({ use, ctx, p }) => {
      const service = use(EngagementAdminService);
      const { config: c } = await service.view(ctx);
      return service.setConfig(
        ctx,
        {
          config: {
            ...c,
            enabled: p.enabled ?? false,
            overallNeeds: p.overallNeeds,
            freeze: { ...c.freeze, enabled: p.freeze ?? false },
            recovery: { ...c.recovery, enabled: p.recovery ?? false },
            points: {
              ...c.points,
              dailyCap: p.dailyCap,
              weekCap: p.weekCap,
              monthCap: p.monthCap,
              redeem: p.redeem ?? false,
            },
          },
          ...(p.note ? { note: p.note } : {}),
        },
        null,
      );
    },
  ),
  contentRule(
    'journey',
    [
      int('habits', 'Habits', 1, 10_000),
      int('goals', 'Goals', 1, 10_000),
      int('plusHabits', 'Habits with Plus', 1, 10_000),
      int('plusGoals', 'Goals with Plus', 1, 10_000),
      int('protection', 'Protected days a month', 0, 31),
      int('dayPoints', 'Points for a day with everything done', 0, 50),
    ],
    async ({ use, ctx, p }) => {
      const service = use(JourneyPolicyService);
      const { policy } = await service.view(ctx);
      return service.set(
        ctx,
        {
          ...policy,
          standard: { ...policy.standard, habits: p.habits, goals: p.goals },
          plus: { ...policy.plus, habits: p.plusHabits, goals: p.plusGoals },
          protection: p.protection,
          dayPoints: p.dayPoints,
        },
        null,
      );
    },
  ),

  // ── Ideas ─────────────────────────────────────────────────────────────────
  idea('publish', 'Make it public', ['Waits for approval', 'Hidden'], () => ({ state: 'live' }), {
    description: 'Everyone can vote on it.',
    effect: becomes('Public'),
  }),
  idea('hide', 'Hide', ['Waits for approval', 'Public'], () => ({ state: 'hidden' }), {
    effect: becomes('Hidden'),
  }),
  idea(
    'stage',
    'Change stage',
    ['Public'],
    (p) => ({ stage: raw(VOICE_STAGE_LABELS, p.stage ?? null), teamNote: str(p.teamNote) }),
    {
      fields: [
        choice('stage', 'Stage', VOICE_STAGE_LABELS, { required: true, from: 'stage' }),
        area('teamNote', 'What the team says', { help: 'Everyone reads it.', from: 'teamNote' }),
      ],
    },
  ),

  // ── Connected apps ────────────────────────────────────────────────────────
  {
    type: 'app.create',
    label: 'Add an app',
    description: 'Its key is made in SampConnect’s own Console.',
    scope: APPS,
    target: null,
    list: 'connected-apps',
    fields: [
      ...appFields.map(({ from: _, ...f }) => f),
      text('key', 'Short id', { required: true, help: 'Small letters and digits. It never changes.' }), // prettier-ignore
    ],
    run: ({ use, ctx, p }) =>
      use(SampAppsService).create(ctx, { ...p, sound: raw(SOUND, p.sound ?? null) }, null),
  },
  {
    type: 'app.update',
    label: 'Edit',
    scope: APPS,
    target: 'connected-apps',
    fields: appFields,
    run: ({ use, ctx, id, p }) =>
      use(SampAppsService).update(ctx, id, { ...p, sound: raw(SOUND, p.sound ?? null) }, null),
  },
  {
    type: 'app.delete',
    label: 'Delete',
    scope: APPS,
    target: 'connected-apps',
    sensitive: true,
    when: (now) => now.removable === true,
    effect: gone('name', 'App'),
    run: ({ use, ctx, id }) => use(SampAppsService).remove(ctx, id, null),
  },

  // ── System ────────────────────────────────────────────────────────────────
  {
    type: 'health.take',
    label: 'I’m looking at it',
    scope: 'settings.write',
    target: 'health-alerts',
    when: (now) => now.status === 'Open' && !now.takenBy,
    effect: () => [['takenBy', 'Looked at by', null, 'You']],
    run: ({ use, ctx, id }) => use(HealthAlertsService).take(ctx, id, null),
  },
  {
    type: 'version.save',
    label: 'Save the settings as they are now',
    scope: 'settings.write',
    target: null,
    list: 'setting-versions',
    fields: [text('name', 'Name', { required: true })],
    run: ({ use, ctx, p }) => use(SystemConfigService).saveVersion(ctx, { name: p.name }, null),
  },
  {
    type: 'version.delete',
    label: 'Delete',
    scope: 'settings.write',
    target: 'setting-versions',
    sensitive: true,
    effect: gone('name', 'Version'),
    run: ({ use, ctx, id }) => use(SystemConfigService).deleteVersion(ctx, id, null),
  },
];
