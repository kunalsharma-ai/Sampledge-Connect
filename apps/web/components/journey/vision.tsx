'use client';
import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Maximize2,
  Pencil,
  Plus,
  Quote,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  BOARD_LAYOUTS,
  uuidv7,
  type BoardFields,
  type BoardItem,
  type JourneyGoal,
  type VisionBoard,
} from '@sampledge/contracts';
import { Button, Input, Switch, cn, useToast } from '@sampledge/ui';
import { useJourneyData, type Journey } from '@/lib/journey';
import {
  Card,
  Chips,
  ColorPick,
  Confirm,
  Empty,
  Field,
  Group,
  JButton,
  JDialog,
  Page,
  Picture,
  Select,
  UploadButton,
  Waiting,
  fieldClass,
  plural,
  rowId,
} from './ui';

const LAYOUTS = BOARD_LAYOUTS.map((id) => ({
  id,
  name: {
    masonry: 'Masonry',
    grid: 'Grid',
    collage: 'Collage',
    minimal: 'Minimalist',
    wall: 'Inspiration wall',
  }[id],
}));

/** A board as it is shown: also what somebody it is shared with sees. */
export function BoardView({
  board,
  goals = [],
  onItem,
}: {
  board: BoardFields;
  goals?: JourneyGoal[];
  onItem?: (i: BoardItem) => void;
}) {
  const l = board.layout;
  const minimal = l === 'minimal';
  return (
    <div
      className={cn(
        l === 'masonry' || l === 'wall'
          ? 'jy-masonry'
          : l === 'minimal'
            ? 'mx-auto grid max-w-3xl gap-10 sm:grid-cols-2'
            : l === 'collage'
              ? 'grid auto-rows-[130px] grid-cols-2 gap-3 sm:grid-cols-4'
              : 'grid grid-cols-2 gap-3 md:grid-cols-3',
      )}
    >
      {board.items.map((i, n) => {
        const goal = goals.find((g) => g.goalId === i.goalId);
        const inner =
          i.kind === 'image' ? (
            <>
              <Picture
                fileId={i.imageId!}
                alt={i.text || 'Vision'}
                className={cn(
                  'w-full object-cover',
                  l === 'grid' || minimal
                    ? 'aspect-[4/3]'
                    : l === 'collage'
                      ? 'h-full'
                      : i.big
                        ? 'min-h-72'
                        : 'min-h-40',
                )}
              />
              {i.text ? (
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-3 pt-8 text-label text-white">
                  {i.text}
                </span>
              ) : null}
            </>
          ) : (
            <span
              className={cn(
                'flex h-full flex-col justify-center gap-2 p-5',
                !minimal && 'text-white',
                l === 'grid' && 'aspect-[4/3]',
              )}
              style={
                minimal
                  ? { borderInlineStart: `4px solid ${i.color}` }
                  : {
                      background: `linear-gradient(140deg, color-mix(in srgb, ${i.color} 72%, #071610), color-mix(in srgb, ${i.color} 45%, #071610))`,
                    }
              }
            >
              {i.kind === 'quote' ? <Quote className="size-5 opacity-80" /> : null}
              <span
                className={cn(
                  'whitespace-pre-wrap break-words font-display font-semibold',
                  i.big ? 'text-h2' : 'text-body',
                  l === 'collage' && 'line-clamp-5',
                  minimal && 'text-text',
                )}
              >
                {i.text}
              </span>
              {i.author ? <span className="text-meta opacity-90">{i.author}</span> : null}
            </span>
          );
        const cls = cn(
          'jy-in relative block w-full overflow-hidden text-start',
          minimal ? '' : 'rounded-2xl shadow-md',
          l === 'collage' && (i.big ? 'col-span-2 row-span-2' : n % 5 === 0 ? 'row-span-2' : ''),
          l === 'collage' && ['rotate-[-0.8deg]', 'rotate-[0.7deg]', ''][n % 3],
        );
        const tag = goal ? (
          <span className="absolute end-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-meta text-white">
            {goal.icon} {goal.progress}%
          </span>
        ) : null;
        return onItem ? (
          <button
            key={i.id}
            type="button"
            className={cls}
            onClick={() => onItem(i)}
            aria-label={`Change: ${i.text || 'picture'}`}
          >
            {inner}
            {tag}
          </button>
        ) : (
          <figure key={i.id} className={cls}>
            {inner}
            {tag}
          </figure>
        );
      })}
    </div>
  );
}

