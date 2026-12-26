import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { HOVER_SLOT as PAGE_HOVER_SLOT } from "../../src/lib/frozen-page/hover-swap";
import {
  TEMPLATE,
  buildData,
  buildSlots,
  cropSlots,
  decodeCfEmail,
  decodeEntities,
  emailSlots,
  imageField,
  manifestSlots,
  placedOriginals,
  planWrite,
  templateSlots,
  FILM_SLOT,
  HOVER_FILE,
  HOVER_SLOT,
  META_IMAGE,
  NOT_PLACED,
  ORIGINALS_HOST,
  // @ts-expect-error -- a plain .mjs script with no type declarations
} from "./seed-frozen-home.mjs";

type Slot = {
  key: string;
  kind: "text" | "image";
  text: { type: string; text: string; spans: unknown[] }[];
  image: {
    id?: string;
    url?: string;
    alt?: string;
    dimensions?: { width: number; height: number };
  };
  media_url: string | null;
};
type Original = { uuid: string; sha256: string; width: number; height: number };

const here = __dirname;
const read = (p: string) => readFileSync(join(here, p), "utf8");
// The page's template, which the seed reads too (TEMPLATE).
const template = readFileSync(TEMPLATE, "utf8");
const manifest = JSON.parse(read("freeze/the-pinnacle.slots.json"));
const liveHtml = read("freeze/live-home.html");
const altText: Record<string, { alt: string; decorative: boolean; clientReview: boolean }> =
  JSON.parse(read("alt-text.json"));
const originals: Record<string, Original> = JSON.parse(read("originals.json"));

const SITE_UUID = "9f707371-2399-4950-9293-acb43a97f118";
const PORTFOLIO_UUID = "48547cc1-bd7a-48ac-b9bd-b3a23118e374";

// One fake upload per pinned original, as the seed's upload step leaves them.
const assetsByFile = new Map(
  Object.entries(originals).map(([file, o], i) => [
    file,
    {
      id: `a${i}`,
      url: `https://images.prismic.io/the-pinnacle/a${i}_${file}?auto=format,compress`,
      width: o.width,
      height: o.height,
    },
  ]),
);
const film = {
  id: "film",
  url: "https://the-pinnacle.cdn.prismic.io/the-pinnacle/the-pinnacle-film-720.mp4",
};
const input = { template, manifest, assetsByFile, film, altText };
const slots: Slot[] = buildSlots(input);
const byKey = new Map(slots.map((s) => [s.key, s]));
const fileOfUrl = (url: string) => /a\d+_([^?]+)/.exec(url)?.[1];

/** The template with the seeded values in, as the page renders a document:
 * text escaped, an empty text slot as `&nbsp;`, an image as its url. */
function render(values: Slot[]): string {
  const by = new Map(values.map((s) => [s.key, s]));
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return template.replace(/⟦([ti]):([^⟧]+)⟧/g, (_m, kind: string, key: string) => {
    const s = by.get(key);
    if (!s) return "";
    if (kind === "i") return esc(s.image.url ?? s.media_url ?? "");
    const text = s.text.map((b) => b.text).join("\n");
    return text.trim() ? esc(text) : "&nbsp;";
  });
}

/** What a visitor's browser holds: live after Cloudflare's decoder has run. */
function liveDocument(): Document {
  const d = new JSDOM(liveHtml).window.document;
  for (const s of d.querySelectorAll("[data-cfemail]"))
    s.textContent = decodeCfEmail(s.getAttribute("data-cfemail")!);
  return d;
}
const renderedDocument = (values: Slot[]) => new JSDOM(render(values)).window.document;

/** Where an element sits: its band (`page-block-N`, or header / footer /
 * page), its row (the nearest Blux id: a band's item or a slide), and its own
 * element (tag and classes). */
function place(el: Element): string {
  const band =
    [...ancestors(el)].find((a) => /^page-block-\d+$/.test(a.id))?.id ??
    el.closest("header, footer, nav")?.tagName.toLowerCase() ??
    "page";
  const row = el.closest("[id]")?.id ?? "-";
  return `${band} | ${row} | ${el.tagName.toLowerCase()}.${el.className}`;
}
function* ancestors(el: Element) {
  for (let a: Element | null = el; a; a = a.parentElement) yield a;
}

