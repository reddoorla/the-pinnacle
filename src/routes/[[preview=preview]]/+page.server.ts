import { error } from "@sveltejs/kit";

import { resolveFrozen } from "$lib/frozen-page/load";
import { loadPage } from "$lib/page-load";
import { createClient, isPlaceholderRepo } from "$lib/prismicio";

export async function load({ fetch, cookies }) {
  // An unconfigured template has no content: answer 404 (which the
  // placeholder-repo prerender rule in sveltekit.config.js tolerates) instead of
  // querying a repository that does not exist and failing the build with a 500.
  if (isPlaceholderRepo) error(404, "Page not found");

  const client = createClient({ fetch, cookies });

  // The homepage is the live page's own markup, frozen
  // (src/lib/frozen-page/frozen/home.html), with every text and image filled
  // from the `frozen_page` document with uid "home" (the operator, 12-14:
  // decisions/2026-12-14-2209-p1-145-switch-to-frozen-page.md in the home base).
  // Without that document it falls back to the `page` document "home", but
  // only while the repository holds some other `frozen_page`: with none, the
  // Content API rejects the uid field and `/` fails loudly (frozen-page-doc.ts).
  const frozen = await resolveFrozen(client, "home");
  if (frozen) return frozen;
  return loadPage(client, "home");
}

// On an unconfigured starter, skip prerendering "/" — the load above would
// 404 on the placeholder repo and fail the build. Real sites still prerender
// the home route normally.
export function entries() {
  return isPlaceholderRepo ? [] : [{}];
}
