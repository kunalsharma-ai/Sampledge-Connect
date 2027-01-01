import { graphOf } from '@/lib/site/seo';
import { siteLive } from '@/lib/site/settings';
import { Measure } from './measure';
import { Support } from './support';

/** Never closes the script it stands in. */
const safe = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

/**
 * What every public page carries besides its content: structured data, the support button and, when
 * the Console has an id for it, visitor numbers. A server component: put it in the page or layout.
 */
export async function SiteExtras({ path }: { path: string }) {
  const s = await siteLive();
  const graph = graphOf(path, s);
  const own = s.settings.seo.pages[path]?.jsonLd;
  const { ga4, gtm } = s.settings.seo;
  return (
    <>
      {graph.length ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safe({ '@context': 'https://schema.org', '@graph': graph }),
          }}
        />
      ) : null}
      {own ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safe(JSON.parse(own)) }}
        />
      ) : null}
      <Support support={s.settings.support} email={s.settings.contact.email} />
      {ga4 || gtm ? <Measure ga4={ga4} gtm={gtm} /> : null}
    </>
  );
}
