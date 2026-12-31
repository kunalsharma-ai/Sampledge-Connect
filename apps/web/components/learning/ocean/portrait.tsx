import * as React from 'react';

/** A small drawing of every stop of the dive, for the row, the lists and the picture without 3D. */
const DRAW: Record<string, React.ReactNode> = {
  'reef-life': <path d="M10 42V28M10 34c-5-1-6-5-6-9M10 32c5-1 6-6 6-10M26 42V20M26 32c-5-1-6-6-6-11M26 28c5-1 7-6 6-12M40 42V30M40 36c-4-1-5-4-5-7M40 34c4-1 5-5 5-8" fill="none" strokeWidth="4" strokeLinecap="round" />,
  turtle: <><ellipse cx="23" cy="25" rx="14" ry="9" /><circle cx="41" cy="22" r="4.5" /><path d="M31 20 38 6 27 17zM29 32l4 11-9-10zM12 30l-7 7 3-9z" /><path d="M11 25h24M14 21c6-4 13-4 18 0" fill="none" stroke="#0008" strokeWidth="1.2" /></>,
  'blue-whale': <><path d="M46 25C44 16 34 14 24 16 15 18 10 21 6 20L1 14l1 8-1 7 7-4c6 8 32 12 38 0z" /><circle cx="37" cy="24" r="1.3" fill="#000" /><path d="M45 27c-6 4-14 5-20 4" fill="none" stroke="#0006" strokeWidth="1.2" /></>,
  'giant-squid': <><path d="M3 24 12 15l16 3v12l-16 3z" /><path d="M28 20c8-5 12 1 19-3M28 23c7-1 12 1 19 0M28 26c8 2 12-1 19 4M28 28c8 5 11 2 17 9" fill="none" strokeWidth="2.4" strokeLinecap="round" /><circle cx="26" cy="22" r="2.4" fill="#fff" /><circle cx="26" cy="22" r="1.3" fill="#000" /></>,
  'vampire-squid': <><path d="M24 4c8 0 11 7 11 13 6 6 8 15 6 25l-6-6-5 7-6-7-6 7-5-7-6 6c-2-10 0-19 6-25 0-6 3-13 11-13z" /><path d="M13 12 5 6l4 11zM35 12l8-6-4 11z" /><circle cx="19" cy="18" r="3" fill="#7fd6ff" /><circle cx="29" cy="18" r="3" fill="#7fd6ff" /></>,
  'sperm-whale': <><path d="M46 14v14c-8 6-24 6-34 0L3 34l1-9-3-8 10 4c6-5 20-9 35-7z" /><circle cx="33" cy="25" r="1.3" fill="#000" /><path d="M46 28c-5 1-9 1-13-1" fill="none" stroke="#0008" strokeWidth="1.4" /></>,
  anglerfish: <><path d="M8 27C10 14 26 11 36 19l5-3-2 9 3 11c-10 7-27 6-32-3L2 38l2-11-2-9z" /><path d="M26 15C26 5 38 3 42 9" fill="none" strokeWidth="2" /><circle cx="42" cy="10" r="3.4" fill="#aaffee" stroke="none" /><path d="m30 24 3 5 2-5 2 5 2-4M29 34l3-5 2 5 2-5 3 5" fill="none" stroke="#fff" strokeWidth="1.5" /><circle cx="27" cy="21" r="1.8" fill="#fff" /></>,
  vents: <><path d="m6 44 5-24h8l5 24z" fill="#6b5a58" stroke="none" /><path d="M15 18c-5-5 4-7 0-14M19 18c4-4-1-7 3-12" fill="none" stroke="#9aa" strokeWidth="3" strokeLinecap="round" /><path d="M31 44V28M37 44V24M43 44V31" stroke="#fff8e8" strokeWidth="4" /><path d="M31 29v-6M37 25v-7M43 32v-6" strokeWidth="5" strokeLinecap="round" /></>,
  'beaked-whale': <><path d="M47 26 40 25C35 16 22 15 12 21L3 15l1 8-2 7 9-4c8 8 24 9 30 2z" /><circle cx="36" cy="22" r="1.3" fill="#000" /><path d="m17 19-3-6 8 5z" /></>,
  dumbo: <><path d="M24 7c8 0 12 6 12 13 5 5 8 11 9 18-6-3-8 2-12 1s-6 2-9 2-6-1-9-2-6-4-12-1c1-7 4-13 9-18C12 13 16 7 24 7z" /><ellipse cx="8" cy="14" rx="4" ry="8" transform="rotate(-50 8 14)" /><ellipse cx="40" cy="14" rx="4" ry="8" transform="rotate(50 40 14)" /><circle cx="19" cy="21" r="2.2" fill="#1b1420" /><circle cx="29" cy="21" r="2.2" fill="#1b1420" /></>,
  snailfish: <><path d="M46 23c-3-9-14-9-20-5C18 21 8 22 2 23c6 3 14 5 22 8 9 5 20 1 22-8z" /><path d="M36 30c-2 6-7 8-11 7l4-8z" opacity=".7" /><circle cx="40" cy="21" r="1.6" fill="#000" /></>,
  amphipod: <><path d="M39 33C42 20 33 9 20 10 9 11 5 21 8 29l6-2c-1-6 1-11 7-11 8 0 12 7 10 15z" /><path d="M17 11v6M24 11l-1 6M31 15l-4 5M36 22l-6 2M12 16l5 4" fill="none" stroke="#0007" strokeWidth="1.4" /><path d="M20 20v9M24 21l1 9M28 25l2 9M39 33l7 3M38 35l6 6" fill="none" strokeWidth="1.8" strokeLinecap="round" /></>,
}; // prettier-ignore

export const Portrait = ({ id, colour, size }: { id: string; colour: string; size: number }) => (
  <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className="shrink-0" fill={colour} stroke={colour} strokeLinejoin="round" strokeWidth={0.6}>
    {DRAW[id]}
  </svg>
); // prettier-ignore
