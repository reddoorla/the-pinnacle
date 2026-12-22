import { frozenArtifacts } from "$lib/frozen-page/artifacts";
import { isNetlifyMirrorHost } from "$lib/indexability";
import { PRIVACY_PATH, PRIVACY_POLICY_DRAFT } from "$lib/privacy/policy";
import { createClient, isPlaceholderRepo } from "$lib/prismicio";
import type { RequestHandler } from "./$types";

// Rendered PER REQUEST, not prerendered (#140): a prerendered sitemap lists the
// build origin's URLs on every host the build is served from, including the
// netlify.app mirror. See robots.txt/+server.ts.
export const prerender = false;

/** Indexable routes that exist in the FILESYSTEM rather than in Prismic.
 *
 *  Everything else is discovered by querying the CMS, which structurally
 *  cannot see a hard-coded route. Today the only one is /privacy, and only
 *  once its policy is published (PRIVACY_POLICY_DRAFT off): a draft policy is
 *  kept out of the index.
 *
 *  Only genuinely public, indexable routes belong here — never /dev/*, the
 *  slice simulator or /preview (see NOINDEX_PREFIXES in $lib/seo). */
const STATIC_ROUTES = PRIVACY_POLICY_DRAFT ? [] : [PRIVACY_PATH];

export const GET: RequestHandler = async ({ fetch, url }) => {
  const origin = url.origin;
  // The netlify.app mirror offers nothing to crawl — and so does not spend a
  // Prismic query per request building a list it would throw away.
  const mirror = isNetlifyMirrorHost(url.hostname);

  // One entry per page the site serves ("home" renders at "/"): every
  // published `frozen_page` with a committed template, which is what the live
  // pages are, and every `page` document, which the routes serve when no
  // frozen page has that uid. Empty on an unconfigured starter so the route
  // works before Prismic is wired.
  type Entry = { path: string; lastmod?: string };
  const published = new Map<string, string | null>(); // uid -> last publication date
  if (!mirror && !isPlaceholderRepo) {
    const client = createClient({ fetch });
    const [frozen, pages] = await Promise.all([
      client.getAllByType("frozen_page"),
      client.getAllByType("page"),
    ]);
    for (const { uid, last_publication_date } of frozen) {
      if (uid && Object.hasOwn(frozenArtifacts, uid)) published.set(uid, last_publication_date);
    }
    for (const { uid, last_publication_date } of pages) {
      if (uid && !published.has(uid)) published.set(uid, last_publication_date);
    }
  }
  const pageEntries: Entry[] = [...published].map(([uid, date]) => ({
    path: uid === "home" ? "/" : `/${uid}`,
    lastmod: new Date(date ?? Date.now()).toISOString(),
  }));

  // A static route carries no <lastmod>. While this was prerendered, build time
  // stood in for it; rendered per request, "now" would claim the page changed on
  // every fetch, and a crawler that catches a lastmod lying stops trusting it
  // for the whole sitemap. The element is optional, so omitting it is honest.
  const entries: Entry[] = [
    ...pageEntries,
    ...(mirror ? [] : STATIC_ROUTES).map((path) => ({ path })),
  ];

  const urls = entries.map(
    ({ path, lastmod }) => `  <url>
    <loc>${origin}${path}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ""}
  </url>`,
  );

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`;

  return new Response(xml, {
    headers: { "Content-Type": "application/xml" },
  });
};
