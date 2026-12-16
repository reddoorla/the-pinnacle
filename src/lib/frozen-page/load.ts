import { frozenSlotsFromDoc, type FrozenRenderSlot } from "./from-doc";
import { getFrozenPageDoc, type FrozenPageDoc } from "./frozen-page-doc";
import { frozenArtifacts, type FrozenArtifact } from "./artifacts";
import type { ImageBoxFile } from "./image-size";
import { IMG_BARE_RE, TEXT_RE } from "./substitute";

// Production frozen-page resolution for the shared `[[preview]]` routes. A repo is
// a frozen site iff it has BOTH a committed per-uid template artifact AND a
// published `frozen_page` doc. The committed artifact is checked FIRST (a cheap,
// build-time gate), so a non-frozen repo pays no extra Prismic query and falls
// straight through to the normal `getPageDoc` → `SliceZone` path.

export interface FrozenPageData {
  frozen: true;
  template: string;
  styleCss: string;
  imageBoxes?: ImageBoxFile | undefined;
  slots: FrozenRenderSlot[];
  // SEO/head keys mirror `pageMeta()` (snake_case) — the root +layout.svelte
  // <Seo> reads `page.data.meta_title|meta_description|meta_image|meta_image_alt`,
  // so both load paths must agree on this shape or a frozen page's meta is dropped.
  title: string;
  meta_title?: string | undefined;
  meta_description?: string | undefined;
  meta_image?: string | undefined;
  meta_image_alt?: string | undefined;
}

/** Every slot key the template names, as a text or an image token. */
function templateKeys(template: string): string[] {
  return [...template.matchAll(TEXT_RE), ...template.matchAll(IMG_BARE_RE)].map((m) => m[1]!);
}

/** Compose a committed artifact + a Prismic `frozen_page` doc into the render
 * shape `<FrozenPage>` wants. Slots are decoded via the shared mapper; SEO meta
 * comes from the doc (same keys as `pageMeta`). A token with no slot in the
 * document throws: `substitute` would resolve it to nothing, so an editor who
 * deleted a row would lose the text or image with the build still green. A
 * slot that is present and empty is fine. */
export function buildFrozenData(art: FrozenArtifact, doc: FrozenPageDoc): FrozenPageData {
  const slots = frozenSlotsFromDoc(doc.data.slots);
  const have = new Set(slots.map((s) => s.key));
  const missing = [...new Set(templateKeys(art.template).filter((k) => !have.has(k)))];
  if (missing.length > 0)
    throw new Error(
      `frozen_page ${doc.uid}: the template names slots the document does not have (a row of its slots group deleted?): ${missing.join(", ")}`,
    );
  return {
    frozen: true,
    template: art.template,
    styleCss: art.styleCss,
    imageBoxes: art.imageBoxes,
    slots,
    title: doc.data.title ?? "",
    meta_title: doc.data.meta_title || undefined,
    meta_description: doc.data.meta_description || undefined,
    meta_image: doc.data.meta_image?.url || undefined,
    meta_image_alt: doc.data.meta_image?.alt || undefined,
  };
}

type FrozenReadClient = Parameters<typeof getFrozenPageDoc>[0];

/**
 * Frozen render data for `uid`, or `null` to fall through to the normal path.
 * `artifacts` is injectable for testing; it defaults to the glob-built map.
 */
export async function resolveFrozen(
  client: FrozenReadClient,
  uid: string,
  artifacts: Record<string, FrozenArtifact> = frozenArtifacts,
): Promise<FrozenPageData | null> {
  // Own-key check (not a bracket read): a plain object inherits Object.prototype
  // members, so `artifacts["toString"|"constructor"|"__proto__"|…]` would be a
  // truthy INHERITED value and wrongly trigger a Prismic query on a non-frozen
  // repo. `Object.hasOwn` keeps the "no artifact → no query" invariant exact.
  if (!Object.hasOwn(artifacts, uid)) return null; // not a frozen site → fall through
  const art = artifacts[uid]!;
  const doc = await getFrozenPageDoc(client, uid);
  return doc ? buildFrozenData(art, doc) : null;
}
