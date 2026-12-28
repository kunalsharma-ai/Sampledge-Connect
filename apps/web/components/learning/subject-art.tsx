'use client';
import * as React from 'react';
import type { LearnSubjectId } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

/**
 * One small drawing per subject (docs/learning-hub.md → Subjects), in the subject's own colours. It
 * stands still on a card until somebody points at it, and moves in a header (`live`).
 */
const B = 'var(--lh-bright)';
const S = 'var(--lh-spark)';
const W = '#fff';
const wave = (y: number, h: number) => `M-80 ${y} q20 -${h} 40 0${' t40 0'.repeat(8)} V170 H-80 Z`;

const ART: Record<LearnSubjectId, () => React.ReactNode> = {
  'sub-science': () => (
    <>
      <g className="lh-a-spin" stroke={W} fill="none" strokeWidth="2.5">
        <circle cx="100" cy="75" r="72" stroke="none" />
        {[0, 60, 120].map((r) => (
          <ellipse key={r} cx="100" cy="75" rx="62" ry="22" transform={`rotate(${r} 100 75)`} opacity=".75" />
        ))}
        <circle cx="162" cy="75" r="6" fill={B} stroke="none" />
        <circle cx="69" cy="21.5" r="6" fill={S} stroke="none" />
        <circle cx="69" cy="128.5" r="6" fill={W} stroke="none" />
      </g>
      <circle cx="100" cy="75" r="12" fill={B} className="lh-a-pulse" />
    </>
  ),
  'sub-space': () => (
    <>
      <circle cx="100" cy="78" r="36" fill={S} />
      <path d="M66 66c24 10 46 10 68 0M65 86c24 8 48 8 70 0" stroke={W} strokeOpacity=".45" strokeWidth="5" fill="none" />
      <ellipse cx="100" cy="78" rx="66" ry="15" fill="none" stroke={B} strokeWidth="5" transform="rotate(-16 100 78)" strokeDasharray="124 78 200" />
      <g className="lh-a-spin"><circle cx="100" cy="78" r="70" fill="none" /><circle cx="170" cy="78" r="6" fill={W} /></g>
      {[[24, 30], [178, 26], [38, 124], [158, 132], [64, 18]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="2.6" fill={W} className="lh-a-blink" style={{ animationDelay: `${-i * 0.7}s` }} />
      ))}
    </>
  ),
  'sub-geography': () => (
    <>
      <circle cx="152" cy="34" r="15" fill={B} className="lh-a-pulse" />
      <path d="M8 138 66 44l24 34 20-24 66 84Z" fill={W} fillOpacity=".28" />
      <path d="M66 44 86 72l-12 8-8-7-10 8-7-9Z" fill={W} />
      <path d="M110 54l22 27-10 5-8-7-9 6-8-13Z" fill={W} fillOpacity=".85" />
      <path d="M0 138c40-14 70 10 110-2s60-8 90 2v14H0Z" fill={S} />
      <g className="lh-a-swim" fill={W}><path d="M20 34a9 9 0 0 1 17-4 8 8 0 0 1 12 8H20Z" /><path d="M96 24a7 7 0 0 1 13-3 6 6 0 0 1 9 6H96Z" opacity=".8" /></g>
    </>
  ),
  'sub-history': () => (
    <>
      <circle cx="100" cy="66" r="50" fill={B} opacity=".22" className="lh-a-pulse" />
      <path d="M36 52 100 18l64 34Z" fill={W} />
      <path d="M40 56h120v9H40Z" fill={B} />
      {[52, 78, 104, 130].map((x) => (
        <path key={x} d={`M${x} 68h18v52h-18Z M${x + 6} 68v52 M${x + 12} 68v52`} fill={W} fillOpacity=".85" stroke={S} strokeOpacity=".7" />
      ))}
      <path d="M36 122h128v9H36ZM26 133h148v9H26Z" fill={S} />
    </>
  ),
  'sub-ai': () => (
    <>
      {[[40, 45], [40, 105]].flatMap(([x, y]) =>
        [25, 75, 125].map((h) => <path key={`${y}${h}`} d={`M${x} ${y}L100 ${h}L160 75`} stroke={W} strokeOpacity=".45" strokeWidth="2.5" fill="none" />),
      )}
      {[[40, 45, W], [40, 105, W], [100, 25, S], [100, 75, B], [100, 125, S], [160, 75, B]].map(([x, y, c], i) => (
        <circle key={i} cx={x as number} cy={y as number} r="13" fill={c as string} className="lh-a-pulse" style={{ animationDelay: `${i * 0.25}s` }} />
      ))}
    </>
  ),
  'sub-body': () => (
    <>
      <path className="lh-a-beat" d="M100 128C40 92 42 40 74 38c14-1 22 9 26 18 4-9 12-19 26-18 32 2 34 54-26 90Z" fill={S} stroke={W} strokeWidth="3" />
      <path d="M6 82h52l9-18 12 36 13-52 13 44 9-10h80" fill="none" stroke={W} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx="194" cy="82" r="4" fill={B} className="lh-a-blink" />
    </>
  ),
  'sub-nature': () => (
    <>
      <circle cx="150" cy="38" r="18" fill={B} className="lh-a-pulse" />
      <path d="M96 142c2-40 0-66 4-92" stroke={W} strokeWidth="6" strokeLinecap="round" fill="none" />
      {[[98, 108, 1], [98, 92, -1], [100, 70, 1], [100, 56, -1]].map(([x, y, d], i) => (
        <path key={i} className="lh-a-rock" style={{ transformOrigin: d === 1 ? '0 100%' : '100% 100%', animationDelay: `${-i * 0.6}s` }} d={`M${x} ${y}c${d! * 10}-34 ${d! * 44}-32 ${d! * 56}-30c${-d! * 2} 26 ${-d! * 26} 40 ${-d! * 56} 30Z`} fill={i % 2 ? S : B} fillOpacity=".95" />
      ))}
      <path d="M50 142c30-10 70-10 100 0" stroke={W} strokeWidth="5" strokeLinecap="round" fill="none" opacity=".6" />
    </>
  ),
  'sub-ocean': () => (
    <>
      <path className="lh-a-swim" d={wave(58, 14)} fill={W} fillOpacity=".18" />
      <path className="lh-a-swim" style={{ animationDelay: '-3s' }} d={wave(80, 12)} fill={S} fillOpacity=".35" />
      <g className="lh-a-float">
        <path d="M52 84c18-26 58-28 78-4l24-16-6 22 6 20-24-12c-20 20-60 18-78-10Z" fill={B} />
        <circle cx="74" cy="80" r="4" fill="#04263f" />
        <path d="M94 64c8 10 8 26 0 38" stroke={W} strokeWidth="3.5" fill="none" />
      </g>
      {[[40, 60, 4], [32, 44, 3], [44, 30, 5]].map(([x, y, r], i) => (
        <circle key={i} className="lh-a-float" style={{ animationDelay: `${-i}s` }} cx={x} cy={y} r={r} fill="none" stroke={W} strokeWidth="2" />
      ))}
    </>
  ),
  'sub-mind': () => (
    <>
      <path d="M62 140v-24c-18-10-28-28-26-48 2-32 30-50 62-48 34 2 54 26 54 52l14 24-14 4v14c0 8-6 12-14 12h-14v14Z" fill={W} fillOpacity=".9" />
      <g className="lh-a-spin">
        <path d="M96 66m-26 0a26 26 0 1 1 52 0a22 22 0 1 1-44 0a18 18 0 1 1 36 0a13 13 0 1 1-26 0a8 8 0 1 1 16 0" fill="none" stroke={S} strokeWidth="5" strokeLinecap="round" />
      </g>
      <path className="lh-a-blink" d="M170 26v14M163 33h14M24 34v10M19 39h10" stroke={B} strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  'sub-business': () => (
    <>
      {[[34, 40], [66, 62], [98, 84], [130, 108]].map(([x, h], i) => (
        <rect key={i} x={x} y={140 - h!} width="24" height={h} rx="5" fill={i === 3 ? B : W} fillOpacity={i === 3 ? 1 : 0.35 + i * 0.15} />
      ))}
      <g className="lh-a-float">
        <path d="M100 26c14-14 34-18 44-16 2 12-2 30-16 44l-12 8-22-22Z" fill={W} />
        <circle cx="124" cy="32" r="6" fill={S} />
        <path d="M94 42 80 46l-6 12 16-2ZM116 62l-2 16 12-8 2-14Z" fill={S} />
        <path className="lh-a-blink" d="M92 62 76 78" stroke={B} strokeWidth="8" strokeLinecap="round" />
      </g>
    </>
  ),
  'sub-finance': () => (
    <>
      {[[48, 3], [100, 5], [152, 2]].map(([x, n], k) =>
        Array.from({ length: n! }, (_, i) => (
          <g key={`${k}${i}`}>
            <ellipse cx={x} cy={134 - i * 13} rx="23" ry="8" fill={S} />
            <ellipse cx={x} cy={129 - i * 13} rx="23" ry="8" fill={B} stroke={W} strokeOpacity=".6" />
          </g>
        )),
      )}
      <g className="lh-a-float">
        <circle cx="100" cy="36" r="22" fill={B} stroke={W} strokeWidth="3" />
        <path d="M91 44 109 28M96 28h13v13" stroke="#052e24" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </>
  ),
  'sub-maths': () => (
    <>
      <g className="lh-a-spin" style={{ animationDuration: '40s' }}>
        <circle cx="100" cy="75" r="66" fill="none" />
        {Array.from({ length: 90 }, (_, i) => {
          const r = 6.7 * Math.sqrt(i);
          const a = (i * 137.508 * Math.PI) / 180;
          return <circle key={i} cx={(100 + r * Math.cos(a)).toFixed(1)} cy={(75 + r * Math.sin(a)).toFixed(1)} r={2 + i / 42} fill={i % 3 ? (i % 2 ? S : W) : B} />;
        })}
      </g>
    </>
  ),
  'sub-cultures': () => (
    <>
      <path d="M8 26c60 26 124 26 184 0" fill="none" stroke={W} strokeWidth="3" />
      {[30, 62, 94, 126, 158].map((x, i) => (
        <path key={x} className="lh-a-rock" style={{ transformOrigin: '50% 0', animationDelay: `${-i * 0.4}s` }} d={`M${x - 11} ${38 + (2 - Math.abs(i - 2)) * 4}h24l-12 24Z`} fill={[B, W, S, W, B][i]} />
      ))}
      {[[56, 'M', S], [100, 'a', W], [144, 'M', B]].map(([x, , c], i) => (
        <g key={i} className="lh-a-float" style={{ animationDelay: `${-i * 0.9}s` }}>
          <circle cx={x as number} cy="92" r="13" fill={c as string} />
          <path d={`M${(x as number) - 22} 142c0-24 10-34 22-34s22 10 22 34Z`} fill={c as string} fillOpacity=".85" />
        </g>
      ))}
    </>
  ),
  'sub-inventions': () => (
    <>
      <path d="M100 16c-30 0-46 22-46 44 0 20 12 28 18 42h56c6-14 18-22 18-42 0-22-16-44-46-44Z" fill={B} />
      <path d="M84 62l10 12 6-10 6 10 10-12M94 74v26M106 74v26" fill="none" stroke="#581c87" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M76 108h48v8H76ZM80 119h40v8H80ZM88 130h24v7H88Z" fill={W} />
      <g className="lh-a-blink" stroke={W} strokeWidth="5" strokeLinecap="round"><path d="M34 60H20M180 60h-14M48 22 38 12M152 22l10-10" /></g>
    </>
  ),
  'sub-general': () => (
    <>
      <path d="M100 126c-24-14-52-14-76-6V44c24-8 52-8 76 8 24-16 52-16 76-8v76c-24-8-52-8-76 6Z" fill={W} />
      <path d="M100 54v72M38 62c16-4 32-2 46 4M38 80c16-4 32-2 46 4M116 66c14-6 30-8 46-4M116 84c14-6 30-8 46-4" stroke={S} strokeWidth="4" strokeLinecap="round" fill="none" />
      {[[70, 24, B], [100, 14, S], [132, 26, B]].map(([x, y, c], i) => (
        <path key={i} className="lh-a-float" style={{ animationDelay: `${-i * 0.8}s` }} d={`M${x} ${(y as number) - 10}l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z`} fill={c as string} />
      ))}
    </>
  ),
  'sub-future': () => (
    <>
      {[20, 46, 142, 168].map((x, i) => <rect key={x} x={x} y={[92, 72, 80, 98][i]} width="20" height="60" rx="3" fill={W} fillOpacity=".3" />)}
      <rect x="82" y="62" width="36" height="84" rx="5" fill={W} fillOpacity=".9" />
      <path d="M90 76h20M90 90h20M90 104h20M90 118h20" stroke={S} strokeWidth="5" className="lh-a-blink" />
      <path d="M100 62V40" stroke={W} strokeWidth="4" /><circle cx="100" cy="36" r="6" fill={B} className="lh-a-pulse" />
      <g className="lh-a-swim"><path d="M36 40c0-8 40-8 44 0 8 2 8 8-22 8s-30-6-22-8Z" fill={B} /><path d="M46 36a12 9 0 0 1 24 0Z" fill={W} /></g>
      <path d="M0 146h200" stroke={W} strokeWidth="4" />
    </>
  ),
  'sub-environment': () => (
    <>
      <path d="M-10 150c40-40 90-44 130-24 34-14 66-10 90 6v24H-10Z" fill={S} fillOpacity=".55" />
      {[[60, 116, 58], [138, 118, 74]].map(([x, y, h], i) => (
        <g key={i}>
          <path d={`M${x! - 3} ${y! + 12}L${x} ${y! - h!}L${x! + 3} ${y! + 12}Z`} fill={W} />
          <g className="lh-a-spin" style={{ animationDuration: i ? '7s' : '5s' }}>
            <circle cx={x} cy={y! - h!} r={h! * 0.55} fill="none" />
            {[0, 120, 240].map((r) => <path key={r} transform={`rotate(${r} ${x} ${y! - h!})`} d={`M${x! - 3} ${y! - h!}Q${x! - 5} ${y! - h! * 1.3} ${x} ${y! - h! * 1.55}Q${x! + 4} ${y! - h! * 1.25} ${x! + 3} ${y! - h!}Z`} fill={W} />)}
          </g>
          <circle cx={x} cy={y! - h!} r="4" fill={B} />
        </g>
      ))}
    </>
  ),
  'sub-growth': () => (
    <>
      <path className="lh-a-float" d="M30 24h84c8 0 14 6 14 14v36c0 8-6 14-14 14H70L48 106V88H30c-8 0-14-6-14-14V38c0-8 6-14 14-14Z" fill={W} />
      <path d="M36 46h70M36 64h46" stroke={S} strokeWidth="6" strokeLinecap="round" />
      <g className="lh-a-float" style={{ animationDelay: '-2s' }}>
        <path d="M104 74h62c8 0 14 6 14 14v24c0 8-6 14-14 14h-8v16l-20-16h-34c-8 0-14-6-14-14V88c0-8 6-14 14-14Z" fill={B} />
        {[116, 135, 154].map((x, i) => <circle key={x} cx={x} cy="100" r="5" fill="#6b1409" className="lh-a-blink" style={{ animationDelay: `${i * 0.3}s` }} />)}
      </g>
    </>
  ),
}; // prettier-ignore

export function SubjectArt({
  id,
  live,
  className,
}: {
  id: LearnSubjectId;
  live?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 200 150"
      aria-hidden
      data-live={live ? 'yes' : undefined}
      className={cn('lh-art', className)}
    >
      {ART[id]()}
    </svg>
  );
}
