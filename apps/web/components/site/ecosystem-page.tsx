'use client';
import type { SiteSettings } from '@sampledge/contracts';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import { ArrowUpRight } from 'lucide-react';
import { AnimatedLogo } from '@/components/brand';
import { SampAppLogo } from '@/components/samp-app-logo';
import { ECOSYSTEM, type Product } from './ecosystem';
import { SitePageFrame } from './site-page';

const AROUND = ECOSYSTEM[0]!.items.filter((p) => p.logo);

function Sky() {
  const t = useT();
  return (
    <div className="sc-eco" role="img" aria-label={t('The products around SampConnect')}>
      <span className="sc-eco__hub">
        <AnimatedLogo mode="intro" tile={false} className="size-full" />
      </span>
      {AROUND.map((p, i) => {
        const a = (i / AROUND.length) * Math.PI * 2 - Math.PI / 2;
        return (
          <span
            key={p.name}
            className="sc-eco__app"
            style={{
              left: `${(50 + Math.cos(a) * 38).toFixed(2)}%`,
              top: `${(50 + Math.sin(a) * 38).toFixed(2)}%`,
            }}
          >
            <SampAppLogo app={p.logo!} size={56} delay={i * 90} still decorative />
          </span>
        );
      })}
    </div>
  );
}

function Card({ p }: { p: Product }) {
  const t = useT();
  const inside = (
    <>
      {p.logo ? (
        <SampAppLogo app={p.logo} size={48} still decorative />
      ) : (
        <span className="sc-eco__letter" aria-hidden>
          {p.name[0]}
        </span>
      )}
      <span>
        <b>{p.name}</b>
        <span>{t(p.line ?? msg('We will introduce it here soon.'))}</span>
      </span>
      {p.url ? <ArrowUpRight aria-hidden /> : null}
    </>
  );
  return p.url ? (
    <a href={p.url} target="_blank" rel="noopener" className="sc-eco__card">
      {inside}
      <span className="sr-only">{t('(opens in a new tab)')}</span>
    </a>
  ) : (
    <div className="sc-eco__card">{inside}</div>
  );
}

/** `addresses` are those of the Console → Website; they win over the ones in ecosystem.ts. */
export function EcosystemPage({ addresses }: { addresses: SiteSettings['products'] }) {
  const t = useT();
  return (
    <SitePageFrame
      slug="ecosystem"
      title={msg('Explore our digital ecosystem')}
      lead={msg(
        'SampConnect is where people meet. Around it stand products for sales, projects, people, research and more, made by the same family.',
      )}
      cta={msg('Join SampConnect')}
      art={<Sky />}
      next="discover"
    >
      {ECOSYSTEM.map((g) => (
        <section key={g.title} className="sc-sec sc-eco__group">
          <h2 className="sc-h2">{t(g.title)}</h2>
          <p className="sc-lead mt-4">{t(g.body)}</p>
          <ul>
            {g.items.map((p) => (
              <li key={p.name}>
                <Card p={{ ...p, url: addresses[p.name] || p.url }} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </SitePageFrame>
  );
}
