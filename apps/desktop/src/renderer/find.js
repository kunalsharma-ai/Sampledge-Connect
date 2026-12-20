// Find-on-page bar (see src/main/find.ts).
const q = document.getElementById('q');
const count = document.getElementById('count');
const go = (forward) => window.finder.find(q.value, forward);
let timer = 0;
q.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(() => go(true), 120);
});
document.getElementById('bar').addEventListener('submit', (e) => {
  e.preventDefault();
  go(true);
});
q.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.shiftKey) {
    e.preventDefault();
    go(false);
  }
});
document.getElementById('prev').addEventListener('click', () => go(false));
document.getElementById('close').addEventListener('click', () => window.finder.close());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') window.finder.close();
});
window.finder.onResult(({ active, total }) => {
  count.textContent = q.value ? (total ? `${active}/${total}` : 'No matches') : '';
});
window.finder.onFocus(() => {
  q.focus();
  q.select();
  if (q.value) go(true);
});
