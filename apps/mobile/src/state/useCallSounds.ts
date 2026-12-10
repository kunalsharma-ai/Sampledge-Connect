import { useEffect, useState } from 'react';
import { DEFAULT_CALL_SOUND_PREFS, type CallSoundPrefs } from '@sampledge/contracts';
import { useWorkspace } from './AppProvider';

/** My ringtones and call sound settings, live (changes here or on another device). */
export function useCallSounds(): [CallSoundPrefs, (patch: Partial<CallSoundPrefs>) => void] {
  const { engine } = useWorkspace();
  const [prefs, setPrefs] = useState<CallSoundPrefs>(DEFAULT_CALL_SOUND_PREFS);
  useEffect(() => {
    let live = true;
    void engine.getCallSounds().then((p) => live && setPrefs(p));
    const off = engine.events.on('callSounds', setPrefs);
    return () => {
      live = false;
      off();
    };
  }, [engine]);
  const save = (patch: Partial<CallSoundPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    void engine.setCallSounds(next);
  };
  return [prefs, save];
}
