import {
  BOARD_LAYOUTS,
  uuidv7,
  type BoardFields,
  type BoardItem,
  type JourneyGoal,
  type VisionBoard,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useJourneyData, type Journey } from '../../state/useJourney';
import { mix, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { SwitchRow } from '../Calendy';
import { Text } from '../Text';
import {
  AddFile,
  Card,
  Choose,
  ColorPick,
  Empty,
  Field,
  Input,
  Line,
  Page,
  Picture,
  Problem,
  SaveRow,
  Sheet,
  Small,
  Waiting,
  confirmDelete,
  plural,
  rowId,
  useCardStyle,
  useRun,
} from './kit';

const NIGHT = '#071610';
const NAMES = {
  masonry: 'Masonry',
  grid: 'Grid',
  collage: 'Collage',
  minimal: 'Minimalist',
  wall: 'Inspiration wall',
};
const LAYOUTS = BOARD_LAYOUTS.map((id) => ({ id, name: NAMES[id] }));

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
  const item = (i: BoardItem, n: number) => {
    const goal = goals.find((g) => g.goalId === i.goalId);
    const tall = l === 'grid' ? 140 : i.big ? 250 : [170, 135, 200][n % 3]!;
    return (
      <Pressable
        key={i.id}
        disabled={!onItem}
        onPress={() => onItem?.(i)}
        accessibilityRole={onItem ? 'button' : undefined}
        accessibilityLabel={onItem ? `Change: ${i.text || 'picture'}` : i.text || 'Picture'}
        style={[
          { borderRadius: minimal ? 6 : radius.lg, overflow: 'hidden' },
          l === 'collage' && { transform: [{ rotate: ['-1deg', '0.9deg', '0deg'][n % 3]! }] },
        ]}
      >
        {i.kind === 'image' ? (
          <>
            <Picture
              fileId={i.imageId!}
              alt={i.text || 'Vision'}
              style={{ width: '100%', height: minimal ? 220 : tall }}
            />
            {i.text ? (
              <LinearGradient colors={['transparent', 'rgba(0,0,0,0.78)']} style={styles.words}>
                <Text variant="label" style={styles.white}>
                  {i.text}
                </Text>
              </LinearGradient>
            ) : null}
          </>
        ) : minimal ? (
          <View style={{ borderLeftWidth: 4, borderLeftColor: i.color, padding: space.lg }}>
            <Text variant={i.big ? 'title' : 'bodyStrong'}>{i.text}</Text>
            {i.author ? (
              <Text variant="meta" tone="muted">
                {i.author}
              </Text>
            ) : null}
          </View>
        ) : (
          <LinearGradient
            colors={[mix(i.color, NIGHT, 0.28), mix(i.color, NIGHT, 0.55)]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{
              padding: space.lg,
              gap: space.sm,
              justifyContent: 'center',
              minHeight: l === 'grid' ? tall : 100,
            }}
          >
            {i.kind === 'quote' ? (
              <Text variant="title" style={styles.white}>
                “
              </Text>
            ) : null}
            <Text variant={i.big ? 'title' : 'bodyStrong'} style={styles.white}>
              {i.text}
            </Text>
            {i.author ? (
              <Text variant="meta" style={styles.white}>
                {i.author}
              </Text>
            ) : null}
          </LinearGradient>
        )}
        {goal ? (
          <View style={styles.tag}>
            <Text variant="meta" style={styles.white}>
              {goal.icon} {goal.progress}%
            </Text>
          </View>
        ) : null}
      </Pressable>
    );
  };
  if (minimal)
    return <View style={{ gap: space.xl }}>{board.items.map((i, n) => item(i, n))}</View>;
  const column = (k: number) => (
    <View key={k} style={{ flex: 1, gap: space.sm }}>
      {board.items.map((i, n) => (n % 2 === k ? item(i, n) : null))}
    </View>
  );
  return <View style={{ flexDirection: 'row', gap: space.sm }}>{[0, 1].map(column)}</View>;
}

