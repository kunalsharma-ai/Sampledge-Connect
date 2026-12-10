import { useSyncExternalStore } from 'react';

/** One welcome greeting right after a sign-in or sign-up on this phone. */
export type WelcomeKind = 'login' | 'signup';
let pending: WelcomeKind | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function requestWelcome(kind: WelcomeKind = 'login') {
  pending = kind;
  emit();
}
export function clearWelcome() {
  pending = null;
  emit();
}
export function useWelcome(): WelcomeKind | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => pending,
  );
}
