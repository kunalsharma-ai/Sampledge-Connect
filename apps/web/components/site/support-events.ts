/** Opens the support panel from anywhere on a public page (components/site/support.tsx). */
export type SupportView = 'home' | 'chat' | 'request';
export const SUPPORT_EVENT = 'sc-support';
export const openSupport = (view: SupportView = 'home') =>
  window.dispatchEvent(new CustomEvent<SupportView>(SUPPORT_EVENT, { detail: view }));
