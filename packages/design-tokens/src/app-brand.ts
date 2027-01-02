/**
 * SampConnect app colours (UI identity): royal blue and white, with a small set of gradients used for
 * the logo tile, the splash, the Create button and hero surfaces. Section colours stay in
 * sections.ts; these are the colours of the product itself.
 */
export const APP_BRAND = {
  /** The logo green: primary brand colour, buttons and active navigation. */
  royal: '#0B7A54',
  /** Deeper green for gradient ends and pressed states. */
  royalDeep: '#07553A',
  /** Lighter green for highlights on dark backgrounds. */
  sky: '#22B07D',
  /** Orange of the logo, used sparingly in gradients. */
  violet: '#E0701B',
  /** Warm amber spark (the dot in the logo). */
  spark: '#FFCB45',
  white: '#FFFFFF',
  /** Deep green for dark splash and dark surfaces behind the brand. */
  night: '#06201A',
} as const;

/** Gradient stops, start to end. */
export const BRAND_GRADIENTS = {
  /** Logo tile, splash and primary call-to-action. */
  royal: [APP_BRAND.sky, APP_BRAND.royal, APP_BRAND.royalDeep],
  /** The Create (+) button: bright green into deep green. */
  create: [APP_BRAND.sky, APP_BRAND.royal, APP_BRAND.royalDeep],
  /** Hero cover behind profiles and the splash on dark. */
  aurora: [APP_BRAND.royalDeep, APP_BRAND.royal, APP_BRAND.violet],
  /** Story ring for unseen updates. */
  story: [APP_BRAND.sky, APP_BRAND.royal, APP_BRAND.violet, APP_BRAND.spark],
} as const;

export type BrandGradient = keyof typeof BRAND_GRADIENTS;
