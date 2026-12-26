import { error } from "@sveltejs/kit";
import { redirectToPreviewURL } from "@prismicio/svelte/kit";
import { createClient, linkResolver } from "$lib/prismicio";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ fetch, request, cookies }) => {
  // No document id holds a backslash or a control character, and @prismicio/client puts either into
  // its query unescaped, which Prismic refuses (as page-load.ts has it for a uid).
  const id = new URL(request.url).searchParams.get("documentId") ?? "";
  if (/[\\\p{Cc}]/u.test(id)) error(404, "Page not found");

  const client = createClient({ fetch });

  return await redirectToPreviewURL({
    client: {
      resolvePreviewURL: (args) => client.resolvePreviewURL({ ...args, linkResolver }),
    },
    request,
    cookies,
  });
};
