import { ImageResponse } from 'next/og';
import { ANON_PLAYER } from '@sampledge/contracts';
import { fetchGameShare } from '@/lib/server-api';

export const alt = 'A SampConnect Games result';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Drawn here: an emoji would be fetched from another company's server for every picture. */
const Trophy = () => (
  <svg width="116" height="116" viewBox="0 0 64 64" fill="none">
    <path d="M17 13H6c0 12 5 18 14 19M47 13h11c0 12-5 18-14 19" stroke="#D97706" strokeWidth="4" />
    <path d="M15 6h34v14c0 12-7 20-17 20S15 32 15 20z" fill="#FBBF24" />
    <path d="M21 6h7v31c-5-3-7-10-7-17z" fill="#FDE68A" />
    <path d="M28 39h8v9h-8z" fill="#D97706" />
    <path d="M19 48h26v9H19z" fill="#92400E" />
  </svg>
);

/** The picture of a shared score, badge or certificate, for link previews and downloads. */
export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const card = await fetchGameShare((await params).code);
  if (!card) return new Response('Not found', { status: 404 });
  const certificate = card.kind === 'certificate';
  const [a, b] = card.colors;
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        padding: 28,
        background: `linear-gradient(135deg, ${a}, ${b})`,
        fontFamily: 'sans-serif',
      }}
    >
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          gap: 12,
          borderRadius: 36,
          padding: 32,
          ...(certificate
            ? { background: '#FFFBEB', color: '#0F172A', border: '8px solid #D97706' }
            : { background: 'rgba(0,0,0,0.28)', color: '#fff' }),
        }}
      >
        <div style={{ fontSize: 26, letterSpacing: 8, opacity: 0.85 }}>
          {certificate ? 'CERTIFICATE OF ACHIEVEMENT' : 'SAMPCONNECT GAMES'}
        </div>
        <Trophy />
        <div style={{ fontSize: 38, fontWeight: 700 }}>{card.name ?? ANON_PLAYER}</div>
        <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.05 }}>{card.headline}</div>
        <div style={{ fontSize: 32, opacity: 0.9 }}>
          {card.headline === card.title ? card.detail : `${card.title} · ${card.detail}`}
        </div>
        {card.facts.length ? (
          <div style={{ display: 'flex', gap: 18, marginTop: 10 }}>
            {card.facts.map((f) => (
              <div
                key={f.label}
                style={{
                  display: 'flex',
                  gap: 10,
                  padding: '10px 24px',
                  borderRadius: 999,
                  fontSize: 26,
                  background: certificate ? '#FDE68A' : 'rgba(255,255,255,0.22)',
                }}
              >
                {`${f.label}: ${f.value}`}
              </div>
            ))}
          </div>
        ) : null}
        <div style={{ fontSize: 24, opacity: 0.8, marginTop: 8 }}>
          {`${new Date(card.on).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' })} · Checked by SampConnect`}
        </div>
      </div>
    </div>,
    // Kept for an hour only, so closing the link takes the picture down too.
    { ...size, headers: { 'cache-control': 'public, max-age=3600' } },
  );
}
