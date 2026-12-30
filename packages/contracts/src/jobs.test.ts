import { describe, expect, it } from 'vitest';
import {
  applyProblems,
  experienceText,
  jobLink,
  jobMarks,
  jobTextOf,
  SaveJobSchema,
  yearlyPay,
  type SaveJob,
} from './index.js';

const job = (over: Partial<SaveJob> = {}): SaveJob => ({
  title: 'Sales Executive',
  category: 'sales',
  type: 'full_time',
  mode: 'onsite',
  openings: 1,
  country: 'IN',
  state: 'Delhi',
  city: 'Delhi',
  sections: { overview: jobTextOf('Meet shops in the city and show them what we make.') },
  salary: null,
  deadline: '2027-02-01',
  ...over,
});
const wrong = (over: Partial<SaveJob>) =>
  SaveJobSchema.safeParse(job(over)).error?.issues.map((i) => i.path.join('.')) ?? [];

describe('jobs', () => {
  it('a job needs its place unless the work is done from home', () => {
    expect(wrong({})).toEqual([]);
    expect(wrong({ city: '' })).toEqual(['city']);
    expect(wrong({ mode: 'remote', city: '', state: '' })).toEqual([]);
    expect(wrong({ expMin: 5, expMax: 2 })).toEqual(['expMax']);
    expect(wrong({ sections: {} })).toEqual(['overview']);
  });
  it('nobody is asked for money, bank details or passwords', () => {
    const q = (text: string) =>
      wrong({ questions: [{ id: 'abcd', text, kind: 'short', options: [], needed: true }] });
    expect(q('How many years did you sell?')).toEqual([]);
    for (const bad of ['Can you pay a registration fee?', 'Your bank account?', 'Aadhaar number'])
      expect(q(bad)).toEqual(['questions.0.text']);
  });
  it('a list question has something to choose from', () =>
    expect(
      wrong({ questions: [{ id: 'abcd', text: 'Which one?', kind: 'one', options: ['A'] }] }),
    ).toEqual(['questions.0.options']));
  it('links are web addresses and nothing else', () => {
    expect(jobLink('company.com')).toBe('https://company.com/');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'http://a@b.com', 'nothing'])
      expect(jobLink(bad)).toBeNull();
  });
  it('marks a job that asks for money, not one that says it never does', () => {
    const m = (text: string) =>
      jobMarks({
        title: 'Clerk',
        sections: { overview: jobTextOf(text) },
        salary: null,
        expMin: 0,
      });
    expect(m('A refundable deposit has to be paid first.')).toEqual(['money']);
    expect(m('Please pay the registration fee on the first day.')).toEqual(['money']);
    expect(m('There is no registration fee. You process patient fees.')).toEqual([]);
    expect(m('Send your Aadhaar and OTP on the phone.')).toEqual(['papers']);
  });
  it('says the experience and compares the pay', () => {
    expect(experienceText({ expMin: 2, expMax: 5, fresher: false })).toBe('2 to 5 years');
    expect(experienceText({ expMin: 0, expMax: 0, fresher: true })).toBe('Fresher');
    expect(experienceText({ expMin: 3, expMax: null, fresher: false })).toBe('3 years or more');
    expect(yearlyPay({ min: 40000, max: null, currency: 'INR', period: 'month' }).max).toBe(480000);
  });
  it('checks an application against what the job asks', () => {
    const j = {
      ask: { why: 'needed', linkedin: 'optional' } as const,
      questions: [
        {
          id: 'aaaa',
          text: 'Shift?',
          kind: 'one' as const,
          options: ['Day', 'Night'],
          needed: true,
        },
        { id: 'bbbb', text: 'Travel?', kind: 'yesno' as const, options: [], needed: false },
      ],
    };
    expect(Object.keys(applyProblems(j, { answers: {}, questions: {} }))).toEqual([
      'why',
      'q:aaaa',
    ]);
    expect(
      Object.keys(
        applyProblems(j, {
          answers: { why: 'I like it', linkedin: 'javascript:x' },
          questions: { aaaa: 'Evening', bbbb: 'maybe' },
        }),
      ),
    ).toEqual(['linkedin', 'q:aaaa', 'q:bbbb']);
  });
});
