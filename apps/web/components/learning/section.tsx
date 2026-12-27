'use client';
import * as React from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useEngineChange } from '@/lib/engine';
import { LEARN_CHANGED } from './desk';
import { LearningScreen } from './learning-screen';
import type { LearnCall } from './me';

/** Learning Hub inside the workspace: signed in, and told at once when the console changes it. */
export function LearningSection({ onOpenBrain }: { onOpenBrain?: () => void }) {
  const { getAccessToken } = useAuth();
  const call = React.useCallback<LearnCall>(
    async (method, path, body) => apiRequest(method, path, { token: await getAccessToken(), body }),
    [getAccessToken],
  );
  useEngineChange(['learning'], () => window.dispatchEvent(new Event(LEARN_CHANGED)));
  return <LearningScreen call={call} onOpenBrain={onOpenBrain} />;
}
