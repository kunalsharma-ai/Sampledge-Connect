import { ImageResponse } from 'next/og';
import { renderQrCard, scanProfileUrl } from '@sampledge/contracts';
import { fetchPublicCard } from '@/lib/server-api';

export const alt = 'SampConnect profile card';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** The picture in link previews: name, role and the person's own QR card design. */
export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const card = await fetchPublicCard(code);
  const name = card?.displayName ?? 'SampConnect';
  const role = card ? [card.title, card.headline].filter(Boolean).join(' · ') : 'Profile';
  const org = card?.organizationName ?? '';
  const [a, b] = card?.design.canvas.colors ?? ['#5B8CFF', '#8B5CF6'];
  const qr = card
    ? renderQrCard({
        url: scanProfileUrl(new URL(card.url).origin, card.code, true),
        design: {
          ...card.design,
          center: card.design.center === 'photo' ? 'initials' : card.design.center,
          showName: false,
        },
        name,
      })
    : null;
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        padding: 64,
        gap: 56,
        background: `linear-gradient(135deg, ${a}, ${b})`,
        color: '#fff',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: 18 }}>
        <div style={{ fontSize: 28, letterSpacing: 6, textTransform: 'uppercase', opacity: 0.85 }}>
          SampConnect
        </div>
        <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05 }}>{name}</div>
        {role ? <div style={{ fontSize: 36, opacity: 0.95 }}>{role}</div> : null}
        {org ? <div style={{ fontSize: 30, opacity: 0.8 }}>{org}</div> : null}
        <div
          style={{
            marginTop: 18,
            display: 'flex',
            alignSelf: 'flex-start',
            padding: '14px 28px',
            borderRadius: 999,
            background: 'rgba(255,255,255,0.2)',
            fontSize: 28,
          }}
        >
          Scan or tap to connect
        </div>
      </div>
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt=""
          width={380}
          height={Math.round((380 * qr.height) / qr.width)}
          src={`data:image/svg+xml;base64,${Buffer.from(qr.svg).toString('base64')}`}
        />
      ) : null}
    </div>,
    size,
  );
}
