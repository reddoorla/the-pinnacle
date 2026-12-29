#!/usr/bin/env node
// Seeds the Pinnacle's frozen home page into Prismic: the `frozen_page`
// document with uid `home`, whose slots fill the frozen template.
//
//   node scripts/seed/seed-frozen-home.mjs --assets-only [--film-dir <dir>]
//   node scripts/seed/seed-frozen-home.mjs --dry-run [--out <file.json>]
//   node scripts/seed/seed-frozen-home.mjs (--create | --update <id>) [--film-dir <dir>]
//
// Needs PRISMIC_TOKEN_THE_PINNACLE (or PRISMIC_WRITE_TOKEN). Copied from the
// Tower's seed (the-tower-burbank `scripts/seed/seed-frozen-home.mjs` and
// `seed-home.mjs` at 2cfdd12) and fed by the freeze instead of a PoC export.
// Its inputs are committed beside it, so it re-runs from git:
//
// - freeze/the-pinnacle.slots.json: `reddoor-maint blux freeze` (maintenance
//   0.124.0) of the live page, 12-15: 68 image and 93 text slots.
// - src/lib/frozen-page/frozen/home.html: the page's template, read directly
//   (TEMPLATE), so the seed and the page cannot drift. It is the freezer's
//   tokenized template with two deliberate hand edits, each an `[artifact]`
//   line in matching/LEDGER.md (the map's class, and the Google Fonts link).
//   The slots are its tokens, in page order (one per `⟦t:KEY⟧` / `⟦i:KEY⟧`).
//   Four manifest slots name no token and are dropped (NOT_PLACED).
// - freeze/live-home.html: the live page as served on 12-15 18:05Z, the
//   fidelity test's reference.
// - originals.json: every original image the template places, with the sha256
//   of the file on Blux's originals host. Plus the hover band's second
//   photograph, which the freeze did not capture (see HOVER_SLOT). An upload is found again by its note
//   `sha256:<hash>`, so a second run fetches nothing and uploads nothing, and
//   still works once Blux is gone.
// - alt-text.json: each image's alt text, for client review.
//
// Text is stored decoded (`&amp;` → `&`); the page re-escapes it. The two
// footer addresses are decoded from live's Cloudflare email protection, not
// left as "[email protected]". Images are the originals from
// dv4tl7yyk1zlp.cloudfront.net, with live's `data-opt="crop:…"` kept as the
// field's imgix `rect` and as its `edit` offset (the Migration API stores the
// crop from `edit`). The hero film is a `<video src>`, so its slot carries a
// media URL, not an Image field: the 67.5 MB original re-encoded first (the
// same file, by sha256, as the Tower's film):
//   reddoor-maint video <original.mp4> --profile player --name the-pinnacle-film --out <dir>
//
// It writes the document through the Migration API: a draft in the repository's
// Migration release, published from the Prismic dashboard. It never publishes.
// The first run needs `--create`; until `home` is published, later runs need `--update <id>`.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const REPOSITORY = "the-pinnacle";
/** The page's template: the seed and the page read the same file. */
export const TEMPLATE = join(here, "../../src/lib/frozen-page/frozen/home.html");
export const MANIFEST = join(here, "freeze/the-pinnacle.slots.json");
export const LIVE = join(here, "freeze/live-home.html");

/** Blux's originals host: `<site or library uuid>/<media file>`. */
export const ORIGINALS_HOST = "https://dv4tl7yyk1zlp.cloudfront.net";

/**
 * Manifest slots the template never places, so no visitor sees them: the
 * freezer read the doctype as a text run, and the three favicon links in
 * <head> as images (the site's favicon is served from the capture instead).
 */
export const NOT_PLACED = new Set(["h.t0", "h.i23", "h.i24", "h.i25"]);

/** The hero film's slot, and the re-encoded file the seed uploads for it. */
export const FILM_SLOT = "h.i26";
export const FILM = "the-pinnacle-film-720.mp4";

