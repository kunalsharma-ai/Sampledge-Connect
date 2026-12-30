import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Avatar } from './components/avatar.js';
import { DefaultCover, initials } from './components/default-art.js';
import { IDENTITIES, identityOf } from './identity.js';

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

describe('the colours of a member', () => {
  it('are the same every time and spread over the whole set', () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `user-${i}`);
    const count = new Map<string, number>();
    for (const id of ids) {
      expect(identityOf(id)).toBe(identityOf(id));
      count.set(identityOf(id).name, (count.get(identityOf(id).name) ?? 0) + 1);
    }
    expect(count.size).toBe(IDENTITIES.length);
    for (const n of count.values()) expect(n).toBeGreaterThan(50);
  });

  it.each(IDENTITIES)('$name carries its words', ({ deep, light: pale }) => {
    expect(contrast(deep, '#ffffff')).toBeGreaterThan(4.5);
    expect(contrast(pale, '#0b0e1a')).toBeGreaterThan(7);
  });
});

describe('without a photo', () => {
  it('writes whole letters of any script', () => {
    expect(initials('Riya Shah')).toBe('RS');
    expect(initials('Oscar')).toBe('O');
    expect(initials('X')).toBe('X');
    expect(initials('  Ana  Maria de la Cruz ')).toBe('AC');
    expect(initials('李 小龙')).toBe('李小');
    expect(initials('محمد علي')).toBe('مع');
    expect(initials('👩‍🚀 Max')).toBe('👩‍🚀M');
    expect(initials('')).toBe('?');
  });

  it('shows the person, the initials and the logo; a photo replaces all of it', () => {
    const { container, rerender } = render(<Avatar name="Riya Shah" userId="u1" />);
    expect(container.querySelector('.sc-face b')?.getAttribute('data-letters')).toBe('RS');
    // A drawing, no words of the page: the name is read out instead.
    expect(container.textContent).toBe('Riya Shah');
    expect(container.querySelector('.sc-face-mark')).not.toBeNull();
    rerender(<Avatar name="Riya Shah" userId="u1" src="/me.jpg" />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/me.jpg');
    expect(container.querySelector('.sc-face, .sc-face-mark')).toBeNull();
    rerender(<Avatar name="Riya Shah" userId="u1" />);
    expect(container.querySelector('.sc-face')).not.toBeNull();
  });

  it('draws a group without a person', () => {
    const { container } = render(<Avatar name="Design team" />);
    expect(container.querySelector('.sc-face-figure path')).toBeNull();
    expect(container.querySelector('.sc-face-mark')).toBeNull();
  });

  it('gives the banner the colours of the photo', () => {
    const face = render(<Avatar name="Riya Shah" userId="u1" />).container;
    const cover = render(<DefaultCover seed="u1" />).container;
    const deep = (c: HTMLElement, q: string) =>
      c.querySelector<HTMLElement>(q)!.style.getPropertyValue('--id-deep');
    expect(deep(cover, '.sc-cover')).toBe(deep(face, '.sc-face'));
  });
});
