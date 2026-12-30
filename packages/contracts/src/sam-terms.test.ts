import { describe, expect, it } from 'vitest';
import { BASIC_FIELDS } from './profile-basics.js';
import { JOB_FILE_MAX_BYTES } from './jobs.js';
import { LIVE_RECENT_MINUTES } from './live-now.js';
import { GRIEVANCE_OFFICER, SAM_FAQ, SAM_TERMS } from './sam-terms.js';

const part = (id: string) => SAM_TERMS.find((s) => s.id === id)!.points.join(' ');

describe('the SAM Network Terms say what the app does', () => {
  it('every part and every question stands there once', () => {
    for (const list of [SAM_TERMS, SAM_FAQ]) {
      const ids = list.map((x) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it('jobs: who sees an application, the size of a CV, comments', () => {
    expect(part('jobs')).toContain('seen only by the person who posted that job');
    expect(part('jobs')).toContain(`up to ${JOB_FILE_MAX_BYTES / 1024 / 1024} MB`);
    expect(part('jobs')).toContain('Comments under a job are text only');
  });
  it('community posts: who writes, who reads, what stays private', () => {
    for (const said of [
      'Members cannot post there or add files',
      'Every adult member can read the posts of every community',
      'We never show other members which ones you follow',
      'Comments are text only, show your name and photo',
    ])
      expect(part('community-posts')).toContain(said);
  });
  it('profile: contact details go to connections at most, as the fields allow', () => {
    expect(part('profile')).toContain('accepted connections at most');
    for (const id of ['email', 'mobile', 'dateOfBirth', 'address'] as const)
      expect(BASIC_FIELDS[id].widest).toBe('connections');
  });
  it('LIVE NOW: who sees it, for how long, how to leave it, and that it opens no chat', () => {
    for (const said of [
      `up to ${LIVE_RECENT_MINUTES} minutes after you leave`,
      'every adult member can see your name, photo',
      'you can hide yourself',
      'can only send you a connection request',
    ])
      expect(part('messages')).toContain(said);
    expect(SAM_FAQ.find((f) => f.id === 'live-now')!.answer).toContain(
      'Nobody gets a notification',
    );
  });
  it('names the Grievance Officer', () => {
    expect(part('complaints')).toContain(GRIEVANCE_OFFICER.email);
  });
});
