/**
 * Status visuals shared by web and mobile, so a status looks the same everywhere and in every
 * theme: the coloured ring per status type, the "seen" ring, and the text-status backgrounds
 * and typefaces. Ring hues are spread around the colour wheel (pink-orange, blue, green, violet,
 * gold, rainbow) so no two types look alike, and each type also has an icon and a label.
 */

export type StatusRingTone = 'image' | 'video' | 'text' | 'audio' | 'mixed' | 'private';

export interface StatusRingColors {
  /** Gradient stops, start to end. */
  stops: readonly string[];
  /** Soft glow behind an unseen ring. */
  glow: string;
  /** Short name shown next to the ring and read by screen readers. */
  label: string;
  /** lucide icon name (web: lucide-react, mobile: the matching Feather/Ionicons glyph). */
  icon: 'image' | 'clapperboard' | 'type' | 'mic' | 'layers' | 'lock';
}

export const STATUS_RINGS: Record<StatusRingTone, StatusRingColors> = {
  image: {
    stops: ['#FF4D6D', '#FF7A45', '#FFB020'],
    glow: 'rgba(255, 92, 92, 0.45)',
    label: 'Photo',
    icon: 'image',
  },
  video: {
    stops: ['#00C2FF', '#3A7BFF', '#5B4BFF'],
    glow: 'rgba(58, 123, 255, 0.45)',
    label: 'Video',
    icon: 'clapperboard',
  },
  text: {
    stops: ['#00D69E', '#22C55E', '#A3E635'],
    glow: 'rgba(34, 197, 94, 0.45)',
    label: 'Text',
    icon: 'type',
  },
  audio: {
    stops: ['#A855F7', '#D946EF', '#F472B6'],
    glow: 'rgba(192, 80, 240, 0.45)',
    label: 'Voice',
    icon: 'mic',
  },
  mixed: {
    stops: ['#FF4D6D', '#FFB020', '#22C55E', '#00C2FF', '#A855F7', '#FF4D6D'],
    glow: 'rgba(160, 120, 255, 0.45)',
    label: 'Mixed',
    icon: 'layers',
  },
  private: {
    stops: ['#FDE68A', '#F5B700', '#B7791F'],
    glow: 'rgba(245, 183, 0, 0.5)',
    label: 'Private',
    icon: 'lock',
  },
};

/** A ring whose statuses you've all seen. */
export const STATUS_RING_SEEN = { stops: ['#9CA3AF', '#9CA3AF'], glow: 'transparent' } as const;

/** Ring geometry: stroke and the gap between ring and photo, in px at size 1x. */
export const STATUS_RING_WIDTH = 3;
export const STATUS_RING_GAP = 2;
/** Degrees left empty between segments when a person has several statuses. */
export const STATUS_RING_SEGMENT_GAP_DEG = 6;

/**
 * CSS conic-gradient for a ring of segments, one per status (WhatsApp style). Each segment uses
 * its type's gradient, or grey once seen. With one status it's a full ring.
 */
export function statusRingConic(
  segments: readonly { tone: StatusRingTone; seen: boolean }[],
): string {
  const n = Math.max(1, segments.length);
  if (segments.length <= 1) {
    const s = segments[0];
    const stops = !s || s.seen ? STATUS_RING_SEEN.stops : STATUS_RINGS[s.tone].stops;
    return `conic-gradient(from 210deg, ${[...stops, stops[0]].join(', ')})`;
  }
  const gap = STATUS_RING_SEGMENT_GAP_DEG;
  const per = 360 / n;
  const parts: string[] = [];
  segments.forEach((s, i) => {
    const start = i * per + gap / 2;
    const end = (i + 1) * per - gap / 2;
    const stops = s.seen ? STATUS_RING_SEEN.stops : STATUS_RINGS[s.tone].stops;
    parts.push(`transparent ${(start - gap / 2).toFixed(2)}deg ${start.toFixed(2)}deg`);
    stops.forEach((c, k) => {
      const at = start + ((end - start) * k) / Math.max(1, stops.length - 1);
      parts.push(`${c} ${at.toFixed(2)}deg`);
    });
    parts.push(`transparent ${end.toFixed(2)}deg ${((i + 1) * per).toFixed(2)}deg`);
  });
  return `conic-gradient(from 0deg, ${parts.join(', ')})`;
}

/** Text-status backgrounds: two or three gradient stops each. */
export const STATUS_BACKGROUND_GRADIENTS = {
  ocean: ['#1E3A8A', '#5B8CFF'],
  violet: ['#4C1D95', '#8B5CF6'],
  sunset: ['#9A3412', '#F59E0B'],
  emerald: ['#064E3B', '#34D399'],
  graphite: ['#111827', '#4B5563'],
  rose: ['#9F1239', '#FB7185'],
  aurora: ['#0F766E', '#6366F1', '#A855F7'],
  midnight: ['#020617', '#1E1B4B', '#4338CA'],
  citrus: ['#F59E0B', '#F97316', '#EF4444'],
  lagoon: ['#0E7490', '#06B6D4', '#67E8F9'],
  candy: ['#DB2777', '#A855F7', '#6366F1'],
  forest: ['#14532D', '#15803D', '#84CC16'],
} as const satisfies Record<string, readonly string[]>;

export const statusBackgroundCss = (b: string) => {
  const stops =
    STATUS_BACKGROUND_GRADIENTS[b as keyof typeof STATUS_BACKGROUND_GRADIENTS] ??
    STATUS_BACKGROUND_GRADIENTS.ocean;
  return `linear-gradient(135deg, ${stops.join(', ')})`;
};

/** Text-status typefaces: a CSS stack for web and a family for mobile. */
export const STATUS_FONT_FACES = {
  sans: {
    label: 'Clean',
    css: 'var(--font-sans, Inter), system-ui, sans-serif',
    native: 'Inter_600SemiBold',
    weight: 600,
  },
  serif: {
    label: 'Classic',
    css: 'Georgia, "Times New Roman", serif',
    native: 'serif',
    weight: 500,
  },
  display: {
    label: 'Bold',
    css: 'var(--font-display, Inter), system-ui, sans-serif',
    native: 'Inter_700Bold',
    weight: 800,
  },
  mono: {
    label: 'Typewriter',
    css: '"JetBrains Mono", ui-monospace, Menlo, monospace',
    native: 'monospace',
    weight: 500,
  },
  hand: {
    label: 'Handwritten',
    css: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive',
    native: 'cursive',
    weight: 500,
  },
} as const;
