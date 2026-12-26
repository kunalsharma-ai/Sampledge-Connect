import { describe, expect, it } from 'vitest';
import { voiceSectionOfPath } from './voiceSection';

describe('the part of the app the feedback shortcut chooses', () => {
  it.each([
    ['/', 'home'],
    ['/messages', 'messages'],
    ['/conversation/c1', 'messages'],
    ['/activity', 'notifications'],
    ['/calendar', 'meetings'],
    ['/task/t1', 'tasks'],
    ['/network/communities/x', 'communities'],
    ['/network/invite', 'people'],
    ['/settings/two-step', 'sign-in'],
    ['/settings/appearance', 'appearance'],
    ['/settings', 'settings'],
    ['/business/campaigns', 'campaigns'],
    ['/admin/members', 'workspace'],
  ])('%s is %s', (path, section) => expect(voiceSectionOfPath(path)).toBe(section));

  it('leaves it open where no section fits', () => {
    expect(voiceSectionOfPath('/more')).toBeNull();
  });
});
