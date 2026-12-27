import { describe, expect, it } from 'vitest';
import { DEFAULT_NETWORK_PRESENCE_SETTINGS, PresenceSettingsSchema, typingLabel } from './index.js';

describe('typingLabel', () => {
  it('says the right words for each case', () => {
    expect(typingLabel([])).toBe('');
    expect(typingLabel(['Priya'], { direct: true })).toBe('Typing…');
    expect(typingLabel(['Priya'])).toBe('Priya is typing…');
    expect(typingLabel([''])).toBe('Someone is typing…');
    expect(typingLabel(['Priya', 'Ravi'])).toBe('Priya and Ravi are typing…');
    expect(typingLabel(['Priya', 'Ravi', 'Meera'])).toBe('Multiple people are typing…');
  });

  it('says what one person is doing when it is not writing', () => {
    expect(typingLabel(['Priya'], { direct: true, activity: 'recording' })).toBe('Recording…');
    expect(typingLabel(['Priya'], { activity: 'uploading' })).toBe('Priya is uploading a file…');
    expect(typingLabel([''], { activity: 'recording' })).toBe('Someone is recording…');
  });
});

describe('showTyping privacy', () => {
  it('defaults to everyone, also for settings saved before it existed', () => {
    expect(PresenceSettingsSchema.parse({}).showTyping).toBe('everyone');
    expect(DEFAULT_NETWORK_PRESENCE_SETTINGS.showTyping).toBe('everyone');
    expect(PresenceSettingsSchema.parse({ showTyping: 'nobody' }).showTyping).toBe('nobody');
  });
});
