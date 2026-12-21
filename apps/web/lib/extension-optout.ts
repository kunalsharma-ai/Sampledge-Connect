/**
 * Spread on chat message boxes so browser extensions (password managers, writing and AI
 * helpers) don't pin their own icons onto them. Those icons sat half over the composer's
 * left edge and looked like part of the app (Kunal, 2026-12-21). Each attribute is the
 * documented opt-out of a common extension; browsers ignore the ones they don't know.
 */
export const EXTENSION_OPT_OUT = {
  autoComplete: 'off',
  'data-1p-ignore': 'true', // 1Password
  'data-lpignore': 'true', // LastPass
  'data-bwignore': 'true', // Bitwarden
  'data-form-type': 'other', // Dashlane
  'data-protonpass-ignore': 'true', // Proton Pass
  'data-gramm': 'false', // Grammarly
  'data-gramm_editor': 'false',
  'data-enable-grammarly': 'false',
} as const;
