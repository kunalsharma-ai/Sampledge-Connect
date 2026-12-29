import {
  HUB_LIBRARY_KINDS,
  hubLibraryKindOf,
  uuidv7,
  type HubHome,
  type HubLibraryItem,
  type HubLibraryKind,
  type HubLibraryRecording,
  type HubPost,
} from '@sampledge/contracts';
import * as DocumentPicker from 'expo-document-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import { formatBytes } from '../../components/Attachments';
import { Button } from '../../components/Button';
import { Field } from '../../components/ChannelBits';
import { Chips } from '../../components/Chips';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { Choice } from '../../components/voice/VoiceBits';
import { keepPickedFile } from '../../lib/localFiles';
import { useHubActions, useHubFiles, useHubPost, useHubRead } from '../../state/useCommunityHub';
import { space } from '../../theme/themes';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';
import { LogoLoader } from '../../components/AnimatedLogo';

type Params = { channel?: string; post?: string; item?: string };

/** Add something to a library, change what is there, or keep a file of a post. */
function LibraryAdd() {
  const p = useLocalSearchParams<Params>();
  const { data: home } = useHubRead<HubHome>('');
  const old = useMemo(
    () => (p.item ? (JSON.parse(p.item) as HubLibraryItem) : undefined),
    [p.item],
  );
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: old ? 'Edit' : 'Add to the library' }} />
      {!home ? (
        <LogoLoader style={{ marginTop: space.xxl }} />
      ) : p.post ? (
        <FromPost id={p.post} home={home} />
      ) : (
        <Form home={home} channel={p.channel} old={old} />
      )}
    </Screen>
  );
}
export default withSection('channels', LibraryAdd);

function FromPost({ id, home }: { id: string; home: HubHome }) {
  const { data, missing } = useHubPost(id);
  return data?.media.length ? (
    <Form home={home} channel={data.channel.channelId} post={data} />
  ) : missing || data ? (
    <EmptyState icon="document-text" title="This post isn’t available" />
  ) : (
    <LogoLoader style={{ marginTop: space.xxl }} />
  );
}

const nameOf = (file: string) => file.replace(/\.[^.]+$/, '').slice(0, 140);

