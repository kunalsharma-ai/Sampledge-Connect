'use client';
import { ConsoleApp } from '@/components/console/console-app';

/**
 * /console/setup: the same console. While no Super admin exists it opens on the first-admin
 * setup form; afterwards it is the normal console sign-in (docs/super-admin.md).
 */
export default function ConsoleSetupPage() {
  return <ConsoleApp />;
}
