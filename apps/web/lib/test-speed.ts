/** Fixed arithmetic, like the audio engines do: how fast this machine is right now. */
function reference(): number {
  let x = 0.5;
  let low = 0;
  for (let i = 0; i < 2_000_000; i++) {
    low += 0.01 * (Math.sin(x) - low);
    x = low * 0.7 + (i & 1023) / 1024;
  }
  return x;
}
/** What the reference takes on an ordinary computer with nothing else running. */
const REFERENCE_MS = 30;

const time = (work: () => unknown) => {
  const t0 = performance.now();
  work();
  return performance.now() - t0;
};

/**
 * Milliseconds `work` takes, as on an ordinary computer: the build machine runs every test
 * suite at once and can be three times slower one day than the next, so its own speed is
 * measured in between and taken out. The fastest of ten counts, because single runs get paused.
 */
export function speedOf(work: () => unknown): number {
  let ms = Infinity;
  let ref = Infinity;
  for (let i = 0; i < 10; i++) {
    ref = Math.min(ref, time(reference));
    ms = Math.min(ms, time(work));
  }
  return (ms * REFERENCE_MS) / ref;
}
