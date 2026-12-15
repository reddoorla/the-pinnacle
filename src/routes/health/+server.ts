import { createClient, isPlaceholderRepo } from "$lib/prismicio";
import type { RequestHandler } from "./$types";

// Deploys as a Netlify function under adapter-netlify v6 — a live probe, so it
// must never be prerendered.
export const prerender = false;

type PrismicHealth = "ok" | "error" | "skipped";

// Server-side Prismic reachability probe. Hits the PUBLIC repository-metadata
// endpoint (getRepository — no token), time-boxed, and returns ONLY a status
// string. The repository body is never included: /health is public and
// unauthenticated, so it exposes booleans and status strings, nothing more.
async function probePrismic(fetch: typeof globalThis.fetch): Promise<PrismicHealth> {
  if (isPlaceholderRepo) return "skipped";
  const client = createClient({ fetch });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("prismic health probe timed out")), 5000);
    });
    await Promise.race([client.getRepository(), timeout]);
    return "ok";
  } catch {
    return "error";
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const GET: RequestHandler = async ({ fetch }) => {
  const prismic = await probePrismic(fetch);
  // The site ships no form: its /contact was deleted, and nothing in src/ calls
  // an ingest action or endpoint (see the privacy detector's `forms`). Strictly
  // `true`, the fleet convention's `forms.none` (maintenance
  // src/audits/form-e2e.ts): a claim the form probe checks, not a verdict.
  const forms = { none: true as const };
  // The downstream function-health audit treats an unreachable endpoint as "not
  // present"; since we are inside the handler, the function ran, so ok is false
  // only when the Prismic probe actively errored.
  const ok = prismic !== "error";
  return Response.json({ ok, prismic, forms });
};
