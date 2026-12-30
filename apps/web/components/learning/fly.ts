/**
 * What somebody keeps flies to where it can be found again (docs/learning-hub.md → My Notes): the
 * menu entry of My Notes where it is on screen, else the notepad's button. Decoration only.
 */
const seen = (q: string) =>
  [...document.querySelectorAll<HTMLElement>(q)].find((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; // prettier-ignore
  });
export interface Spot {
  x: number;
  y: number;
}
export const middleOf = (e: Element | null | undefined): Spot | null => {
  const r = e?.getBoundingClientRect();
  return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};

export function flyToNotes(from: Spot | null, ink = 'yellow') {
  if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // In full screen the menu is hidden behind the book.
  const whole = document.fullscreenElement;
  const goal =
    (whole ? undefined : seen('[data-section-item="my-notes"]')) ??
    seen('[data-testid="reader-notes"], [data-testid="pages-notes"]');
  const to = middleOf(goal);
  if (!goal || !to) return;
  const card = document.createElement('span');
  card.className = 'lh-fly';
  card.dataset.ink = ink;
  card.setAttribute('aria-hidden', 'true');
  card.style.left = `${from.x}px`;
  card.style.top = `${from.y}px`;
  (whole ?? document.body).append(card);
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const at = (x: number, y: number, more: string) => `translate(-50%, -50%) translate(${x}px, ${y}px) ${more}`; // prettier-ignore
  const run = card.animate(
    [
      { transform: at(0, 0, 'scale(0.4) rotate(-8deg)'), opacity: 0 },
      { transform: at(0, -14, 'scale(1.15) rotate(4deg)'), opacity: 1, offset: 0.25 },
      { transform: at(dx * 0.55, dy * 0.45 - 60, 'scale(0.9) rotate(-10deg)'), opacity: 1, offset: 0.65 }, // prettier-ignore
      { transform: at(dx, dy, 'scale(0.25) rotate(12deg)'), opacity: 0.6 },
    ],
    { duration: 850, easing: 'cubic-bezier(0.45, 0.05, 0.3, 1)' },
  );
  const end = () => card.remove();
  run.addEventListener('cancel', end);
  run.addEventListener('finish', () => {
    end();
    goal.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }],
      { duration: 320, easing: 'ease-out' },
    );
  });
}
