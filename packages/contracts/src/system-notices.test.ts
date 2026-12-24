import { describe, expect, it } from 'vitest';
import {
  AnnouncementInputSchema,
  announcementPhase,
  isMaintenanceError,
  maintenancePhase,
} from './index.js';

const now = Date.parse('2026-12-24T10:00:00Z');
const at = (h: number) => new Date(now + h * 3600_000).toISOString();

describe('system notices', () => {
  it('knows when maintenance is planned, on and over', () => {
    const m = { startsAt: null, endsAt: null, autoEnd: false };
    expect(maintenancePhase(null, now)).toBe('off');
    expect(maintenancePhase(m, now)).toBe('on');
    expect(maintenancePhase({ ...m, startsAt: at(1) }, now)).toBe('planned');
    expect(maintenancePhase({ ...m, startsAt: at(-1), endsAt: at(0) }, now)).toBe('on');
    expect(maintenancePhase({ startsAt: at(-1), endsAt: at(0), autoEnd: true }, now)).toBe('off');
  });

  it('knows when an announcement shows', () => {
    expect(announcementPhase({ startsAt: null, endsAt: null }, now)).toBe('showing');
    expect(announcementPhase({ startsAt: at(1), endsAt: null }, now)).toBe('planned');
    expect(announcementPhase({ startsAt: null, endsAt: at(0) }, now)).toBe('over');
  });

  it('takes only https links', () => {
    const a = {
      title: 'News',
      text: '',
      tone: 'info',
      audience: 'everyone',
      tenantIds: [],
      planIds: [],
      startsAt: null,
      endsAt: null,
      dismissible: true,
    };
    const ok = (link: string | null) => AnnouncementInputSchema.safeParse({ ...a, link }).success;
    expect([null, 'https://sampconnect.test/x'].map(ok)).toEqual([true, true]);
    expect(['http://a.test', 'javascript:alert(1)', 'data:text/html,x'].map(ok)).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('recognizes the maintenance answer', () => {
    expect(isMaintenanceError({ details: { reason: 'maintenance' } })).toBe(true);
    for (const e of [null, undefined, {}, { details: 'x' }, { details: { reason: 'storage' } }])
      expect(isMaintenanceError(e)).toBe(false);
  });
});
