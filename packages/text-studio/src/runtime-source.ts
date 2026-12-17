/**
 * The studio runtime as one script, for the phone app's WebView. `pnpm build` replaces this
 * placeholder in dist with the bundled runtime (scripts/build-runtime.mjs).
 */
export const STUDIO_RUNTIME_JS: string = '';

/** The WebView page: a full-bleed studio host, then the runtime. */
export function studioRuntimeHtml(js: string = STUDIO_RUNTIME_JS): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}#studio{width:100%}</style></head><body><div id="studio"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
}
