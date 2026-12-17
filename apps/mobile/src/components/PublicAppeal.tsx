import { useState } from 'react';
import { View } from 'react-native';
import { Button } from './Button';
import { Field } from './NetworkBits';
import { Text } from './Text';
import { normaliseUrl } from '../auth/session';
import { space } from '../theme/themes';

/**
 * Banned or suspended (docs/safety.md): appeal without signing in, with email + case number.
 * The server answers the same whether or not they match, so it can't be used to probe accounts.
 */
export function PublicAppeal({
  serverUrl,
  email,
  caseNo,
}: {
  serverUrl: string;
  email: string;
  caseNo: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [mail, setMail] = useState(email);
  const [ref, setRef] = useState(caseNo ?? '');
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  if (!open)
    return <Button title="Appeal this decision" kind="quiet" onPress={() => setOpen(true)} />;
  if (state === 'sent')
    return (
      <Text variant="meta" tone="muted">
        Thanks. If the details match an account, a SampConnect reviewer will read your appeal and
        reply by email.
      </Text>
    );
  const send = async () => {
    setState('sending');
    try {
      const res = await fetch(`${normaliseUrl(serverUrl)}/v1/safety/appeals/public`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: mail.trim(), caseNo: ref.trim(), message }),
      });
      setState(res.ok ? 'sent' : 'error');
    } catch {
      setState('error');
    }
  };
  return (
    <View style={{ gap: space.sm }}>
      <Field
        label="Email"
        value={mail}
        onChangeText={setMail}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <Field
        label="Case number"
        value={ref}
        onChangeText={setRef}
        autoCapitalize="characters"
        placeholder="SC-…"
      />
      <Field
        label="Why should we look again?"
        value={message}
        onChangeText={setMessage}
        multiline
        autoCorrect
      />
      {state === 'error' ? (
        <Text variant="meta" tone="danger">
          Couldn’t send it. Try again in a moment.
        </Text>
      ) : null}
      <Button
        title="Send appeal"
        busy={state === 'sending'}
        disabled={!mail.includes('@') || ref.trim().length < 4 || message.trim().length < 10}
        onPress={() => void send()}
      />
    </View>
  );
}
