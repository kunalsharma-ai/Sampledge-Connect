'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { useInView } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { AnimatedLogo } from '@/components/brand';
import { SiteLink } from './page-film';

/** The last scene: friends at sunset, and the two people of the logo find each other again. */
export function Closing() {
  const t = useT();
  const ref = React.useRef<HTMLDivElement>(null);
  const near = useInView(ref, { once: true, amount: 0.4 });
  return (
    <section ref={ref} className="sc-closing sc-wall" aria-labelledby="closing-title">
      <div className="sc-closing__words">
        <div className="mx-auto size-24 sm:size-28">
          {near ? <AnimatedLogo mode="intro" tile={false} className="size-full" /> : null}
        </div>
        <h2 id="closing-title" className="sc-h2 mt-6">
          {/* A sentence never breaks in two. */}
          {t('Your World. Your Work. Your Network. One SampConnect.')
            .match(/[^.।。۔]+[.।。۔]*/g)
            ?.map((words) => (
              <React.Fragment key={words}>
                <span className="inline-block">{words.trim()}</span>{' '}
              </React.Fragment>
            ))}
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed">
          {t(
            'Connect with people, accomplish more, discover opportunities and unlock new possibilities through one connected digital experience.',
          )}
        </p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <SiteLink href="/signup" film={t('Join SampConnect')} className="nx-btn nx-btn--main">
            {t('Start Your SampConnect Journey')}{' '}
            <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
          </SiteLink>
          <SiteLink href="/register" film={t('Create your workspace')} className="nx-btn">
            {t('Create a company workspace')}
          </SiteLink>
        </div>
      </div>
      <picture>
        <source srcSet="/site/photos/dock.avif?v=1" type="image/avif" />
        <img
          src="/site/photos/dock.webp?v=1"
          width={1920}
          height={1080}
          alt=""
          loading="lazy"
          decoding="async"
        />
      </picture>
    </section>
  );
}
