/**
 * SampConnect app colours (UI identity): royal blue and white, with a small set of gradients used for
 * the logo tile, the splash, the Create button and hero surfaces. Section colours stay in
 * sections.ts; these are the colours of the product itself.
 */
export const APP_BRAND = {
  /** Royal blue: primary brand colour, buttons and active navigation. */
  royal: '#2952E3',
  /** Deeper royal for gradient ends and pressed states. */
  royalDeep: '#1A35A8',
  /** Lighter sky blue for highlights on dark backgrounds. */
  sky: '#5B8CFF',
  /** Soft violet accent used sparingly in gradients. */
  violet: '#7C5CFF',
  /** Warm amber spark (the dot in the logo). */
  spark: '#F5B43C',
  white: '#FFFFFF',
  /** Deep navy for dark splash and dark surfaces behind the brand. */
  night: '#0A1230',
} as const;

/** Gradient stops, start to end. */
export const BRAND_GRADIENTS = {
  /** Logo tile, splash and primary call-to-action. */
  royal: [APP_BRAND.sky, APP_BRAND.royal, APP_BRAND.royalDeep],
  /** The Create (+) button: bright sky into deep royal blue. */
  create: [APP_BRAND.sky, APP_BRAND.royal, APP_BRAND.royalDeep],
  /** Hero cover behind profiles and the splash on dark. */
  aurora: [APP_BRAND.royalDeep, APP_BRAND.royal, APP_BRAND.violet],
  /** Story ring for unseen updates. */
  story: [APP_BRAND.sky, APP_BRAND.royal, APP_BRAND.violet, APP_BRAND.spark],
} as const;

export type BrandGradient = keyof typeof BRAND_GRADIENTS;
