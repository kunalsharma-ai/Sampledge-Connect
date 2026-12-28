'use client';
import * as React from 'react';
import type { CreativeMessage } from '@sampledge/contracts';

export type SendableCard = Extract<CreativeMessage, { kind: 'card' | 'html' }>;
export interface CardActions {
  /** Opens the window with every way to send a card. */
  share: (c: SendableCard) => void;
  /** Opens the studio with a copy of a card. */
  edit: (c: SendableCard) => void;
  /** The copy waiting for the studio of the open chat. */
  editing: SendableCard | null;
  edited: () => void;
}
export const CardActionsContext = React.createContext<CardActions | null>(null);
/** Null where cards are only looked at (public pages). */
export const useCardActions = (): CardActions | null => React.useContext(CardActionsContext);
