'use client';
import './insights.css';
import * as React from 'react';
import {
  BarChart3,
  Clapperboard,
  FileBarChart,
  Flame,
  Heart,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  MessagesSquare,
  Newspaper,
  PhoneCall,
  Target,
  Trophy,
  Users,
  UsersRound,
  Waypoints,
  type LucideIcon,
} from 'lucide-react';
import type { HubSectionId } from '@sampledge/contracts';
import { INSIGHT_LOOKS } from '@sampledge/design-tokens';
import { cn } from '@sampledge/ui';
import { SectionIcon, useSectionStyle } from '../section/section-identity';

/** Each part of Analytics & Insights in its own colours (docs/insights.md → Design). */

export const HUB_ICONS: Record<HubSectionId, LucideIcon> = {
  overview: LayoutDashboard,
  insights: Lightbulb,
  social: Newspaper,
  audience: Users,
  content: BarChart3,
  engagement: Heart,
  stories: Clapperboard,
  networking: Waypoints,
  communication: MessagesSquare,
  calls: PhoneCall,
  groups: UsersRound,
  productivity: ListChecks,
  streaks: Flame,
  rewards: Trophy,
  goals: Target,
  reports: FileBarChart,
};

/** Everything inside takes this section's colours: accents, charts and strong gradients. */
export function Look({
  section,
  className,
  children,
}: {
  section: HubSectionId;
  className?: string;
  children: React.ReactNode;
}) {
  const style = useSectionStyle(INSIGHT_LOOKS[section], { space: 'network' });
  return (
    <div className={className} style={style}>
      {children}
    </div>
  );
}

export function HubIcon({
  section,
  size = 28,
  className,
}: {
  section: HubSectionId;
  size?: number;
  className?: string;
}) {
  return (
    <SectionIcon
      section={INSIGHT_LOOKS[section]}
      space="network"
      icon={HUB_ICONS[section]}
      size={size}
      className={cn('shrink-0', className)}
      interactive
    />
  );
}

/** `data-off-screen` for an element nobody sees: its animations wait (insights.css). */
export function useOffScreen<T extends HTMLElement>(): [React.RefObject<T | null>, '' | undefined] {
  const ref = React.useRef<T>(null);
  const [off, setOff] = React.useState(true);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return setOff(false);
    const io = new IntersectionObserver(([e]) => setOff(!e!.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, off ? '' : undefined];
}