/**
 * The hover band's second photograph (page-block-3). Live's site script swapped
 * it in on pointer-over, so the freeze never saw it: it lives only in the
 * script, under the same Blux uuid as the band's first photograph
 * (`8deab325…`, slot h.i4). It is not a token of the template: the seed
 * appends it as a slot of its own, after the template's, which the page reads
 * as HOVER_SLOT in src/lib/frozen-page/hover-swap.ts.
 */
export const HOVER_SLOT = "h.hover";
export const HOVER_FILE = "b03c96a3-f782-401a-bbac-590134519338.jpg";
export const HOVER_UUID = "9f707371-2399-4950-9293-acb43a97f118";

/** The social image (og:image): the one live names, its hero photograph. */
export const META_IMAGE = "cc9a1835-faba-4784-8c88-9155bbb7d086.jpg";

export const TITLE = "The Pinnacle";
/**
 * Drafted from the page's own words (bands 1, 2 and 3); live has none. For
 * client review: docs/launch-handoff.md.
 */
export const META_DESCRIPTION =
  "Premier office space at the intersection of it all: 625,000 SF in two six-story buildings at 3300 and 3400 West Olive Ave, in the heart of the Media Capital of the World.";

/**
 * @typedef {{ id: string, url: string, width?: number, height?: number, filename?: string, notes?: string }} Asset
 * @typedef {Record<string, { title: string, alt: string, decorative: boolean, clientReview: boolean, note?: string }>} AltText
 * @typedef {Record<string, { uuid: string, sha256: string, bytes: number, width: number, height: number }>} Originals
 * @typedef {{ key: string, kind: "text" | "image", text?: string, url?: string, section?: string }} ManifestSlot
 * @typedef {{ slots: ManifestSlot[], title?: string, metaTitle?: string }} Manifest
 * @typedef {{ key: string, kind: "text" | "image" }} TemplateSlot
 */

const MEDIA_URL =
  /\/\/(?:dv4tl7yyk1zlp|d3syaxnfm3oj0e)\.cloudfront\.net\/([0-9a-f-]{36})\/(?:[^/]+\/)*([0-9a-f-]{36}\.\w+)$/;

/**
 * Every slot the template names, in the order it first names them.
 * @param {string} template
 * @returns {TemplateSlot[]}
 */
export function templateSlots(template) {
  /** @type {Map<string, TemplateSlot>} */
  const seen = new Map();
  for (const m of template.matchAll(/⟦([ti]):([^⟧]+)⟧/g)) {
    const key = /** @type {string} */ (m[2]);
    if (!seen.has(key)) seen.set(key, { key, kind: m[1] === "t" ? "text" : "image" });
  }
  return [...seen.values()];
}

/**
 * The plain text of a manifest text run, which the freezer keeps as HTML.
 * @param {string} html
 */
export function decodeEntities(html) {
  /** @type {Record<string, string>} */
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return html.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === "#") {
      return String.fromCodePoint(
        e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10),
      );
    }
    const c = named[e.toLowerCase()];
    if (c === undefined) throw new Error(`no decoding for the entity ${m}`);
    return c;
  });
}

/**
 * The live media file a manifest image url names, and the Blux uuid it is
 * stored under (the site's own, or Portfolio's shared library).
 * @param {string} url
 */
export function mediaOf(url) {
  const m = MEDIA_URL.exec(url);
  if (!m) throw new Error(`not a Blux media url: ${url}`);
  return { uuid: /** @type {string} */ (m[1]), file: /** @type {string} */ (m[2]) };
}

/**
 * Cloudflare's email obfuscation: hex pairs, each XORed with the first.
 * @param {string} hex
 */
export function decodeCfEmail(hex) {
  const key = parseInt(hex.slice(0, 2), 16);
  let s = "";
  for (let i = 2; i < hex.length; i += 2)
    s += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  return s;
}

/**
 * The email address behind each text slot the template wraps in a Cloudflare
 * email-protection span (`data-cfemail="<hex>">⟦t:KEY⟧`).
 * @param {string} template
 * @returns {Map<string, string>}
 */
