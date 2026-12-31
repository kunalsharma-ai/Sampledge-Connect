import { describe, expect, it } from 'vitest';
import { lettersFor } from './letters';

const P = { regular: 'Poppins-Regular', medium: 'Poppins-Medium', scale: 1 };
const D = { regular: null, medium: null, scale: 1 };

describe('text in the app’s font', () => {
  it('is regular, or medium for every heavier weight', () => {
    expect(lettersFor(undefined, P, 'none')).toEqual({
      fontFamily: 'Poppins-Regular',
      fontWeight: 'normal',
    });
    for (const fontWeight of ['500', '700', '900', 'bold', 800] as const)
      expect(lettersFor({ fontWeight }, P, 'none')?.fontFamily).toBe('Poppins-Medium');
  });
  it('leaves code, icons and what is inside them alone', () => {
    expect(lettersFor({ fontFamily: 'monospace' }, P, 'none')).toBeNull();
    expect(lettersFor({ fontWeight: '700' }, P, 'own')).toBeNull();
  });
  it('inside another text says only what changes', () => {
    expect(lettersFor({ color: 'red' }, P, 'app')).toBeNull();
    expect(lettersFor({ fontWeight: '600' }, P, 'app')?.fontFamily).toBe('Poppins-Medium');
  });
  it('is never bold in the phone’s own font', () => {
    expect(lettersFor({ fontWeight: '900' }, D, 'none')).toEqual({ fontWeight: '500' });
  });
  it('draws small fonts larger', () => {
    expect(lettersFor({ fontSize: 16 }, { ...P, scale: 1.25 }, 'none')?.fontSize).toBe(20);
    expect(lettersFor({ fontWeight: '700' }, { ...P, scale: 1.25 }, 'app')?.fontSize).toBe(
      undefined,
    );
  });
});
