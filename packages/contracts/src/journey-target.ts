import type { JourneySection } from './journey.js';

/** Where a My Journey notification leads; `messageId` is `journey:<what>:<id>`. */
export function journeyTarget(messageId: string | null | undefined): {
  section: JourneySection;
  id?: string;
} {
  const [, what, ...rest] = (messageId ?? '').split(':');
  const id = rest.join(':');
  const at = (section: JourneySection) => (id ? { section, id } : { section });
  switch (what) {
    case 'habit':
      return at('habits');
    case 'goal':
    case 'milestone':
      return at('goals');
    case 'streak':
      return { section: 'streaks' };
    case 'review':
      return { section: 'planner' };
    case 'challenge':
      return { section: 'challenges' };
    case 'circle':
      return { section: 'circle', id: 'groups' };
    case 'share':
    case 'cheer':
      return at('circle');
    case 'badge':
    case 'level':
    case 'perfect':
      return { section: 'achievements' };
    default:
      return { section: 'overview' };
  }
}
