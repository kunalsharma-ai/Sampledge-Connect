import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';
import { keepPickedFile } from '../../lib/localFiles';
import type { Uploads } from '../../state/useRemote';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { formatBytes, iconFor } from '../Attachments';
import { Text } from '../Text';

/** Adds photos and videos, or other files, to a post or comment. Throws words for the person. */
export async function pickHubFiles(files: Uploads, from: 'photos' | 'files', max: number) {
  const room = max - files.items.length;
  if (room <= 0) throw new Error(`You can add up to ${max} files.`);
  const picked: { uri: string; name: string; type: string; size: number }[] = [];
  if (from === 'photos') {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: true,
      selectionLimit: room,
      quality: 0.9,
    });
    for (const a of r.assets ?? []) {
      const type = a.mimeType ?? (a.type === 'video' ? 'video/mp4' : 'image/jpeg');
      const ext = type === 'video/quicktime' ? 'mov' : (type.split('/')[1] ?? 'jpg');
      const name = a.fileName ?? `${a.type === 'video' ? 'video' : 'photo'}.${ext}`;
      picked.push({ uri: a.uri, name, type, size: a.fileSize ?? 1 });
    }
  } else {
    const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    for (const a of r.assets ?? [])
      picked.push({
        uri: a.uri,
        name: a.name,
        type: a.mimeType ?? 'application/octet-stream',
        size: a.size ?? 1,
      });
  }
  for (const f of picked.slice(0, room))
    void files.add({ ...f, uri: await keepPickedFile(f.uri, f.name) });
  if (picked.length > room) throw new Error(`You can add up to ${max} files.`);
}

/** The files being added, each with its progress and a way to take it out. */
export function HubFileRows({ files, locked }: { files: Uploads; locked?: boolean }) {
  const c = useTheme().theme.colors;
  return files.items.map((f) => (
    <View key={f.key} style={[styles.file, { borderColor: f.error ? c.danger : c.border }]}>
      {f.type.startsWith('image/') && f.uri ? (
        <Image source={{ uri: f.uri }} style={styles.thumb} />
      ) : (
        <Ionicons name={iconFor(f.type)} size={24} color={c.accent} />
      )}
      <View style={{ flex: 1 }}>
        <Text variant="label" numberOfLines={1}>
          {f.name}
        </Text>
        <Text variant="meta" tone={f.error ? 'danger' : 'muted'}>
          {f.error ?? (f.id ? formatBytes(f.size) : 'Uploading')}
        </Text>
      </View>
      {!f.id && !f.error ? <ActivityIndicator size="small" color={c.accent} /> : null}
      {locked ? null : (
        <Pressable
          onPress={() => files.remove(f)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${f.name}`}
        >
          <Ionicons name="close" size={20} color={c.textMuted} />
        </Pressable>
      )}
    </View>
  ));
}

const styles = StyleSheet.create({
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.sm,
  },
  thumb: { width: 44, height: 44, borderRadius: radius.sm },
});
