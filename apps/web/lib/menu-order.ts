/** Opens "Arrange menu" from anywhere in the app (Settings → Appearance). */
export const ARRANGE_MENU_EVENT = 'sc:arrange-menu';
export const openArrangeMenu = () => window.dispatchEvent(new CustomEvent(ARRANGE_MENU_EVENT));
