'use client';
import * as React from 'react';
import { Reorder, useDragControls } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  GripVertical,
  Paintbrush,
  RotateCcw,
} from 'lucide-react';
import { navIconId, moveItem, nextMenuOrder, type MenuOrder } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Tooltip, cn } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { useAppearance } from '@/lib/appearance';
import { customizeIcon } from '../iconverse/customize-icon';
import { SectionIcon } from '../section/section-identity';
import { menuForSide, menuOrderId, type MenuSide, type ModuleDef } from './modules';

const SIDE_LABEL: Record<MenuSide, string> = {
  work: 'Work',
  social: 'Connect',
  business: 'Business',
};

/**
 * Arrange your menu (docs/navigation.md → "Your menu order"): drag the sections of Work, Connect
 * and Business into your own order, or move them with the buttons. Every change is saved at
 * once to your account (works offline) and only changes your own menu.
 */
export function MenuOrderDialog({
  modules,
  isAdmin,
  startSide,
  onClose,
}: {
  /** Every section this person may see, on all sides. */
  modules: ModuleDef[];
  isAdmin: boolean;
  startSide: MenuSide;
  onClose: () => void;
}) {
  const t = useT();
  const { appearance, choose } = useAppearance();
  const [side, setSide] = React.useState<MenuSide>(startSide);
  const [spoken, setSpoken] = React.useState('');
  const saved = appearance.menuOrder;
  const entries = React.useCallback(
    (s: MenuSide, order?: MenuOrder | null) =>
      menuForSide(modules, s, order).filter(
        (m) => !m.hidden && m.built && (!m.ownerOnly || isAdmin),
      ),
    [modules, isAdmin],
  );
  const sides = (['work', 'social', 'business'] as const).filter((s) => entries(s).length > 0);
  const list = entries(side, saved);
  const ids = list.map(menuOrderId);
  // While a row is dragged only this list moves; the order is saved when it is dropped.
  const [dragged, setDragged] = React.useState<string[] | null>(null);
  const draggedRef = React.useRef<string[] | null>(null);
  const shown = dragged ?? ids;
  const byId = new Map(list.map((m) => [menuOrderId(m), m]));
  const custom = !!saved?.[side]?.length;

  const save = (next: string[]) => {
    if (next.join() === ids.join()) return;
    choose({ menuOrder: { ...saved, [side]: nextMenuOrder(next, saved?.[side]) } });
  };
  const move = (id: string, to: number) => {
    save(moveItem(ids, ids.indexOf(id), to));
    setSpoken(
      t('{name} is now number {n}', { name: t(byId.get(id)?.label ?? id), n: to + 1 }) as string,
    );
  };
  const restore = () => {
    const { [side]: _gone, ...rest } = saved ?? {};
    choose({ menuOrder: rest });
    setSpoken(t('Default order restored') as string);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={t('Arrange menu')}
        description={t('Put the sections you use most at the top. Only your own menu changes.')}
        data-testid="menu-order-dialog"
      >
        <div
          role="tablist"
          aria-label={t('Menu')}
          className="mb-3 flex gap-1 rounded-lg bg-surface-sunken p-1"
        >
          {sides.map((s) => (
            <button
              key={s}
              role="tab"
              type="button"
              aria-selected={side === s}
              onClick={() => setSide(s)}
              data-testid={`menu-order-${s}`}
              className={cn(
                'min-w-0 flex-1 truncate rounded-md px-3 py-1.5 text-label transition-colors',
                side === s
                  ? 'bg-surface text-text shadow-sm'
                  : 'font-normal text-text-muted hover:text-text',
              )}
            >
              {t(SIDE_LABEL[s])}
            </button>
          ))}
        </div>
        <Reorder.Group
          key={side}
          as="ol"
          axis="y"
          values={shown}
          onReorder={(next: string[]) => {
            draggedRef.current = next;
            setDragged(next);
          }}
          className="flex flex-col gap-1.5"
        >
          {shown.map((id, i) => {
            const m = byId.get(id);
            return m ? (
              <Row
                key={id}
                id={id}
                m={m}
                first={i === 0}
                last={i === shown.length - 1}
                onMove={(to) => move(id, to)}
                at={i}
                onDrop={() => {
                  if (draggedRef.current) save(draggedRef.current);
                  draggedRef.current = null;
                  setDragged(null);
                }}
              />
            ) : null;
          })}
        </Reorder.Group>
        <p aria-live="polite" className="sr-only">
          {spoken}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={restore}
            disabled={!custom}
            data-testid="menu-order-restore"
          >
            <RotateCcw /> {t('Restore default order')}
          </Button>
          <Button size="sm" onClick={onClose}>
            {t('Done')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Row({
  id,
  m,
  at,
  first,
  last,
  onMove,
  onDrop,
}: {
  id: string;
  m: ModuleDef;
  at: number;
  first: boolean;
  last: boolean;
  onMove: (to: number) => void;
  onDrop: () => void;
}) {
  const t = useT();
  const controls = useDragControls();
  const name = t(m.label);
  const button = (
    label: string,
    Icon: typeof ArrowUp,
    to: number,
    disabled: boolean,
    testid: string,
  ) => (
    <Tooltip content={label}>
      <button
        type="button"
        onClick={() => onMove(to)}
        disabled={disabled}
        aria-label={`${label}: ${name}`}
        data-testid={testid}
        className="flex size-8 shrink-0 items-center justify-center rounded-md text-text-subtle hover:bg-surface-raised hover:text-text disabled:opacity-30"
      >
        <Icon className="size-4" aria-hidden />
      </button>
    </Tooltip>
  );
  return (
    <Reorder.Item
      value={id}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      whileDrag={{ scale: 1.02, boxShadow: 'var(--sc-shadow-lg)' }}
      data-menu-row={id}
      className="relative flex select-none items-center gap-2 rounded-xl border border-border bg-surface py-1.5 pe-1.5 ps-1"
    >
      <span
        onPointerDown={(e) => controls.start(e)}
        title={t('Drag to move') as string}
        data-testid={`drag-${id}`}
        className="flex h-10 w-7 shrink-0 cursor-grab touch-none items-center justify-center text-text-subtle hover:text-text active:cursor-grabbing"
      >
        <GripVertical className="size-4" aria-hidden />
      </span>
      <SectionIcon section={m.id} icon={m.icon} size={28} />
      <span className="min-w-0 flex-1 truncate text-label text-text">{name}</span>
      <Tooltip content={t('Customize icon')}>
        <button
          type="button"
          onClick={() => customizeIcon(navIconId(m.id))}
          aria-label={`${t('Customize icon')}: ${name}`}
          data-testid={`customize-${id}`}
          className="flex size-8 shrink-0 items-center justify-center rounded-md text-text-subtle hover:bg-surface-raised hover:text-text"
        >
          <Paintbrush className="size-4" aria-hidden />
        </button>
      </Tooltip>
      {button(t('Move to top') as string, ArrowUpToLine, 0, first, `top-${id}`)}
      {button(t('Move up') as string, ArrowUp, at - 1, first, `up-${id}`)}
      {button(t('Move down') as string, ArrowDown, at + 1, last, `down-${id}`)}
    </Reorder.Item>
  );
}
