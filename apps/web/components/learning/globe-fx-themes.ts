/** The sky round the globe; apart from globe-fx.ts, so choosing one doesn't load the 3D code. */
export interface SkyTheme {
  id: string;
  label: string;
  /** Two colours of the nebula, the air, and the trails. */
  nebula: [string, string];
  air: string;
  trail: [string, string];
}
export const SKY_THEMES: readonly SkyTheme[] = [
  { id: 'space', label: 'Deep space', nebula: ['#3a35d0', '#0a8fc0'], air: '#4f9dff', trail: ['#22d3ee', '#a78bfa'] },
  { id: 'aurora', label: 'Aurora', nebula: ['#0d8f6f', '#5b2fc4'], air: '#3ff0b0', trail: ['#5eead4', '#c084fc'] },
  { id: 'sunrise', label: 'Sunrise', nebula: ['#b0451b', '#a3195b'], air: '#ffa458', trail: ['#fde047', '#fb7185'] },
  { id: 'cosmic', label: 'Cosmic pink', nebula: ['#7a1fa8', '#d02a7a'], air: '#e58bff', trail: ['#f9a8d4', '#67e8f9'] },
  { id: 'gold', label: 'Golden dust', nebula: ['#9a6a10', '#1c4fb0'], air: '#ffd36b', trail: ['#fde68a', '#7dd3fc'] },
  { id: 'coral', label: 'Coral sea', nebula: ['#0a8f96', '#c4483f'], air: '#5ef0e0', trail: ['#99f6e4', '#fda4af'] },
]; // prettier-ignore
export type SkyThemeId = 'space' | 'aurora' | 'sunrise' | 'cosmic' | 'gold' | 'coral';
