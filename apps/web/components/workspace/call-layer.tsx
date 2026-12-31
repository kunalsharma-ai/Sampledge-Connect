'use client';
import type { Conversation } from '@sampledge/contracts';
import type { DirectoryEntry } from '@/lib/engine';
import { CallErrorToast, CallStage, JitsiCallStage } from './calls';
import { CallOutcomeScreen } from './call-outcome';
import { PendingCallScreen } from './call-pending';
import { IncomingCall } from './incoming-call';

export interface CallLayerProps {
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpenConversation: (conversationId: string) => void;
  onOpenRecord: (recordId: string) => void;
}

/** Everything a call can put over the app: dialling, ringing, the call itself and how it ended. */
export function CallLayer({ onOpenConversation, onOpenRecord, ...who }: CallLayerProps) {
  return (
    <>
      <PendingCallScreen {...who} />
      <IncomingCall {...who} />
      <CallStage {...who} onOpenRecord={onOpenRecord} onOpenConversation={onOpenConversation} />
      <JitsiCallStage {...who} onOpenConversation={onOpenConversation} />
      <CallErrorToast />
      <CallOutcomeScreen {...who} onOpenConversation={onOpenConversation} />
    </>
  );
}
