import { Ionicons } from '@expo/vector-icons';
import {
  khEmbedUrl,
  khSafeHref,
  type KhDoc,
  type KhFile,
  type KhMark,
  type KhNode,
} from '@sampledge/contracts';
import * as WebBrowser from 'expo-web-browser';
import { Fragment, useState, type ReactNode } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  View,
  type TextStyle,
} from 'react-native';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { formatBytes } from './Attachments';
import { Text } from './Text';
import { openAddress } from '../lib/openAddress';

const open = (href: string) => {
  const safe = khSafeHref(href);
  if (!safe || safe.startsWith('/') || safe.startsWith('#')) return;
  if (/^https?:/i.test(safe)) void WebBrowser.openBrowserAsync(safe);
  else void openAddress(safe);
};

const HEADING: Record<number, { fontSize: number; lineHeight: number }> = {
  1: { fontSize: 26, lineHeight: 32 },
  2: { fontSize: 22, lineHeight: 28 },
  3: { fontSize: 19, lineHeight: 25 },
  4: { fontSize: 17, lineHeight: 23 },
  5: { fontSize: 16, lineHeight: 22 },
  6: { fontSize: 15, lineHeight: 21 },
};

/**
 * Reads a Knowledge Hub page or note on the phone (docs/knowledge-hub.md): the same document the
 * web editor writes (headings, lists, checklists, quotes, code, tables, pictures, attachments
 * and text styles). Checklists can be ticked when `onToggleTask` is given; everything else is
 * read-only here (the web has the full editor).
 */
