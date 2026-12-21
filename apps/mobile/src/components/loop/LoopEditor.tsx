import { Ionicons } from '@expo/vector-icons';
import {
  LOOP_BULLET_GLYPHS,
  LOOP_COMPONENTS,
  LOOP_MAX_INDENT,
  canDoLoopOp,
  loopChoices,
  loopFields,
  loopId,
  loopProgress,
  type LoopCell,
  type LoopField,
  type LoopItem,
  type LoopOp,
  type LoopView,
} from '@sampledge/contracts';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { dueChoices } from '../../lib/work';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PersonAvatar } from '../Avatar';
import { Text } from '../Text';
import { LoopChip, LoopInput, LoopSheet, useToneColor, type SheetOption } from './LoopParts';

export interface LoopPerson {
  userId: string;
  displayName: string;
}

export interface LoopEditorProps {
  view: LoopView;
  me: string;
  people: LoopPerson[];
  onOps: (ops: LoopOp[]) => void;
  /** draft: in the composer (everything allowed, no votes); live: a sent component. */
  mode: 'draft' | 'live';
  /** My vote when the vote is anonymous (the shared view can't say). */
  myVote?: string[];
  myAnswers?: Record<string, string> | null;
  /** Everyone's answers (a creator-only form, fetched on demand). */
  answers?: { userId: string; answers: Record<string, string> }[] | null;
}

type Shared = LoopEditorProps & {
  can: (op: LoopOp) => boolean;
  add: (
    after: string | null | undefined,
    cells?: Record<string, LoopCell>,
    indent?: number,
  ) => void;
  focusId: string | null;
  nameOf: (userId: string) => string;
  sheet: (s: { title: string; options?: SheetOption[]; body?: 'rename'; rename?: Rename }) => void;
};
interface Rename {
  value: string;
  onSave: (v: string) => void;
}

const str = (v: LoopCell | undefined) => (v == null ? '' : String(v));
const setOp = (item: LoopItem, key: string, value: LoopCell, base?: number): LoopOp => ({
  op: 'set',
  item: item.id,
  key,
  value,
  ...(base !== undefined ? { base } : {}),
});
const ANY = { op: 'insert', item: 'x', after: null } as const;

function listNumbers(items: LoopItem[]): string[] {
  const counters: number[] = [];
  return items.map((it) => {
    counters.length = it.indent + 1;
    counters[it.indent] = (counters[it.indent] ?? 0) + 1;
    const n = counters[it.indent]!;
    if (it.indent % 3 === 1) return `${String.fromCharCode(96 + ((n - 1) % 26) + 1)}.`;
    if (it.indent % 3 === 2)
      return `${['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'][(n - 1) % 10]}.`;
    return `${n}.`;
  });
}

