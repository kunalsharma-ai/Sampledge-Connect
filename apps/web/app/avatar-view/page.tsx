import type { Metadata } from 'next';
import { AvatarView } from '@/components/avatar/avatar-view';

export const metadata: Metadata = {
  title: '3D Avatar Studio',
  robots: { index: false, follow: false },
};

/** The 3D avatar pictures and studio of the phone app (docs/avatar-studio.md → 3D avatars). */
export default function Page() {
  return <AvatarView />;
}
