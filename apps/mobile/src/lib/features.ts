import { featureShown } from '@sampledge/contracts';
import { useAvatarRights } from './avatar';

/**
 * What the console gave this person (docs/feature-control.md): fetched once, shared by every
 * screen, refreshed live. Null while loading: everything shows, and the server still refuses
 * what isn't allowed. A locked feature shows, and explains itself when used.
 */
export const useFeatures = useAvatarRights;
export const useFeatureShown = (key: string) => featureShown(useFeatures(), key);

/** Which call buttons to offer: with one person, or in a chat with more than two. */
export function useCallChoices(group = false): { voice: boolean; video: boolean } {
  const e = useFeatures();
  return {
    voice: featureShown(e, group ? 'calls.group_voice' : 'calls.voice'),
    video: featureShown(e, group ? 'calls.group_video' : 'calls.video'),
  };
}