const dateLabel = (v: string) => {
  const d = new Date(`${v}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? v
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};
const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The body of a Loop component on the phone: the same model and rules as the web editor. */
export function LoopEditor(props: LoopEditorProps) {
  const { view, me, mode, onOps, people } = props;
  const { theme } = useTheme();
  const c = theme.colors;
  const info = LOOP_COMPONENTS[view.type];
  const [focusId, setFocusId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{
    title: string;
    options?: SheetOption[];
    rename?: Rename;
  } | null>(null);
  const [renameText, setRenameText] = useState('');
  const can = (op: LoopOp) => mode === 'draft' || canDoLoopOp(view, me, op);
  const nameOf = (u: string) =>
    u === me ? 'You' : (people.find((p) => p.userId === u)?.displayName ?? 'Someone');
  const add: Shared['add'] = (after, cells = {}, indent = 0) => {
    const id = loopId();
    const base: Record<string, LoopCell> =
      view.type === 'checklist' || view.type === 'actions'
        ? { done: false }
        : view.type === 'tasks'
          ? { status: 'not_started', priority: 'medium', done: false }
          : view.type === 'form'
            ? { kind: 'short', required: false }
            : view.type === 'project' || view.type === 'status'
              ? { status: 'green' }
              : view.type === 'decisions'
                ? { state: 'proposed' }
                : {};
    onOps([
      {
        op: 'insert',
        item: id,
        after: after === undefined ? (view.items.at(-1)?.id ?? null) : after,
        cells: { ...base, ...cells },
        indent,
      },
    ]);
    setFocusId(id);
  };
  const s: Shared = {
    ...props,
    can,
    add,
    focusId,
    nameOf,
    sheet: (x) => {
      if (x.rename) setRenameText(x.rename.value);
      setSheet(x);
    },
  };
  const progress = loopProgress(view);
  let body;
  switch (info.layout) {
    case 'table':
      body = <TableBody {...s} />;
      break;
    case 'cards':
      body = <CardsBody {...s} />;
      break;
    case 'voting':
      body = <VotingBody {...s} />;
      break;
    case 'form':
      body = <FormBody {...s} />;
      break;
    default:
      body = <ListBody {...s} />;
  }
  return (
    <View style={{ gap: space.sm }} testID={`loop-body-${view.type}`}>
      {progress && progress.total > 0 ? (
        <View
          style={styles.progressRow}
          accessibilityLabel={`${progress.done} of ${progress.total} done`}
        >
          <View style={[styles.track, { backgroundColor: c.surfaceSunken }]}>
            <View
              style={{
                width: `${(progress.done / progress.total) * 100}%`,
                height: '100%',
                borderRadius: 3,
                backgroundColor: c.success,
              }}
            />
          </View>
          <Text variant="meta" tone="muted" testID="loop-progress">
            {progress.done} of {progress.total} done
          </Text>
        </View>
      ) : null}
      {body}
      {can(ANY) && info.layout !== 'table' && info.layout !== 'voting' && info.layout !== 'form' ? (
        <AddButton label={info.addLabel} onPress={() => add(undefined)} />
      ) : null}
      {sheet ? (
        <LoopSheet title={sheet.title} options={sheet.options} onClose={() => setSheet(null)}>
          {sheet.rename ? (
            <View style={{ gap: space.sm, paddingBottom: space.sm }}>
              <TextInput
                value={renameText}
                onChangeText={setRenameText}
                autoFocus
                maxLength={80}
                accessibilityLabel="Name"
                style={[
                  styles.renameInput,
                  { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
                ]}
              />
              <Pressable
                onPress={() => {
                  sheet.rename!.onSave(renameText.trim());
                  setSheet(null);
                }}
                accessibilityRole="button"
                style={[styles.saveBtn, { backgroundColor: c.accent }]}
              >
                <Text variant="bodyStrong" tone="onAccent">
                  Save
                </Text>
              </Pressable>
            </View>
          ) : null}
        </LoopSheet>
      ) : null}
    </View>
  );
}

function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID="loop-add"
      style={({ pressed }) => [styles.add, pressed && { backgroundColor: c.surfaceSunken }]}
    >
      <Ionicons name="add" size={18} color={c.textMuted} />
      <Text variant="label" tone="muted">
        {label}
      </Text>
    </Pressable>
  );
}

/** ⋯ on an item: move, nest, insert, delete. */
function ItemMore({
  s,
  item,
  index,
  label,
}: {
  s: Shared;
  item: LoopItem;
  index: number;
  label: string;
}) {
  const c = useTheme().theme.colors;
  const { view, onOps, can } = s;
  const nesting = LOOP_COMPONENTS[view.type].nesting;
  const prev = view.items[index - 1];
  const next = view.items[index + 1];
  const opts: SheetOption[] = [];
  if (can({ op: 'move', item: item.id, after: null })) {
    if (prev)
      opts.push({
        key: 'up',
        label: 'Move up',
        icon: 'arrow-up',
        onPress: () =>
          onOps([{ op: 'move', item: item.id, after: view.items[index - 2]?.id ?? null }]),
      });
    if (next)
      opts.push({
        key: 'down',
        label: 'Move down',
        icon: 'arrow-down',
        onPress: () => onOps([{ op: 'move', item: item.id, after: next.id }]),
      });
  }
  if (nesting && can({ op: 'indent', item: item.id, indent: 0 })) {
    if (item.indent < LOOP_MAX_INDENT && index > 0)
      opts.push({
        key: 'in',
        label: 'Indent',
        icon: 'arrow-forward',
        onPress: () => onOps([{ op: 'indent', item: item.id, indent: item.indent + 1 }]),
      });
    if (item.indent > 0)
      opts.push({
        key: 'out',
        label: 'Outdent',
        icon: 'arrow-back',
        onPress: () => onOps([{ op: 'indent', item: item.id, indent: item.indent - 1 }]),
      });
  }
  if (can(ANY))
    opts.push({
      key: 'below',
      label: `Insert ${label.toLowerCase()} below`,
      icon: 'add',
      onPress: () => s.add(item.id, {}, item.indent),
    });
  if (can({ op: 'delete', item: item.id }))
    opts.push({
      key: 'del',
      label: `Delete ${label.toLowerCase()}`,
      icon: 'trash-outline',
      danger: true,
      onPress: () => onOps([{ op: 'delete', item: item.id }]),
    });
  if (!opts.length) return null;
  return (
    <Pressable
      onPress={() => s.sheet({ title: label, options: opts })}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${index + 1} options`}
      hitSlop={8}
      style={styles.more}
      testID="loop-item-more"
    >
      <Ionicons name="ellipsis-horizontal" size={16} color={c.textSubtle} />
    </Pressable>
  );
}