export function VisionPage({ j, onShare }: { j: Journey; onShare?: (b: VisionBoard) => void }) {
  const { toast } = useToast();
  const got = useJourneyData<VisionBoard[]>(j, '/boards');
  const [open, setOpen] = React.useState<string | null>(null);
  const [item, setItem] = React.useState<BoardItem | null>(null);
  const [settings, setSettings] = React.useState<{
    id: string | null;
    title: string;
    layout: BoardFields['layout'];
  } | null>(null);
  const [remove, setRemove] = React.useState(false);
  const wall = React.useRef<HTMLDivElement>(null);
  const [full, setFull] = React.useState(false);
  React.useEffect(() => {
    const f = () => setFull(!!wall.current && document.fullscreenElement === wall.current);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  const list = got.data;
  const board = list?.find((b) => b.boardId === open);
  const save = async (id: string, b: BoardFields) => {
    try {
      const { title, layout, items, visibility } = b;
      const out = await j.request<VisionBoard>('PUT', `/boards/${id}`, {
        title,
        layout,
        items,
        visibility,
      });
      const l = list ?? [];
      got.set(
        l.some((x) => x.boardId === id) ? l.map((x) => (x.boardId === id ? out : x)) : [...l, out],
      );
      return true;
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
      return false;
    }
  };
  if (!list) return <Waiting error={got.error} retry={got.reload} />;
  const dialogs = (
    <>
      {settings ? (
        <JDialog
          title={settings.id ? 'Board settings' : 'New board'}
          onClose={() => setSettings(null)}
        >
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const id = settings.id ?? uuidv7();
              const had = list.find((b) => b.boardId === id);
              if (
                await save(id, {
                  items: [],
                  visibility: 'private',
                  ...had,
                  title: settings.title.trim(),
                  layout: settings.layout,
                })
              ) {
                setSettings(null);
                setOpen(id);
              }
            }}
          >
            <Field label="Name">
              <Input
                autoFocus
                maxLength={80}
                value={settings.title}
                placeholder="My life in 2030"
                onChange={(e) => setSettings({ ...settings, title: e.target.value })}
              />
            </Field>
            <Group label="Layout">
              <Chips
                label="Layout"
                value={settings.layout}
                onChange={(layout) => setSettings({ ...settings, layout })}
                options={LAYOUTS}
              />
            </Group>
            <JButton
              type="submit"
              className="self-end"
              disabled={!settings.title.trim() || !j.online}
            >
              Save
            </JButton>
          </form>
        </JDialog>
      ) : null}
      {item && board ? (
        <ItemDialog
          j={j}
          item={item}
          isNew={!board.items.some((i) => i.id === item.id)}
          onClose={() => setItem(null)}
          onMove={(by) => {
            const items = [...board.items];
            const k = items.findIndex((i) => i.id === item.id);
            if (!items[k + by]) return;
            [items[k], items[k + by]] = [items[k + by]!, items[k]!];
            void save(board.boardId, { ...board, items });
          }}
          onSave={async (i) => {
            const items = !i
              ? board.items.filter((x) => x.id !== item.id)
              : board.items.some((x) => x.id === i.id)
                ? board.items.map((x) => (x.id === i.id ? i : x))
                : [...board.items, i];
            if (await save(board.boardId, { ...board, items })) setItem(null);
          }}
        />
      ) : null}
    </>
  );
  if (!board)
    return (
      <Page
        title="Vision Board"
        text="Put what you dream of where you can see it."
        action={
          <JButton
            disabled={list.length >= j.s.limits.boards}
            title={
              list.length >= j.s.limits.boards ? `Up to ${j.s.limits.boards} boards` : undefined
            }
            onClick={() => setSettings({ id: null, title: '', layout: 'masonry' })}
          >
            <Plus /> New board
          </JButton>
        }
      >
        {list.length ? (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((b) => (
              <li key={b.boardId}>
                <button
                  type="button"
                  onClick={() => setOpen(b.boardId)}
                  className="jy-card w-full overflow-hidden text-start"
                >
                  <span className="grid h-40 grid-cols-2 gap-0.5 overflow-hidden bg-surface-sunken">
                    {b.items.slice(0, 4).map((i) =>
                      i.kind === 'image' ? (
                        <Picture
                          key={i.id}
                          fileId={i.imageId!}
                          alt=""
                          className="size-full min-h-0 object-cover"
                        />
                      ) : (
                        <span
                          key={i.id}
                          className="line-clamp-3 p-3 text-meta text-white"
                          style={{ background: `color-mix(in srgb, ${i.color} 65%, #071610)` }}
                        >
                          {i.text}
                        </span>
                      ),
                    )}
                  </span>
                  <span className="block p-4">
                    <span className="block text-label text-text">{b.title}</span>
                    <span className="text-meta text-text-muted">
                      {plural(b.items.length, 'item')} ·{' '}
                      {b.visibility === 'shared' ? 'can be shared' : 'private'}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Card>
            <Empty
              icon="🖼️"
              title="Your first vision board"
              text="Collect pictures, quotes and your own words. Link them to goals and see how close you are."
              action={
                <JButton onClick={() => setSettings({ id: null, title: '', layout: 'masonry' })}>
                  <Plus /> New board
                </JButton>
              }
            />
          </Card>
        )}
        {dialogs}
      </Page>
    );
  const add = (kind: 'quote' | 'statement'): BoardItem => ({
    id: rowId(),
    kind,
    text: '',
    author: '',
    imageId: null,
    color: '#bd6236',
    goalId: null,
    big: false,
  });
  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={() => setOpen(null)}
        className="self-start text-label text-text-muted hover:text-text"
      >
        ‹ Vision boards
      </button>
      <Page
        title={board.title}
        action={
          <span className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setSettings({ id: board.boardId, title: board.title, layout: board.layout })
              }
            >
              <Pencil /> Name and layout
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void wall.current
                  ?.requestFullscreen?.()
                  .catch(() => toast({ title: 'Full screen isn’t available here' }))
              }
            >
              <Maximize2 /> Full screen
            </Button>
            {onShare ? (
              <Button size="sm" variant="secondary" onClick={() => onShare(board)}>
                <Share2 /> Share
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              className="text-danger"
              onClick={() => setRemove(true)}
            >
              <Trash2 /> Delete
            </Button>
          </span>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <UploadButton
            accept="image/png,image/jpeg,image/webp,image/gif"
            onDone={(f) => setItem({ ...add('statement'), kind: 'image', imageId: f.fileId })}
          >
            <ImagePlus /> Picture
          </UploadButton>
          <Button size="sm" variant="secondary" onClick={() => setItem(add('quote'))}>
            <Quote /> Quote
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setItem(add('statement'))}>
            <Plus /> Goal statement
          </Button>
          <span className="ms-auto flex items-center gap-2 text-label font-normal text-text">
            Can be shared
            <Switch
              label="Can be shared"
              checked={board.visibility === 'shared'}
              onChange={(on) =>
                void save(board.boardId, { ...board, visibility: on ? 'shared' : 'private' })
              }
            />
          </span>
        </div>
        {board.items.length ? (
          <div
            ref={wall}
            className={cn(full && 'overflow-auto bg-[#071610] p-6')}
            data-testid="board"
          >
            <BoardView board={board} goals={j.s.goals} onItem={full ? undefined : setItem} />
          </div>
        ) : (
          <Card>
            <Empty
              icon="✨"
              title="An empty wall"
              text="Add the first picture or the first sentence."
            />
          </Card>
        )}
      </Page>
      {dialogs}
      {remove ? (
        <Confirm
          title={`Delete “${board.title}”?`}
          text="The board and its pictures are deleted for good. Your goals stay."
          yes="Delete board"
          onYes={() =>
            void j.request('DELETE', `/boards/${board.boardId}`).then(
              () => {
                setOpen(null);
                void got.reload();
              },
              (e: Error) => toast({ title: e.message, tone: 'danger' }),
            )
          }
          onClose={() => setRemove(false)}
        />
      ) : null}
    </div>
  );
}
function ItemDialog({
  j,
  item,
  isNew,
  onClose,
  onSave,
  onMove,
}: {
  j: Journey;
  item: BoardItem;
  isNew: boolean;
  onClose: () => void;
  onSave: (i: BoardItem | null) => void;
  onMove: (by: number) => void;
}) {
  const [v, setV] = React.useState(item);
  const set = (p: Partial<BoardItem>) => setV({ ...v, ...p });
  return (
    <JDialog
      title={{ image: 'Picture', quote: 'Quote', statement: 'Goal statement' }[v.kind]}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ ...v, text: v.text.trim(), author: v.author.trim() });
        }}
      >
        {v.imageId ? (
          <Picture
            fileId={v.imageId}
            alt=""
            className="max-h-56 w-full rounded-xl object-contain"
          />
        ) : null}
        <Field
          label={
            v.kind === 'image'
              ? 'Words on the picture'
              : v.kind === 'quote'
                ? 'The quote'
                : 'I will…'
          }
        >
          <textarea
            autoFocus
            rows={3}
            maxLength={400}
            value={v.text}
            onChange={(e) => set({ text: e.target.value })}
            className={fieldClass}
          />
        </Field>
        {v.kind === 'quote' ? (
          <Field label="Who said it">
            <Input
              maxLength={80}
              value={v.author}
              onChange={(e) => set({ author: e.target.value })}
            />
          </Field>
        ) : null}
        {v.kind !== 'image' ? (
          <Group label="Colour">
            <ColorPick value={v.color} onChange={(color) => set({ color })} />
          </Group>
        ) : null}
        <Field label="Belongs to a goal">
          <Select
            value={v.goalId ?? ''}
            onChange={(g) => set({ goalId: g || null })}
            options={[
              { id: '', name: 'No goal' },
              ...j.s.goals.map((g) => ({ id: g.goalId, name: `${g.icon} ${g.title}` })),
            ]}
          />
        </Field>
        <label className="flex items-center gap-2 text-label font-normal text-text">
          <input
            type="checkbox"
            checked={v.big}
            onChange={(e) => set({ big: e.target.checked })}
            className="size-4 accent-[var(--jy-p)]"
          />{' '}
          Show it bigger
        </label>
        <div className="flex items-center gap-1">
          {!isNew ? (
            <>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label="Move earlier"
                onClick={() => onMove(-1)}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label="Move later"
                onClick={() => onMove(1)}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-danger"
                onClick={() => onSave(null)}
              >
                <X /> Remove
              </Button>
            </>
          ) : null}
          <JButton
            type="submit"
            className="ms-auto"
            disabled={v.kind !== 'image' && !v.text.trim()}
          >
            Save
          </JButton>
        </div>
      </form>
    </JDialog>
  );
}
