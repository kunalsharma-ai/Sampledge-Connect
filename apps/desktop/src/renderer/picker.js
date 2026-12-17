// Screen picker. Talks to the app only through window.picker (preload/picker.ts).
const grid = document.getElementById('grid');
const share = document.getElementById('share');
let all = [];
let kind = 'screen';
let chosen = null;

function render() {
  grid.textContent = '';
  for (const s of all.filter((x) => x.kind === kind)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'src';
    b.setAttribute('role', 'option');
    b.setAttribute('aria-pressed', String(s.id === chosen));
    const img = document.createElement('img');
    img.src = s.thumbnail;
    img.alt = '';
    const name = document.createElement('span');
    name.textContent = s.name;
    b.append(img, name);
    b.addEventListener('click', () => {
      chosen = s.id;
      share.disabled = false;
      render();
    });
    b.addEventListener('dblclick', () => window.picker.choose(s.id));
    grid.append(b);
  }
}

for (const k of ['screen', 'window']) {
  document.getElementById(`t-${k}`).addEventListener('click', () => {
    kind = k;
    document.getElementById('t-screen').setAttribute('aria-selected', String(k === 'screen'));
    document.getElementById('t-window').setAttribute('aria-selected', String(k === 'window'));
    render();
  });
}
share.addEventListener('click', () => chosen && window.picker.choose(chosen));
document.getElementById('cancel').addEventListener('click', () => window.picker.choose(null));
document.addEventListener('keydown', (e) => e.key === 'Escape' && window.picker.choose(null));

window.picker.sources().then((list) => {
  all = list;
  chosen = all.find((s) => s.kind === 'screen')?.id ?? null;
  share.disabled = !chosen;
  render();
});
