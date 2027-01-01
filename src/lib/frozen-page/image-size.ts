// Ask Prismic's image CDN for the width a frozen page paints, not the original.
//
// The freeze writes every picture as a CSS background whose slot resolves to a
// Prismic URL (`…?auto=format,compress`) with no width, so the CDN served each
// one at full size: `/central-park`'s hero went out as a 4048px, 765KB file to a
// 412px phone, and Lighthouse mobile measured its LCP at 5.6s against live's
// 2.7s (P5, 2026-12-15). Live's own runtime asks for the element's width.
//
// This does the same without JavaScript, so a visitor with scripts off gets the
// small file too:
// - `scripts/measure-image-boxes.mjs` measured each slot's box, and its
//   `background-size`, at sample viewports in each tier below
//   (`frozen/<uid>.image-boxes.json`, `tiers`);
// - the width an image PAINTS is not its box: a `cover` picture wider than its
//   box paints `h × aspect` and is cropped, a `contain` one narrower than its
//   box paints `h × aspect` and is letterboxed (review round 1: a 6000×4000
//   card in a 375×562 box paints 843px). The aspect is the content's, the
//   Prismic image's own dimensions, so an editor's new picture of another
//   shape is sized for its own shape;
// - the URL in the markup asks for twice the widest painted width above 900px,
//   and a stylesheet overrides it under each narrower tier, at twice that
//   tier's widest painted width;
// - above 1440px the boxes keep growing, so a stylesheet rule asks for more
//   there, up to the 2560px screens it was measured on (#11), and only on a
//   screen with more than one device pixel per CSS pixel: at 1x the markup's
//   width, twice what a 1440px screen paints, already covers 2560. Wider than
//   that, every screen gets it;
// - no request exceeds the image's own width: an image CDN upscales past the
//   original rather than refusing.
//
// A browser fetches only the background-image that wins the cascade, so the
// overridden URLs are never requested.

/** One slot's box at one sample viewport: CSS px wide and high, and its
 *  computed `background-size`. `[0, 0, …]` where it is not rendered. */
export type Sample = [w: number, h: number, size: string];

export interface ImageTier {
  /** The tier's `min-width` in CSS px: only the wide tier has one. */
  min?: number;
  /** The tier's `max-width` in CSS px, or null for the markup's own width and
   *  the wide tier above it. */
  max: number | null;
  /** The viewports it was sampled at. */
  viewports: number[];
  /** Every sample of every element that carries the slot. */
  boxes: Record<string, Sample[]>;
}

export interface ImageBox {
  /** Painted width in CSS px at the freeze's viewport. */
  w: number;
  /** Painted height in CSS px at the freeze's viewport. */
  h: number;
  /** The CDN variant width live served, or null if it declared none. */
  source: number | null;
}

export interface ImageBoxFile {
  /** The viewport the freeze measured `boxes` at. */
  viewport: number;
  /** The freeze's own boxes, at `viewport`. Only `source` is still read: the
   *  cap for an image whose own width is unknown. */
  boxes: Record<string, ImageBox>;
  /** The measured tiers, widest first (`scripts/measure-image-boxes.mjs`). */
  tiers?: ImageTier[];
}

/** What the slot's content says about its picture: the Prismic image's own
 *  pixel dimensions, when known. */
export interface ImageContent {
  width?: number | undefined;
  height?: number | undefined;
  /** The picture's URL: a JPEG is a photograph, never line art. */
  url?: string | undefined;
}

/** Device pixels per CSS pixel each request is sized for. */
export const DPR = 2;

/** Viewport tiers, as `max-width` in CSS px, widest first: the stylesheet
 *  writes them in this order, so a narrower tier wins where both match. The
 *  measured files carry the same tiers, after the wide tier and the markup's
 *  own (a test holds them together). */
export const TIERS: readonly number[] = [900, 480];

/** Where the wide tier starts, as `min-width` in CSS px: past the widest
 *  viewport the markup's own width is sized for. */
export const WIDE_MIN = 1441;

/** Where the wide file is asked for: see the note at the top. */
export const WIDE_QUERY = `(min-width:${WIDE_MIN}px) and (min-resolution:1.01dppx),(min-width:2561px)`;

/** A `contain` picture asked for at least this share of its own width is
 *  served whole. Resizing it to nearly its painted size and then letting the
 *  browser resize it again, 600 into 584 device px, turned the header
 *  wordmark's black outline strokes grey: edge energy 0.85 to 0.87 of
 *  production's (review round 2). `contain` stands in for line art, and 0.5
 *  is a `decision` from that one case (the wordmark was at 0.60): on these
 *  pages it serves 23 slots whole, the wordmark (+2.6KB) and `/burbank`'s 13
 *  logos (+3.4KB each) and also two building drawings, `/3800-alameda` and
 *  `/central-park` `h.i2` (+20 to +44KB above 480px). Phones are unchanged.
 *
 *  The Pinnacle departs from the Burbank Portfolio here (the operator,
 *  2026-12-16, `decisions/2026-12-16-1910-…-line-art-rule.md` (b)): Blux's
 *  `imgfit` puts its photographs in `contain` boxes too, and the rule served
 *  12 JPEGs whole, the 1920px gallery slides to a 390 phone among them
 *  (`/` 2.76MB of images at 390, against 0.96MB without them). So a JPEG is
 *  never served whole by this rule; a PNG logo or drawing still is. */
