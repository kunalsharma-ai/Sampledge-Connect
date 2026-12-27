import {
  LIVE_REPLAY_AUDIENCES,
  LIVE_REPLAY_DAYS,
  LIVE_TITLE_MAX,
  formatBytes,
  liveCount,
  liveDuration,
  type LiveReplay,
  type LiveReplayPage,
  type LiveReplayUrl,
} from '@sampledge/contracts';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { confirmThen } from '../../lib/confirm';
import { tapFile, usePhoneDownload } from '../../lib/fileDownloads';
import { useAttempt, useLiveData, useLiveSend } from '../../state/useLive';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { Field, SmallButton } from '../NetworkBits';
import { Text } from '../Text';
import { LiveSheet } from './LiveBits';
import { ListState, LiveBox, liveDay, liveTo } from './LiveCards';
import { SwitchRow } from './LiveFields';
import { useShareLive } from './LiveStage';

/** A link that plays or downloads the recording; it runs out by itself. */
export function useReplayLink() {
  const send = useLiveSend();
  return useCallback(
    async (id: string, download: boolean) =>
      (await send<LiveReplayUrl>('POST', `/replays/${id}/url`, { download })).url,
    [send],
  );
}

export function ReplayDownload({ replay: r }: { replay: LiveReplay }) {
  const link = useReplayLink();
  const { error, run } = useAttempt();
  const d = usePhoneDownload(r.replayId);
  const part = d?.total ? Math.round((d.loaded / d.total) * 100) : 0;
  return (
    <>
      <Button
        kind="quiet"
        icon={d?.state === 'running' ? 'pause' : 'download-outline'}
        title={
          d?.state === 'running'
            ? `Downloading ${part}%`
            : d?.state === 'paused'
              ? `Continue the download (${part}%)`
              : d?.state === 'failed'
                ? 'The download failed. Try again'
                : `Download (${formatBytes(r.sizeBytes)})`
        }
        onPress={() =>
          void run(() =>
            tapFile(
              {
                attachmentId: r.replayId,
                fileName: `${r.title}.mp4`,
                mimeType: 'video/mp4',
                sizeBytes: r.sizeBytes,
              },
              (id) => link(id, true),
              (url) => void Linking.openURL(url),
            ),
          )
        }
      />
      {error ? <Text tone="danger">{error}</Text> : null}
    </>
  );
}

/** The host's own recordings: who may watch, how long they stay, download, delete. */
export function MyReplays({ on }: { on: boolean }) {
  const c = useTheme().theme.colors;
  const got = useLiveData<LiveReplayPage>('/replays', 30_000);
  const send = useLiveSend();
  const share = useShareLive();
  const { error, run } = useAttempt();
  const [edit, setEdit] = useState<LiveReplay | null>(null);
  const { data } = got;
  if (!data?.items.length)
    return (
      <ListState
        of={got}
        what="your recordings"
        icon="film-outline"
        empty={{
          title: 'No recordings',
          body: on
            ? 'Press Record while you are live. Everyone on screen is asked first.'
            : 'Recording is switched off by the SampConnect team.',
        }}
      />
    );
  const part = Math.min(100, (data.usedBytes / Math.max(1, data.limitBytes)) * 100);
  return (
    <View style={{ gap: space.md }}>
      <Text variant="meta" tone="muted">
        {formatBytes(data.usedBytes)} of {formatBytes(data.limitBytes)} used
      </Text>
      <View style={[styles.track, { backgroundColor: c.surfaceSunken }]}>
        <View style={{ width: `${part}%`, height: 8, backgroundColor: c.accent }} />
      </View>
      {error ? <Text tone="danger">{error}</Text> : null}
      {data.items.map((r) => (
        <LiveBox key={r.replayId}>
          <Text variant="bodyStrong">{r.title}</Text>
          <Text variant="meta" tone="muted">
            {liveDay(r.recordedAt)}, {liveDuration(r.durationSeconds)}, {formatBytes(r.sizeBytes)},{' '}
            {LIVE_REPLAY_AUDIENCES.find((a) => a.id === r.audience)!.label}
          </Text>
          <Text variant="meta" tone="muted">
            {r.state === 'saving'
              ? 'It is being saved'
              : r.state === 'failed'
                ? 'The recording failed'
                : `${liveCount(r.views ?? 0)} watched it${r.expiresAt ? `. Deleted on ${liveDay(r.expiresAt)}` : ''}`}
          </Text>
          <View style={styles.wrap}>
            {r.state === 'ready' ? (
              <>
                <SmallButton
                  kind="primary"
                  icon="play"
                  title="Play"
                  onPress={() => liveTo.replay(r.replayId)}
                />
                <SmallButton title="Change" onPress={() => setEdit(r)} />
                {r.audience !== 'private' ? (
                  <SmallButton title="Share" onPress={() => share(r.replayId, r.title)} />
                ) : null}
              </>
            ) : null}
            {r.state !== 'saving' ? (
              <SmallButton
                kind="danger"
                title="Delete"
                onPress={() =>
                  confirmThen(
                    'Delete this recording?',
                    `“${r.title}” is erased for everyone. This can’t be undone.`,
                    'Delete',
                    () => void run(() => send('DELETE', `/replays/${r.replayId}`)),
                  )
                }
              />
            ) : null}
          </View>
        </LiveBox>
      ))}
      {edit ? <EditReplay key={edit.replayId} replay={edit} onClose={() => setEdit(null)} /> : null}
    </View>
  );
}

function EditReplay({ replay: r, onClose }: { replay: LiveReplay; onClose: () => void }) {
  const send = useLiveSend();
  const { error, busy, run } = useAttempt();
  const [title, setTitle] = useState(r.title);
  const [audience, setAudience] = useState(r.audience);
  const [allowDownload, setAllowDownload] = useState(r.allowDownload);
  const [days, setDays] = useState('');
  return (
    <LiveSheet title="Change the recording" onClose={onClose}>
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={LIVE_TITLE_MAX} />
      <Text variant="heading">Who can watch it</Text>
      <Chips
        label="Who can watch it"
        options={LIVE_REPLAY_AUDIENCES.map((a) => ({ key: a.id, label: a.label }))}
        selected={[audience]}
        onToggle={setAudience}
      />
      <SwitchRow
        label="Others may download it"
        value={allowDownload}
        disabled={audience === 'private'}
        onChange={setAllowDownload}
      />
      <Text variant="heading">Delete it</Text>
      {r.expiresAt ? (
        <Text variant="meta" tone="muted">
          Now: on {liveDay(r.expiresAt)}
        </Text>
      ) : null}
      <Chips
        label="Delete it"
        options={[
          { key: '', label: 'As it is' },
          ...LIVE_REPLAY_DAYS.map((d) => ({ key: String(d), label: `${d} days from now` })),
        ]}
        selected={[days]}
        onToggle={setDays}
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button
        title="Save"
        busy={busy}
        disabled={!title.trim()}
        onPress={() =>
          void run(() =>
            send('PATCH', `/replays/${r.replayId}`, {
              title: title.trim(),
              audience,
              allowDownload,
              ...(days ? { keepDays: Number(days) } : {}),
            }),
          ).then((ok) => ok && onClose())
        }
      />
    </LiveSheet>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
