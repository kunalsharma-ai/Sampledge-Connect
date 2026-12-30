import {
  COMPETITION_TYPE_LABELS,
  STAKES_LABELS,
  hubGameTitle,
  stakesPreview,
  type MatchView,
  type RoomCompetition,
} from '@sampledge/contracts';
import { useCallback, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useCompetitionApi, useCompetitionLive } from '../../lib/gameCompetition';
import { usePlayerName } from '../../lib/gamesHub';
import { useWorkspace } from '../../state/AppProvider';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';

export function stakesText(p: { win: number; loss: number; draw: number; deducts: boolean }) {
  if (!p.win) return 'Just for fun: no SampCoins';
  return `Win +${p.win}${p.draw ? ` · Draw +${p.draw}` : ''} · ${p.deducts ? `Loss −${p.loss}` : 'No deduction for a loss'}`;
}

const STATE: Record<MatchView['state'], string> = {
  settled: 'Verified result',
  under_review: 'Under review: deductions are on hold',
  upheld: 'Reviewed: the result stands',
  voided: 'Reviewed: cancelled, SampCoins undone',
  reversed: 'Reversed by an admin: SampCoins undone',
};

/** Winner, loser, scores, points, balance, rating and the dispute button (docs/game-competition.md). */
export function MatchResult({
  match,
  onChange,
}: {
  match: MatchView;
  onChange?: (m: MatchView) => void;
}) {
  const pn = usePlayerName();
  const { theme } = useTheme();
  const c = theme.colors;
  const { selfId } = useWorkspace();
  const api = useCompetitionApi();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const mine = match.lines.find((l) => l.userId === selfId);
  const canDispute =
    !!mine &&
    match.state === 'settled' &&
    match.scored &&
    Date.parse(match.disputeUntil) > Date.now();
  return (
    <View
      style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
      testID="match-result"
    >
      <Text variant="title">🏆 Match result</Text>
      <Text variant="meta" tone="muted">
        {hubGameTitle(match.game)} · {COMPETITION_TYPE_LABELS[match.type]} ·{' '}
        {STAKES_LABELS[match.stakes]}
      </Text>
      <Text variant="meta" tone="muted">
        {STATE[match.state]}
        {match.end === 'forfeit' ? ' · forfeit' : ''}
        {!match.scored ? ` · ${match.reason}` : ''}
      </Text>
      {match.lines.map((l) => (
        <View key={l.userId} style={[styles.row, { borderTopColor: c.border }]}>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">
              {l.result === 'win' ? '🏆 ' : ''}
              {l.userId === selfId ? 'You' : pn(l.userId, l.name)}
            </Text>
            <Text variant="meta" tone="muted">
              {l.result === 'win' ? 'Winner' : l.result === 'loss' ? 'Lost' : 'Draw'}
              {l.score !== null ? ` · score ${l.score}` : ''}
              {l.ratingAfter !== null && l.ratingBefore !== null
                ? ` · rating ${l.ratingAfter} (${l.ratingAfter >= l.ratingBefore ? '+' : ''}${l.ratingAfter - l.ratingBefore})`
                : ''}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text
              variant="bodyStrong"
              style={{ color: l.deducted ? c.danger : l.earned ? c.success : c.text }}
            >
              {l.earned ? `+${l.earned}` : l.deducted ? `−${l.deducted}` : '0'}
            </Text>
            {l.userId === selfId && l.balanceAfter !== null ? (
              <Text variant="meta" tone="muted">
                Balance {l.balanceAfter}
              </Text>
            ) : null}
          </View>
        </View>
      ))}
      {mine ? (
        <Text variant="meta" tone="muted">
          Why: {mine.why}
        </Text>
      ) : null}
      {match.decision ? (
        <Text variant="meta" tone="muted">
          Decision by {match.decision.by}: {match.decision.note}
        </Text>
      ) : null}
      {canDispute ? (
        open ? (
          <View style={{ gap: space.sm }}>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="What went wrong? (at least 5 characters)"
              placeholderTextColor={c.textSubtle}
              multiline
              maxLength={500}
              style={[styles.input, { borderColor: c.border, color: c.text }]}
            />
            <Button
              title="Send for review"
              disabled={reason.trim().length < 5}
              busy={busy}
              onPress={() => {
                setBusy(true);
                void api
                  .dispute(match.id, reason)
                  .then((m) => {
                    onChange?.(m);
                    setOpen(false);
                  })
                  .finally(() => setBusy(false));
              }}
            />
          </View>
        ) : (
          <Button
            kind="quiet"
            icon="scale-outline"
            title="Dispute this result"
            onPress={() => setOpen(true)}
          />
        )
      ) : null}
    </View>
  );
}

/** In a challenge room: the stakes while playing, the settled result at the end (live). */
export function RoomCompetitionPanel({
  roomId,
  game,
  competition,
  finished,
}: {
  roomId: string;
  game: string;
  competition: RoomCompetition;
  finished: boolean;
}) {
  const { theme } = useTheme();
  const api = useCompetitionApi();
  const rules = useCompetitionLive(useCallback(() => api.rules(), [api])).data;
  const { data: match, setData } = useCompetitionLive(
    useCallback(
      () => (finished ? api.roomMatch(roomId) : Promise.resolve(null)),
      [api, roomId, finished],
    ),
  );
  if (finished && match) return <MatchResult match={match} onChange={setData} />;
  const p = rules ? stakesPreview(rules.config, competition.type, competition.stakes, game) : null;
  return (
    <View style={[styles.banner, { borderColor: theme.colors.accent }]}>
      <Text variant="label">
        ⚔️ {COMPETITION_TYPE_LABELS[competition.type]} · {STAKES_LABELS[competition.stakes]}
        {p ? ` · ${stakesText(p)}` : ''}
        {finished ? ' · settling…' : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: 6 },
  row: { flexDirection: 'row', gap: 8, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  input: { borderWidth: 1, borderRadius: radius.md, padding: 8, minHeight: 60 },
  banner: { borderWidth: 1, borderRadius: radius.lg, padding: space.sm },
});