function Form({
  home,
  channel,
  old,
  post,
}: {
  home: HubHome;
  channel?: string;
  old?: HubLibraryItem;
  post?: HubPost;
}) {
  const act = useHubActions();
  const clientId = useRef(uuidv7());
  const files = useHubFiles();
  const file = files.items.at(-1);
  const places = home.channels.filter((x) => x.can.post);
  const [place, setPlace] = useState(channel ?? (places.length === 1 ? places[0]!.channelId : ''));
  const [from, setFrom] = useState<'file' | 'link' | 'recording'>('file');
  const [fileId, setFileId] = useState(post?.media[0]?.attachmentId ?? '');
  const [kind, setKind] = useState<HubLibraryKind>(
    old?.kind ?? (post ? hubLibraryKindOf(post.media[0]!) : 'document'),
  );
  const [title, setTitle] = useState(
    old?.title ?? (post?.title || nameOf(post?.media[0]?.fileName ?? '')),
  );
  const [note, setNote] = useState(old?.note ?? '');
  const [tags, setTags] = useState(old?.tags.join(', ') ?? '');
  const [url, setUrl] = useState('');
  const [recordId, setRecord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const adding = !old && !post;
  const { data: recordings } = useHubRead<HubLibraryRecording[]>(
    adding && from === 'recording' && place ? `/library/recordings?channelId=${place}` : null,
  );
  const pick = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      const a = r.assets?.[0];
      if (!a) return;
      files.items.forEach((i) => files.remove(i));
      const type = a.mimeType ?? 'application/octet-stream';
      setKind(hubLibraryKindOf({ fileName: a.name, mimeType: type }));
      if (!title) setTitle(nameOf(a.name));
      void files.add({
        uri: await keepPickedFile(a.uri, a.name),
        name: a.name,
        type,
        size: a.size ?? 1,
      });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const save = async () => {
    setError(null);
    if (adding) {
      if (!place) return setError('Choose a channel first.');
      if (from === 'file' && !file) return setError('Choose a file first.');
      if (from === 'file' && file?.error) return setError(file.error);
      if (from === 'file' && !file?.id) return setError('Wait until the file is uploaded.');
      if (from === 'link' && !/^https?:\/\/\S+$/i.test(url.trim()))
        return setError('Write the whole link, starting with https://');
      if (from === 'recording' && !recordId) return setError('Choose a recording first.');
    }
    if (!title.trim()) return setError('Give it a name.');
    const words = {
      kind,
      title: title.trim(),
      note: note.trim(),
      tags: tags
        .split(/[,\s]+/)
        .map((t) => t.replace(/^#+/, ''))
        .filter(Boolean)
        .slice(0, 10),
    };
    setBusy(true);
    try {
      if (old) await act.updateLibrary(old.itemId, words);
      else
        await act.addLibrary({
          ...words,
          clientId: clientId.current,
          channelId: place,
          source: post
            ? { type: 'file', attachmentId: fileId, postId: post.postId }
            : from === 'file'
              ? { type: 'file', attachmentId: file!.id! }
              : from === 'link'
                ? { type: 'link', url: url.trim() }
                : { type: 'recording', recordId },
        });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
      testID="hub-library-form"
    >
      {adding ? (
        <>
          {channel ? null : (
            <Choice
              label="Channel"
              value={place}
              options={places.map((x) => ({ id: x.channelId, label: x.name }))}
              onChange={(id) => {
                setPlace(id);
                setRecord('');
              }}
            />
          )}
          <Chips
            label="What to add"
            options={[
              { key: 'file', label: 'File' },
              { key: 'link', label: 'Link' },
              { key: 'recording', label: 'Recording' },
            ]}
            selected={[from]}
            onToggle={(k) => {
              setFrom(k);
              setKind(k === 'file' ? 'document' : k);
            }}
          />
          {from === 'file' ? (
            <>
              <Button
                title={file ? 'Choose another file' : 'Choose a file'}
                icon="document-attach-outline"
                kind="quiet"
                onPress={() => void pick()}
              />
              {file ? (
                <Text variant="label" tone={file.error ? 'danger' : 'muted'}>
                  {file.name}, {file.error ?? (file.id ? formatBytes(file.size) : 'uploading')}
                </Text>
              ) : null}
            </>
          ) : from === 'link' ? (
            <Field
              label="Link"
              value={url}
              autoCapitalize="none"
              keyboardType="url"
              placeholder="https://"
              onChangeText={setUrl}
            />
          ) : !place ? (
            <Text tone="muted">Choose a channel first.</Text>
          ) : recordings?.length ? (
            <>
              <Choice
                label="Recording"
                value={recordId}
                options={recordings.map((r) => ({
                  id: r.recordId,
                  label: `${r.title}, ${new Date(r.at).toLocaleDateString()}`,
                }))}
                onChange={(id) => {
                  setRecord(id);
                  if (!title)
                    setTitle(recordings.find((r) => r.recordId === id)!.title.slice(0, 140));
                }}
              />
              <Text variant="meta" tone="muted">
                Who may play it is still decided in Calls.
              </Text>
            </>
          ) : recordings ? (
            <Text tone="muted">
              No recorded calls of this channel that you can open. Calls you record in the channel’s
              chat show here.
            </Text>
          ) : (
            <ActivityIndicator />
          )}
        </>
      ) : null}
      {post && post.media.length > 1 ? (
        <Choice
          label="File"
          value={fileId}
          options={post.media.map((m) => ({ id: m.attachmentId, label: m.fileName }))}
          onChange={(id) => {
            const m = post.media.find((x) => x.attachmentId === id)!;
            setFileId(id);
            setKind(hubLibraryKindOf(m));
            if (!post.title) setTitle(nameOf(m.fileName));
          }}
        />
      ) : null}
      <Field label="Name" value={title} maxLength={140} autoCorrect onChangeText={setTitle} />
      <Choice
        label="Kind"
        value={kind}
        options={HUB_LIBRARY_KINDS.map((k) => ({ id: k.id, label: k.one }))}
        onChange={setKind}
      />
      <Field
        label="Note (optional)"
        multiline
        autoCorrect
        maxLength={500}
        value={note}
        onChangeText={setNote}
      />
      <Field
        label="Tags (optional)"
        help="With commas between them."
        value={tags}
        autoCapitalize="none"
        placeholder="travel, onboarding"
        onChangeText={setTags}
      />
      {error ? (
        <Text variant="label" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Button title={old ? 'Save' : 'Add'} busy={busy} onPress={() => void save()} />
    </ScrollView>
  );
}