export function emailSlots(template) {
  return new Map(
    [...template.matchAll(/data-cfemail="([0-9a-fA-F]+)"[^>]*>⟦t:([^⟧]+)⟧/g)].map((m) => [
      /** @type {string} */ (m[2]),
      decodeCfEmail(/** @type {string} */ (m[1])),
    ]),
  );
}

/**
 * Live's crop of each image slot, from the `data-opt="crop:WxHxXxY"` on the
 * element that carries its token, as `[x, y, w, h]` on the original file.
 * @param {string} template
 * @returns {Map<string, number[]>}
 */
export function cropSlots(template) {
  /** @type {Map<string, number[]>} */
  const out = new Map();
  for (const m of template.matchAll(/<[a-z][^>]*>/gi)) {
    const tag = m[0];
    const key = /⟦i:([^⟧]+)⟧/.exec(tag)?.[1];
    const crop = /data-opt="[^"]*crop:(\d+)x(\d+)x(\d+)x(\d+)/.exec(tag);
    if (key && crop) {
      const [w, h, x, y] = crop.slice(1).map(Number);
      out.set(key, [/** @type {number} */ (x), /** @type {number} */ (y), w, h].map(Number));
    }
  }
  return out;
}

/**
 * The manifest's slots by key, text decoded and image urls resolved to their
 * live media file.
 * @param {Manifest} manifest
 * @returns {Map<string, { kind: string, text?: string, file?: string, uuid?: string }>}
 */
export function manifestSlots(manifest) {
  return new Map(
    manifest.slots.map((s) => [
      s.key,
      s.kind === "text"
        ? { kind: s.kind, text: decodeEntities(s.text ?? "") }
        : { kind: s.kind, ...mediaOf(s.url ?? "") },
    ]),
  );
}

/**
 * Every original image the template places, once each, in page order, then the
 * hover band's photograph, with the url of the file on Blux's originals host.
 * @param {string} template
 * @param {Manifest} manifest
 * @returns {Array<{ file: string, uuid: string, url: string }>}
 */
export function placedOriginals(template, manifest) {
  const slots = manifestSlots(manifest);
  /** @type {Map<string, { file: string, uuid: string, url: string }>} */
  const out = new Map();
  for (const { key, kind } of templateSlots(template)) {
    if (kind !== "image" || key === FILM_SLOT) continue;
    const s = slots.get(key);
    if (!s?.file || !s.uuid) throw new Error(`the manifest has no image for ${key}`);
    if (!out.has(s.file))
      out.set(s.file, { file: s.file, uuid: s.uuid, url: `${ORIGINALS_HOST}/${s.uuid}/${s.file}` });
  }
  out.set(HOVER_FILE, {
    file: HOVER_FILE,
    uuid: HOVER_UUID,
    url: `${ORIGINALS_HOST}/${HOVER_UUID}/${HOVER_FILE}`,
  });
  return [...out.values()];
}

/**
 * The alt text an image carries on the page: empty where it is decorative.
 * @param {string} file
 * @param {AltText} altText
 */
export function altInPlace(file, altText) {
  const entry = altText[file];
  if (entry === undefined) throw new Error(`no alt text written for ${file}`);
  return entry.decorative ? "" : entry.alt;
}

/**
 * An image field for a live media file: its uploaded original, live's crop as
 * the imgix `rect` and as `edit`'s x/y offset (the Migration API stores the
 * crop from `edit`, not from the url), and its alt text.
 * @param {string} file
 * @param {Map<string, Asset>} assetsByFile
 * @param {AltText} altText
 * @param {number[]} [crop] `[x, y, w, h]`
 * @returns {any}
 */
