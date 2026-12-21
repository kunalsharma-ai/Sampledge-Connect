import type { NotificationCategory } from '@sampledge/contracts';
import { Emitter } from './emitter';

/** "Show a test pop-up" from the Notification studio to the in-app banner. */
export const studioEvents = new Emitter<{
  test: { category: NotificationCategory; title: string; body: string };
}>();

/** Sample text for each kind in previews and tests. */
export function sampleFor(category: NotificationCategory): { title: string; body: string } {
  const s: Partial<Record<NotificationCategory, { title: string; body: string }>> = {
    messages: {
      title: 'Priya Sharma',
      body: 'Can you send me the slides before 4? I want to go through them once more.',
    },
    groups: { title: 'Arjun in Design team', body: 'New mockups are up, have a look 🎨' },
    mentions: { title: 'Lena Fischer', body: 'Mentioned you: can you approve the budget?' },
    reactions: { title: 'Marco Rossi', body: 'liked your post “Launch day!”' },
    followers: { title: 'Sara Khan', body: 'started following you' },
    streaks: { title: 'Your streak', body: '🔥 7 days! One status today keeps it going.' },
    achievements: { title: 'Achievement unlocked', body: '🏆 Storyteller: 30 stories shared' },
    games: { title: 'Word duel', body: 'Ravi played. It’s your move!' },
    loop: { title: 'Launch tasks', body: 'Ravi assigned you “Final QA on phone and web”' },
  };
  return s[category] ?? { title: 'SampConnect', body: 'Something new for you' };
}
