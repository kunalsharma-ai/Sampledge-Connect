/**
 * The boards as one script, for the phone app's WebView. `pnpm build` replaces this placeholder
 * in dist with the bundled runtime (scripts/build-runtime.mjs).
 */
export const BOARD_RUNTIME_JS: string = '';

/** The WebView page: the board's host, then the runtime. */
export function boardRuntimeHtml(js: string = BOARD_RUNTIME_JS): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden;font-family:system-ui,-apple-system,Roboto,sans-serif}#board{padding:2px 2px 8px}</style></head><body><div id="board"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
}
