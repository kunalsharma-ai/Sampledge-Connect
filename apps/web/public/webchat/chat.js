/*
 * The visitor's side of Website Chat (docs/website-chat.md): the button and the chat inside the
 * frame that webchat.js adds, or the whole page when opened as a link. Plain JavaScript on purpose:
 * it loads on other people's websites. Everything shown is set as text, never as HTML.
 */
(() => {
  'use strict';
  const root = document.documentElement;
  const { key, api } = document.body.dataset;
  const embed = window.parent !== window;
  const base = `${api}/v1/webchat/${encodeURIComponent(key)}`;
  const STORE = `webchat:${key}`;

  // ─── this browser's key ───────────────────────────────────────────────
  let mine = {};
  try {
    mine = JSON.parse(localStorage.getItem(STORE) || '{}') || {};
  } catch {
    /* storage is blocked: the chat lasts as long as the page */
  }
  const keep = (patch) => {
    mine = { ...mine, ...patch };
    try {
      localStorage.setItem(STORE, JSON.stringify(mine));
    } catch {
      /* see above */
    }
  };
  const newSecret = () =>
    btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  if (!mine.secret) keep({ secret: newSecret(), started: false });
  const uuid = () =>
    crypto.randomUUID
      ? crypto.randomUUID()
      : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
          (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16),
        );

  async function call(method, path, body) {
    let res;
    try {
      res = await fetch(base + path, {
        method,
        headers: { 'content-type': 'application/json', 'x-webchat-visitor': mine.secret },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new Error('No connection. Please try again.');
    }
    const data = await res.json().catch(() => null);
    if (res.ok) return data;
    const e = new Error(
      (data && data.error && data.error.message) || 'Something went wrong. Please try again.',
    );
    e.status = res.status;
    throw e;
  }

  // ─── small DOM helpers ────────────────────────────────────────────────
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, '');
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
    n.append(...kids.filter((x) => x != null));
    return n;
  };
  const icon = (d) => {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    for (const [k, v] of Object.entries({
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    }))
      s.setAttribute(k, v);
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    s.append(p);
    return s;
  };
  const CHAT = 'M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 21l2-5.8A8.4 8.4 0 1 1 21 11.5Z';
  const CLOSE = 'M18 6 6 18M6 6l12 12';
  const DOTS = 'M12 5h.01M12 12h.01M12 19h.01';
  const SEND = 'M12 19V5M5 12l7-7 7 7';

  let cfg = null;
  let open = !embed;
  let thread = null; // what the server last said
  let sending = null; // { clientMessageId, text, optionId, error }
  let page = embed ? undefined : location.origin + location.pathname;
  let skipped = !!mine.skipped;
  let busy = false;
  let ui = null;

  const tell = (m) => embed && window.parent.postMessage(m, '*'); // sizes only, nothing private

  function size() {
    if (!ui) return;
    const label = ui.launch.getBoundingClientRect();
    tell({
      type: 'webchat:size',
      open,
      side: cfg.position,
      width: open ? 420 : Math.ceil(label.width) + 34,
      height: open ? 680 : 96,
    });
  }

  function look() {
    root.style.setProperty('--brand', cfg.color);
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(cfg.color.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    root.style.setProperty('--on-brand', light > 0.3 ? '#0f172a' : '#ffffff');
    const media = matchMedia('(prefers-color-scheme: dark)');
    const dark = () =>
      root.toggleAttribute(
        'data-dark',
        cfg.theme === 'dark' || (cfg.theme === 'auto' && media.matches),
      );
    dark();
    media.addEventListener('change', dark);
  }

  function build() {
    look();
    document.title = cfg.title;
    document.body.className = `${embed ? '' : 'page '}${cfg.position}`;
    const launch = el(
      'button',
      {
        class: 'launch',
        type: 'button',
        'aria-label': `${cfg.launcher || 'Chat'}: ${cfg.businessName}`,
        onclick: () => show(true),
      },
      icon(CHAT),
      cfg.launcher ? el('span', {}, cfg.launcher) : null,
    );
    const count = el('span', { class: 'count', hidden: true });
    launch.append(count);
    const log = el('ol', { class: 'log', 'aria-live': 'polite', 'aria-label': 'Messages' });
    const text = el('textarea', {
      rows: 1,
      maxlength: 2000,
      placeholder: 'Write a message…',
      'aria-label': 'Write a message',
      oninput: () => {
        text.style.height = 'auto';
        text.style.height = `${text.scrollHeight + 2}px`;
      },
      onkeydown: (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          write();
        }
      },
    });
    const go = el(
      'button',
      { type: 'button', 'aria-label': 'Send', onclick: () => write() },
      icon(SEND),
    );
    const menu = el('div', { class: 'menu', hidden: true });
    const more = el(
      'button',
      {
        type: 'button',
        'aria-label': 'More',
        onclick: () => {
          menu.hidden = !menu.hidden;
          if (!menu.hidden) fillMenu();
        },
      },
      icon(DOTS),
    );
    const subtitle = el('p');
    const panel = el(
      'section',
      { class: 'panel', role: embed ? 'dialog' : null, 'aria-label': cfg.title, hidden: true },
      el(
        'header',
        {},
        cfg.logo ? el('img', { src: api + cfg.logo, alt: '' }) : null,
        el('div', { class: 'who' }, el('h1', {}, cfg.title), subtitle),
        more,
        embed
          ? el(
              'button',
              {
                type: 'button',
                class: 'shut',
                'aria-label': 'Close the chat',
                onclick: () => show(false),
              },
              icon(CLOSE),
            )
          : null,
      ),
      menu,
      log,
      el('div', { id: 'form' }),
      el('div', { class: 'write' }, text, go),
      el('footer', {}, 'Chat by SampConnect'),
    );
    document.body.replaceChildren(launch, panel);
    ui = {
      launch,
      count,
      panel,
      log,
      text,
      go,
      menu,
      subtitle,
      form: panel.querySelector('#form'),
    };
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!menu.hidden) menu.hidden = true;
      else if (embed && open) show(false);
    });
    document.addEventListener('click', (e) => {
      if (!menu.hidden && !menu.contains(e.target) && !more.contains(e.target)) menu.hidden = true;
    });
  }

  function show(on) {
    open = on || !embed;
    ui.panel.hidden = !open;
    ui.launch.hidden = open;
    size();
    draw();
    if (open) {
      if (embed) ui.text.focus({ preventScroll: true });
      poll(true);
    } else ui.launch.focus({ preventScroll: true });
  }

  // ─── what is on screen ────────────────────────────────────────────────
  const linkUrl = (u) => (/^https?:\/\//i.test(u) ? u : null);

  function bubble(m) {
    return el(
      'li',
      { class: m.from },
      m.from === 'team' ? el('div', { class: 'by' }, m.name || cfg.businessName) : null,
      el('div', { class: 'bubble' }, m.text),
      m.links && m.links.some((l) => linkUrl(l.url))
        ? el(
            'div',
            { class: 'links' },
            ...m.links
              .filter((l) => linkUrl(l.url))
              .map((l) =>
                el('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer' }, l.label),
              ),
          )
        : null,
    );
  }

  let drawn = '';
  function draw() {
    if (!ui) return;
    const messages =
      thread && thread.messages.length
        ? thread.messages
        : cfg.welcome.map((w) => ({ from: 'bot', ...w }));
    const state = thread ? thread.state : cfg.bot ? 'bot' : 'waiting';
    const online = thread ? thread.online : cfg.online;
    const seen = mine.seen || '';
    const fresh = thread
      ? thread.messages.filter((m) => m.from !== 'visitor' && m.at > seen).length
      : 0;
    ui.count.hidden = open || !fresh;
    ui.count.textContent = fresh > 9 ? '9+' : String(fresh);
    // Only SampConnect's own website hears how many, for the dot on its support button.
    if (embed) window.parent.postMessage({ type: 'webchat:fresh', fresh: open ? 0 : fresh }, location.origin); // prettier-ignore
    ui.launch.setAttribute(
      'aria-label',
      `Open the chat with ${cfg.businessName}${fresh ? `, ${fresh} new` : ''}`,
    );
    if (!open) return;
    const last = thread && thread.messages.at(-1);
    if (last && last.at > seen) keep({ seen: last.at });
    ui.subtitle.textContent =
      thread && thread.account
        ? `You are ${thread.account.name}`
        : online || state === 'bot'
          ? cfg.subtitle
          : 'Away at the moment';

    const print = JSON.stringify([messages, state, online, sending, busy]);
    if (print !== drawn) {
      drawn = print;
      const rows = messages.map(bubble);
      if (sending)
        rows.push(
          el(
            'li',
            { class: 'visitor' },
            el('div', { class: 'bubble' }, sending.text),
            el(
              'div',
              { class: sending.error ? 'meta bad' : 'meta' },
              sending.error ? `${sending.error} ` : 'Sending…',
              sending.error
                ? el('button', { type: 'button', onclick: () => push() }, 'Send again')
                : null,
            ),
          ),
        );
      const ask = messages.at(-1);
      if (
        !sending &&
        ask &&
        ask.from === 'bot' &&
        ask.options &&
        ask.options.length &&
        state !== 'human' &&
        state !== 'waiting'
      )
        rows.push(
          el(
            'li',
            { class: 'options' },
            ...ask.options.map((o) =>
              el(
                'button',
                {
                  type: 'button',
                  disabled: busy,
                  onclick: () => push({ text: o.label, optionId: o.id }),
                },
                o.label,
              ),
            ),
          ),
        );
      const says =
        state === 'done'
          ? 'This chat is finished. Write again at any time.'
          : state === 'waiting' && thread && thread.messages.length
            ? online
              ? 'We will answer you right here.'
              : cfg.offlineText
            : state !== 'bot' && !online
              ? cfg.offlineText
              : null;
      if (says) rows.push(el('li', { class: 'note' }, says));
      ui.log.replaceChildren(...rows);
      ui.log.scrollTop = ui.log.scrollHeight;
    }
    drawForm(state);
  }

  /** Name and email, when the business wants them and a person is to answer. */
  function drawForm(state) {
    const known = thread && (thread.account || thread.details.email);
    const before = !thread && !cfg.bot && cfg.details === 'required';
    const wanted =
      !known &&
      ((thread && thread.needDetails) || before) &&
      !(cfg.details === 'optional' && skipped);
    const must = wanted && cfg.details === 'required';
    ui.text.disabled = ui.go.disabled = !!must;
    if (!wanted) return ui.form.replaceChildren();
    if (ui.form.firstChild) return; // being filled in
    const f = (name, label, type, more = {}) =>
      el('input', { name, type, placeholder: label, 'aria-label': label, ...more });
    const note = el('p', { class: 'bad', role: 'alert', hidden: true });
    ui.form.append(
      el(
        'form',
        {
          class: 'form',
          onsubmit: async (e) => {
            e.preventDefault();
            const d = Object.fromEntries([...new FormData(e.target)].filter(([, v]) => v));
            note.hidden = true;
            try {
              if (thread) apply(await call('PUT', '/details', d));
              else mine.details = d; // sent with the first message
              ui.form.replaceChildren();
              ui.text.disabled = ui.go.disabled = false;
              ui.text.focus();
              if (thread) draw();
            } catch (err) {
              note.textContent = err.message;
              note.hidden = false;
            }
          },
        },
        el(
          'p',
          {},
          must
            ? 'Please tell us who you are, so we can help you:'
            : 'So we can reach you if you leave this page:',
        ),
        f('name', 'Your name', 'text', { required: true, maxlength: 120, autocomplete: 'name' }),
        f('email', 'Email address', 'email', {
          required: true,
          maxlength: 254,
          autocomplete: 'email',
        }),
        cfg.categories.length
          ? el(
              'select',
              { name: 'category', 'aria-label': 'What is it about?' },
              el('option', { value: '' }, 'What is it about?'),
              ...cfg.categories.map((c) => el('option', { value: c }, c)),
            )
          : null,
        note,
        el(
          'div',
          { class: 'row' },
          must
            ? null
            : el(
                'button',
                {
                  type: 'button',
                  class: 'plain',
                  onclick: () => {
                    skipped = true;
                    keep({ skipped: true });
                    ui.form.replaceChildren();
                  },
                },
                'Not now',
              ),
          el('button', { type: 'submit', class: 'primary' }, 'Save'),
        ),
      ),
    );
    if (state) ui.log.scrollTop = ui.log.scrollHeight;
  }

  function fillMenu() {
    const item = (label, fn) =>
      el(
        'button',
        {
          type: 'button',
          onclick: () => {
            ui.menu.hidden = true;
            fn();
          },
        },
        label,
      );
    ui.menu.replaceChildren(
      ...[
        thread && thread.account ? null : item('Continue with my SampConnect account', connect),
        item('End chat on this device', leave),
      ].filter(Boolean),
    );
  }

  // ─── talking to the server ────────────────────────────────────────────
  function apply(t) {
    if (!t || t.same) return false;
    thread = t;
    if (!mine.started) keep({ started: true });
    return true;
  }

  function write() {
    const text = ui.text.value.trim();
    if (!text || busy || ui.text.disabled) return;
    ui.text.value = '';
    ui.text.style.height = 'auto';
    push({ text });
  }

  /** Sends a new message, or (without one) the failed message again. */
  async function push(m) {
    if (busy) return;
    if (m) sending = { clientMessageId: uuid(), ...m };
    if (!sending) return;
    sending.error = null;
    busy = true;
    draw();
    const { error: _error, ...body } = sending;
    try {
      const { details, ...rest } = mine;
      apply(await call('POST', '/messages', { ...body, page, ...(details ? { details } : {}) }));
      mine = rest;
      keep({ started: true });
      sending = null;
    } catch (e) {
      sending.error = e.message;
    }
    busy = false;
    draw();
    plan(true);
  }

  let timer = 0;
  let quiet = 0;
  function plan(reset) {
    clearTimeout(timer);
    if (reset) quiet = 0;
    if (!mine.started || document.hidden) return;
    // Often while they wait for an answer, seldom once nothing happens any more.
    const first = open ? (thread && thread.state === 'bot' ? 8 : 3) : 20;
    timer = setTimeout(() => poll(), Math.min(first * 1.25 ** quiet, open ? 20 : 90) * 1000);
  }
  async function poll(force) {
    clearTimeout(timer);
    if (!mine.started || busy) return;
    try {
      const v = !force && thread ? encodeURIComponent(thread.v) : '';
      const changed = apply(await call('GET', `/messages?v=${v}${open ? '&seen=1' : ''}`));
      quiet = changed ? 0 : quiet + 1;
      if (changed) draw();
    } catch (e) {
      // The chat is over (ended elsewhere or too old): start afresh.
      if (e.status === 404) {
        fresh();
        return draw();
      }
      quiet += 2;
    }
    plan();
  }
  document.addEventListener('visibilitychange', () =>
    document.hidden ? clearTimeout(timer) : poll(),
  );

  function fresh() {
    thread = null;
    sending = null;
    skipped = false;
    mine = {};
    keep({ secret: newSecret(), started: false });
  }
  async function leave() {
    if (mine.started) await call('POST', '/leave').catch(() => undefined);
    fresh();
    ui.form.replaceChildren();
    draw();
  }

  /** SampConnect asks in its own window; it hands a one-time code back to this chat only. */
  function connect() {
    window.open(
      `/w/${encodeURIComponent(key)}/connect`,
      'webchat-connect',
      'popup,width=460,height=680',
    );
  }
  addEventListener('message', async (e) => {
    const m = e.data;
    if (!m) return;
    if (e.origin === location.origin && m.type === 'webchat:code' && typeof m.code === 'string') {
      try {
        apply(await call('POST', '/link', { code: m.code }));
        ui.form.replaceChildren();
        draw();
        plan(true);
      } catch (err) {
        ui.log.append(el('li', { class: 'note bad' }, err.message));
      }
      return;
    }
    if (!embed || e.source !== window.parent) return;
    if (m.type === 'webchat:page' && typeof m.page === 'string') page = m.page.slice(0, 500);
    if (m.type === 'webchat:full') {
      document.body.classList.toggle('full', !!m.full);
      document.body.classList.toggle('bare', !!m.bare); // the page around has its own close button
    }
    if (m.type === 'webchat:open' && ui) show(!!m.open);
  });

  call('GET', '')
    .then((c) => {
      cfg = c;
      build();
      if (embed) {
        size();
        if (document.fonts) document.fonts.ready.then(size);
        poll(true);
      } else show(true);
    })
    .catch((e) => {
      if (embed) return; // the frame stays hidden
      document.body.className = 'page';
      document.body.replaceChildren(
        el('p', { class: 'gone' }, e.status === 404 ? 'This chat is not available.' : e.message),
      );
    });
})();