export function KhRender({
  doc,
  files,
  onToggleTask,
}: {
  doc: KhDoc | null;
  files: KhFile[];
  /** Path of child indexes from the doc root to the task item. */
  onToggleTask?: (path: number[]) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  // Pictures fit the page they are on (measured), never wider.
  const [width, setWidth] = useState(0);
  const fileOf = (id: unknown) => files.find((f) => f.fileId === id);

  const markStyle = (marks: KhMark[] | undefined): { style: TextStyle; href: string | null } => {
    const style: { -readonly [K in keyof TextStyle]: TextStyle[K] } = {};
    let href: string | null = null;
    const deco: string[] = [];
    for (const m of marks ?? []) {
      const a = m.attrs ?? {};
      if (m.type === 'bold') style.fontWeight = '700';
      else if (m.type === 'italic') style.fontStyle = 'italic';
      else if (m.type === 'underline') deco.push('underline');
      else if (m.type === 'strike') deco.push('line-through');
      else if (m.type === 'code') {
        style.fontFamily = 'monospace';
        style.backgroundColor = c.surfaceSunken;
      } else if (m.type === 'highlight') {
        style.backgroundColor =
          typeof a['color'] === 'string' ? (a['color'] as string) : alpha('#FACC15', 0.45);
        // Highlights are light colours: dark text stays readable in dark mode too.
        style.color = '#111827';
      } else if (m.type === 'subscript' || m.type === 'superscript') style.fontSize = 11;
      else if (m.type === 'textStyle') {
        if (typeof a['color'] === 'string') style.color = a['color'] as string;
        if (typeof a['backgroundColor'] === 'string')
          style.backgroundColor = a['backgroundColor'] as string;
        const px = /^(\d+(?:\.\d+)?)px$/.exec(String(a['fontSize'] ?? ''));
        if (px) style.fontSize = Math.min(48, Number(px[1]));
      } else if (m.type === 'link' && typeof a['href'] === 'string') {
        href = a['href'] as string;
        style.color = c.accent;
        deco.push('underline');
      }
    }
    if (deco.length)
      style.textDecorationLine = (
        deco.includes('underline') && deco.includes('line-through')
          ? 'underline line-through'
          : deco[0]
      ) as TextStyle['textDecorationLine'];
    return { style, href };
  };

  const inline = (nodes: KhNode[] | undefined): ReactNode =>
    (nodes ?? []).map((n, i) => {
      if (n.type === 'text') {
        const { style, href } = markStyle(n.marks);
        return (
          // Plain RN text: spans inherit the size of their paragraph or heading.
          <RNText
            key={i}
            style={style}
            onPress={href ? () => open(href) : undefined}
            accessibilityRole={href ? 'link' : undefined}
          >
            {n.text}
          </RNText>
        );
      }
      if (n.type === 'hardBreak') return <RNText key={i}>{'\n'}</RNText>;
      if (n.type === 'emoji') return <RNText key={i}>{String(n.attrs?.['emoji'] ?? '')}</RNText>;
      return null;
    });

  const blockStyle = (n: KhNode): TextStyle => {
    const a = n.attrs ?? {};
    const align = a['textAlign'];
    const indent = typeof a['indent'] === 'number' ? (a['indent'] as number) : 0;
    return {
      textAlign: align === 'center' || align === 'right' || align === 'justify' ? align : 'left',
      marginLeft: indent * 18,
    };
  };

  const block = (n: KhNode, path: number[], key: number | string): ReactNode => {
    const kids = n.content ?? [];
    switch (n.type) {
      case 'paragraph':
        return (
          <Text key={key} variant="body" style={[styles.p, blockStyle(n)]} selectable>
            {kids.length ? inline(kids) : ' '}
          </Text>
        );
      case 'heading': {
        const level = Number(n.attrs?.['level'] ?? 2);
        return (
          <Text
            key={key}
            style={[styles.h, HEADING[level] ?? HEADING[2], { color: c.text }, blockStyle(n)]}
            accessibilityRole="header"
            selectable
          >
            {inline(kids)}
          </Text>
        );
      }
      case 'bulletList':
      case 'orderedList': {
        const start = Number(n.attrs?.['start'] ?? 1);
        return (
          <View key={key} style={styles.list}>
            {kids.map((li, i) => (
              <View key={i} style={styles.li}>
                <Text variant="body" tone="muted" style={styles.bullet}>
                  {n.type === 'orderedList' ? `${start + i}.` : '•'}
                </Text>
                <View style={{ flex: 1 }}>
                  {(li.content ?? []).map((b, j) => block(b, [...path, i, j], j))}
                </View>
              </View>
            ))}
          </View>
        );
      }
      case 'taskList':
        return (
          <View key={key} style={styles.list}>
            {kids.map((li, i) => {
              const done = li.attrs?.['checked'] === true;
              return (
                <View key={i} style={styles.li}>
                  <Pressable
                    onPress={onToggleTask ? () => onToggleTask([...path, i]) : undefined}
                    disabled={!onToggleTask}
                    hitSlop={8}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: done, disabled: !onToggleTask }}
                    style={styles.check}
                  >
                    <Ionicons
                      name={done ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={done ? c.accent : c.textMuted}
                    />
                  </Pressable>
                  <View style={{ flex: 1, opacity: done ? 0.6 : 1 }}>
                    {(li.content ?? []).map((b, j) => block(b, [...path, i, j], j))}
                  </View>
                </View>
              );
            })}
          </View>
        );
      case 'blockquote':
        return (
          <View key={key} style={[styles.quote, { borderLeftColor: c.accent }]}>
            {kids.map((b, i) => block(b, [...path, i], i))}
          </View>
        );
      case 'codeBlock':
        return (
          <ScrollView
            key={key}
            horizontal
            style={[styles.code, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}
          >
            <Text style={{ fontFamily: 'monospace', fontSize: 13, color: c.text }} selectable>
              {kids.map((t) => t.text ?? '').join('')}
            </Text>
          </ScrollView>
        );
      case 'horizontalRule':
        return <View key={key} style={[styles.hr, { backgroundColor: c.border }]} />;
      case 'image': {
        const f = fileOf(n.attrs?.['fileId']);
        const src = f?.url ?? (typeof n.attrs?.['src'] === 'string' ? n.attrs['src'] : null);
        const max = Math.max(120, width);
        const w = Math.min(max, Number(n.attrs?.['width']) || max);
        if (!src)
          return (
            <Text key={key} variant="meta" tone="subtle">
              Picture (open again when online to see it)
            </Text>
          );
        return (
          <Image
            key={key}
            source={{ uri: src as string }}
            accessibilityLabel={String(n.attrs?.['alt'] ?? 'Picture')}
            style={[styles.img, { width: w, height: w * 0.62, backgroundColor: c.surfaceSunken }]}
            resizeMode="contain"
          />
        );
      }
      case 'fileAttachment': {
        const f = fileOf(n.attrs?.['fileId']);
        const name = String(n.attrs?.['name'] ?? f?.fileName ?? 'File');
        return (
          <Pressable
            key={key}
            onPress={f?.url ? () => void WebBrowser.openBrowserAsync(f.url!) : undefined}
            disabled={!f?.url}
            accessibilityRole="button"
            accessibilityLabel={`Open ${name}`}
            style={[styles.file, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
          >
            <Ionicons name="document-attach-outline" size={22} color={c.accent} />
            <View style={{ flex: 1 }}>
              <Text variant="label" numberOfLines={1}>
                {name}
              </Text>
              <Text variant="meta" tone="subtle">
                {formatBytes(Number(n.attrs?.['size'] ?? f?.sizeBytes ?? 0))}
                {f?.url ? '' : ' · open again when online'}
              </Text>
            </View>
            <Ionicons name="open-outline" size={18} color={c.textSubtle} />
          </Pressable>
        );
      }
      case 'embed': {
        const url = String(n.attrs?.['url'] ?? '');
        return (
          <Pressable
            key={key}
            onPress={() => open(url)}
            accessibilityRole="link"
            accessibilityLabel={`Open ${khEmbedUrl(url)?.label ?? 'link'}`}
            style={[styles.file, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
          >
            <Ionicons name="play-circle-outline" size={22} color={c.accent} />
            <View style={{ flex: 1 }}>
              <Text variant="label">{khEmbedUrl(url)?.label ?? 'Link'}</Text>
              <Text variant="meta" tone="subtle" numberOfLines={1}>
                {url}
              </Text>
            </View>
            <Ionicons name="open-outline" size={18} color={c.textSubtle} />
          </Pressable>
        );
      }
      case 'table':
        return (
          <ScrollView key={key} horizontal style={styles.tableWrap}>
            <View style={[styles.table, { borderColor: c.border }]}>
              {kids.map((row, r) => (
                <View key={r} style={styles.row}>
                  {(row.content ?? []).map((cell, ci) => (
                    <View
                      key={ci}
                      style={[
                        styles.cell,
                        {
                          borderColor: c.border,
                          width: 140 * Number(cell.attrs?.['colspan'] ?? 1),
                          backgroundColor:
                            cell.type === 'tableHeader'
                              ? c.surfaceSunken
                              : ((cell.attrs?.['backgroundColor'] as string) ?? 'transparent'),
                        },
                      ]}
                    >
                      {(cell.content ?? []).map((b, j) => block(b, [...path, r, ci, j], j))}
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        );
      default:
        return kids.length ? (
          <Fragment key={key}>{kids.map((b, i) => block(b, [...path, i], i))}</Fragment>
        ) : null;
    }
  };

  const content = doc?.content ?? [];
  return (
    <View
      style={{ gap: space.xs }}
      onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))}
    >
      {width ? content.map((n, i) => block(n, [i], i)) : null}
    </View>
  );
}

/** Ticks or unticks the task item at `path` (child indexes from the root). Returns a new doc. */
export function toggleKhTask(doc: KhDoc, path: number[]): KhDoc {
  const walk = (n: KhNode, rest: number[]): KhNode => {
    if (!rest.length)
      return { ...n, attrs: { ...(n.attrs ?? {}), checked: n.attrs?.['checked'] !== true } };
    const [i, ...more] = rest;
    return {
      ...n,
      content: (n.content ?? []).map((k, j) => (j === i ? walk(k, more) : k)),
    };
  };
  return walk(doc, path) as KhDoc;
}

/** A whole document from plain text typed on the phone. */
export const KhParagraphsDoc = (text: string): KhDoc => ({
  type: 'doc',
  content: khParagraphs(text),
});

/** Turns plain text typed on the phone into paragraphs (blank lines between paragraphs). */
export function khParagraphs(text: string): KhNode[] {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) =>
      line.trim()
        ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
        : { type: 'paragraph' },
    );
}

const styles = StyleSheet.create({
  p: { marginVertical: 2 },
  h: { fontWeight: '700', marginTop: space.sm },
  list: { gap: 2 },
  li: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  bullet: { minWidth: 18, textAlign: 'right' },
  check: { paddingTop: 2 },
  quote: { borderLeftWidth: 3, paddingLeft: space.md, marginVertical: space.xs },
  code: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm, padding: space.md },
  hr: { height: 1, marginVertical: space.md },
  img: { borderRadius: radius.md, marginVertical: space.xs },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginVertical: space.xs,
  },
  tableWrap: { marginVertical: space.xs },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm },
  row: { flexDirection: 'row' },
  cell: { borderWidth: StyleSheet.hairlineWidth, padding: space.sm },
});