/** The document as a reader sees its text: scripts and styles gone, and the
 * map emptied (live's map placeholder, "map loading...", is the one run the
 * freezer replaced). */
function visibleText(d: Document): Document {
  for (const n of d.querySelectorAll("script, style, noscript, template")) n.remove();
  const map = d.getElementById("burbank_map");
  if (map) map.textContent = "";
  return d;
}

/** Every block's whole text, keyed by its band (`page-block-N`) or its
 * landmark, with the whitespace at its edges as a run's own text keeps it
 * collapsed to single spaces. textRuns trims each run, so a space lost at a
 * run's edge (between "convenience" and "within reach") shows only here. */
function blockTexts(d: Document): [string, string][] {
  return [...visibleText(d).querySelectorAll("header, footer, nav, [id^='page-block-']")]
    .filter((el) => /^page-block-\d+$/.test(el.id) || /^(HEADER|FOOTER|NAV)$/.test(el.tagName))
    .map((el) => [
      /^page-block-/.test(el.id) ? el.id : el.tagName.toLowerCase(),
      (el.textContent ?? "").replace(/\s+/g, " ").trim(),
    ]);
}

/** Every visible text run in document order, with its place. */
function textRuns(d: Document): string[] {
  visibleText(d);
  const walker = d.createTreeWalker(d.body, 4);
  const out: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n as Text).data.replace(/\s+/g, " ").trim();
    if (text) out.push(`${place(n.parentElement!)} | ${text}`);
  }
  return out;
}

/** Every placed image and video in document order: its place, its file, and
 * its crop. Live names the file in `data-media` and its crop in `data-opt`;
 * the render in the seeded url and its imgix `rect`. */
