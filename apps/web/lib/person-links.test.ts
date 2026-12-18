import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../components/${p}`, import.meta.url), 'utf8');

// docs/profiles.md → Open a profile from anywhere.
describe('names and photos open profiles', () => {
  it('the profile viewer is what every photo and PersonLink opens', () => {
    expect(read('profile/profile-viewer.tsx')).toMatch(
      /<ProfileOpenerProvider open=\{value\.previewProfile\}>/,
    );
  });

  it('call screens keep photos and names plain (a profile would open under the call)', () => {
    const marked = (file: string, testId: string) =>
      expect(read(file)).toMatch(
        new RegExp(`data-testid="${testId}"\\s+(?:\\/\\/[^\\n]*\\s+)*data-no-profile`),
      );
    marked('workspace/calls.tsx', 'call-stage');
    marked('workspace/calls.tsx', 'jitsi-call-stage');
    marked('workspace/call-controls.tsx', 'voice-call-stage');
    marked('workspace/incoming-call.tsx', 'incoming-call');
  });

  it('@mentions in messages open the person mentioned', () => {
    expect(read('workspace/message-parts.tsx')).toMatch(
      /<PersonLink\s+key=\{`\$\{key\}-\$\{i\}`\}\s+userId=\{who\?\.id\}/,
    );
  });
});
