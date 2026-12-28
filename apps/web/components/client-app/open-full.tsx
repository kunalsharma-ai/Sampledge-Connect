'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { BrandLoader } from '../brand';

/**
 * The person's own SampConnect, in a tab of its own. lib/workplace.ts noted which app it came from when the page
 * loaded; /app asks for a sign-in when this browser has none.
 */
export function OpenFull() {
  const router = useRouter();
  React.useEffect(() => router.replace('/app'), [router]);
  return <BrandLoader label="Opening SampConnect…" />;
}
