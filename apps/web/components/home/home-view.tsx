'use client';
import { HOME_VIEW, homeSky, type MoodThemeId } from '@sampledge/design-tokens';

/**
 * The view behind the Home greeting (docs/home.md → The view): the sky of this hour, the sun or
 * the moon where it stands now, clouds or stars, and hills in the colours of your mood with a few
 * houses on them. Drawn, no pictures. Only transform and opacity move.
 */
export function HomeView({ now, mood }: { now: Date; mood: MoodThemeId }) {
  const v = homeSky(now, mood);
  return (
    <div
      aria-hidden
      className="sc-view pointer-events-none absolute inset-0 overflow-hidden"
      data-light={v.light.kind}
      data-testid="home-view"
      style={{
        backgroundImage: `linear-gradient(180deg, ${v.sky[0]} 0%, ${v.sky[1]} 48%, ${v.sky[2]} 92%)`,
      }}
    >
      {v.stars > 0.1
        ? HOME_VIEW.stars.map(([x, y, r], i) => (
            <span
              key={i}
              className="sc-view-star"
              style={{
                left: `${x}%`,
                top: `${y}%`,
                width: r,
                height: r,
                ['--o' as string]: v.stars,
                animationDelay: `${-(i % 7) * 0.9}s`,
              }}
            />
          ))
        : null}
      <span
        className="sc-view-light"
        style={{
          ['--x' as string]: `${v.light.x * 100}%`,
          ['--y' as string]: `${v.light.y * 100}%`,
          ['--light' as string]: v.light.color,
          ['--shade' as string]: v.sky[1],
        }}
      />
      {CLOUDS.map((c, i) => (
        <svg
          key={i}
          viewBox="0 0 120 44"
          className="sc-view-cloud"
          style={{
            top: c.top,
            width: c.w,
            opacity: c.o * (1 - v.stars * 0.75),
            animationDuration: `${c.d}s`,
            animationDelay: `${-c.at * c.d}s`,
          }}
        >
          <path d={HOME_VIEW.cloud} fill="#fff" />
        </svg>
      ))}
      <svg viewBox="0 0 1200 200" preserveAspectRatio="xMidYMax slice" className="sc-view-hills">
        <path d={HOME_VIEW.hills[0]} fill={v.hills[0]} />
        <path d={HOME_VIEW.hills[1]} fill={v.hills[1]} />
        {HOME_VIEW.houses.map(([x, y, s, wall, roof], i) => (
          <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
            <rect x="-13" y="-18" width="26" height="20" rx="2" fill={wall} />
            <path d="M-17-17 0-32 17-17Z" fill={roof} />
            {[-8, 2].map((wx, n) => (
              <rect
                key={n}
                className={v.windows ? 'sc-view-window' : undefined}
                style={{ animationDelay: `${-(i * 2 + n) * 1.3}s` }}
                x={wx}
                y="-12"
                width="6"
                height="7"
                rx="1"
                fill={v.windows ? '#ffd76a' : '#0b5a40'}
              />
            ))}
          </g>
        ))}
        {HOME_VIEW.trees.map(([x, y, s], i) => (
          <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
            <g className="sc-view-tree" style={{ animationDelay: `${-i * 1.1}s` }}>
              <path d="M-2 0h4v-12h-4Z" fill="#5a3518" />
              <ellipse cy="-22" rx="11" ry="14" fill={v.hills[2]} />
            </g>
          </g>
        ))}
        <path d={HOME_VIEW.hills[2]} fill={v.hills[2]} />
      </svg>
    </div>
  );
}

const CLOUDS = [
  { top: '31%', w: 120, o: 0.5, d: 120, at: 0.62 },
  { top: '38%', w: 78, o: 0.38, d: 160, at: 0.86 },
  { top: '28%', w: 92, o: 0.3, d: 140, at: 0.3 },
];
