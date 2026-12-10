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
    scene: ['#0B3D2E', '#0F6B4F', '#145B8C'],
    glows: ['#12A37A', '#2563EB'],
    accent: '#12A37A',
    accent2: '#2563EB',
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
    scene: ['#0F172A', '#1E293B', '#134E4A'],
    glows: ['#0EA5E9', '#14B8A6'],
    accent: '#0EA5E9',
    accent2: '#14B8A6',
    particles: ['🎯', '•'],
    motion: 'pulse',
    minimal: true,
  },
  motivated: {
    id: 'motivated',
    scene: ['#4C1D95', '#BE185D', '#C2410C'],
    glows: ['#F97316', '#A855F7'],
    accent: '#F97316',
    accent2: '#A855F7',
    particles: ['🚀', '⭐', '🔥', '✨', '💫'],
    motion: 'float',
    minimal: false,
  },
  creative: {
    id: 'creative',
    scene: ['#6D28D9', '#BE185D', '#0E7490'],
    glows: ['#F472B6', '#22D3EE'],
    accent: '#D946EF',
    accent2: '#06B6D4',
    particles: ['🎨', '✏️', '💡', '🌈', '✨', '🖌️'],
    motion: 'drift',
    minimal: false,
  },
  relaxed: {
    id: 'relaxed',
    scene: ['#064E3B', '#0F766E', '#155E75'],
    glows: ['#6EE7B7', '#7DD3FC'],
    accent: '#10B981',
    accent2: '#38BDF8',
    particles: ['🌿', '🍃', '☁️'],
    motion: 'drift',
    minimal: true,
  },
  confident: {
    id: 'confident',
    scene: ['#111827', '#7F1D1D', '#B45309'],
    glows: ['#F59E0B', '#EF4444'],
    accent: '#F59E0B',
    accent2: '#EF4444',
    particles: ['😎', '⚡', '👑', '✨'],
    motion: 'pulse',
    minimal: false,
  },
  busy: {
    id: 'busy',
    scene: ['#1E3A8A', '#1E40AF', '#334155'],
    glows: ['#60A5FA', '#94A3B8'],
    accent: '#3B82F6',
    accent2: '#64748B',
    particles: ['💼', '📅', '📈'],
    motion: 'drift',
    minimal: true,
  },
  social: {
    id: 'social',
    scene: ['#9D174D', '#7E22CE', '#1D4ED8'],
    glows: ['#F472B6', '#FACC15'],
    accent: '#EC4899',
    accent2: '#8B5CF6',
    particles: ['🥳', '🎉', '🎊', '💬', '❤️', '✨'],
    motion: 'float',
    minimal: false,
  },
  night_owl: {
    id: 'night_owl',
    scene: ['#020617', '#1E1B4B', '#312E81'],
    glows: ['#6366F1', '#22D3EE'],
    accent: '#818CF8',
    accent2: '#22D3EE',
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
    scene: ['#14532D', '#0E7490', '#4338CA'],
    glows: ['#A3E635', '#22D3EE'],
    accent: '#22C55E',
    accent2: '#06B6D4',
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
