import { answer, type BotAsk } from './game-bot';

self.onmessage = (e: MessageEvent<{ id: number; ask: BotAsk }>) =>
  self.postMessage({ id: e.data.id, move: answer(e.data.ask) });
