'use client';
import * as React from 'react';
import { featureShown, type MyEntitlements } from '@sampledge/contracts';

/**
 * What the console gave this person (docs/feature-control.md), read once by the workspace and
 * shared with every screen in it. Null while loading or outside the workspace: everything shows,
 * and the server still refuses what isn't allowed.
 */
const Ctx = React.createContext<MyEntitlements | null>(null);
export const FeaturesProvider = Ctx.Provider;
export const useFeatures = () => React.useContext(Ctx);

/** Whether a feature's button should be there. A locked one shows, and explains itself when used. */
export const useFeatureShown = (key: string) => featureShown(useFeatures(), key);

/** Which call buttons to offer: with one person, or in a chat with more than two. */
export function useCallChoices(group = false): { voice: boolean; video: boolean } {
  const e = useFeatures();
  return {
    voice: featureShown(e, group ? 'calls.group_voice' : 'calls.voice'),
    video: featureShown(e, group ? 'calls.group_video' : 'calls.video'),
  };
}

/** The Record button: recording or transcripts, whichever the person has. */
export const recordShown = (e: MyEntitlements | null) =>
  featureShown(e, 'calls.recording') || featureShown(e, 'calls.transcription');