function Check({
  done,
  round,
  onPress,
  disabled,
  label,
}: {
  done: boolean;
  round?: boolean;
  onPress: () => void;
  disabled?: boolean;
  label: string;
}) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done, disabled }}
      aria-checked={done}
      accessibilityLabel={label}
      hitSlop={8}
      testID="loop-check"
      style={[
        styles.check,
        round && { borderRadius: 11 },
        {
          borderColor: done ? c.success : c.textSubtle,
          backgroundColor: done ? c.success : 'transparent',
        },
      ]}
    >
      {done ? <Ionicons name="checkmark" size={15} color="#FFFFFF" /> : null}
    </Pressable>
  );
}

// ---------------------------------------------------------------- lists

function ListBody(s: Shared) {
  const { view, onOps, can, focusId } = s;
  const c = useTheme().theme.colors;
  const info = LOOP_COMPONENTS[view.type];
  const fields = info.fields;
  const primary = fields.find((f) => f.primary) ?? fields[0]!;
  const extra = fields.filter((f) => f !== primary && f.key !== 'done');
  const numbers = view.type === 'numbered' ? listNumbers(view.items) : null;
  const check = info.layout === 'checklist';
  return (
    <View style={{ gap: info.layout === 'blocks' ? space.sm : 2 }}>
      {view.items.map((it, i) => {
        const done = it.cells.done === true;
        const blockQuote = view.type === 'quote';
        return (
          <View
            key={it.id}
            style={[
              styles.listRow,
              { paddingLeft: it.indent * 20 },
              blockQuote && {
                borderLeftWidth: 3,
                borderLeftColor: c.accent,
                paddingLeft: space.sm,
              },
            ]}
            testID="loop-item"
          >
            {check ? (
              <Check
                done={done}
                label={`Mark “${str(it.cells[primary.key]) || 'item'}” ${done ? 'not done' : 'done'}`}
                disabled={!can(setOp(it, 'done', !done))}
                onPress={() => onOps([setOp(it, 'done', !done)])}
              />
            ) : numbers ? (
              <Text variant="body" tone="muted" style={styles.marker}>
                {numbers[i]}
              </Text>
            ) : view.type === 'bulleted' ? (
              <Text variant="body" tone="muted" style={styles.marker}>
                {LOOP_BULLET_GLYPHS[view.bullet]}
              </Text>
            ) : null}
            <View style={{ flex: 1, gap: 2 }}>
              <LoopInput
                label={primary.label}
                value={str(it.cells[primary.key])}
                version={it.v[primary.key] ?? 0}
                readOnly={!can(setOp(it, primary.key, ''))}
                placeholder={primary.placeholder}
                multiline={primary.kind === 'longtext'}
                autoFocus={focusId === it.id}
                onCommit={(v, base) => onOps([setOp(it, primary.key, v, base)])}
                onSubmit={can(ANY) ? () => s.add(it.id, {}, it.indent) : undefined}
                onBackspaceEmpty={
                  can({ op: 'delete', item: it.id }) && view.items.length > 1
                    ? () => onOps([{ op: 'delete', item: it.id }])
                    : undefined
                }
                style={[
                  done && { textDecorationLine: 'line-through', color: c.textSubtle },
                  blockQuote && { fontStyle: 'italic' },
                ]}
              />
              {extra.length ? (
                <View style={styles.chips}>
                  {extra.map((f) => (
                    <FieldInput key={f.key} s={s} item={it} field={f} />
                  ))}
                </View>
              ) : null}
            </View>
            <ItemMore s={s} item={it} index={i} label={info.addLabel.replace(/^Add /, '')} />
          </View>
        );
      })}
    </View>
  );
}