function imageRuns(d: Document, isLive: boolean): string[] {
  const out: string[] = [];
  for (const el of d.body.querySelectorAll("*")) {
    if (el.tagName === "VIDEO") {
      const src = el.getAttribute("src") ?? "";
      out.push(`${place(el)} | video ${isLive ? src.split("/").pop() : src}`);
      continue;
    }
    if (isLive) {
      const file = el.getAttribute("data-media");
      if (!file) continue;
      const crop = /crop:(\d+)x(\d+)x(\d+)x(\d+)/.exec(el.getAttribute("data-opt") ?? "");
      out.push(`${place(el)} | ${file} | ${crop ? crop.slice(1).join(",") : "-"}`);
    } else {
      const m = /url\(["']?([^)"']+)/.exec(el.getAttribute("style") ?? "");
      const url = m?.[1];
      if (!url || !url.startsWith("https://images.prismic.io/")) continue;
      const r = /rect=(\d+),(\d+),(\d+),(\d+)/.exec(url);
      const crop = r ? [r[3], r[4], r[1], r[2]].join(",") : "-";
      out.push(`${place(el)} | ${fileOfUrl(url)} | ${crop}`);
    }
  }
  return out;
}

/** Every link: its place, its target and its text. An email-protection href
 * reads as the `mailto:` it stands for, and live's in-page `/#N` as the
 * `#page-block-N` the freezer resolves it to (which block each nav link should
 * reach is the page's work, not the seed's). */
function linkRuns(d: Document): string[] {
  return [...d.body.querySelectorAll("a")].map((a) => {
    const href = a.getAttribute("href") ?? "";
    const cf = /\/cdn-cgi\/l\/email-protection#([0-9a-f]+)/i.exec(href);
    const inPage = /^\/#(\d+)$/.exec(href);
    const target = cf
      ? `mailto:${decodeCfEmail(cf[1]!)}`
      : inPage
        ? `#page-block-${inPage[1]}`
        : href;
    return `${place(a)} | ${target} | ${(a.textContent ?? "").replace(/\s+/g, " ").trim()}`;
  });
}

describe("seed-frozen-home: the slots", () => {
  it("has exactly one slot per template token, in page order, then the hover band's photograph", () => {
    const tokens = [...new Set([...template.matchAll(/⟦[ti]:([^⟧]+)⟧/g)].map((m) => m[1]))];
    // The one named exception: h.hover is no token, so it follows the template's
    // slots as the last slot (the hover band's second photograph, see HOVER_SLOT).
    expect(slots.map((s) => s.key)).toEqual([...tokens, HOVER_SLOT]);
    expect(templateSlots(template)).toHaveLength(tokens.length);
    expect(template).not.toContain(`⟦i:${HOVER_SLOT}⟧`);
  });

  it("names the hover slot as the page does", () => {
    expect(HOVER_SLOT).toBe(PAGE_HOVER_SLOT);
  });

  it("drops only the manifest slots no visitor sees: the doctype run and the head's favicon links", () => {
    const unplaced = manifest.slots
      .map((s: { key: string }) => s.key)
      .filter((k: string) => !byKey.has(k));
    expect(new Set(unplaced)).toEqual(NOT_PLACED);
    const body = new JSDOM(liveHtml).window.document.body.innerHTML;
    for (const key of NOT_PLACED as Set<string>) {
      const s = manifest.slots.find((x: { key: string }) => x.key === key);
      expect(body, key).not.toContain(s.kind === "text" ? s.text : s.url);
    }
  });

  it("counts: 158 slots, 92 text, 65 images bound, the film, from 55 originals", () => {
    expect(manifest.slots.filter((s: { kind: string }) => s.kind === "image")).toHaveLength(68);
    expect(manifest.slots.filter((s: { kind: string }) => s.kind === "text")).toHaveLength(93);
    expect(slots).toHaveLength(158);
    expect(slots.filter((s) => s.kind === "text")).toHaveLength(92);
    expect(slots.filter((s) => s.image.id)).toHaveLength(65);
    expect(slots.filter((s) => s.media_url)).toEqual([byKey.get(FILM_SLOT)]);
    const placed = placedOriginals(template, manifest);
    expect(placed).toHaveLength(55);
    expect(placed.filter((o: { uuid: string }) => o.uuid === PORTFOLIO_UUID)).toHaveLength(5);
    // 49 of the template's originals, and the hover band's photograph.
    expect(placed.filter((o: { uuid: string }) => o.uuid === SITE_UUID)).toHaveLength(50);
    // 14 of the image slots place one of Portfolio's 5.
    const slotsFromPortfolio = slots.filter(
      (s) => s.image.id && manifestSlots(manifest).get(s.key)?.uuid === PORTFOLIO_UUID,
    );
    expect(slotsFromPortfolio).toHaveLength(14);
  });

  it("fills the gallery: 7 slides, each a bound photo, its rule and two captions", () => {
    const d = renderedDocument(slots);
    const slider = d.querySelector("#page-block-15 .caslider")!;
    const slides = [...slider.children];
    expect(slides).toHaveLength(7);
    for (const [i, slide] of slides.entries()) {
      const images = slide.querySelectorAll('[style*="url(https://images.prismic.io/"]');
      expect(images, `slide ${i}`).toHaveLength(2);
      const captions = textRuns(new JSDOM(slide.outerHTML).window.document);
      expect(captions, `slide ${i}`).toHaveLength(2);
    }
    const gallery = slots.filter((s) => s.key.startsWith("s4.i"));
    expect(gallery).toHaveLength(14);
    expect(gallery.every((s) => s.image.id)).toBe(true);
  });

  it("pins every placed original once, under the Blux uuid live serves it from", () => {
    const placed = placedOriginals(template, manifest);
    expect(Object.keys(originals).sort()).toEqual(
      placed.map((o: { file: string }) => o.file).sort(),
    );
    for (const o of placed) {
      expect(originals[o.file]!.uuid, o.file).toBe(o.uuid);
      expect(originals[o.file]!.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(o.url).toBe(`https://dv4tl7yyk1zlp.cloudfront.net/${o.uuid}/${o.file}`);
    }
  });

  it("binds the hover band's photograph, live's second photo, to its slot", () => {
    const s = byKey.get(HOVER_SLOT)!;
    expect(s.kind).toBe("image");
    expect(s.image.id).toBeDefined();
    expect(fileOfUrl(s.image.url!)).toBe(HOVER_FILE);
    expect(s.image.url).not.toContain("rect=");
    expect(liveHtml).toContain(HOVER_FILE);
    expect(s.image.alt).toBe("");
    expect(originals[HOVER_FILE]!.uuid).toBe(
      placedOriginals(template, manifest).find((o: { file: string }) => o.file === HOVER_FILE)!
        .uuid,
    );
  });

  it("points the film slot at the re-encoded film, never an Image field", () => {
    const s = byKey.get(FILM_SLOT)!;
    expect(s.media_url).toBe(film.url);
    expect(s.image).toEqual({});
    expect(template).toContain(`<video src="⟦i:${FILM_SLOT}⟧"`);
  });
});

// The fidelity check, written against the page's own structure from the start
// (the Tower's "Seed review rounds 1 to 6", 12-14, found one hole per round).
// Each class a seed can get wrong, and the check that catches it:
// - string: a run's text differs from live's (textRuns compares exact text);
// - band: a run moves to another band (each run carries its page-block);
// - row: a run moves to another item or slide (each run carries its nearest id);
// - field: a run moves to another element in its row (each carries its element);
// - order: runs trade places (the lists are compared in document order);
// - link target: a link's text pairs with another target (linkRuns);
// - image: a file, its crop, its place or the film differs (imageRuns).
describe("seed-frozen-home: fidelity to the live page", () => {
  it("renders every text run exactly as live shows it, in its band, row and element, in order", () => {
    expect(textRuns(renderedDocument(slots))).toEqual(textRuns(liveDocument()));
  });

  it("keeps the space at each block's edges, so every run reads as live's does", () => {
    expect(blockTexts(renderedDocument(slots))).toEqual(blockTexts(liveDocument()));
  });

  it("pairs every link's text with live's target for it", () => {
    expect(linkRuns(renderedDocument(slots))).toEqual(linkRuns(liveDocument()));
  });

  it("places every image as live does: the same file, crop and place, and the film where live's video is", () => {
    const rendered = imageRuns(renderedDocument(slots), false);
    const live = imageRuns(liveDocument(), true).map((r) =>
      r.replace(/video \S+\.mp4$/, `video ${film.url}`),
    );
    expect(rendered).toEqual(live);
    expect(rendered.length).toBe(65);
  });

  it("keeps live's two crops, as the field's rect, its edit offset and its cropped size", () => {
    const crops = cropSlots(template);
    expect([...crops.entries()]).toEqual([
      ["s4.i0", [0, 101, 1920, 1180]],
      ["s4.i2", [0, 67, 1920, 1100]],
    ]);
    for (const [key, [x, y, w, h]] of crops) {
      const s = byKey.get(key)!;
      expect(s.image.url).toContain(`rect=${x},${y},${w},${h}`);
      expect(s.image.dimensions).toEqual({ width: w, height: h });
      expect(y + h).toBeLessThanOrEqual(originals[fileOfUrl(s.image.url!)!]!.height);
      // The Migration API stores the crop from `edit` and ignores the url's
      // rect (the published gallery came back uncropped, 12-15).
      expect((s.image as { edit?: { x: number; y: number } }).edit, key).toMatchObject({
        x,
        y,
        zoom: 1,
      });
    }
  });

  it("leaves every uncropped image and the social image at edit 0,0, zoom 1", () => {
    const crops = cropSlots(template);
    const fields = [
      ...slots
        .filter((s) => s.kind === "image" && s.image.id && !crops.has(s.key))
        .map((s) => s.image),
      buildData(input).meta_image,
    ];
    expect(fields.length).toBeGreaterThan(60);
    for (const f of fields)
      expect((f as { edit?: unknown }).edit).toMatchObject({ x: 0, y: 0, zoom: 1 });
  });
});

describe("seed-frozen-home: alt text", () => {
  it("has one entry per original, each for client review", () => {
    expect(Object.keys(altText).sort()).toEqual(Object.keys(originals).sort());
    for (const [file, e] of Object.entries(altText)) {
      expect(e.clientReview, file).toBe(true);
      if (e.decorative) expect(e.alt, file).toBe("");
      else expect(e.alt.trim().length, file).toBeGreaterThan(2);
    }
  });

  it("gives every bound image its alt, silent only for the rules and the icons beside their labels", () => {
    for (const s of slots.filter((x) => x.image.id)) {
      const e = altText[fileOfUrl(s.image.url!)!]!;
      expect(s.image.alt, s.key).toBe(e.decorative ? "" : e.alt);
    }
    const silent = Object.entries(altText)
      .filter(([, e]) => e.decorative)
      .map(([f]) => f);
    expect(silent.sort()).toEqual(
      [
        "26d897db-58c4-444d-a195-9369a7c01b62.png",
        "bf56be7d-863c-4f44-8247-6d92ea7762a9.png",
        "3884d0d4-7340-456e-9aa5-d57b81bdf846.png",
        "a55b6e53-3cad-489f-9ddd-2cbe41a53ecc.png",
        "7d5e1045-2c75-4725-a14e-ca40f3d479f9.png",
        "2d9c46d6-217d-45e3-bab0-f0d3c36d3447.png",
        // The hover band's photograph: decorative, as the band has no text.
        HOVER_FILE,
      ].sort(),
    );
    // Each silent icon sits in the same item as its own label.
    for (const key of ["s0.i1", "s0.i2", "s0.i3", "s0.i4"]) {
      const tag = template.match(new RegExp(`<[^>]*⟦i:${key.replace(".", "\\.")}⟧[^>]*>`))![0];
      const file = /data-media="([^"]+)"/.exec(tag)![1]!;
      expect(altText[file]!.decorative, key).toBe(true);
    }
  });
});

describe("seed-frozen-home: emails", () => {
  it("writes the two leasing addresses out, decoded from both of Cloudflare's forms", () => {
    const emails = [...emailSlots(template).entries()];
    expect(emails).toEqual([
      ["h.t23", "Todd.Doney@cbre.com"],
      ["h.t27", "Doug.Marlow@cbre.com"],
    ]);
    for (const [key, address] of emails) {
      expect(byKey.get(key)!.text[0]!.text).toBe(address);
      expect(address).not.toMatch(/[{}[\]]|protected/);
    }
    // The href form decodes to the same address as the span form, link by link.
    const hrefs = [...template.matchAll(/email-protection#([0-9a-f]+)/gi)].map((m) =>
      decodeCfEmail(m[1]!),
    );
    expect(hrefs).toEqual(emails.map(([, a]) => a));
  });

  it("leaves no Cloudflare link or placeholder in the document", () => {
    const doc = JSON.stringify(buildData(input));
    expect(doc).not.toContain("cdn-cgi");
    expect(doc).not.toMatch(/email(\s|&nbsp;|\u00a0)+protected/);
  });
});

describe("seed-frozen-home: the document", () => {
  it("titles it with the site's name, not live's doubled title", () => {
    const data = buildData(input);
    const liveTitle = new JSDOM(liveHtml).window.document.title;
    expect(liveTitle).toBe("The Pinnacle - The Pinnacle");
    expect(data.title).toBe("The Pinnacle");
    expect(data.meta_title).toBe(manifest.metaTitle);
  });

  it("drafts the meta description to hold five of the page's own phrases", () => {
    const { meta_description } = buildData(input);
    const page = textRuns(liveDocument()).join(" ");
    for (const phrase of [
      "Premier office space at the intersection of it all",
      "625,000",
      "3300",
      "3400 West Olive Ave",
      "Media Capital of the World",
    ]) {
      expect(meta_description).toContain(phrase);
      expect(page).toContain(phrase);
    }
    expect(meta_description.length).toBeLessThanOrEqual(200);
  });

  it("uses live's og:image as the social image", () => {
    expect(manifest.metaImageUrl).toContain(META_IMAGE);
    expect(buildData(input).meta_image.url).toContain(META_IMAGE);
  });

  it("stores text decoded, for the page to escape once", () => {
    expect(decodeEntities("Olive &amp; Thyme")).toBe("Olive & Thyme");
    expect(decodeEntities("[email&nbsp;protected]")).toBe("[email protected]");
    expect(decodeEntities("&#38;&#x26;")).toBe("&&");
    expect(() => decodeEntities("&bogus;")).toThrow(/bogus/);
    expect(JSON.stringify(slots)).not.toMatch(/&(amp|nbsp|#\d+);/);
  });

  it("refuses an image with no upload rather than seeding a hole", () => {
    expect(() => imageField("not-uploaded.png", assetsByFile, altText)).toThrow(/not-uploaded/);
  });

  it("refuses a template slot the manifest does not have", () => {
    expect(() => buildSlots({ ...input, template: "⟦t:nope⟧" })).toThrow(/no slot nope/);
  });
});

describe("seed-frozen-home: which write", () => {
  it("updates the published home, ignoring the flags", () => {
    expect(planWrite({ published: { id: "p1" }, create: true })).toEqual({
      action: "update",
      id: "p1",
    });
  });

  it("refuses an --update id that names a different document from the published home", () => {
    expect(() => planWrite({ published: { id: "p1" }, create: false, updateId: "d2" })).toThrow(
      /d2.*p1|p1.*d2/,
    );
  });

  it("updates the draft named by --update when no home is published", () => {
    expect(planWrite({ published: null, create: false, updateId: "d2" })).toEqual({
      action: "update",
      id: "d2",
    });
  });

  it("creates the home when --create is given and nothing is published", () => {
    expect(planWrite({ published: null, create: true })).toEqual({ action: "create" });
  });

  it("refuses to guess when nothing is published and neither flag is given", () => {
    expect(() => planWrite({ published: null, create: false })).toThrow(
      /no published frozen_page\/home[\s\S]*--update <id>[\s\S]*--create/,
    );
  });
});

// The whole script, run with a `fetch` that reaches nothing: an empty media
// library, no published home, and every other request answered 500 and logged.
describe("seed-frozen-home: a run that names no write", () => {
  const STUB = `
    const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    globalThis.fetch = async (input) => {
      const url = String(input?.url ?? input);
      console.log("FETCH " + url);
      if (url.startsWith("https://asset-api.prismic.io/")) return json({ items: [] });
      if (url.includes("/documents/search")) return json({ results: [], total_pages: 0, total_results_size: 0, page: 1 });
      if (url.includes("/api/v2")) return json({ refs: [{ id: "master", ref: "r", isMasterRef: true }] });
      return new Response("", { status: 500 });
    };`;
  const run = (...args: string[]) => {
    const dir = mkdtempSync(join(tmpdir(), "seed-"));
    try {
      writeFileSync(join(dir, "stub.mjs"), STUB);
      const r = spawnSync(
        process.execPath,
        ["--import", join(dir, "stub.mjs"), join(here, "seed-frozen-home.mjs"), ...args],
        { encoding: "utf8", env: { ...process.env, PRISMIC_TOKEN_THE_PINNACLE: "test" } },
      );
      return {
        ...r,
        fetched: r.stdout.split("\n").filter((l) => l.startsWith("FETCH ")),
      };
    } finally {
      rmSync(dir, { recursive: true });
    }
  };
  const asksForFiles = (fetched: string[]) =>
    fetched.some((l) => l.startsWith(`FETCH ${ORIGINALS_HOST}/`));

  it("refuses before it lists, fetches or uploads a single file", () => {
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/no published frozen_page\/home/);
    expect(r.fetched.length).toBeGreaterThan(0);
    expect(r.fetched.filter((l) => !l.includes("/api/v2"))).toEqual([]);
  });

  it("goes on to the files with --create", () => {
    expect(asksForFiles(run("--create").fetched)).toBe(true);
  });

  it("--assets-only goes to the files without looking for a home", () => {
    const { fetched } = run("--assets-only");
    expect(asksForFiles(fetched)).toBe(true);
    expect(fetched.filter((l) => l.includes("/api/v2"))).toEqual([]);
  });
});