export function imageField(file, assetsByFile, altText, crop) {
  const a = assetsByFile.get(file);
  if (!a) throw new Error(`no uploaded asset for ${file}`);
  const [x, y, w, h] = crop ?? [0, 0, a.width ?? 0, a.height ?? 0];
  const base = a.url.split("?")[0];
  return {
    id: a.id,
    url: crop ? `${base}?auto=format,compress&rect=${x},${y},${w},${h}&w=${w}&h=${h}` : a.url,
    dimensions: { width: w, height: h },
    // The Migration API stores the crop from `edit` and ignores the url's
    // `rect`: an edit of {x:0,y:0} published live's gallery uncropped (12-15,
    // rect=0,0,1920,1180 where live crops from y=101; the matching gate read
    // page-block-15 at 0.61). So the crop's offset goes in `edit` too.
    edit: { x, y, zoom: 1, background: "transparent" },
    alt: altInPlace(file, altText),
    copyright: null,
  };
}

/**
 * The slot group's items, in the Migration API's shape, in page order.
 * @param {{
 *   template: string,
 *   manifest: Manifest,
 *   assetsByFile: Map<string, Asset>,
 *   film: Asset,
 *   altText: AltText,
 * }} input
 * @returns {any[]}
 */
export function buildSlots({ template, manifest, assetsByFile, film, altText }) {
  const slots = manifestSlots(manifest);
  const emails = emailSlots(template);
  const crops = cropSlots(template);
  const placed = templateSlots(template).map(({ key, kind }) => {
    const from = slots.get(key);
    if (!from) throw new Error(`the manifest has no slot ${key}`);
    if (from.kind !== kind) throw new Error(`slot ${key} is ${from.kind} in the manifest`);
    if (kind === "text") {
      const text = emails.get(key) ?? from.text ?? "";
      return {
        key,
        kind,
        text: text ? [{ type: "paragraph", text, spans: [] }] : [],
        image: {},
        media_url: null,
      };
    }
    if (key === FILM_SLOT) return { key, kind, text: [], image: {}, media_url: film.url };
    const file = /** @type {string} */ (from.file);
    return {
      key,
      kind,
      text: [],
      image: imageField(file, assetsByFile, altText, crops.get(key)),
      media_url: null,
    };
  });
  // The hover band's photograph follows the template's own slots: no token
  // names it, and no crop (the layer covers the band).
  const hover = {
    key: HOVER_SLOT,
    kind: "image",
    text: [],
    image: imageField(HOVER_FILE, assetsByFile, altText),
    media_url: null,
  };
  return [...placed, hover];
}

/**
 * The whole document's data.
 * @param {Parameters<typeof buildSlots>[0]} input
 */
export function buildData(input) {
  return {
    title: TITLE,
    meta_title: TITLE,
    meta_description: META_DESCRIPTION,
    meta_image: imageField(META_IMAGE, input.assetsByFile, input.altText),
    slots: buildSlots(input),
  };
}

/**
 * The media library's assets by the sha256 in their note.
 * @param {Asset[]} assets
 * @returns {Map<string, Asset>}
 */
export function assetsBySha(assets) {
  return new Map(
    assets.flatMap((a) =>
      (/sha256:([0-9a-f]{64})/.exec(a.notes ?? "") ?? []).slice(1).map((h) => [h, a]),
    ),
  );
}

// ---------------------------------------------------------------------------
// The network part: run only from the command line.

