import { requireOptionalNativeModule } from 'expo';

/**
 * The phone's own voice changer for calls: plain DSP inside the call's microphone path
 * (WebRTC capture post-processing), Kotlin on Android, C on iPhone. No AI, no service, nothing
 * recorded. Missing in the web preview and in app builds made before this module existed.
 */
interface VoiceEffectsNative {
  setParams(json: string): boolean;
}

const native = requireOptionalNativeModule<VoiceEffectsNative>('SampVoiceEffects');

export const voiceEffectsAvailable = (): boolean => native != null;

/**
 * Hands the effect (VoiceDsp from @sampledge/contracts) to the microphone path. Returns false
 * when this build has no voice changer or the call audio hasn't started yet.
 */
export function setNativeVoiceEffect(dsp: unknown): boolean {
  if (!native) return false;
  try {
    return native.setParams(JSON.stringify(dsp));
  } catch {
    return false;
  }
}
