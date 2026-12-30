import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { Avatar } from './index.js';

describe('Avatar photo fallback', () => {
  it('shows initials instead of a broken picture when the photo fails', () => {
    const { container, rerender } = render(
      <Avatar name="Om Prakash Tiwari" src="/missing.png" presence="available" />,
    );
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[data-letters]')?.getAttribute('data-letters')).toBe('OT');
    // A new photo address gets a fresh try.
    rerender(<Avatar name="Om Prakash Tiwari" src="/v2.png" presence="available" />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/v2.png');
  });
});
