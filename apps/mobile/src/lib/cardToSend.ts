import type { CreativeMessage } from '@sampledge/contracts';

export type SendableCard = Extract<CreativeMessage, { kind: 'card' | 'html' }>;

/**
 * The card on its way to the next screen (Send, or a copy to change). An HTML card is too long
 * for a route's parameters.
 */
let current: SendableCard | null = null;
export const setCardToSend = (c: SendableCard): void => void (current = c);
export const cardToSend = (): SendableCard | null => current;
