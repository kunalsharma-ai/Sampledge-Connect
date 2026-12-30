'use client';
import {
  Briefcase,
  Gift,
  Globe,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  Megaphone,
  ShoppingBag,
  Sparkles,
  Star,
  Stethoscope,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { CP_COLORS, type CpColor, type CpCommunity, type CpIcon } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

const ICON: Record<CpIcon, LucideIcon> = {
  users: UsersRound,
  'shopping-bag': ShoppingBag,
  briefcase: Briefcase,
  stethoscope: Stethoscope,
  'heart-handshake': HeartHandshake,
  'heart-pulse': HeartPulse,
  megaphone: Megaphone,
  sparkles: Sparkles,
  gift: Gift,
  'graduation-cap': GraduationCap,
  globe: Globe,
  star: Star,
};
export const cpGradient = (color: CpColor) =>
  `linear-gradient(135deg, ${CP_COLORS[color][0]}, ${CP_COLORS[color][1]})`;

/** The coloured tile of a community; without one: ours, for posts that are for everybody. */
export function CommunityIcon({
  community,
  className,
}: {
  community: Pick<CpCommunity, 'icon' | 'color'> | null;
  className?: string;
}) {
  const Icon = community ? ICON[community.icon] : Megaphone;
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-11 shrink-0 place-items-center rounded-2xl text-white shadow-sm [&>svg]:size-[46%]',
        className,
      )}
      style={{
        background: community
          ? cpGradient(community.color)
          : 'linear-gradient(135deg, #E11D48, #7C3AED)',
      }}
    >
      <Icon />
    </span>
  );
}
