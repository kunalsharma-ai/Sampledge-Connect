import { Redirect } from 'expo-router';

/** Blocked people are part of My Safety & Privacy now; older links still open it. */
export default function Blocked() {
  return <Redirect href="/settings/safety" />;
}
