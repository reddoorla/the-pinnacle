// Frozen-page render: substitute the freeze template's slot tokens with current
// content values. The freeze (reddoor-maintenance freeze command) tokenizes every
// editable leaf — text runs as `⟦t:KEY⟧`, image urls as `⟦i:KEY⟧` (inside a CSS
// `url(...)` for backgrounds, or bare in a `src`/`href`). This is the inverse.
// The token grammar is single-sourced there; kept in lockstep by the gate tests.

import {
  resizable,
  SIZED_ATTR,
  slotWidths,
  TIERS,
  WIDE_MIN,
  withWidth,
  type ImageBoxFile,
  type SlotWidths,
} from "./image-size";

export interface SlotValue {
  /** For text slots — already HTML-safe (see FrozenPage). */
  text?: string;
  /** For image slots — a resolved url (Prismic-hosted in production). */
  url?: string;
  /** For image slots — the Prismic image's alt text; empty means decorative. */
  alt?: string;
  /** For image slots — the Prismic image's own pixel size, which gives the
   *  shape it paints in a `cover` or `contain` box (image-size.ts). */
  width?: number;
  height?: number;
}

export const TEXT_RE = /⟦t:([^⟧]+)⟧/g;
const IMG_URL_RE = /url\(⟦i:([^⟧]+)⟧\)/g;
export const IMG_BARE_RE = /⟦i:([^⟧]+)⟧/g;
/** Any residual token — a render bug if one survives substitution. */
export const ANY_TOKEN_RE = /⟦[ti]:[^⟧]+⟧/;

/**
 * Image slots that are decoration wherever they are, whatever the field's alt
 * says: the short copper rule under a heading (the 51x7 `26d897db…` line under
 * the intro headline, the stats heading and each gallery caption, and the
 * footer's 40x7 rule), and the four stats icons, each beside its own label
 * ("4.36 TOTAL ACRES" and so on). Prismic fills an empty image alt from the
 * asset's library alt, so an editor cannot clear it to mark one decorative;
 * the place decides.
 */
export const DECORATIVE_SLOTS: ReadonlySet<string> = new Set([
  "h.i3",
  "s0.i0",
  "s0.i1",
  "s0.i2",
  "s0.i3",
  "s0.i4",
  "s4.i1",
  "s4.i3",
  "s4.i5",
  "s4.i7",
  "s4.i9",
  "s4.i11",
  "s4.i13",
  "h.i21",
]);

