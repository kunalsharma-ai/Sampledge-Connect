/**
 * Non-color tokens. Exposed as CSS variables (see build-css) and as
 * Tailwind theme values (see tailwind.css).
 */

/**
 * The device's own font: San Francisco (Apple), Segoe UI (Windows), Roboto (Android). For scripts
 * the app's font lacks (Arabic, Tamil, CJK...), and for our name in the logo. `system-ui` is left
 * out: on Chinese, Japanese and Korean Windows it picks a font that draws Latin text badly.
 */
const DEVICE_SANS =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif';

/**
 * The font somebody picked (`--sc-app-font`, set by the theme), else Poppins from our own server
 * (apps/web/app/fonts.css; the phone app carries it). Letters a picked font lacks are Poppins too.
 */
const APP_SANS = `var(--sc-app-font, Poppins), Poppins, "Poppins Wait", ${DEVICE_SANS}`;

export const fonts = {
  sans: APP_SANS,
  display: APP_SANS,
  device: DEVICE_SANS,
  mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
} as const;

/**
 * Type scale: [font-size, line-height, letter-spacing, weight].
 * Line heights are tighter for display sizes and roomier for reading text. Nothing is
 * bold (Kunal, 31 December 2026): 500 is the heaviest, and size makes a heading.
 */
export const typeScale = {
  'display-lg': ['3.25rem', '1.08', '-0.02em', '500'],
  display: ['2.5rem', '1.12', '-0.018em', '500'],
  h1: ['1.95rem', '1.16', '-0.015em', '500'],
  h2: ['1.5rem', '1.22', '-0.01em', '500'],
  h3: ['1.1875rem', '1.3', '-0.005em', '500'],
  body: ['0.9375rem', '1.55', '-0.003em', '400'],
  message: ['0.9375rem', '1.5', '-0.003em', '400'],
  label: ['0.8125rem', '1.35', '0', '500'],
  meta: ['0.75rem', '1.35', '0.005em', '400'],
  overline: ['0.6875rem', '1.3', '0.08em', '500'],
} as const;

export const radii = {
  xs: '6px',
  sm: '8px',
  md: '12px',
  lg: '16px',
  xl: '20px',
  '2xl': '28px',
  full: '9999px',
} as const;

/**
 * Motion. Common micro-interactions sit in the 150 to 250 ms band.
 * All durations collapse to ~0 under prefers-reduced-motion (see build-css).
 */
export const motion = {
  duration: {
    instant: 90,
    fast: 150,
    base: 200,
    slow: 250,
    page: 320,
  },
  easing: {
    standard: [0.2, 0, 0, 1] as const,
    emphasized: [0.3, 0, 0, 1] as const,
    exit: [0.4, 0, 1, 1] as const,
  },
  spring: {
    /** Panels, drawers. */
    gentle: { type: 'spring', stiffness: 380, damping: 36, mass: 0.9 } as const,
    /** Counters, small pops. */
    snappy: { type: 'spring', stiffness: 600, damping: 32 } as const,
  },
} as const;

export const zIndex = {
  base: 0,
  sticky: 10,
  sidebar: 20,
  drawer: 40,
  overlay: 50,
  modal: 60,
  palette: 70,
  toast: 80,
  tooltip: 90,
} as const;

export const layout = {
  sidebarCollapsed: '72px',
  sidebarExpanded: '264px',
  listPanel: '320px',
  contextPanel: '340px',
  headerHeight: '60px',
} as const;
