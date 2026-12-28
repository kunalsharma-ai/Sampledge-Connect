/*
 * SampConnect in a client's own app (docs/client-apps.md). The client pastes one line:
 *   <script src="https://<SampConnect>/chat.js" data-client="…" defer></script>
 * It adds a chat button to the page. The chat itself runs in a frame on SampConnect's own address, so this page can't
 * read anyone's messages. The button only appears once SampConnect recognised this address.
 * With data-sign-in="/your/path" the app signs its people in by itself: that path answers { code, userId } from
 * POST /api/v1/client-apps/launch, called by the client's own server.
 */
(() => {
  'use strict';
  const script = document.currentScript;
  const id = script && script.dataset.client;
  if (!id || window.SampConnect) return;
  const base = new URL(script.src).origin;
  const signIn = script.dataset.signIn || '';
  const api = (window.SampConnect = { open: () => show(true), close: () => show(false) });

  const css = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
    button { font: inherit; cursor: pointer; border: 0; }
    button:focus-visible { outline: 3px solid #5b8cff; outline-offset: 2px; }
    [hidden] { display: none !important; }
    .fab { position: fixed; right: 20px; bottom: 20px; width: 60px; height: 60px; padding: 7px; border-radius: 50%;
      background: #fff; box-shadow: 0 8px 24px rgb(15 23 42 / .28); transition: transform .18s; }
    .fab:hover { transform: scale(1.06); }
    .fab img { width: 100%; height: 100%; display: block; border-radius: 50%; }
    .count { position: absolute; top: -4px; right: -4px; min-width: 22px; height: 22px; padding: 0 6px;
      border-radius: 11px; background: #d92d3a; color: #fff; font-size: 12px; font-weight: 700; line-height: 22px; }
    .panel { position: fixed; right: 20px; bottom: 92px; width: min(420px, calc(100vw - 40px));
      height: min(680px, calc(100vh - 112px)); border-radius: 16px; overflow: hidden; display: flex;
      flex-direction: column; background: #0f6b4f; box-shadow: 0 18px 60px rgb(15 23 42 / .35);
      visibility: hidden; opacity: 0; transform: translateY(12px); transition: opacity .18s, transform .18s, visibility .18s; }
    .panel.on { visibility: visible; opacity: 1; transform: none; }
    .panel.big { width: calc(100vw - 40px); height: calc(100vh - 112px); }
    .bar { display: flex; align-items: center; gap: 4px; height: 44px; padding: 0 6px 0 14px; color: #fff;
      font-size: 15px; font-weight: 600; flex: none; }
    .bar span { flex: 1; }
    .bar button { width: 36px; height: 36px; border-radius: 9px; background: transparent; color: #fff; font-size: 17px; }
    .bar button:hover { background: rgb(255 255 255 / .16); }
    .bar .full { width: auto; height: 30px; margin-right: 4px; padding: 0 11px; background: #fff; color: #0f6b4f;
      font-size: 13px; font-weight: 600; white-space: nowrap; }
    .bar .full:hover { background: #e7f5ef; }
    iframe { flex: 1; width: 100%; border: 0; background: #fff; }
    .card { position: fixed; right: 20px; bottom: 92px; width: min(320px, calc(100vw - 40px)); padding: 12px 16px;
      text-align: left; border-radius: 14px; background: #fff; color: #0f172a; box-shadow: 0 12px 36px rgb(15 23 42 / .28); }
    .card b, .card i { display: block; font-size: 14px; font-style: normal; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .card i { margin-top: 2px; color: #475569; }
    @media (max-width: 560px) {
      .panel, .panel.big { inset: 0; width: 100%; height: 100%; border-radius: 0; }
      .size, .panel.on ~ .fab { display: none; }
    }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }`;

  let ui = null;
  let ready = false;
  let wanted = false;
  let shown = false;

  function show(on) {
    wanted = on;
    if (!ui || !ready || on === shown) return;
    shown = on;
    ui.panel.classList.toggle('on', on);
    ui.panel.inert = !on;
    ui.fab.setAttribute('aria-expanded', String(on));
    ui.card.hidden = true;
    send({ type: 'sampconnect:shown', shown: on });
    (on ? ui.frame : ui.fab).focus();
  }
  function send(message) {
    ui.frame.contentWindow.postMessage(message, base);
  }

  function build() {
    const host = document.createElement('div');
    host.id = 'sampconnect-chat';
    host.style.cssText = 'position:fixed;z-index:2147483000;width:0;height:0;right:0;bottom:0';
    const root = host.attachShadow({ mode: 'open' });
    const el = (tag, props, ...kids) => {
      const n = Object.assign(document.createElement(tag), props);
      n.append(...kids);
      return n;
    };
    const count = el('span', { className: 'count', hidden: true });
    const fab = el(
      'button',
      { className: 'fab', type: 'button', hidden: true, onclick: () => show(!shown) },
      el('img', { src: `${base}/icon.svg`, alt: '' }),
      count,
    );
    fab.setAttribute('aria-label', 'Chat');
    fab.setAttribute('aria-expanded', 'false');
    const frame = el('iframe', {
      title: 'Chat',
      allow:
        'camera; microphone; display-capture; fullscreen; autoplay; clipboard-read; clipboard-write; speaker-selection',
      src: `${base}/embed/${encodeURIComponent(id)}${signIn ? '?auto=1' : ''}`,
    });
    const size = el('button', { className: 'size', type: 'button', textContent: '⤢' });
    size.setAttribute('aria-label', 'Larger or smaller');
    size.onclick = () => panel.classList.toggle('big');
    // The person's own SampConnect in a tab, with their own sign-in: this page never holds it.
    const full = el('button', {
      className: 'full',
      type: 'button',
      hidden: true,
      textContent: 'Open full SampConnect ↗',
      onclick: () =>
        window.open(`${base}/open-full/${encodeURIComponent(id)}`, '_blank', 'noopener'),
    });
    const close = el('button', { type: 'button', textContent: '✕', onclick: () => show(false) });
    close.setAttribute('aria-label', 'Close chat');
    const panel = el(
      'div',
      { className: 'panel', inert: true },
      el('div', { className: 'bar' }, el('span', { textContent: 'Chat' }), full, size, close),
      frame,
    );
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Chat');
    const card = el('button', { className: 'card', type: 'button', hidden: true });
    root.append(el('style', { textContent: css }), panel, card, fab);
    root.addEventListener('keydown', (e) => e.key === 'Escape' && show(false));
    document.body.append(host);
    ui = { fab, frame, panel, count, card, full };
    waitForFrame(4);
  }

  /** A connection made a moment ago reaches SampConnect's web server within a minute: try again until then. */
  function waitForFrame(tries) {
    setTimeout(() => {
      if (ready) return;
      if (tries > 1) {
        // eslint-disable-next-line no-self-assign
        ui.frame.src = ui.frame.src;
        return waitForFrame(tries - 1);
      }
      console.warn(
        `SampConnect chat did not open on ${location.origin}. Check that this is the web address saved for this app in the SampConnect Console, that the app is switched on there, and that this page's Content-Security-Policy allows ${base} in frame-src.`,
      );
    }, 20000);
  }

  async function code() {
    let ticket = null;
    try {
      // Only this app's own server can answer who is signed in to it.
      const url = new URL(signIn, location.href);
      if (url.origin !== location.origin) throw new Error('data-sign-in must be on this site');
      const r = await fetch(url, { method: 'POST', credentials: 'same-origin' });
      if (r.ok) ticket = await r.json();
      else console.warn(`SampConnect: ${url.pathname} answered ${r.status}`);
    } catch (e) {
      console.warn('SampConnect: automatic sign-in failed.', e);
    }
    send({ type: 'sampconnect:code', ticket });
  }

  let hide = 0;
  function notify(d) {
    if (shown || typeof d.id !== 'string') return;
    const { card } = ui;
    const line = (tag, text) =>
      Object.assign(document.createElement(tag), { textContent: String(text || '') });
    card.replaceChildren(line('b', d.title), line('i', d.body));
    card.hidden = false;
    card.onclick = () => {
      show(true);
      send({ type: 'sampconnect:open', id: d.id });
    };
    clearTimeout(hide);
    hide = setTimeout(() => (card.hidden = true), d.kind === 'call' ? 30000 : 6000);
  }

  window.addEventListener('message', (e) => {
    if (!ui || e.origin !== base || e.source !== ui.frame.contentWindow) return;
    const d = e.data || {};
    if (d.type === 'sampconnect:frame-ready') {
      ready = true;
      ui.fab.hidden = false;
      ui.full.hidden = !d.full;
      if (wanted) show(true);
    } else if (d.type === 'sampconnect:ready') {
      send({ type: 'sampconnect:shown', shown });
    } else if (d.type === 'sampconnect:need-code') {
      void code();
    } else if (d.type === 'sampconnect:unread') {
      const n = Number(d.count) || 0;
      ui.count.hidden = n < 1;
      ui.count.textContent = n > 99 ? '99+' : String(n);
      ui.fab.setAttribute('aria-label', n ? `Chat, ${n} unread` : 'Chat');
    } else if (d.type === 'sampconnect:notify') {
      notify(d);
    }
  });

  if (document.body) build();
  else document.addEventListener('DOMContentLoaded', build);
  Object.freeze(api);
})();
