import { Ionicons } from '@expo/vector-icons';
import { ANON_PLAYER, type GameShare, type GameShareKind } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useGamesApi } from '../../lib/gamesHub';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { ShareRow } from './ShareRow';

/** Shares one of your scores or achievements outside (docs/game-sharing.md). */
export function ShareResult({
  kind,
  refId,
  label,
  what,
  disabled,
}: {
  kind: GameShareKind;
  refId?: string;
  /** No label = an icon; `what` then says what it shares. */
  label?: string;
  what?: string;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      {label ? (
        <Button
          title={label}
          icon="share-social"
          kind="quiet"
          disabled={disabled}
          onPress={() => setOpen(true)}
        />
      ) : (
        <Pressable
          accessibilityLabel={`Share ${what ?? ''}`.trim()}
          onPress={() => setOpen(true)}
          hitSlop={8}
        >
          <Ionicons name="share-social-outline" size={20} color={theme.colors.accent} />
        </Pressable>
      )}
      {open ? <Sheet kind={kind} refId={refId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function Sheet({
  kind,
  refId,
  onClose,
}: {
  kind: GameShareKind;
  refId?: string;
  onClose: () => void;
}) {
  const api = useGamesApi();
  const { theme } = useTheme();
  const c = theme.colors;
  const [showName, setShowName] = useState(true);
  const [share, setShare] = useState<GameShare | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const card = share?.card;
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.back} onPress={onClose} accessibilityLabel="Close" />
      <ScrollView
        style={[styles.sheet, { backgroundColor: c.surface }]}
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xl }}
        testID="share-sheet"
      >
        <Text variant="title">Share outside SampConnect</Text>
        {share && card ? (
          <>
            <LinearGradient
              colors={card.colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.card}
            >
              <Text variant="meta" style={styles.white}>
                {card.kind === 'certificate' ? 'CERTIFICATE OF ACHIEVEMENT' : 'SAMPCONNECT GAMES'}
              </Text>
              <Text style={{ fontSize: 52, lineHeight: 64 }}>{card.emoji}</Text>
              <Text variant="bodyStrong" style={styles.white}>
                {card.name ?? ANON_PLAYER}
              </Text>
              {card.headline === card.title ? null : (
                <Text variant="label" style={styles.white}>
                  {card.title}
                </Text>
              )}
              <Text variant="heading" style={[styles.white, { textAlign: 'center' }]}>
                {card.headline}
              </Text>
              <Text style={[styles.white, { textAlign: 'center' }]}>{card.detail}</Text>
              {card.facts.map((f) => (
                <Text key={f.label} variant="meta" style={styles.white}>
                  {f.label}: {f.value}
                </Text>
              ))}
            </LinearGradient>
            <ShareRow url={share.url} text={share.text} title={card.title} />
            <Button
              title="Close this link"
              icon="trash-outline"
              kind="danger"
              busy={busy}
              onPress={() => void run(() => api.unshare(share.code)).then(onClose)}
            />
          </>
        ) : (
          <>
            <Text tone="muted">
              You get a link and a picture anyone can open. They show this result only: never your
              company, email, photo or who you played with.
            </Text>
            <View style={styles.row}>
              <Text style={{ flex: 1 }}>Show my player name</Text>
              <Switch
                value={showName}
                onValueChange={setShowName}
                accessibilityLabel="Show my player name"
              />
            </View>
            <Button
              title="Create link"
              icon="link"
              busy={busy}
              onPress={() =>
                void run(async () => setShare(await api.share({ kind, ref: refId, showName })))
              }
            />
          </>
        )}
        {error ? <Text tone="danger">{error}</Text> : null}
        <Button title="Done" kind="quiet" onPress={onClose} />
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { flexGrow: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  card: { borderRadius: radius.lg, padding: space.lg, gap: 6, alignItems: 'center' },
  white: { color: '#fff' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