const blank = (kind: BoardItem['kind'], imageId: string | null = null): BoardItem => ({
  id: rowId(),
  kind,
  text: '',
  author: '',
  imageId,
  color: '#bd6236',
  goalId: null,
  big: false,
});
export function VisionPage({ j, onShare }: { j: Journey; onShare?: (b: VisionBoard) => void }) {
  const box = useCardStyle();
  const insets = useSafeAreaInsets();
  const c = useTheme().theme.colors;
  const { run, busy, problem } = useRun();
  const got = useJourneyData<VisionBoard[]>(j, '/boards');
  const [open, setOpen] = useState<string | null>(null);
  const [item, setItem] = useState<BoardItem | null>(null);
  const [full, setFull] = useState(false);
  const [settings, setSettings] = useState<{
    id: string | null;
    title: string;
    layout: BoardFields['layout'];
  } | null>(null);
  const list = got.data;
  const board = list?.find((b) => b.boardId === open);
  const save = async (id: string, { title, layout, items, visibility }: BoardFields) => {
    const r = await run(
      j.request<VisionBoard>('PUT', `/boards/${id}`, { title, layout, items, visibility }),
    );
    if (!r) return false;
    const l = list ?? [];
    got.set(
      l.some((x) => x.boardId === id)
        ? l.map((x) => (x.boardId === id ? r.value : x))
        : [...l, r.value],
    );
    return true;
  };
  if (!list) return <Waiting error={got.error} retry={() => void got.reload()} />;
  const make = () => setSettings({ id: null, title: '', layout: 'masonry' });
  const sheets = (
    <>
      {settings ? (
        <Sheet
          title={settings.id ? 'Board settings' : 'New board'}
          onClose={() => setSettings(null)}
        >
          <Field label="Name">
            <Input
              label="Name"
              placeholder="My life in 2030"
              maxLength={80}
              value={settings.title}
              onChangeText={(title) => setSettings({ ...settings, title })}
            />
          </Field>
          <Field label="Layout">
            <Choose
              label="Layout"
              value={settings.layout}
              onChange={(layout) => setSettings({ ...settings, layout })}
              options={LAYOUTS}
            />
          </Field>
          <Problem text={problem} />
          <SaveRow
            title="Save"
            busy={busy}
            disabled={!settings.title.trim() || !j.online}
            onSave={() => {
              const id = settings.id ?? uuidv7();
              void save(id, {
                items: [],
                visibility: 'private',
                ...list.find((b) => b.boardId === id),
                title: settings.title.trim(),
                layout: settings.layout,
              }).then((ok) => {
                if (!ok) return;
                setSettings(null);
                setOpen(id);
              });
            }}
          />
        </Sheet>
      ) : null}
      {item && board ? (
        <ItemSheet
          j={j}
          item={item}
          isNew={!board.items.some((i) => i.id === item.id)}
          busy={busy}
          problem={problem}
          onClose={() => setItem(null)}
          onMove={(by) => {
            const items = [...board.items];
            const k = items.findIndex((i) => i.id === item.id);
            if (!items[k + by]) return;
            [items[k], items[k + by]] = [items[k + by]!, items[k]!];
            void save(board.boardId, { ...board, items });
          }}
          onSave={(i) => {
            const items = !i
              ? board.items.filter((x) => x.id !== item.id)
              : board.items.some((x) => x.id === i.id)
                ? board.items.map((x) => (x.id === i.id ? i : x))
                : [...board.items, i];
            void save(board.boardId, { ...board, items }).then((ok) => ok && setItem(null));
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
          <Small
            fill
            title="New board"
            icon="add"
            disabled={list.length >= j.s.limits.boards}
            onPress={make}
          />
        }
      >
        {list.map((b) => (
          <PressableScale
            key={b.boardId}
            onPress={() => setOpen(b.boardId)}
            accessibilityRole="button"
            accessibilityLabel={b.title}
            style={[box, { overflow: 'hidden' }]}
          >
            <View style={[styles.cover, { backgroundColor: c.surfaceSunken }]}>
              {b.items.slice(0, 4).map((i) => (
                <View key={i.id} style={styles.quarter}>
                  {i.kind === 'image' ? (
                    <Picture fileId={i.imageId!} alt="" style={{ width: '100%', height: '100%' }} />
                  ) : (
                    <View
                      style={{
                        flex: 1,
                        padding: space.sm,
                        backgroundColor: mix(i.color, NIGHT, 0.35),
                      }}
                    >
                      <Text variant="meta" style={styles.white} numberOfLines={3}>
                        {i.text}
                      </Text>
                    </View>
                  )}
                </View>
              ))}
            </View>
            <View style={{ padding: space.lg }}>
              <Text variant="bodyStrong">{b.title}</Text>
              <Text variant="meta" tone="muted">
                {plural(b.items.length, 'item')} ·{' '}
                {b.visibility === 'shared' ? 'can be shared' : 'private'}
              </Text>
            </View>
          </PressableScale>
        ))}
        {list.length >= j.s.limits.boards ? (
          <Text variant="meta" tone="muted">
            You have all {j.s.limits.boards} boards.
          </Text>
        ) : null}
        {!list.length ? (
          <Card>
            <Empty
              icon="🖼️"
              title="Your first vision board"
              text="Collect pictures, quotes and your own words. Link them to goals and see how close you are."
              action={<Small fill title="New board" icon="add" onPress={make} />}
            />
          </Card>
        ) : null}
        {sheets}
      </Page>
    );
  return (
    <>
      <Small title="Vision boards" icon="chevron-back" onPress={() => setOpen(null)} />
      <Page title={board.title}>
        <Line wrap>
          <AddFile title="Picture" onDone={(f) => setItem(blank('image', f.fileId))} />
          <Small title="Quote" icon="add" onPress={() => setItem(blank('quote'))} />
          <Small title="Goal statement" icon="add" onPress={() => setItem(blank('statement'))} />
        </Line>
        {board.items.length ? (
          <BoardView board={board} goals={j.s.goals} onItem={setItem} />
        ) : (
          <Card>
            <Empty
              icon="✨"
              title="An empty wall"
              text="Add the first picture or the first sentence."
            />
          </Card>
        )}
        <Card>
          <SwitchRow
            title="Can be shared"
            hint="Only people you share it with see it."
            value={board.visibility === 'shared'}
            onChange={(on) =>
              void save(board.boardId, { ...board, visibility: on ? 'shared' : 'private' })
            }
          />
          <Line wrap>
            <Small
              title="Name and layout"
              icon="create-outline"
              onPress={() =>
                setSettings({ id: board.boardId, title: board.title, layout: board.layout })
              }
            />
            <Small title="Full screen" icon="expand-outline" onPress={() => setFull(true)} />
            {onShare ? (
              <Small title="Share" icon="share-social-outline" onPress={() => onShare(board)} />
            ) : null}
            <Small
              title="Delete"
              icon="trash-outline"
              tone="danger"
              onPress={() =>
                confirmDelete(
                  `Delete “${board.title}”?`,
                  'The board and its pictures are deleted for good. Your goals stay.',
                  'Delete board',
                  () =>
                    void run(j.request('DELETE', `/boards/${board.boardId}`)).then((ok) => {
                      if (!ok) return;
                      setOpen(null);
                      void got.reload();
                    }),
                )
              }
            />
          </Line>
        </Card>
      </Page>
      {sheets}
      {full ? (
        <Modal animationType="fade" onRequestClose={() => setFull(false)}>
          <ScrollView
            style={{ backgroundColor: board.layout === 'minimal' ? c.surface : NIGHT }}
            contentContainerStyle={{
              padding: space.md,
              gap: space.md,
              paddingTop: insets.top + space.md,
              paddingBottom: insets.bottom + space.xl,
            }}
          >
            <BoardView board={board} goals={j.s.goals} />
            <Pressable
              onPress={() => setFull(false)}
              accessibilityRole="button"
              style={{ alignSelf: 'center', padding: space.md }}
            >
              <Text variant="label" style={board.layout === 'minimal' ? undefined : styles.white}>
                Close
              </Text>
            </Pressable>
          </ScrollView>
        </Modal>
      ) : null}
    </>
  );
}
function ItemSheet({
  j,
  item,
  isNew,
  busy,
  problem,
  onClose,
  onSave,
  onMove,
}: {
  j: Journey;
  item: BoardItem;
  isNew: boolean;
  busy: boolean;
  problem: string | null;
  onClose: () => void;
  onSave: (i: BoardItem | null) => void;
  onMove: (by: number) => void;
}) {
  const [v, setV] = useState(item);
  const set = (p: Partial<BoardItem>) => setV({ ...v, ...p });
  const ask =
    v.kind === 'image' ? 'Words on the picture' : v.kind === 'quote' ? 'The quote' : 'I will…';
  return (
    <Sheet
      title={{ image: 'Picture', quote: 'Quote', statement: 'Goal statement' }[v.kind]}
      onClose={onClose}
    >
      {v.imageId ? (
        <Picture
          fileId={v.imageId}
          alt=""
          fit="contain"
          style={{ width: '100%', height: 190, borderRadius: radius.md }}
        />
      ) : null}
      <Field label={ask}>
        <Input
          label={ask}
          multiline
          maxLength={400}
          value={v.text}
          onChangeText={(text) => set({ text })}
        />
      </Field>
      {v.kind === 'quote' ? (
        <Field label="Who said it">
          <Input
            label="Who said it"
            maxLength={80}
            value={v.author}
            onChangeText={(author) => set({ author })}
          />
        </Field>
      ) : null}
      {v.kind !== 'image' ? (
        <Field label="Colour">
          <ColorPick value={v.color} onChange={(color) => set({ color })} />
        </Field>
      ) : null}
      {j.s.goals.length ? (
        <Field label="Belongs to a goal">
          <Choose
            label="Belongs to a goal"
            value={v.goalId ?? ''}
            onChange={(g) => set({ goalId: g || null })}
            options={[
              { id: '', name: 'No goal' },
              ...j.s.goals.map((g) => ({ id: g.goalId, name: `${g.icon} ${g.title}` })),
            ]}
          />
        </Field>
      ) : null}
      <SwitchRow title="Show it bigger" value={v.big} onChange={(big) => set({ big })} />
      {!isNew ? (
        <Line wrap>
          <Small icon="arrow-up" label="Move earlier" onPress={() => onMove(-1)} />
          <Small icon="arrow-down" label="Move later" onPress={() => onMove(1)} />
          <Small title="Remove" icon="trash-outline" tone="danger" onPress={() => onSave(null)} />
        </Line>
      ) : null}
      <Problem text={problem} />
      <SaveRow
        title="Save"
        busy={busy}
        disabled={!j.online || (v.kind !== 'image' && !v.text.trim())}
        onSave={() => onSave({ ...v, text: v.text.trim(), author: v.author.trim() })}
      />
    </Sheet>
  );
}
const styles = StyleSheet.create({
  white: { color: '#FFFFFF' },
  words: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.md, paddingTop: 34 },
  tag: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  cover: { height: 160, flexDirection: 'row', flexWrap: 'wrap' },
  quarter: { width: '50%', height: 80, padding: 1 },
});
