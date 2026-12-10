'use client';
import * as React from 'react';

const DELAY_MS = 300;

/**
 * The label to show for an icon-only control, or null. A control qualifies when it has an
 * accessible name (aria-label) but no visible text, and isn't already a Tooltip trigger (those
 * carry Radix's data-state) or using the browser's own title tooltip.
 */
export function iconLabel(el: Element): string | null {
  const label = el.getAttribute('aria-label')?.trim();
  if (!label || el.hasAttribute('title')) return null;
  if (el.hasAttribute('data-state') || el.parentElement?.hasAttribute('data-state')) return null;
  if (el.hasAttribute('data-no-auto-tooltip')) return null;
  if ((el.textContent ?? '').replace(/\s+/g, '').length > 2) return null;
  if (!el.querySelector('svg, img')) return null;
  return label;
}

/**
 * Shows a tooltip with the name of any icon-only button or link on hover or keyboard focus,
 * so every icon across the app (chat toolbars, message actions, headers, panels) says what it
 * does without each one being wrapped by hand. Controls with their own Tooltip keep it.
 */
export function AutoTooltips() {
  const [tip, setTip] = React.useState<{
    text: string;
    x: number;
    y: number;
    below: boolean;
  } | null>(null);
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let current: Element | null = null;
    const hide = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      current = null;
      setTip(null);
    };
    const show = (el: Element) => {
      const text = iconLabel(el);
      if (!text) return;
      current = el;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (current !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const below = r.top < 40;
        setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below });
      }, DELAY_MS);
    };
    const over = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.('button, a, [role="button"]');
      if (el === current) return;
      hide();
      if (el) show(el);
    };
    const focus = (e: FocusEvent) => {
      const el = e.target as Element;
      if (el.matches?.(':focus-visible')) show(el);
    };
    document.addEventListener('pointerover', over, true);
    document.addEventListener('focusin', focus, true);
    document.addEventListener('focusout', hide, true);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      hide();
      document.removeEventListener('pointerover', over, true);
      document.removeEventListener('focusin', focus, true);
      document.removeEventListener('focusout', hide, true);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);
  if (!tip) return null;
  return (
    <div
      role="tooltip"
      style={{
        left: Math.min(Math.max(tip.x, 8), window.innerWidth - 8),
        top: tip.y,
        transform: `translate(-50%, ${tip.below ? '0' : '-100%'})`,
      }}
      className="pointer-events-none fixed z-[95] max-w-64 rounded-sm border border-border bg-surface-raised px-2 py-1 text-meta text-text shadow-md animate-[sc-fade-in_var(--sc-duration-fast)_var(--sc-ease-standard)]"
    >
      {tip.text}
    </div>
  );
}
