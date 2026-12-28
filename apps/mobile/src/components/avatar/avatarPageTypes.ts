import type { AvatarFigure, AvatarSpec } from '@sampledge/contracts';

/** What /avatar-view says to the app. */
export interface AvatarNote {
  ready?: true;
  /** Whether this phone can show 3D. */
  able?: boolean;
  id?: string;
  figure?: AvatarFigure;
  error?: string;
  dirty?: boolean;
  leave?: true;
  save?: AvatarSpec;
  /** The saved avatar as a picture, for people whose profile photo is their avatar. */
  photo?: string | null;
  look?: { name: string; spec: AvatarSpec };
}
export interface AvatarPageProps {
  /** `?studio=1&…` for the studio; nothing for pictures. */
  query?: string;
  onNote: (n: AvatarNote) => void;
  onFail: () => void;
}
export interface AvatarPageHandle {
  /** An order (`to` first), see apps/web/components/avatar/avatar-view.tsx. */
  tell: (m: { to: string } & Record<string, unknown>) => void;
}
