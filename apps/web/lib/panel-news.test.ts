import { describe, expect, it } from 'vitest';
import {
  POPUP_GAP,
  afterPopup,
  dueForPopup,
  panelNewsHint,
  panelNewsLine,
  readPanelNews,
  type PanelNewsItem,
} from './panel-news';

const at = (min: number) => new Date(Date.UTC(2026, 11, 30, 10, min)).toISOString();
const survey = (min = 0, more: Partial<PanelNewsItem> = {}): PanelNewsItem => ({
  kind: 'survey',
  count: 1,
  at: at(min),
  isNew: true,
  ...more,
});
const NOW = Date.UTC(2026, 11, 30, 12);

describe('what the dashboard passes on', () => {
  it('takes only kind, count, time and new; never a name or a link', () => {
    const news = readPanelNews({
      on: true,
      panel: 'Turn2Opinion',
      items: [
        { ...survey(1), name: 'Living with diabetes', link: 'https://example.test' },
        { kind: 'survey', count: 4, at: at(2) },
        { kind: 'other', count: 1, at: at(2) },
        { kind: 'profile', count: 500, at: at(3), isNew: true },
      ],
    });
    expect(news.items).toEqual([
      { kind: 'profile', count: 99, at: at(3), isNew: true },
      { kind: 'survey', count: 1, at: at(1), isNew: true },
    ]);
    expect(JSON.stringify(news)).not.toMatch(/diabetes|example/);
  });
  it('is nothing when switched off or broken', () => {
    const none = { on: false, panel: null, items: [] };
    expect(readPanelNews({ on: false, items: [survey()] })).toEqual(none);
    expect(readPanelNews({})).toEqual(none);
    expect(
      readPanelNews({ on: true, panel: '<b>x</b>', items: [{ kind: 'survey' }, null] }),
    ).toEqual({ on: true, panel: null, items: [] });
  });
  it('says it in general words, and "your panel" without a name', () => {
    expect(panelNewsLine(survey())).toBe('New survey available');
    expect(panelNewsLine(survey(0, { kind: 'profile', count: 2 }))).toBe(
      '2 new profiles to complete',
    );
    expect(panelNewsHint(survey(), 'Turn2Opinion')).toBe('Opens Surveys on Turn2Opinion.');
    expect(panelNewsHint(survey(), null)).toBe('Opens Surveys on your panel.');
  });
});

describe('when it may pop up', () => {
  it('shows everything new together, each once', () => {
    const items = [survey(1), survey(0, { kind: 'profile' })];
    const due = dueForPopup(items, {}, NOW, false);
    expect(due).toHaveLength(2);
    const mem = afterPopup({}, due, NOW);
    expect(dueForPopup(items, mem, NOW + POPUP_GAP * 2, false)).toEqual([]);
    expect(dueForPopup([survey(9)], mem, NOW + POPUP_GAP * 2, false)).toHaveLength(1);
  });
  it('waits for half an hour, and stops after three in a day', () => {
    let mem = afterPopup({}, [survey(0)], NOW);
    expect(dueForPopup([survey(1)], mem, NOW + POPUP_GAP - 1, false)).toEqual([]);
    expect(dueForPopup([survey(1)], mem, NOW + POPUP_GAP, false)).toHaveLength(1);
    mem = afterPopup(mem, [survey(1)], NOW + POPUP_GAP);
    mem = afterPopup(mem, [survey(2)], NOW + 2 * POPUP_GAP);
    expect(dueForPopup([survey(3)], mem, NOW + 5 * POPUP_GAP, false)).toEqual([]);
    expect(dueForPopup([survey(3)], mem, NOW + 86_400_000, false)).toHaveLength(1);
  });
  it('never during a match, when muted, or for what was read', () => {
    expect(dueForPopup([survey()], {}, NOW, true)).toEqual([]);
    expect(dueForPopup([survey()], { muted: true }, NOW, false)).toEqual([]);
    expect(dueForPopup([survey(0, { isNew: false })], {}, NOW, false)).toEqual([]);
  });
  it('a clock that was set back does not silence it for ever', () => {
    expect(dueForPopup([survey()], { shown: [NOW + 9e9] }, NOW, false)).toHaveLength(1);
  });
});
