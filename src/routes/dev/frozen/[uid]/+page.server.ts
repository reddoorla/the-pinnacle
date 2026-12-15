import { error } from "@sveltejs/kit";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { frozenArtifacts } from "$lib/frozen-page/artifacts";
import type { FrozenPageData } from "$lib/frozen-page/load";
import type { FrozenRenderSlot } from "$lib/frozen-page/from-doc";
import fixture from "$lib/frozen-page/fixture/home.slots.json";
import { HOVER_SLOT } from "$lib/frozen-page/hover-swap";

// Local matching surface for the frozen page: the committed template and
// stylesheet, filled from the freeze's own slot values
// (src/lib/frozen-page/fixture/), through the same <FrozenPage> the home route
// renders. It exists because `/` cannot render until Prismic holds a published
// `frozen_page` "home": the smoke tests, the a11y gate and the matching harness
// read this route instead. /dev's layout guard 404s it on a deployed site.
//
// The fixture carries no image URLs (the freeze's point at the Blux CDN, which
// must never reach a build). For a local visual check, put each image at
// `static/dev-frozen/<file>` with a `static/dev-frozen/index.json` mapping slot
// key to file name (gitignored; scratch, never deployed), and this route uses
// them.
export const prerender = false;

function localImages(): Record<string, string> {
  const index = join(process.cwd(), "static", "dev-frozen", "index.json");
  if (!existsSync(index)) return {};
  return JSON.parse(readFileSync(index, "utf8")) as Record<string, string>;
}

export function load({ params }): FrozenPageData {
  const art = Object.hasOwn(frozenArtifacts, params.uid) ? frozenArtifacts[params.uid] : undefined;
  if (!art || params.uid !== "home") error(404, "Not found");

  const images = localImages();
  const slots: FrozenRenderSlot[] = (fixture as FrozenRenderSlot[]).map((s) =>
    s.kind === "image"
      ? { ...s, url: images[s.key] ? `/dev-frozen/${images[s.key]}` : undefined, alt: s.alt ?? "" }
      : s,
  );
  if (images["hover"])
    slots.push({ key: HOVER_SLOT, kind: "image", url: `/dev-frozen/${images["hover"]}` });

  return {
    frozen: true,
    template: art.template,
    styleCss: art.styleCss,
    slots,
    title: "",
  };
}