/** @param {string} token @returns {Promise<Asset[]>} */
async function listAssets(token) {
  /** @type {Asset[]} */
  const all = [];
  let cursor;
  for (;;) {
    const url = new URL("https://asset-api.prismic.io/assets");
    url.searchParams.set("limit", "100");
    if (cursor) url.searchParams.set("cursor", cursor);
    const res = await fetch(url, {
      headers: { repository: REPOSITORY, authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`Asset API list: HTTP ${res.status}`);
    const body = await res.json();
    all.push(...(body.items ?? []));
    if (!body.cursor || (body.items ?? []).length === 0) return all;
    cursor = body.cursor;
  }
}

/** @param {Uint8Array} bytes */
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * Which write `home` gets. The published document wins; with none, `--update <id>`
 * names a draft from an earlier run, and `--create` makes a new one.
 * @param {{ published: { id: string } | null, create: boolean, updateId?: string }} input
 * @returns {{ action: "update", id: string } | { action: "create" }}
 */
export function planWrite({ published, create, updateId }) {
  if (published) {
    if (updateId && updateId !== published.id)
      throw new Error(
        `--update ${updateId} names a different document than the published home (${published.id})`,
      );
    return { action: "update", id: published.id };
  }
  if (updateId) return { action: "update", id: updateId };
  if (create) return { action: "create" };
  throw new Error(
    "no published frozen_page/home exists. A draft from an earlier run may sit in the Migration release: pass --update <id> (the id from that draft's dashboard URL) to update it, or --create if there is none.",
  );
}

/** @param {string[]} args @param {string} flag */
function valueOf(args, flag) {
  const i = args.indexOf(flag);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (!v || v.startsWith("--")) throw new Error(`${flag} needs a value`);
  return v;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const assetsOnly = args.includes("--assets-only");
  const filmDir = valueOf(args, "--film-dir");
  const out = valueOf(args, "--out");
  const create = args.includes("--create");
  const updateId = valueOf(args, "--update");
  const token = process.env.PRISMIC_TOKEN_THE_PINNACLE || process.env.PRISMIC_WRITE_TOKEN;
  if (!token) throw new Error("PRISMIC_TOKEN_THE_PINNACLE is not set");

  const template = await readFile(TEMPLATE, "utf8");
  /** @type {Manifest} */
  const manifest = JSON.parse(await readFile(MANIFEST, "utf8"));
  /** @type {Originals} */
  const originals = JSON.parse(await readFile(join(here, "originals.json"), "utf8"));
  /** @type {AltText} */
  const altText = JSON.parse(await readFile(join(here, "alt-text.json"), "utf8"));

  const prismic = await import("@prismicio/client");
  const writeClient = prismic.createWriteClient(REPOSITORY, { writeToken: token });
  // The write is planned before anything is uploaded, so a run that names no
  // write (or the wrong document) refuses with nothing sent. `--assets-only`
  // writes no document, so it needs no plan.
  /** @type {any} */
  let home = null;
  /** @type {ReturnType<typeof planWrite> | null} */
  let plan = null;
  if (!assetsOnly) {
    let typeMissing = false;
    const client = prismic.createClient(REPOSITORY, { accessToken: undefined });
    // Only "not found" means there is no home to update; anything else stops the
    // run rather than creating a second `home`. A repository without the
    // `frozen_page` document yet answers a parsing error naming the field: the
    // Content API knows a type's fields only once a document of that type exists
    // (measured 2026-12-15: after #4's apply job created the type, a uid lookup
    // still answered "unexpected field 'my.frozen_page.uid'"). So that error means "nothing published", not "no type": planWrite
    // still demands --create, and the Migration API refuses a type that truly
    // does not exist ("The requested custom type does not exist").
    home = await client.getByUID("frozen_page", "home").catch((e) => {
      if (e instanceof prismic.NotFoundError) return null;
      if (e instanceof prismic.ParsingError && /my\.frozen_page\.uid/.test(e.message)) {
        typeMissing = true;
        return null;
      }
      return Promise.reject(e);
    });
    if (typeMissing) {
      console.log(
        "the Content API knows no frozen_page document yet (it knows a type's fields only once a document of it exists); if the type itself is missing, the Migration API refuses the write",
      );
    }
    try {
      plan = planWrite({ published: home, create, updateId });
    } catch (e) {
      if (!dryRun) throw e;
      console.log(`dry run: ${e instanceof Error ? e.message : e}`);
    }
  }

  const existing = await listAssets(token);
  const bySha = assetsBySha(existing);

  /** @type {Map<string, Asset>} */
  const assetsByFile = new Map();
  let uploaded = 0;
  /**
   * @param {string} file @param {string} title @param {Uint8Array} bytes
   * @param {string} hash @param {string} from @param {string | undefined} alt
   */
  const upload = async (file, title, bytes, hash, from, alt) => {
    uploaded++;
    console.log(`upload ${file} (${bytes.length} bytes)${dryRun ? " [dry]" : ""}`);
    if (dryRun) {
      return { id: `dry-${file}`, url: `https://example.invalid/${file}`, filename: file };
    }
    // createAsset is the client's own upload call (public in its JS, private in
    // its types); the Migration helper would re-upload on every run.
    return /** @type {any} */ (writeClient).createAsset(bytes, title, {
      alt,
      notes: `sha256:${hash} · seeded from ${from} · alt for client review`,
      tags: ["pinnacle-seed"],
    });
  };

  const placed = placedOriginals(template, manifest);
  for (const o of placed) {
    const pin = originals[o.file];
    if (!pin) throw new Error(`originals.json has no ${o.file}`);
    const found = bySha.get(pin.sha256);
    if (found) {
      assetsByFile.set(o.file, found);
      continue;
    }
    const res = await fetch(o.url);
    if (!res.ok) throw new Error(`${o.url}: HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const hash = sha256(bytes);
    if (hash !== pin.sha256) throw new Error(`${o.file}: sha256 ${hash} is not originals.json's`);
    const alt = altText[o.file]?.alt || undefined;
    const a = await upload(o.file, altText[o.file]?.title ?? o.file, bytes, hash, o.url, alt);
    assetsByFile.set(o.file, { width: pin.width, height: pin.height, ...a });
  }

  // The film: found by its file name (a re-encode is not byte-stable), or
  // uploaded from --film-dir.
  let film = existing.find((a) => a.filename === FILM);
  if (!film) {
    if (!filmDir) throw new Error(`${FILM} is not uploaded: re-encode it and pass --film-dir`);
    const bytes = new Uint8Array(await readFile(join(filmDir, FILM)));
    film = await upload(FILM, FILM, bytes, sha256(bytes), FILM, undefined);
  }
  const total = placed.length + 1;
  console.log(
    `assets: ${total} in all, ${uploaded} uploaded, ${total - uploaded} already there${dryRun ? " (dry run: nothing sent)" : ""}`,
  );
  if (assetsOnly) return;

  const data = buildData({
    template,
    manifest,
    assetsByFile,
    film: /** @type {Asset} */ (film),
    altText,
  });
  const slots = data.slots;
  const images = slots.filter((s) => s.kind === "image" && s.image.id).length;
  console.log(
    `frozen_page/home: ${slots.length} slots (${images} images bound, ${slots.filter((s) => s.kind === "text").length} text, ${slots.filter((s) => s.media_url).length} media)`,
  );
  const fresh = { type: "frozen_page", uid: "home", lang: "en-us", data };
  const doc =
    plan?.action === "update" ? (home ? { ...home, data } : { id: plan.id, ...fresh }) : fresh;
  if (dryRun) {
    if (out) await writeFile(out, `${JSON.stringify(doc, null, 2)}\n`);
    const would =
      plan === null
        ? "stop (see above)"
        : plan.action === "update"
          ? `update ${plan.id}`
          : "create";
    console.log(`dry run: would ${would} frozen_page/home${out ? ` (written to ${out})` : ""}`);
    return;
  }
  if (plan === null) throw new Error("no write planned");
  const migration = prismic.createMigration();
  if (plan.action === "update") migration.updateDocument(/** @type {any} */ (doc), "Home (frozen)");
  else migration.createDocument(/** @type {any} */ (doc), "Home (frozen)");
  await writeClient.migrate(migration, {
    reporter: (e) =>
      e.type.endsWith(":done") || e.type === "end" ? console.log(e.type) : undefined,
  });
  console.log(
    `frozen_page/home ${plan.action === "update" ? "updated" : "created"} in the Migration release: publish it in the dashboard`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    // The Migration API's validation errors carry the field-level reasons here.
    if (e?.response) console.error(JSON.stringify(e.response, null, 2));
    process.exit(1);
  });
}