const escapeAttr = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// An opening tag whose style carries an image token: every image on the frozen
// page is a CSS background on a `div`, so it has no `alt` to fill.
const BG_TAG_RE =
  /<([a-z][\w-]*)\b((?:[^>"]|"[^"]*")*?\bstyle="[^"]*url\(⟦i:([^⟧]+)⟧\)[^"]*")([^>]*)>/g;

/**
 * Give each background image its alt text (LEDGER "[patch] alt text"). A slot
 * whose Prismic image has alt text makes its element `role="img"` with that
 * text as its `aria-label`; an image with empty alt is decorative and gets
 * nothing, so assistive technology skips it, as it skips any CSS background.
 * Runs before substitution, while the token still names the slot.
 */
export function annotateAlts(template: string, values: Map<string, SlotValue>): string {
  return template.replace(
    BG_TAG_RE,
    (tag, name: string, attrs: string, key: string, rest: string) => {
      const alt = DECORATIVE_SLOTS.has(key) ? "" : values.get(key)?.alt?.trim();
      if (!alt || /\brole=/.test(tag)) return tag;
      return `<${name}${attrs}${rest} role="img" aria-label="${escapeAttr(alt)}">`;
    },
  );
}

/** Only an http(s) or root-relative URL reaches the markup. A slot's
 *  `media_url` is free text an editor types, so anything else renders empty. */
function safeUrl(url: string | undefined): string {
  const u = (url ?? "").trim();
  return /^(https?:\/\/|\/)/i.test(u) ? u : "";
}

/** A URL inside `style="…url('…')…"`: the quote, the parentheses and the
 *  attribute's own quote are percent-encoded, so the value cannot close the
 *  `url()`, the declaration or the attribute; and the result is attribute-
 *  escaped, so an entity (`&apos;`, `&#41;`) cannot decode back into one. Every
 *  `url(⟦i:…⟧)` in the template is inside a `style` attribute, where the parser
 *  turns `&amp;` back into the `&` an imgix query needs (review round 2). */
function cssUrl(url: string | undefined): string {
  return safeUrl(url).replace(
    /['"()\\<>\s]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase(),
  );
}

/**
 * Replace every slot token in `template` with its value from `values`. A missing
 * key resolves to empty (never leaves a raw token). CSS `url(...)` image tokens
 * are quoted so query-string commas (`?auto=format,compress`) stay valid.
 */
export function substitute(
  template: string,
  values: Map<string, SlotValue>,
  boxes?: ImageBoxFile,
): string {
  const sized = boxes ? sizedSlots(template, values, boxes) : new Map<string, null>();
  return annotateAlts(markSized(template, sized), values)
    .replace(TEXT_RE, (_, key: string) => values.get(key)?.text ?? "")
    .replace(IMG_URL_RE, (_, key: string) => {
      const url = values.get(key)?.url;
      const w = sized.get(key)?.base;
      return `url('${escapeAttr(cssUrl(w ? withWidth(url!, w) : url))}')`;
    })
    .replace(IMG_BARE_RE, (_, key: string) => escapeAttr(safeUrl(values.get(key)?.url)));
}

/** A slot key that can sit inside a quoted attribute selector as it is. Keys
 *  are the freeze's (`s2.i0`), but a template is hand-editable. */
const PLAIN_KEY_RE = /^[\w.-]+$/;

/** Every slot key named in a `data-rd-swap` element: the splash logo, whose
 *  container query already swaps its picture, and would lose to a tier rule. */
function swappedKeys(template: string): Set<string> {
  const out = new Set<string>();
  for (const [tag] of template.matchAll(BG_TAG_RE)) {
    if (!/\bdata-rd-swap=/.test(tag)) continue;
    for (const [, key] of tag.matchAll(IMG_BARE_RE)) out.add(key!);
  }
  return out;
}

/** The background slots the CDN can size: a resizable URL and a plain key,
 *  each with its widths, or null until it has measurements to size it from. */
function sizedSlots(
  template: string,
  values: Map<string, SlotValue>,
  boxes: ImageBoxFile,
): Map<string, SlotWidths | null> {
  const swapped = swappedKeys(template);
  const out = new Map<string, SlotWidths | null>();
  for (const m of template.matchAll(BG_TAG_RE)) {
    const key = m[3]!;
    const value = values.get(key);
    if (out.has(key) || !PLAIN_KEY_RE.test(key) || !resizable(value?.url)) continue;
    const widths = slotWidths(key, boxes, value);
    out.set(key, widths && swapped.has(key) ? { base: widths.base, tiers: [] } : widths);
  }
  return out;
}

/** Stamp each sized background element with its slot key: its tier rules
 *  select it by that, and `scripts/measure-image-boxes.mjs` finds it by it. */
function markSized(template: string, sized: Map<string, SlotWidths | null>): string {
  if (!sized.size) return template;
  return template.replace(BG_TAG_RE, (tag, name: string, _a: string, key: string) =>
    sized.has(key) ? `<${name} ${SIZED_ATTR}="${key}"${tag.slice(name.length + 1)}` : tag,
  );
}

/**
 * The stylesheet that serves each background at a narrower width under each
 * viewport tier, and a wider one above 1440px on a high-density screen
 * (image-size.ts). `!important` because it must beat the element's inline
 * `background-image`; tiers are written widest first, so the
 * narrowest matching one wins. Empty when no slot needs a tier.
 */
export function imageSizeCss(
  template: string,
  values: Map<string, SlotValue>,
  boxes: ImageBoxFile | undefined,
): string {
  if (!boxes) return "";
  const wide: string[] = [];
  const rules = new Map<number, string[]>(TIERS.map((t) => [t, []]));
  for (const [key, widths] of sizedSlots(template, values, boxes)) {
    const url = values.get(key)!.url!;
    const rule = (w: number) =>
      `[${SIZED_ATTR}="${key}"]{background-image:url('${cssUrl(withWidth(url, w))}')!important}`;
    if (widths?.wide) wide.push(rule(widths.wide));
    for (const [max, w] of widths?.tiers ?? []) rules.get(max)!.push(rule(w));
  }
  return [
    ...(wide.length
      ? [`@media (min-width:${WIDE_MIN}px) and (min-resolution:1.01dppx){${wide.join("")}}`]
      : []),
    ...TIERS.filter((t) => rules.get(t)!.length).map(
      (t) => `@media (max-width:${t}px){${rules.get(t)!.join("")}}`,
    ),
  ].join("");
}

/**
 * Wrap the freeze's extracted CSS in a `<style>` element for injection via
 * `{@html}` in `<svelte:head>`. This lives in a `.ts` module on purpose: a
 * literal `<style>`/`</style>` token in `.svelte` source makes Svelte's parser
 * try to extract it as the component's own style block, which breaks
 * `svelte-check` (`element_unclosed: <script> was left open`). Building the tag
 * in TS keeps that token out of the component source.
 */
export function styleTag(css: string): string {
  return `<style>${css}</style>`;
}
