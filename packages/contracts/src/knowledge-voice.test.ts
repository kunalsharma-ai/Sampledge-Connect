import { describe, expect, it } from 'vitest';
import { khSanitize } from './knowledge.js';
import {
  KH_VOICE_LANGUAGES,
  addVoice,
  editVoice,
  emptyVoiceNotes,
  khVoiceDefault,
  khVoiceDoc,
  khVoiceTitle,
} from './knowledge-voice.js';

const say = (lang: string, ...parts: (string | [string, number])[]) =>
  parts.reduce(
    (n, p) =>
      typeof p === 'string' ? addVoice(n, p, { lang }) : addVoice(n, p[0], { lang, gapMs: p[1] }),
    emptyVoiceNotes(),
  ).text;

describe('voice notes', () => {
  it('writes sentences with a capital and an end', () => {
    expect(say('en-IN', 'the client call went well', "i think i'll send the quote")).toBe(
      "The client call went well. I think I'll send the quote.",
    );
    expect(say('en-US', 'what is the budget', 'when we started it was small')).toBe(
      'What is the budget? When we started it was small.',
    );
    expect(say('hi-IN', 'कल मीटिंग है', 'क्या सब आएंगे')).toBe('कल मीटिंग है। क्या सब आएंगे?');
    expect(say('ja-JP', '会議は明日です', 'よろしく')).toBe('会議は明日です。よろしく。');
    expect(say('th-TH', 'สวัสดี', 'ขอบคุณ')).toBe('สวัสดี ขอบคุณ');
  });
  it('goes on with a sentence after a breath, and starts a paragraph after a long pause', () => {
    expect(say('en-IN', 'we will meet at the', 'office tomorrow')).toBe(
      'We will meet at the office tomorrow.',
    );
    expect(say('en-IN', 'first idea', ['second idea', 6000])).toBe('First idea.\n\nSecond idea.');
    const cut = addVoice(addVoice(emptyVoiceNotes(), 'the report', { lang: 'en-IN' }), 'is ready', {
      lang: 'en-IN',
      joined: true,
    });
    expect(cut.text).toBe('The report is ready.');
  });
  it('follows spoken commands', () => {
    expect(
      say(
        'en-IN',
        'heading project plan',
        'we need three things comma quickly full stop',
        'bullet point budget bullet point people',
        'a room',
        'new paragraph are we ready question mark',
      ),
    ).toBe(
      '# Project plan\n\nWe need three things, quickly.\n- Budget\n- People\n- A room\n\nAre we ready?',
    );
    expect(say('hi-IN', 'पहला काम पूर्ण विराम नया पैराग्राफ दूसरा काम')).toBe('पहला काम।\n\nदूसरा काम।');
    // Not commands: ordinary words that contain them.
    expect(say('en-IN', 'the commander wrote a newline')).toBe('The commander wrote a newline.');
  });
  it('keeps punctuation from the recogniser and what people typed', () => {
    expect(say('en-US', 'Hello there. How are you?', 'Fine, thanks.')).toBe(
      'Hello there. How are you? Fine, thanks.',
    );
    const typed = editVoice(
      addVoice(emptyVoiceNotes(), 'price of the', { lang: 'en-IN' }),
      'Price of the.',
    );
    expect(typed.auto).toBe('.');
    const mine = editVoice(typed, 'My own words, of the.');
    expect(addVoice(mine, 'next one', { lang: 'en-IN' }).text).toBe(
      'My own words, of the. Next one.',
    );
    expect(addVoice(mine, '   ', { lang: 'en-IN' })).toBe(mine);
  });
  it('becomes note content the server keeps as it is', () => {
    const doc = khVoiceDoc('# Plan\n\nHello.\n- One\n- Two\n\n- Other\n[ ] Call\n1. A\n2. B\n- ');
    expect(doc.content!.map((n) => [n.type, n.content?.length ?? 0])).toEqual([
      ['heading', 1],
      ['paragraph', 1],
      ['bulletList', 2],
      ['bulletList', 1],
      ['taskList', 1],
      ['orderedList', 2],
    ]);
    expect(khSanitize(doc).doc).toEqual(doc);
    expect(khVoiceDoc('  ').content).toEqual([{ type: 'paragraph' }]);
  });
  it('names the note and picks a language', () => {
    expect(khVoiceTitle('Call Ravi. Then email.')).toBe('Call Ravi');
    expect(khVoiceTitle('Hi.\n# Budget')).toBe('Budget');
    expect(khVoiceTitle('कल मीटिंग है। फिर')).toBe('कल मीटिंग है');
    expect(khVoiceTitle('word '.repeat(40)).length).toBeLessThanOrEqual(71);
    expect(khVoiceTitle('')).toBe('');
    expect(khVoiceDefault(['xx', 'hi'])).toBe('hi-IN');
    expect(khVoiceDefault(['en-gb'])).toBe('en-GB');
    expect(khVoiceDefault([])).toBe('en-IN');
    expect(new Set(KH_VOICE_LANGUAGES.map((l) => l.tag)).size).toBe(KH_VOICE_LANGUAGES.length);
  });
});
