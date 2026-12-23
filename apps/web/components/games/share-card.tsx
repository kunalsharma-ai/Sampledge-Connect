import { ANON_PLAYER, type GameShareCard } from '@sampledge/contracts';

/** A shared score, badge or certificate (docs/game-sharing.md), as the page and dialog show it. */
export function ShareCard({ card }: { card: GameShareCard }) {
  const certificate = card.kind === 'certificate';
  const on = new Date(`${card.on}T12:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return (
    <div
      className="w-full overflow-hidden rounded-3xl p-1.5 shadow-xl"
      style={{ background: `linear-gradient(135deg, ${card.colors[0]}, ${card.colors[1]})` }}
      data-testid="share-card"
    >
      <div
        className={
          certificate
            ? 'flex flex-col items-center gap-2 rounded-[20px] border-4 border-double border-amber-500 bg-amber-50 p-6 text-center text-slate-900'
            : 'flex flex-col items-center gap-2 rounded-[20px] bg-black/25 p-6 text-center text-white'
        }
      >
        <div className="text-meta font-semibold uppercase tracking-[0.25em] opacity-80">
          {certificate ? 'Certificate of achievement' : 'SampConnect Games'}
        </div>
        <div className="text-7xl leading-tight">{card.emoji}</div>
        {certificate ? <div className="text-label opacity-80">Awarded to</div> : null}
        <div className="text-title font-bold">{card.name ?? ANON_PLAYER}</div>
        {card.headline === card.title ? null : (
          <div className="text-label font-semibold opacity-90">{card.title}</div>
        )}
        <div className="text-heading font-black leading-tight">{card.headline}</div>
        <div className="text-body opacity-90">{card.detail}</div>
        {card.facts.length ? (
          <dl className="mt-2 flex flex-wrap justify-center gap-2">
            {card.facts.map((f) => (
              <div
                key={f.label}
                className={
                  certificate
                    ? 'rounded-xl bg-amber-100 px-3 py-1.5'
                    : 'rounded-xl bg-white/20 px-3 py-1.5'
                }
              >
                <dt className="text-meta opacity-80">{f.label}</dt>
                <dd className="text-label font-bold tabular-nums">{f.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="mt-1 text-meta opacity-80">{on} · Checked by SampConnect</div>
      </div>
    </div>
  );
}