export const LINE_ART_WHOLE = 0.5;

/** A JPEG: a photograph, which the line-art rule never serves whole. */
const isJpeg = (url: string | undefined): boolean => {
  try {
    return /\.jpe?g$/i.test(new URL(url ?? "").pathname);
  } catch {
    return false;
  }
};

/** The attribute that ties a background element to its tier rules. */
export const SIZED_ATTR = "data-rd-img";

/** Whether `url` is one the CDN can resize: a raster on Prismic's image host.
 *  An SVG has no pixels to drop, and a GIF would lose its frames. */
export function resizable(url: string | undefined): boolean {
  if (!url) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return u.hostname === "images.prismic.io" && !/\.(svg|gif)$/i.test(u.pathname);
}

/** `url` asking for `w` pixels wide, keeping its other parameters. A height
 *  from an editor's crop is dropped, so the CDN keeps the crop's shape rather
 *  than stretching it to the old height. */
export function withWidth(url: string, w: number): string {
  const u = new URL(url);
  const q = new URLSearchParams(u.search);
  q.set("w", String(w));
  q.delete("h");
  // URLSearchParams writes `,` as `%2C`; imgix reads either, but keep
  // `auto=format,compress` as Prismic wrote it.
  u.search = q.toString().replace(/%2C/gi, ",");
  return u.toString();
}

/** The CSS px a picture of `aspect` (width ÷ height) paints across one sample's
 *  box. 0 where the box is not rendered. Without an aspect, the box's width. */
export function painted([w, h, size]: Sample, aspect: number | undefined): number {
  if (!(w > 0) || !(h > 0)) return 0;
  if (!aspect || !(aspect > 0)) return w;
  if (/\bcover\b/.test(size)) return Math.max(w, h * aspect);
  if (/\bcontain\b/.test(size)) return Math.min(w, h * aspect);
  return w;
}

export interface SlotWidths {
  /** The width the markup's URL asks for. */
  base: number;
  /** The width from WIDE_MIN up, where that needs more than `base`. */
  wide?: number;
  /** `[max-width, width]` for each tier whose width differs from the rule
   *  that would otherwise apply there. */
  tiers: [number, number][];
}

/** The widths to request for one slot, or null to leave its URL alone. */
export function slotWidths(
  key: string,
  file: ImageBoxFile | undefined,
  content: ImageContent = {},
): SlotWidths | null {
  const measured = file?.tiers;
  if (!measured?.length || !measured.some((t) => t.boxes[key])) return null;
  const own = content.width && content.width > 0 ? content.width : null;
  const cap = own ?? file!.boxes[key]?.source ?? null;
  if (!cap || cap <= 0) return null;
  const aspect = own && content.height && content.height > 0 ? own / content.height : undefined;

  const need = (t: ImageTier | undefined) =>
    Math.max(0, ...(t?.boxes[key] ?? []).map((s) => painted(s, aspect)));
  const contain =
    !isJpeg(content.url) &&
    measured.every((t) => (t.boxes[key] ?? []).every(([, , size]) => /\bcontain\b/.test(size)));
  const ask = (px: number) => {
    const w = Math.min(cap, Math.ceil(px * DPR));
    return contain && w >= cap * LINE_ART_WHOLE ? cap : w;
  };

  const wideTier = measured.find((t) => t.min === WIDE_MIN);
  const [widest, ...rest] = measured.filter((t) => t !== wideTier);
  // A slot hidden above 900px is never fetched there, so its markup URL is
  // sized for the widest tier that does paint it.
  const top = need(widest) || Math.max(0, ...rest.map(need));
  if (!top) return null;
  const base = ask(top);

  const tiers: [number, number][] = [];
  // A tier is written only where it changes what the next-wider rule asks for:
  // skipping one that merely equals `base` would leave the wider tier's rule
  // matching the narrow screen too. A tier where the slot is not rendered
  // fetches nothing, so it writes no rule and the next one compares past it.
  let wider = base;
  for (const max of TIERS) {
    const n = need(rest.find((t) => t.max === max));
    if (!n) continue;
    const w = ask(n);
    if (w !== wider) tiers.push([max, w]);
    wider = w;
  }
  const wide = ask(need(wideTier));
  return { base, ...(wide > base ? { wide } : {}), tiers };
}