/** One field of an item: chips for people, dates and choices; text boxes for the rest. */
function FieldInput({ s, item, field }: { s: Shared; item: LoopItem; field: LoopField }) {
  const { onOps, can, people, me } = s;
  const tone = useToneColor();
  const value = item.cells[field.key];
  const editable = can(setOp(item, field.key, ''));
  switch (field.kind) {
    case 'user': {
      const u = str(value);
      const pick = () =>
        s.sheet({
          title: field.label,
          options: [
            ...[...people]
              .sort((a, b) => (a.userId === me ? -1 : b.userId === me ? 1 : 0))
              .map((p) => ({
                key: p.userId,
                label: p.userId === me ? `${p.displayName} (you)` : p.displayName,
                icon: 'person-outline' as const,
                selected: p.userId === u,
                onPress: () => onOps([setOp(item, field.key, p.userId)]),
              })),
            ...(u
              ? [
                  {
                    key: 'none',
                    label: 'Nobody',
                    icon: 'close' as const,
                    onPress: () => onOps([setOp(item, field.key, null)]),
                  },
                ]
              : []),
          ],
        });
      return (
        <LoopChip
          label={u ? s.nameOf(u) : field.label}
          a11y={`${field.label}: ${u ? s.nameOf(u) : 'nobody'}`}
          left={
            u ? <PersonAvatar userId={u} name={s.nameOf(u)} size={18} presence={false} /> : null
          }
          icon={u ? undefined : 'person-add-outline'}
          onPress={editable ? pick : undefined}
          testID={`loop-field-${field.key}`}
        />
      );
    }
    case 'date': {
      const d = str(value);
      const pick = () =>
        s.sheet({
          title: field.label,
          options: dueChoices(new Date()).map((ch) => ({
            key: ch.key,
            label: ch.at ? `${ch.label} · ${dateLabel(isoDay(ch.at))}` : 'No date',
            icon: ch.at ? ('calendar-outline' as const) : ('close' as const),
            selected: ch.at ? isoDay(ch.at) === d : !d,
            onPress: () => onOps([setOp(item, field.key, ch.at ? isoDay(ch.at) : null)]),
          })),
        });
      return (
        <LoopChip
          label={d ? `${field.label} ${dateLabel(d)}` : field.label}
          icon="calendar-outline"
          onPress={editable ? pick : undefined}
          testID={`loop-field-${field.key}`}
        />
      );
    }
    case 'enum': {
      const opts = field.options ?? [];
      const cur = opts.find((o) => o.value === str(value));
      return (
        <LoopChip
          label={cur?.label ?? field.label}
          color={cur ? tone(cur.tone) : undefined}
          a11y={`${field.label}: ${cur?.label ?? 'not set'}`}
          onPress={
            editable
              ? () =>
                  s.sheet({
                    title: field.label,
                    options: opts.map((o) => ({
                      key: o.value,
                      label: o.label,
                      color: tone(o.tone),
                      selected: o.value === cur?.value,
                      onPress: () => onOps([setOp(item, field.key, o.value)]),
                    })),
                  })
              : undefined
          }
          testID={`loop-field-${field.key}`}
        />
      );
    }
    case 'bool': {
      const on = value === true;
      return (
        <LoopChip
          label={field.label}
          icon={on ? 'checkbox' : 'square-outline'}
          caret={false}
          a11y={`${field.label}: ${on ? 'yes' : 'no'}`}
          onPress={editable ? () => onOps([setOp(item, field.key, !on)]) : undefined}
        />
      );
    }
    default:
      return (
        <View style={{ flexBasis: '100%' }}>
          <LoopInput
            label={field.label}
            value={str(value)}
            version={item.v[field.key] ?? 0}
            readOnly={!editable}
            placeholder={field.placeholder ?? field.label}
            multiline={field.kind === 'longtext'}
            onCommit={(v, base) =>
              onOps([
                setOp(
                  item,
                  field.key,
                  field.kind === 'number' && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v,
                  base,
                ),
              ])
            }
            style={{ fontSize: 14 }}
          />
        </View>
      );
  }
}

// ---------------------------------------------------------------- cards (tasks, Q&A...)

