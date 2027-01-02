/**
 * Home dashboard looks, one per dashboard mood (contracts home.ts DASHBOARD_MOOD_IDS). Shared by
 * web and phone. The hero scene is a deep three-stop gradient with two soft glows and floating
 * particles; white text always sits on it (every stop is dark enough for 4.5:1 with white).
 * `accent` tints the stat cards, rings and buttons around the hero so the whole page follows
 * the mood without touching the app palette.
 */
export type MoodThemeId =
  | 'default'
  | 'happy'
  | 'focused'
  | 'motivated'
  | 'creative'
  | 'relaxed'
  | 'confident'
  | 'busy'
  | 'social'
  | 'night_owl'
  | 'romantic'
  | 'productive';

/** How the particles move: float up, twinkle in place, drift sideways, or pulse. */
export type MoodMotion = 'float' | 'twinkle' | 'drift' | 'pulse';

export interface MoodTheme {
  id: MoodThemeId;
  /** Hero background stops, top-left to bottom-right. */
  scene: [string, string, string];
  /** Two blurred glows that slowly move behind the content. */
  glows: [string, string];
  /** Accent for cards, rings and buttons around the hero. */
  accent: string;
  /** Second accent for gradients on cards. */
  accent2: string;
  /** Floating decorations (emoji); fewer for calm looks. */
  particles: string[];
  motion: MoodMotion;
  /** A calm, minimal look: no grid texture, slower motion. */
  minimal: boolean;
}

export const MOOD_THEMES: Record<MoodThemeId, MoodTheme> = {
  default: {
    id: 'default',
    scene: ['#0B3D2E', '#0F6B4F', '#026641'],
    glows: ['#12A37A', '#068456'],
    accent: '#12A37A',
    accent2: '#F59E0B',
    particles: ['✨', '💬', '⭐', '💚'],
    motion: 'float',
    minimal: false,
  },
  happy: {
    id: 'happy',
    scene: ['#B4235A', '#C2410C', '#A16207'],
    glows: ['#FACC15', '#F472B6'],
    accent: '#F59E0B',
    accent2: '#EC4899',
    particles: ['😊', '🌈', '☀️', '🌼', '🎈', '✨'],
    motion: 'float',
    minimal: false,
  },
  focused: {
    id: 'focused',
    scene: ['#0B1D16', '#1D2E27', '#025032'],
    glows: ['#63AB89', '#14B8A6'],
    accent: '#63AB89',
    accent2: '#14B8A6',
    particles: ['🎯', '•'],
    motion: 'pulse',
    minimal: true,
  },
  motivated: {
    id: 'motivated',
    scene: ['#6B2800', '#BE185D', '#C2410C'],
    glows: ['#F97316', '#C4693D'],
    accent: '#F97316',
    accent2: '#C4693D',
    particles: ['🚀', '⭐', '🔥', '✨', '💫'],
    motion: 'float',
    minimal: false,
  },
  creative: {
    id: 'creative',
    scene: ['#97400D', '#BE185D', '#0C7B50'],
    glows: ['#F472B6', '#FDC943'],
    accent: '#D17549',
    accent2: '#FDC943',
    particles: ['🎨', '✏️', '💡', '🌈', '✨', '🖌️'],
    motion: 'drift',
    minimal: false,
  },
  relaxed: {
    id: 'relaxed',
    scene: ['#064E3B', '#05784E', '#006440'],
    glows: ['#6EE7B7', '#FDC943'],
    accent: '#10B981',
    accent2: '#FDC943',
    particles: ['🌿', '🍃', '☁️'],
    motion: 'drift',
    minimal: true,
  },
  confident: {
    id: 'confident',
    scene: ['#0F1D17', '#7F1D1D', '#B45309'],
    glows: ['#F59E0B', '#EF4444'],
    accent: '#F59E0B',
    accent2: '#EF4444',
    particles: ['😎', '⚡', '👑', '✨'],
    motion: 'pulse',
    minimal: false,
  },
  busy: {
    id: 'busy',
    scene: ['#004E31', '#055C3B', '#044B30'],
    glows: ['#6CB491', '#8FA99B'],
    accent: '#2B9C6B',
    accent2: '#0D8658',
    particles: ['💼', '📅', '📈'],
    motion: 'drift',
    minimal: true,
  },
  social: {
    id: 'social',
    scene: ['#9D174D', '#984110', '#017149'],
    glows: ['#F472B6', '#FACC15'],
    accent: '#EC4899',
    accent2: '#BD6236',
    particles: ['🥳', '🎉', '🎊', '💬', '❤️', '✨'],
    motion: 'float',
    minimal: false,
  },
  night_owl: {
    id: 'night_owl',
    scene: ['#000C06', '#002D1E', '#1D4737'],
    glows: ['#189060', '#FDC943'],
    accent: '#61AA87',
    accent2: '#FDC943',
    particles: ['🌙', '⭐', '✨', '🦉', '·'],
    motion: 'twinkle',
    minimal: false,
  },
  romantic: {
    id: 'romantic',
    scene: ['#881337', '#BE123C', '#9A3412'],
    glows: ['#FB7185', '#FDBA74'],
    accent: '#F43F5E',
    accent2: '#FB923C',
    particles: ['❤️', '💕', '🌹', '✨'],
    motion: 'float',
    minimal: false,
  },
  productive: {
    id: 'productive',
    scene: ['#14532D', '#0C7B50', '#036642'],
    glows: ['#A3E635', '#FDC943'],
    accent: '#22C55E',
    accent2: '#FDC943',
    particles: ['⚡', '✅', '⏱️', '📈'],
    motion: 'pulse',
    minimal: false,
  },
};

export function moodTheme(id: string | null | undefined): MoodTheme {
  return MOOD_THEMES[(id ?? 'default') as MoodThemeId] ?? MOOD_THEMES.default;
}

/** CSS background for a mood's hero scene. */
export function moodSceneGradient(id: string | null | undefined, angle = 135): string {
  const t = moodTheme(id);
  return `linear-gradient(${angle}deg, ${t.scene[0]}, ${t.scene[1]} 55%, ${t.scene[2]})`;
}
