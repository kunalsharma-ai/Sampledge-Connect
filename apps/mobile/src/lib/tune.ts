import type { Scene } from '@sampledge/contracts';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

type Notes = NonNullable<Scene['sound']>['notes'];

/** A mono 16-bit WAV of soft sine tones (made on the phone, nothing downloaded). */
export function tuneWav(notes: Notes, rate = 16000): Uint8Array {
  const samples = notes.reduce((n, x) => n + Math.round((x.ms / 1000) * rate), 0);
  const buf = new ArrayBuffer(44 + samples * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) =>
    [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, samples * 2, true);
  let o = 44;
  for (const n of notes) {
    const len = Math.round((n.ms / 1000) * rate);
    for (let i = 0; i < len; i++) {
      const fade = Math.min(1, i / (rate * 0.02), (len - i) / (rate * 0.05));
      v.setInt16(
        o,
        Math.round(Math.sin((2 * Math.PI * n.hz * i) / rate) * 0.3 * fade * 32767),
        true,
      );
      o += 2;
    }
  }
  return new Uint8Array(buf);
}

let player: AudioPlayer | null = null;

export function playTune(notes: Notes) {
  try {
    if (Platform.OS === 'web') {
      const AC = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
      if (!AC) return;
      const ctx = new AC();
      let at = ctx.currentTime + 0.05;
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.value = n.hz;
        g.gain.value = 0.25;
        osc.connect(g).connect(ctx.destination);
        osc.start(at);
        osc.stop(at + (n.ms / 1000) * 0.95);
        at += n.ms / 1000;
      }
      return;
    }
    const file = new File(
      Paths.cache,
      `tune-${notes.map((n) => Math.round(n.hz)).join('-')}-${notes[0]?.ms ?? 0}.wav`,
    );
    if (!file.exists) file.write(tuneWav(notes));
    player?.remove();
    player = createAudioPlayer(file.uri);
    player.play();
  } catch {
    // Sound is a bonus: the game still shows its question.
  }
}
