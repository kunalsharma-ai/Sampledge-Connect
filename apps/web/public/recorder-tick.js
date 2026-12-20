// Steady tick for the call recorder's picture (lib/call-recorder.ts). Browsers slow page timers
// to once a second in background tabs; a worker's timers keep their pace, so a recording made
// while the call tab is hidden still gets 15 pictures a second. Message: interval in ms (0 stops).
let timer = null;
self.onmessage = (e) => {
  if (timer) clearInterval(timer);
  timer = null;
  const ms = Number(e.data);
  if (ms > 0) timer = setInterval(() => self.postMessage(0), ms);
};
