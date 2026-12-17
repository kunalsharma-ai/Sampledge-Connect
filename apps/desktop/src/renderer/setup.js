// "Connect to your server" page. Talks to the app only through window.setup (preload/setup.ts).
const $ = (id) => document.getElementById(id);
const form = $('form');
const input = $('url');
const go = $('go');
const error = $('error');

window.setup.current().then((cur) => {
  if (cur?.serverUrl) input.value = cur.serverUrl;
  if (cur?.error) {
    $('banner').textContent = cur.error;
    $('banner').hidden = false;
    go.textContent = cur.serverUrl ? 'Try again' : 'Connect';
  }
  input.focus();
  input.select();
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  error.textContent = '';
  go.disabled = true;
  go.textContent = 'Checking…';
  try {
    const r = await window.setup.check(input.value);
    if (!r?.ok) {
      error.textContent = r?.reason ?? 'Could not connect.';
      return;
    }
    go.textContent = 'Opening…';
    await window.setup.save(r.origin);
  } finally {
    go.disabled = false;
    go.textContent = 'Connect';
  }
});
