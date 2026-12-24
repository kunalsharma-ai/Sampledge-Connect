'use client';
import { ConsoleApp } from '@/components/console/console-app';

/**
 * /console/setup: the same console. While no Console Admin exists it opens on the first-admin
 * setup form; afterwards it is the normal console sign-in (docs/console-admin.md).
 */
export default function ConsoleSetupPage() {
  return <ConsoleApp />;
}
