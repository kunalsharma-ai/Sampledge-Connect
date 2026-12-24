import { Logger } from '@nestjs/common';
import { countFailure } from './jobs.js';

/**
 * A rejected promise nobody handled ends a Node process. When Redis goes away, ioredis'
 * automatic pipelining leaves such a promise behind although our own code handles the error,
 * so a short cache interruption used to stop the whole API. It is logged with its stack and counted (System health → Background jobs: `unhandled`)
 * instead. Uncaught exceptions still end the process: the state after one can't be trusted.
 */
export function keepRunning() {
  const log = new Logger('Unhandled');
  let last = 0;
  process.on('unhandledRejection', (reason) => {
    countFailure('unhandled');
    // An interruption can reject hundreds at once; one stack a second is enough to find it.
    if (Date.now() - last < 1000) return;
    last = Date.now();
    log.error(reason instanceof Error ? (reason.stack ?? reason.message) : String(reason));
  });
}
