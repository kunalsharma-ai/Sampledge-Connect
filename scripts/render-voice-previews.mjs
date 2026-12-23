/**
 * Makes the "hear it" clip of every voice (docs/calls.md → Voice effects) with the same engine as
 * the calls: apps/web/public/voice-effects/previews/<id>.mp3, played by the phone app. The web app
 * renders its previews live. Run it again after changing a voice or the engine. Needs ffmpeg.
 *   pnpm --filter @sampledge/contracts build && node scripts/render-voice-previews.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { VoiceEngine } from '../apps/web/public/voice-effects/voice-engine.js';
import { VOICE_PRESETS, voiceDsp } from '../packages/contracts/dist/index.js';

const RATE = 48000;
const dir = fileURLToPath(new URL('../apps/web/public/voice-effects/', import.meta.url));
const out = `${dir}previews/`;
mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (f.endsWith('.mp3')) rmSync(out + f);

const ffmpeg = (args, input) =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 });
const raw = ffmpeg(['-i', `${dir}sample.mp3`, '-f', 'f32le', '-ac', '1', '-ar', `${RATE}`, '-']);
const speech = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));

for (const p of VOICE_PRESETS) {
  // Room for the echo or reverb to fade out.
  const long = p.settings.echo > 0 || p.settings.reverb > 0;
  const x = new Float32Array(speech.length + RATE * (long ? 1.2 : 0.2));
  x.set(speech);
  const y = new Float32Array(x.length);
  const engine = new VoiceEngine(RATE);
  engine.setParams(voiceDsp(p.settings), true);
  for (let i = 0; i < x.length; i += 128)
    engine.process(x.subarray(i, i + 128), y.subarray(i, i + 128));
  ffmpeg(
    ['-f', 'f32le', '-ar', `${RATE}`, '-ac', '1', '-i', '-', '-b:a', '64k', `${out}${p.id}.mp3`],
    Buffer.from(y.buffer),
  );
}
console.log(`${VOICE_PRESETS.length} clips in ${out}`);
