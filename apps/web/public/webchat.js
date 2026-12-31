/*
 * Website chat (docs/website-chat.md). A business pastes one line in its website:
 *   <script src="https://<SampConnect>/webchat.js" data-chat="…" async></script>
 * The button and the chat run in a frame on SampConnect's own address, so this page can't read what
 * visitors write. Only the websites named in Business → Website Chat may show the frame.
 * window.SampConnectChat.open() and .close() do what the button does.
 */
(() => {
  'use strict';
  const script = document.currentScript;
  const key = script && script.dataset.chat;
  if (!key || window.SampConnectChat) return;
  const base = new URL(script.src).origin;
  const frame = document.createElement('iframe');
  let ready = false;
  let wanted = null;
  const send = (m) => frame.contentWindow && frame.contentWindow.postMessage(m, base);
  const want = (open) => {
    wanted = open;
    if (ready) send({ type: 'webchat:open', open });
  };
  window.SampConnectChat = { open: () => want(true), close: () => want(false) };

  frame.src = `${base}/w/${encodeURIComponent(key)}?embed=1`;
  frame.title = 'Chat';
  frame.allow = 'clipboard-write';
  frame.setAttribute('allowtransparency', 'true');
  // Hidden until the chat says it is there: a switched-off chat never leaves an empty box.
  frame.style.cssText =
    'position:fixed;bottom:0;right:0;width:0;height:0;border:0;z-index:2147483000;visibility:hidden;background:transparent;color-scheme:light;max-width:100vw;max-height:100vh';

  let last = null;
  const fit = (m) => {
    const phone = innerWidth <= 560;
    const s = frame.style;
    const left = m.side === 'left';
    s.left = left ? '0' : 'auto';
    s.right = left ? 'auto' : '0';
    s.width = m.open && phone ? '100vw' : `${Number(m.width) || 0}px`;
    s.height = m.open && phone ? '100%' : `${Number(m.height) || 0}px`;
    s.visibility = 'visible';
    send({ type: 'webchat:full', full: phone });
  };
  addEventListener('resize', () => last && fit(last));
  addEventListener('message', (e) => {
    if (e.origin !== base || e.source !== frame.contentWindow || !e.data) return;
    if (e.data.type !== 'webchat:size') return;
    last = e.data;
    fit(last);
    if (!ready) {
      ready = true;
      send({ type: 'webchat:page', page: location.origin + location.pathname });
      if (wanted !== null) send({ type: 'webchat:open', open: wanted });
    }
  });
  const add = () => document.body.append(frame);
  if (document.body) add();
  else addEventListener('DOMContentLoaded', add);
})();
