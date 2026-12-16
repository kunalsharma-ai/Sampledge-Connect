import { describe, expect, it } from 'vitest';
import {
  EMPTY_PROFILE_SECTIONS,
  careerTimeline,
  composeCareerAbout,
  groupSkills,
  landingMode,
  type ProfileSections,
} from './index.js';

const exp = (id: string, company: string, title: string, y: number, end: number | null) => ({
  id,
  title,
  company,
  employmentType: null,
  location: null,
  workplace: null,
  start: { year: y, month: 1 },
  end: end ? { year: end, month: 12 } : null,
  description: null,
});

describe('profile modes', () => {
  it('auto lands colleagues and connections on CareerSpace, others on SocialSphere', () => {
    expect(landingMode('auto', { self: false, connection: true, workspace: false })).toBe('career');
    expect(landingMode('auto', { self: false, connection: false, workspace: true })).toBe('career');
    expect(landingMode('auto', { self: false, connection: false, workspace: false })).toBe(
      'social',
    );
    expect(landingMode('social', { self: false, connection: true, workspace: true })).toBe(
      'social',
    );
  });
});

describe('career timeline', () => {
  it('marks the first job, a move and a promotion, newest first', () => {
    const s: ProfileSections = {
      ...EMPTY_PROFILE_SECTIONS,
      experience: [
        exp('a', 'Acme', 'Analyst', 2015, 2017),
        exp('b', 'Globex', 'Manager', 2018, 2020),
        exp('c', 'globex ', 'Director', 2021, null),
      ],
      education: [
        {
          id: 'e',
          school: 'IIT Delhi',
          degree: 'B.Tech',
          field: 'CS',
          startYear: 2010,
          endYear: 2014,
          grade: null,
          activities: null,
          description: null,
        },
      ],
    };
    const t = careerTimeline(s);
    expect(t.map((e) => e.kind)).toEqual(['promotion', 'job', 'first_job', 'education']);
    expect(t[0]).toMatchObject({ title: 'Director', when: 'Jan 2021' });
  });
});

describe('skills', () => {
  it('puts pinned skills first and groups the rest', () => {
    const g = groupSkills({
      skills: ['SQL', 'Python', 'Leadership', 'Excel'],
      topSkills: ['python', 'Gone'],
      skillCategories: { Python: 'technical', SQL: 'technical', Leadership: 'leadership' },
    });
    expect(g.top).toEqual(['Python']);
    expect(g.groups).toEqual([
      { category: 'technical', skills: ['Python', 'SQL'] },
      { category: 'leadership', skills: ['Leadership'] },
      { category: 'other', skills: ['Excel'] },
    ]);
  });
});

describe('guided About writer', () => {
  it('turns answers into tidy paragraphs', () => {
    const t = composeCareerAbout(
      {
        background: '10 years in market research',
        expertise: 'survey design',
        objectives: 'lead a global team',
      },
      { title: 'Research Director', company: 'Acme' },
    );
    expect(t).toBe(
      'Research Director at Acme. 10 years in market research.\n\nI specialise in survey design.\n\nNext, I want to lead a global team.',
    );
  });
});
