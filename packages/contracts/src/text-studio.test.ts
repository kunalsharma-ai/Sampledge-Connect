import { describe, expect, it } from 'vitest';
import { CreateStatusSchema } from './network-status.js';
import {
  STUDIO_ANIMATION_CHOICES,
  STUDIO_ANIMATIONS,
  STUDIO_EFFECTS,
  STUDIO_FILL_PRESETS,
  STUDIO_FONTS,
  STUDIO_TEMPLATES,
  StudioDesignSchema,
  studioAnim,
  studioDesignUses,
  studioFontFile,
  studioPlainText,
  studioSize,
  studioTextLayer,
} from './text-studio.js';

describe('text studio catalogue', () => {
  it('has unique ids', () => {
    for (const list of [
      STUDIO_FONTS,
      STUDIO_ANIMATIONS,
      STUDIO_EFFECTS,
      STUDIO_FILL_PRESETS,
      STUDIO_TEMPLATES,
    ]) {
      const ids = list.map((x) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('offers entrance, continuous, exit and premium choices to admins', () => {
    const groups = new Set(STUDIO_ANIMATION_CHOICES.map((c) => c.group));
    expect([...groups].sort()).toEqual(['continuous', 'entrance', 'exit', 'premium']);
    expect(STUDIO_ANIMATION_CHOICES.length).toBe(STUDIO_ANIMATIONS.length + STUDIO_EFFECTS.length);
  });

  it('every template parses and uses only known fonts and animations', () => {
    const fonts = new Set(STUDIO_FONTS.map((f) => f.id));
    for (const t of STUDIO_TEMPLATES) {
      const d = StudioDesignSchema.parse(t.design);
      const uses = studioDesignUses(d);
      for (const f of uses.fonts) expect(fonts.has(f), `${t.id} font ${f}`).toBe(true);
      for (const a of uses.animations)
        expect(!!studioAnim(a) || STUDIO_EFFECTS.some((e) => e.id === a), `${t.id} anim ${a}`).toBe(
          true,
        );
      expect(studioPlainText(d).length, t.id).toBeGreaterThan(0);
    }
  });

  it('every effect points at real animations', () => {
    for (const e of STUDIO_EFFECTS) {
      if (e.in) expect(studioAnim(e.in)?.phase, e.id).toBe('in');
      if (e.loop) expect(studioAnim(e.loop)?.phase, e.id).toBe('loop');
    }
  });

  it('keyframes run from 0 to 1', () => {
    for (const a of STUDIO_ANIMATIONS) {
      expect(a.frames[0]!.at, a.id).toBe(0);
      expect(a.frames.at(-1)!.at, a.id).toBe(1);
    }
  });

  it('picks the nearest shipped font file', () => {
    expect(studioFontFile('inter', 700, false)).toBe('inter-700');
    for (const f of STUDIO_FONTS)
      expect(f.files).toContain(studioFontFile(f.id, 650, false).slice(f.id.length + 1));
  });

  it('sizes the canvas by aspect', () => {
    expect(studioSize({ aspect: '9:16', w: 0, h: 0 })).toEqual({ w: 1080, h: 1920 });
    expect(studioSize({ aspect: '4:5', w: 0, h: 0 })).toEqual({ w: 1080, h: 1350 });
  });

  it('refuses unsafe or oversized designs', () => {
    const base = StudioDesignSchema.parse(STUDIO_TEMPLATES[0]!.design);
    expect(StudioDesignSchema.safeParse({ ...base, layers: [] }).success).toBe(false);
    expect(
      StudioDesignSchema.safeParse({
        ...base,
        layers: Array.from({ length: 25 }, () => studioTextLayer('x')),
      }).success,
    ).toBe(false);
    expect(StudioDesignSchema.safeParse({ ...base, duration: 60_000 }).success).toBe(false);
    const badColour = {
      ...base,
      background: { ...base.background, fill: { k: 'solid', c: 'red;x' } },
    };
    expect(StudioDesignSchema.safeParse(badColour).success).toBe(false);
  });

  it('a status may carry a design only when it is a text status', () => {
    const design = StudioDesignSchema.parse(STUDIO_TEMPLATES[0]!.design);
    const base = {
      clientStatusId: '0190a0b0-0000-7000-8000-000000000000',
      audience: 'connections',
    };
    expect(CreateStatusSchema.safeParse({ ...base, kind: 'text', text: '', design }).success).toBe(
      true,
    );
    expect(
      CreateStatusSchema.safeParse({ ...base, kind: 'image', attachmentId: 'a1', design }).success,
    ).toBe(false);
  });
});