function CardsBody(s: Shared) {
  const { view, onOps, can, focusId } = s;
  const c = useTheme().theme.colors;
  const info = LOOP_COMPONENTS[view.type];
  const [open, setOpen] = useState<Set<string>>(new Set());
  const primary = info.fields.find((f) => f.primary) ?? info.fields[0]!;
  const chips = info.fields.filter(
    (f) =>
      f.kind === 'user' ||
      f.kind === 'date' ||
      f.kind === 'enum' ||
      (f.kind === 'bool' && f.key !== 'done'),
  );
  const longs = info.fields.filter(
    (f) => f.kind === 'longtext' || (f !== primary && f.kind === 'text'),
  );
  const hasDone = info.fields.some((f) => f.key === 'done');
  const tasks = view.type === 'tasks';
  return (
    <View style={{ gap: space.sm }}>
      {view.items.map((it, i) => {
        const done = it.cells.done === true;
        const expanded = open.has(it.id);
        const shown = longs.filter((f) => !tasks || expanded || str(it.cells[f.key]));
        return (
          <View
            key={it.id}
            style={[styles.card, { borderColor: c.border, backgroundColor: c.surface }]}
            testID="loop-card-item"
          >
            <View style={styles.cardHead}>
              {hasDone ? (
                <Check
                  round
                  done={done}
                  label={`Mark “${str(it.cells[primary.key]) || 'task'}” ${done ? 'not done' : 'done'}`}
                  disabled={!can(setOp(it, 'done', !done))}
                  onPress={() => onOps([setOp(it, 'done', !done)])}
                />
              ) : null}
              <View style={{ flex: 1 }}>
                <LoopInput
                  label={primary.label}
                  value={str(it.cells[primary.key])}
                  version={it.v[primary.key] ?? 0}
                  readOnly={!can(setOp(it, primary.key, ''))}
                  placeholder={primary.placeholder}
                  autoFocus={focusId === it.id}
                  onCommit={(v, base) => onOps([setOp(it, primary.key, v, base)])}
                  onSubmit={can(ANY) ? () => s.add(it.id) : undefined}
                  style={[
                    { fontWeight: '600' },
                    done && { textDecorationLine: 'line-through', color: c.textSubtle },
                  ]}
                />
              </View>
              <ItemMore s={s} item={it} index={i} label={info.addLabel.replace(/^Add /, '')} />
            </View>
            {chips.length ? (
              <View style={styles.chips}>
                {chips.map((f) => (
                  <FieldInput key={f.key} s={s} item={it} field={f} />
                ))}
                {tasks ? (
                  <LoopChip
                    label="Details"
                    caret={false}
                    icon={expanded ? 'chevron-up' : 'chevron-forward'}
                    onPress={() =>
                      setOpen((o) => {
                        const n = new Set(o);
                        if (n.has(it.id)) n.delete(it.id);
                        else n.add(it.id);
                        return n;
                      })
                    }
                  />
                ) : null}
              </View>
            ) : null}
            {shown.map((f) => (
              <View key={f.key} style={[styles.long, { backgroundColor: c.surfaceSunken }]}>
                <Text variant="meta" tone="subtle">
                  {f.label}
                </Text>
                <FieldInput s={s} item={it} field={f} />
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------- tables

function TableBody(s: Shared) {
  const { view, onOps, can } = s;
  const { theme } = useTheme();
  const c = theme.colors;
  const fields = loopFields(view);
  const real = view.type === 'table';
  const editable = can(ANY);
  const canCols = real && can({ op: 'col_add', col: 'x', name: '', after: null });
  const widthOf = (key: string) =>
    real ? Math.max(110, view.columns.find((x) => x.id === key)?.width ?? 150) : 160;

  const colMenu = (f: LoopField, ci: number) => {
    const opts: SheetOption[] = [];
    if (can({ op: 'sort', key: f.key, dir: 'asc' }))
      opts.push(
        {
          key: 'asc',
          label: 'Sort A to Z',
          icon: 'arrow-down',
          onPress: () => onOps([{ op: 'sort', key: f.key, dir: 'asc' }]),
        },
        {
          key: 'desc',
          label: 'Sort Z to A',
          icon: 'arrow-up',
          onPress: () => onOps([{ op: 'sort', key: f.key, dir: 'desc' }]),
        },
      );
    if (canCols) {
      opts.push({
        key: 'rename',
        label: 'Rename column',
        icon: 'pencil',
        onPress: () =>
          setTimeout(
            () =>
              s.sheet({
                title: 'Rename column',
                rename: {
                  value: f.label,
                  onSave: (v) => onOps([{ op: 'col_set', col: f.key, name: v }]),
                },
              }),
            350,
          ),
      });
      for (const [kind, label] of [
        ['text', 'Text'],
        ['number', 'Number'],
        ['date', 'Date'],
        ['bool', 'Checkbox'],
      ] as const)
        opts.push({
          key: `k-${kind}`,
          label: `Type: ${label}`,
          icon: 'swap-horizontal',
          selected: view.columns[ci]?.kind === kind,
          onPress: () => onOps([{ op: 'col_set', col: f.key, kind }]),
        });
      if (view.columns.length < 20)
        opts.push({
          key: 'ins',
          label: 'Insert column right',
          icon: 'add',
          onPress: () =>
            onOps([
              {
                op: 'col_add',
                col: loopId(),
                name: `Column ${view.columns.length + 1}`,
                after: f.key,
              },
            ]),
        });
      if (ci > 0)
        opts.push({
          key: 'left',
          label: 'Move left',
          icon: 'arrow-back',
          onPress: () =>
            onOps([{ op: 'col_move', col: f.key, after: view.columns[ci - 2]?.id ?? null }]),
        });
      if (ci < view.columns.length - 1)
        opts.push({
          key: 'right',
          label: 'Move right',
          icon: 'arrow-forward',
          onPress: () => onOps([{ op: 'col_move', col: f.key, after: view.columns[ci + 1]!.id }]),
        });
      if (view.columns.length > 1)
        opts.push({
          key: 'del',
          label: 'Delete column',
          icon: 'trash-outline',
          danger: true,
          onPress: () => onOps([{ op: 'col_delete', col: f.key }]),
        });
    }
    if (opts.length) s.sheet({ title: f.label || `Column ${ci + 1}`, options: opts });
  };

  const rowMenu = (it: LoopItem, ri: number) => {
    const opts: SheetOption[] = [];
    if (editable)
      opts.push({
        key: 'below',
        label: 'Insert row below',
        icon: 'add',
        onPress: () => s.add(it.id),
      });
    if (can({ op: 'move', item: it.id, after: null })) {
      if (ri > 0)
        opts.push({
          key: 'up',
          label: 'Move up',
          icon: 'arrow-up',
          onPress: () =>
            onOps([{ op: 'move', item: it.id, after: view.items[ri - 2]?.id ?? null }]),
        });
      if (ri < view.items.length - 1)
        opts.push({
          key: 'down',
          label: 'Move down',
          icon: 'arrow-down',
          onPress: () => onOps([{ op: 'move', item: it.id, after: view.items[ri + 1]!.id }]),
        });
    }
    if (can({ op: 'delete', item: it.id }))
      opts.push({
        key: 'del',
        label: 'Delete row',
        icon: 'trash-outline',
        danger: true,
        onPress: () => onOps([{ op: 'delete', item: it.id }]),
      });
    if (opts.length) s.sheet({ title: `Row ${ri + 1}`, options: opts });
  };

  return (
    <View style={{ gap: space.sm }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
        style={[styles.table, { borderColor: c.border }]}
        keyboardShouldPersistTaps="handled"
        testID="loop-table"
      >
        <View>
          <View style={[styles.tr, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}>
            <View style={styles.rowNum} />
            {fields.map((f, ci) => (
              <Pressable
                key={f.key}
                onPress={() => colMenu(f, ci)}
                accessibilityRole="button"
                accessibilityLabel={`Column ${f.label || ci + 1} options`}
                style={[styles.th, { width: widthOf(f.key), borderColor: c.border }]}
              >
                <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
                  {f.label || `Column ${ci + 1}`}
                </Text>
                {real || editable ? (
                  <Ionicons name="chevron-down" size={14} color={c.textSubtle} />
                ) : null}
              </Pressable>
            ))}
          </View>
          {view.items.map((it, ri) => (
            <View key={it.id} style={[styles.tr, { borderColor: c.border }]} testID="loop-row">
              <Pressable
                onPress={() => rowMenu(it, ri)}
                accessibilityRole="button"
                accessibilityLabel={`Row ${ri + 1} options`}
                style={styles.rowNum}
              >
                <Text variant="meta" tone="subtle">
                  {ri + 1}
                </Text>
              </Pressable>
              {fields.map((f) => (
                <View
                  key={f.key}
                  style={[styles.td, { width: widthOf(f.key), borderColor: c.border }]}
                >
                  {f.kind === 'text' || f.kind === 'number' || f.kind === 'longtext' ? (
                    <LoopInput
                      label={f.label}
                      value={str(it.cells[f.key])}
                      version={it.v[f.key] ?? 0}
                      readOnly={!can(setOp(it, f.key, ''))}
                      onCommit={(v, base) =>
                        onOps([
                          setOp(
                            it,
                            f.key,
                            f.kind === 'number' && v.trim() !== '' && !Number.isNaN(Number(v))
                              ? Number(v)
                              : v,
                            base,
                          ),
                        ])
                      }
                      style={[{ fontSize: 14 }, f.kind === 'number' && { textAlign: 'right' }]}
                    />
                  ) : (
                    <FieldInput s={s} item={it} field={f} />
                  )}
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={styles.chips}>
        {editable ? <AddButton label="Add row" onPress={() => s.add(undefined)} /> : null}
        {canCols && view.columns.length < 20 ? (
          <AddButton
            label="Add column"
            onPress={() =>
              onOps([
                {
                  op: 'col_add',
                  col: loopId(),
                  name: `Column ${view.columns.length + 1}`,
                  after: view.columns.at(-1)?.id ?? null,
                },
              ])
            }
          />
        ) : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- voting

function VotingBody(s: Shared) {
  const { view, me, onOps, can, mode, focusId } = s;
  const { theme } = useTheme();
  const c = theme.colors;
  const v = view.voting!;
  const closed = !!v.closedAt;
  const mine =
    s.myVote ??
    Object.entries(v.voters)
      .filter(([, users]) => users.includes(me))
      .map(([o]) => o);
  const voted = mine.length > 0;
  const showCounts =
    mode === 'live' &&
    v.counts !== null &&
    (v.showResults === 'always' || closed || (v.showResults === 'after_vote' && voted));
  const counts = v.counts ?? {};
  const max = Math.max(1, ...Object.values(counts));
  const top = Math.max(0, ...Object.values(counts));
  const canVote =
    mode === 'live' && !closed && can({ op: 'vote', options: [] }) && (!voted || v.allowChange);
  const canAddOption = can(ANY) && !closed;
  const pick = (id: string) => {
    if (!canVote) return;
    const next = v.multiple
      ? mine.includes(id)
        ? mine.filter((x) => x !== id)
        : [...mine, id]
      : mine.includes(id)
        ? []
        : [id];
    onOps([{ op: 'vote', options: next }]);
  };
  return (
    <View style={{ gap: space.sm }}>
      {view.items.map((it, i) => {
        const picked = mine.includes(it.id);
        const n = counts[it.id] ?? 0;
        const winner = closed && showCounts && top > 0 && n === top;
        const voters = v.voters[it.id] ?? [];
        return (
          <View
            key={it.id}
            style={[
              styles.option,
              { borderColor: winner ? c.success : picked ? c.accent : c.border },
            ]}
            testID="loop-option"
          >
            {showCounts ? (
              <View
                style={[
                  StyleSheet.absoluteFill,
                  {
                    width: `${(n / max) * 100}%`,
                    backgroundColor: winner
                      ? alpha(c.success, 0.15)
                      : picked
                        ? alpha(c.accent, 0.14)
                        : c.surfaceSunken,
                  },
                ]}
              />
            ) : null}
            <Pressable
              onPress={() => pick(it.id)}
              disabled={!canVote}
              accessibilityRole={v.multiple ? 'checkbox' : 'radio'}
              accessibilityState={{ checked: picked, disabled: !canVote }}
              aria-checked={picked}
              accessibilityLabel={`Vote for “${str(it.cells.text) || `option ${i + 1}`}”`}
              hitSlop={8}
              testID="loop-vote"
              style={[
                styles.radio,
                v.multiple && { borderRadius: 5 },
                {
                  borderColor: picked ? c.accent : c.textSubtle,
                  backgroundColor: picked ? c.accent : 'transparent',
                },
              ]}
            >
              {picked ? <Ionicons name="checkmark" size={14} color={c.onAccent} /> : null}
            </Pressable>
            <View style={{ flex: 1 }}>
              <LoopInput
                label={`Option ${i + 1}`}
                value={str(it.cells.text)}
                version={it.v.text ?? 0}
                readOnly={!can(setOp(it, 'text', '')) || closed}
                placeholder={`Option ${i + 1}`}
                autoFocus={focusId === it.id}
                onCommit={(val, base) => onOps([setOp(it, 'text', val, base)])}
                onSubmit={canAddOption ? () => s.add(it.id) : undefined}
              />
            </View>
            {showCounts ? (
              <View style={styles.voters}>
                {!v.anonymous
                  ? voters
                      .slice(0, 3)
                      .map((u) => (
                        <PersonAvatar
                          key={u}
                          userId={u}
                          name={s.nameOf(u)}
                          size={20}
                          presence={false}
                        />
                      ))
                  : null}
                <Text variant="label" tone={winner ? 'accent' : 'muted'}>
                  {n}
                </Text>
              </View>
            ) : null}
            <ItemMore s={s} item={it} index={i} label="Option" />
          </View>
        );
      })}
      {canAddOption ? (
        <AddButton label="Add option" onPress={() => s.add(undefined, { text: '' })} />
      ) : null}
      <Text variant="meta" tone="subtle">
        {[
          v.multiple ? 'Choose any' : 'Choose one',
          v.anonymous ? 'Anonymous' : null,
          !v.allowChange ? 'Votes are final' : null,
          mode === 'live' ? `${v.totalVoters} vote${v.totalVoters === 1 ? '' : 's'}` : null,
          mode === 'live' && !showCounts && !closed
            ? v.showResults === 'after_close'
              ? 'Results show when voting closes'
              : 'Vote to see the results'
            : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------- forms

function FormBody(s: Shared) {
  const { view, me, onOps, can, mode } = s;
  const { theme } = useTheme();
  const c = theme.colors;
  const f = view.form!;
  const closed = !!f.closedAt;
  const editor = can(ANY);
  const [editing, setEditing] = useState(mode === 'draft');
  const [answers, setAnswers] = useState<Record<string, string>>(s.myAnswers ?? {});
  const answered = f.respondents.includes(me);
  const all = f.responses ?? s.answers ?? null;
  if (editing && editor)
    return (
      <View style={{ gap: space.sm }}>
        <CardsBody {...s} />
        <AddButton label="Add question" onPress={() => s.add(undefined)} />
        {mode === 'live' ? (
          <Pressable
            onPress={() => setEditing(false)}
            accessibilityRole="button"
            style={styles.add}
          >
            <Ionicons name="checkmark" size={18} color={c.accent} />
            <Text variant="label" tone="accent">
              Done editing questions
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  const disabled = closed || (answered && !f.allowChange) || !can({ op: 'respond', answers: {} });
  return (
    <View style={{ gap: space.md }}>
      {view.items.map((q) => {
        const kind = str(q.cells.kind) || 'short';
        const label = str(q.cells.question) || 'Question';
        const val = answers[q.id] ?? s.myAnswers?.[q.id] ?? '';
        const set = (x: string) => setAnswers((a) => ({ ...a, [q.id]: x }));
        return (
          <View key={q.id} style={{ gap: space.xs }}>
            <Text variant="label">
              {label}
              {q.cells.required === true ? ' *' : ''}
            </Text>
            {kind === 'choice' || kind === 'yes_no' ? (
              <View style={styles.chips}>
                {(kind === 'yes_no' ? ['yes', 'no'] : loopChoices(q)).map((ch) => (
                  <Pressable
                    key={ch}
                    disabled={disabled}
                    onPress={() => set(val === ch ? '' : ch)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: val === ch }}
                    style={[
                      styles.answerChip,
                      {
                        borderColor: val === ch ? c.accent : c.border,
                        backgroundColor: val === ch ? alpha(c.accent, 0.14) : 'transparent',
                      },
                    ]}
                  >
                    <Text variant="label">
                      {kind === 'yes_no' ? (ch === 'yes' ? 'Yes' : 'No') : ch}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <TextInput
                value={val}
                editable={!disabled}
                onChangeText={set}
                multiline={kind === 'long'}
                keyboardType={kind === 'number' ? 'numeric' : 'default'}
                placeholder={kind === 'date' ? 'YYYY-MM-DD' : 'Your answer'}
                placeholderTextColor={c.textSubtle}
                accessibilityLabel={label}
                style={[
                  styles.answer,
                  { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
                  kind === 'long' && { minHeight: 72, textAlignVertical: 'top' },
                ]}
              />
            )}
          </View>
        );
      })}
      <View style={[styles.chips, { alignItems: 'center' }]}>
        {!disabled ? (
          <Pressable
            onPress={() => onOps([{ op: 'respond', answers: { ...s.myAnswers, ...answers } }])}
            accessibilityRole="button"
            testID="loop-form-submit"
            style={[styles.saveBtn, { backgroundColor: c.accent, paddingHorizontal: space.lg }]}
          >
            <Text variant="bodyStrong" tone="onAccent">
              {answered ? 'Update my answers' : 'Submit'}
            </Text>
          </Pressable>
        ) : null}
        <Text variant="meta" tone="subtle">
          {f.respondents.length} answer{f.respondents.length === 1 ? '' : 's'}
          {closed ? ' · Closed' : ''}
        </Text>
        {editor && !closed && mode === 'live' ? (
          <LoopChip
            label="Edit questions"
            icon="create-outline"
            caret={false}
            onPress={() => setEditing(true)}
          />
        ) : null}
      </View>
      {all && all.length ? (
        <View style={[styles.long, { backgroundColor: c.surfaceSunken }]}>
          <Text variant="label">Answers ({all.length})</Text>
          {view.items.map((q) => {
            const vals = all.map((r) => r.answers[q.id]).filter(Boolean) as string[];
            const kind = str(q.cells.kind);
            const tally = kind === 'choice' || kind === 'yes_no';
            const counts = vals.reduce<Record<string, number>>(
              (m, x) => ((m[x] = (m[x] ?? 0) + 1), m),
              {},
            );
            return (
              <View key={q.id} style={{ gap: 2 }}>
                <Text variant="meta" tone="muted">
                  {str(q.cells.question) || 'Question'}
                </Text>
                <Text variant="body">
                  {tally
                    ? Object.entries(counts)
                        .map(([k, n]) => `${k}: ${n}`)
                        .join(' · ') || '—'
                    : vals.join('\n') || '—'}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    minHeight: 40,
    paddingHorizontal: space.sm,
    borderRadius: radius.md,
  },
  more: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  marker: { minWidth: 18, textAlign: 'right', paddingTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.sm,
    gap: space.sm,
  },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  long: { borderRadius: radius.md, padding: space.sm, gap: 2 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md },
  tr: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  th: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.sm,
    minHeight: 40,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  td: {
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    minHeight: 44,
    justifyContent: 'center',
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  rowNum: { width: 32, alignItems: 'center', justifyContent: 'center', minHeight: 40 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.sm,
    minHeight: 48,
    overflow: 'hidden',
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voters: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  renameInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    minHeight: 46,
    fontSize: 16,
  },
  saveBtn: {
    minHeight: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  answerChip: {
    minHeight: 34,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  answer: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: 44,
    fontSize: 15,
  },
});
