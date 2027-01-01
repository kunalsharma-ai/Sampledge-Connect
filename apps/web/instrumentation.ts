/**
 * The public pages are made while the image is built, when nobody can say what the Console has set
 * (lib/site/settings.ts). A start asks for each page once, so that the first visitor and the first
 * search engine already get it with its address, chat and words.
 */
export function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NODE_ENV !== 'production') return;
  const warm = async () => {
    const { SEO_PAGES } = await import('./lib/site/seo-pages');
    for (const { path } of SEO_PAGES)
      await fetch(`http://127.0.0.1:${process.env.PORT || 3000}${path}`, {
        signal: AbortSignal.timeout(10_000),
      }).then(
        (r) => r.arrayBuffer(),
        () => undefined, // the page stays as it is until its first visit
      );
  };
  // After the server listens, and once more when pages from a very fresh build are a minute old.
  for (const wait of [5_000, 75_000]) setTimeout(() => void warm(), wait).unref();
}
