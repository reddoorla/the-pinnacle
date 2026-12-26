// Render-time repairs for the frozen live-page markup, each one a line in the
// matching ledger. The committed artifact stays byte-faithful to the
// freeze; these run on every render. The general repairs are the Tower's
// (reddoorla/the-tower-burbank `2cfdd12`); the site-specific ones were
// measured on the Pinnacle's live page (2026-12-15).

import { GLIDE_CLASS } from "./glide";

/**
 * Decode one Cloudflare email-protection payload: first hex byte is the XOR
 * key, the rest are the address's chars.
 */
export function decodeCfEmail(hex: string): string {
  const key = parseInt(hex.slice(0, 2), 16);
  let out = "";
  for (let i = 2; i < hex.length; i += 2) {
    out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  }
  return out;
}

/**
 * Cloudflare's placeholder text, trimmed, and nothing else: the only text the
 * payload may replace. The space in it may be written as `&#160;`, `&nbsp;`, a
 * no-break space or a plain space, as the freeze and the fixture write it. An
 * empty, blank or `&nbsp;`-only span is an editor's emptied slot, not the
 * placeholder, so the payload never brings back the old address through it.
 */
const CF_PLACEHOLDERS: ReadonlySet<string> = new Set([
  "[email&#160;protected]",
  "[email&nbsp;protected]",
  "[email\u00a0protected]",
  "[email protected]",
]);

function isCfPlaceholder(text: string): boolean {
  return CF_PLACEHOLDERS.has(text.trim());
}

/**
 * The first address in a slot's text, for a link's href, without what an editor
 * types around it: a `mailto:`, brackets, or the full stop of a sentence.
 */
const FIRST_ADDRESS =
  /[^\s@<>"&;,:()[\]“”‘]+@(?:[^\s@<>"&;,:()[\].!?'’”]+\.)+[^\s@<>"&;,:()[\].!?'’”]+/;

/**
 * The original site sat behind Cloudflare, whose email obfuscation rewrote
 * mailto links to `/cdn-cgi/l/email-protection#<hex>` hrefs and `[email
 * protected]` placeholder spans carrying `data-cfemail="<hex>"`. The decoding
 * script is gone with the CDN, so the slot is the source of truth:
 * - a span still holding Cloudflare's placeholder gets the decoded payload in
 *   both text and href (the only place the payload is used);
 * - a paired link whose span holds other text keeps that text, and its href
 *   becomes `mailto:` the first address in the text; with no address in it
 *   (an editor's words, or an emptied slot) the `<a>` loses its href and the
 *   text is plain, not a link to the stale payload.
 */
export function rewriteCfEmails(html: string): string {
  return html
    .replace(
      /(<a\b[^>]*\bhref=")\/cdn-cgi\/l\/email-protection#([0-9a-fA-F]+)("[^>]*>)(<span\b[^>]*\bdata-cfemail="[0-9a-fA-F]+"[^>]*>)([^<]*)(<\/span><\/a>)/g,
      (
        _,
        aOpen: string,
        hrefHex: string,
        aRest: string,
        spanOpen: string,
        text: string,
        close: string,
      ) => {
        const trimmed = text.trim();
        if (isCfPlaceholder(trimmed)) {
          const payload = spanOpen.match(/data-cfemail="([0-9a-fA-F]+)"/)![1]!;
          return `${aOpen}mailto:${decodeCfEmail(hrefHex)}${aRest}${spanOpen}${decodeCfEmail(payload)}${close}`;
        }
        const address = text.match(FIRST_ADDRESS)?.[0];
        if (!address) {
          // Drop the href attribute: aOpen ends `href="`, aRest starts with the
          // closing quote.
          return `${aOpen.replace(/\s*href="$/, "")}${aRest.slice(1)}${spanOpen}${text}${close}`;
        }
        return `${aOpen}mailto:${address}${aRest}${spanOpen}${text}${close}`;
      },
    )
    .replace(
      /href="\/cdn-cgi\/l\/email-protection#([0-9a-fA-F]+)"/g,
      (_, hex: string) => `href="mailto:${decodeCfEmail(hex)}"`,
    )
    .replace(
      /(<[^>]*data-cfemail="([0-9a-fA-F]+)"[^>]*>)([^<]*)(<)/g,
      (whole, open: string, hex: string, text: string, close: string) =>
        isCfPlaceholder(text) ? `${open}${decodeCfEmail(hex)}${close}` : whole,
    );
}

/**
 * Links that hold only an image, named after where they go when the image
 * has no alt text: the header logo (home) and the footer's Burbank Portfolio
 * logo, whose file answers HTTP 500 on live and so is empty. An image-only
 * link with no image alt has no name (WCAG 2.4.4, 4.1.2). A link that already
 * has a name is left alone: its own text, or a nested `aria-label` (the image's
 * alt, which the page binds to the image it wraps).
 * LEDGER "[patch] alt text".
 */
export const IMAGE_LINK_NAMES: ReadonlyArray<readonly [href: string, name: string]> = [
  ["/", "The Pinnacle, home"],
  ["https://www.theburbankportfolio.com/", "The Burbank Portfolio"],
];

/**
 * Whether link markup holds text outside its tags: any character that is not
 * whitespace and not inside a `<...>`. It walks the string once and uses no
 * regex replace (CodeQL's incomplete multi-character sanitization alert on
 * the tag-stripping regex it replaces). It runs at server render, where there
 * is no DOM.
 */
export function hasTextOutsideTags(html: string): boolean {
  let inTag = false;
  for (const ch of html) {
    if (inTag) {
      if (ch === ">") inTag = false;
    } else if (ch === "<") {
      inTag = true;
    } else if (!/\s/.test(ch)) {
      return true;
    }
  }
  return false;
}

export function nameImageLinks(html: string): string {
  return html.replace(
    /<a ([^>]*?)href="([^"]*)"([^>]*)>([\s\S]*?)<\/a>/g,
    (whole, pre: string, href: string, post: string, inner: string) => {
      const name = IMAGE_LINK_NAMES.find(([h]) => h === href)?.[1];
      if (!name || /aria-label=/.test(pre + post)) return whole;
      const hasName = /aria-label="/.test(inner) || hasTextOutsideTags(inner);
      if (hasName) return whole;
      return `<a aria-label="${name}" ${pre}href="${href}"${post}>${inner}</a>`;
    },
  );
}

/**
 * The privacy policy, linked from the footer (the brief's done-when 3; the
 * GA disclosure check in the launch runbook, step 7). Appended as the last
 * item of the footer's contact column, in that column's own markup.
 * LEDGER "[patch] privacy link".
 */
export function addPrivacyLink(html: string): string {
  return html.replace(
    /<\/ul><\/div><\/div><\/footer>/,
    '<li class="footer0ulli" style="display: block;"><a class="footer0ullia rd-privacy" href="/privacy">Privacy</a></li></ul></div></div></footer>',
  );
}

/**
 * "Contact Us" scrolls to the footer on live, not to the Burbank band its
 * `/#16` href names: a site script (`custom_57e1b14f…` in the captured page)
 * binds every link whose text holds "Contact Us" to scroll to `footer0`
 * (measured 2026-12-15 at 1280: Burbank lands on page-block-16, Contact Us at
 * the foot of the page). The freeze baked both links to `#page-block-16`.
 * Contact Us is the nav's last band link, and is found by that place: its words
 * are a slot an editor may change. LEDGER "[patch] nav anchors".
 */
export function contactToFooter(html: string): string {
  const last = [
    ...html.matchAll(/<a\b[^>]*\bclass="navigation0ullia\b[^>]*\bhref="#page-block-\d+"/g),
  ].at(-1);
  if (!last) return html;
  const end = last.index + last[0].length;
  return (
    html.slice(0, last.index) + last[0].replace(/#page-block-\d+"$/, '#footer0"') + html.slice(end)
  );
}

/** Live's deep links to the bands the freeze named `page-block-N`: `/#1`
 * (Vision), `/#4` (Amenities) and `/#16` (Burbank). */
export const LIVE_ANCHORS = ["1", "4", "16"] as const;

/**
 * Live's `/#1`, `/#4` and `/#16` land on their bands; the freeze keeps each band
 * only as `page-block-N`, so a visitor arriving from a bookmark or a search
 * result landed at the top. An empty alias span with the live id goes just
 * inside each band, where the browser scrolls to it; FROZEN_ENHANCE_CSS sets its
 * scroll margin to clear the bar. A band that already has the id gets nothing.
 * LEDGER "[patch] nav anchors".
 */
export function aliasLiveAnchors(html: string): string {
  let out = html;
  for (const n of LIVE_ANCHORS) {
    if (out.includes(`id="${n}"`)) continue;
    out = out.replace(
      new RegExp(`<[a-z]+\\b[^>]*\\bid="page-block-${n}"[^>]*>`),
      (tag) => `${tag}<span id="${n}" class="rd-anchor" aria-hidden="true"></span>`,
    );
  }
  return out;
}

/** The sections the page links to, by the name their links use. Vision,
 * Amenities and Burbank are the menu's words; `page-block-20` (the "within
 * reach" link) is the Burbank map, which has no heading and no menu item, so
 * the operator chose "map" (12-22). `footer0` is where Contact Us goes; "contact"
 * is FIT Health Club's word for the same link. */
const SECTION_NAMES: Readonly<Record<string, string>> = {
  "page-block-1": "vision",
  "page-block-4": "amenities",
  "page-block-16": "burbank",
  "page-block-20": "map",
  footer0: "contact",
};

/**
 * Every link to a named section uses its name, so the address reads
 * `/#amenities` and not `/#page-block-4` (Nicole, 12-22; FIT Health Club's
 * MarkUp fix, reddoorla/fit-health-club#22). The name's target is an alias span
 * just inside the band, as `aliasLiveAnchors` places live's own ids. The band
 * keeps its id, so its stylesheet rules still match and an old
 * `#page-block-4` link still lands. LEDGER "[patch] named sections".
 */
export function nameSectionAnchors(html: string): string {
  return html
    .replace(/href="#(page-block-\d+|footer0)"/g, (link, id: string) => {
      const name = SECTION_NAMES[id];
      return name ? `href="#${name}"` : link;
    })
    .replace(/<[a-z]+\b[^>]*\bid="(page-block-\d+|footer0)"[^>]*>/g, (tag, id: string) => {
      const name = SECTION_NAMES[id];
      return name ? `${tag}<span id="${name}" class="rd-anchor" aria-hidden="true"></span>` : tag;
    });
}

/**
 * White text on the two copper grounds (#cc9966 → #e7d9bf): live measures
 * 2.53:1 at the copper end and 1.39:1 at the cream end. The 12-10 rule for
 * the TBP sites (home base decisions/2026-12-10-2227-p1-145-tower-contrast-
 * and-deletes.md, (a)): darken the ground behind white text until the text
 * meets AA where it sits. Here both ends fail, so both are darkened along
 * their own hue, the least that clears the text's AA level:
 * - the intro band (45deg) carries only the 50px (30px on phones) headline,
 *   large text, 3:1: #ba8b5d → #9d9482;
 * - the stats band (180deg) carries the stat labels, 18px semibold at 900px
 *   and below, which is not large text, 4.5:1: #946f4a → #7d7567.
 * LEDGER "[a11y] copper grounds".
 */
export const COPPER_GROUNDS = {
  intro: ["rgb(186, 139, 93)", "rgb(157, 148, 130)"],
  stats: ["rgb(148, 111, 74)", "rgb(125, 117, 103)"],
} as const;

export function darkenCopperGrounds(html: string): string {
  return html
    .replace(
      /linear-gradient\(45deg, rgb\(204, 153, 102\) 0%, rgb\(231, 217, 191\) 100%\)/g,
      `linear-gradient(45deg, ${COPPER_GROUNDS.intro[0]} 0%, ${COPPER_GROUNDS.intro[1]} 100%)`,
    )
    .replace(
      /linear-gradient\(rgb\(204, 153, 102\) 0%, rgb\(231, 217, 191\) 100%\)/g,
      `linear-gradient(${COPPER_GROUNDS.stats[0]} 0%, ${COPPER_GROUNDS.stats[1]} 100%)`,
    );
}

/**
 * The mobile menu's toggle is a bare checkbox whose label holds only the three
 * drawn lines, so it has no accessible name (axe "label"). Name it "Menu".
 * LEDGER "[patch] nav anchors".
 */
export function nameMenuToggle(html: string): string {
  return html.replace(
    /<input id="navigation0-menuicon" type="checkbox"(?![^>]*aria-label)/,
    '<input id="navigation0-menuicon" type="checkbox" aria-label="Menu"',
  );
}

/**
 * The bands' container is the page's main content: live has no `<main>`, so
 * `/` had no main landmark and the layout's skip link had nowhere to go. It
 * gets `role="main"` and is the skip link's target (`+layout.svelte`).
 */
export function markMainLandmark(html: string): string {
  return html.replace(
    /<div id="page-content">/,
    '<div id="page-content" role="main" tabindex="-1">',
  );
}

/**
 * The freeze caught the mobile menu button with the builder's script-set
 * inline position (`right:90px; top:50%; margin-top:-10px`): 70px left of
 * live's, and with the menu open the close X dropped to mid-screen. Live's
 * served markup has `right: 20px` (matching/spec/capture).
 */
export function fixMenuButton(html: string): string {
  return html.replace(
    /(<div id="navigation0-menu" class="navigation0-menu" style=")right: 90px; top: 50%; margin-top: -10px;(")/,
    "$1right: 20px;$2",
  );
}

/**
 * A band film's still is its frame at 0:01. Live's films open on a black
 * frame 0, and a video with no poster and the browser's default preload paints
 * that frame, so the band read as a black box (Nicole, MarkUp 12-17: "can frame 0:01 be
 * the still on this so its not just black?"). The media fragment `#t=1` makes
 * the browser paint 0:01 as the still. The first play rewinds to 0 (the
 * helper is `rewindFilmOnFirstPlay` in film-start.ts), so the first second is
 * the black fade-in and is not lost. It follows whichever film the editor puts in the slot,
 * so there is no poster file to keep in step. A film that already names a
 * fragment, autoplays (a loop, never seen still) or has no http(s) source
 * is left alone. Runs after substitution (`FrozenPage.svelte` repairs the substituted
 * markup), since the url is a slot value.
 */
export function filmStill(html: string): string {
  return html.replace(/<video\b[^>]*>/g, (tag) => {
    if (/\sautoplay\b/.test(tag)) return tag;
    return tag.replace(
      /(\ssrc=")(https?:\/\/[^"#]+)"/,
      (_m, pre: string, url: string) => `${pre}${url}#t=1"`,
    );
  });
}

/** All render-time markup repairs, applied after token substitution, in order. */
const REPAIRS: ReadonlyArray<(html: string) => string> = [
  filmStill,
  rewriteCfEmails,
  fixMenuButton,
  nameMenuToggle,
  contactToFooter,
  aliasLiveAnchors,
  nameSectionAnchors,
  darkenCopperGrounds,
  nameImageLinks,
  addPrivacyLink,
  markMainLandmark,
];

export function enhanceFrozenHtml(html: string): string {
  return REPAIRS.reduce((out, repair) => repair(out), html);
}

/** The fixed nav's height on live (the template's `padding-top: 89px`, and
 *  live's anchor landings at 1280: each target 89px below the top). */
export const NAV_OFFSET = 89;

/** The bar's height at live's mobile width (800px and below): the menu
 *  button alone, 40px (live's `.page0` padding at 390 and 320). */
export const NAV_OFFSET_MOBILE = 40;

/**
 * Appended AFTER the artifact CSS (same injected <style>), so these win over
 * the freeze's reveal-force block by both order and specificity:
 * - `.rd-fx-wait/.rd-fx-run`: scroll-reveal for below-fold `.block-effects`
 *   elements — FrozenPage's hydration adds `wait` only to elements below the
 *   viewport (above-fold content never flashes) and swaps to `run` on
 *   intersection. No-JS and reduced-motion users keep the force-visible page.
 * - `scroll-margin-top`: anchor targets clear the fixed nav, at live's
 *   measured landing gap.
 * - `scroll-behavior`: smooth native anchor scrolling, motion-gated, and only
 *   once the page has loaded (glide.ts).
 */
export const FROZEN_ENHANCE_CSS = [
  ".block-effects.rd-fx-wait{opacity:0!important;transform:translateY(18px)!important;transition:none!important}",
  ".block-effects.rd-fx-run{opacity:1!important;transform:none!important;transition:opacity .65s cubic-bezier(.2,.55,.88,.95),transform .65s cubic-bezier(.2,.55,.88,.95)!important}",
  `[id^="page-block-"]{scroll-margin-top:${NAV_OFFSET}px}`,
  // The alias spans for live's deep links (aliasLiveAnchors) and the section
  // names (nameSectionAnchors): empty and out of flow, with the bands' scroll margin.
  `.rd-anchor{position:absolute;width:0;height:0;overflow:hidden;scroll-margin-top:${NAV_OFFSET}px}`,
  // The starter's base `html` rule reserves a scrollbar gutter and pads anchor
  // jumps. Live has neither: the gutter narrows every column by 15px where
  // scrollbars overlay, and the padding stacks on the scroll-margin above.
  // Tailwind's preflight also sets `line-height:1.5` on html, which every line
  // box with an inline-block in it inherits (5px per divider on the Tower).
  // Unlayered, so it beats `@layer base`.
  "html{scrollbar-gutter:auto;scroll-padding-top:0;line-height:normal}",
  // The skip link's target clears the fixed nav.
  `#page-content{scroll-margin-top:${NAV_OFFSET}px}`,
  // The freeze caught the page's top padding as live's script set it at the
  // capture's desktop width (89px, the desktop bar). At live's mobile width
  // (`mobileWidth:800`) the bar is the menu button alone and the script sets
  // the padding to its height: 40px at 390 and 320 (measured 2026-12-15).
  // Without this the hero sat 49px low under a blank strip. Anchor landings
  // follow the same bar.
  `@media (max-width:800px){.frozen-root.page0{padding-top:${NAV_OFFSET_MOBILE}px!important}[id^="page-block-"],#page-content,.rd-anchor{scroll-margin-top:${NAV_OFFSET_MOBILE}px}}`,
  // Live's script moves the menu button to the top corner when the menu
  // opens: its open menu measures `top:10px` at 320, 390 and 800 (review round
  // 1, lens B), where 40px put the close X 30px low. The checkbox's checked
  // state does it here, with or without JS. Otherwise the close X sat mid-screen.
  "#navigation0-menuicon:checked~.navigation0-menu{top:10px;margin-top:0}",
  // Keyboard focus that shows. Above 800px the menu checkbox is hidden with
  // its menu, so it leaves the tab order instead of being an invisible stop;
  // below, its focus rings the menu button. The gallery arrows' `outline:none`
  // hid their focus.
  "@media not all and (max-width:800px){#navigation0-menuicon{display:none}}",
  "#navigation0-menuicon:focus-visible~.navigation0-menu .navigation0-menuiconholder{outline:2px solid #4b4b6e;outline-offset:6px}",
  "#page-block-15-left:focus-visible,#page-block-15-right:focus-visible{outline:2px solid #4b4b6e!important;outline-offset:2px;box-shadow:0 0 0 4px #fff}",
  // In the open mobile menu live's script swaps the links to their `-m`
  // classes (weight 400, 20px padding, no margin); give the frozen links the
  // same styles at the stylesheet's own mobile breakpoint. The closed mobile
  // bar's logo link gets the `-m` classes on load on live (padding 20px, no
  // margin), which the frozen markup lacks.
  ".navigation0h-m .navigation0ullia{padding:20px;margin:0;display:block}.navigation0h-m .navigation0ulli{display:block;white-space:normal;list-style-type:none}",
  // The links are tappable across their whole row, not only their text.
  "@media (max-width:800px){.navigation0h-d .navigation0ullia{font-weight:400;padding:20px;margin:0;border:0;display:block}.navigation0h-d .navigation0ulli{display:block;white-space:normal}}",
  // The page holds still under the open mobile menu, as live's does.
  "@media (max-width:800px){body:has(#navigation0-menuicon:checked){overflow-y:hidden}}",
  // Tailwind's preflight (`@layer base`) restyles every element the template's
  // CSS leaves to the browser: border-box sizing, a solid zero border, list
  // margins, link underlines, block images. Live has none of it. The order
  // statement puts this layer after Tailwind's four even though this style
  // lands before app.css in the head (layers rank by first mention), so it
  // outranks preflight, and it reverts each property to the browser's default
  // inside the frozen page only; the template's own CSS is unlayered and still
  // wins over it. `properties` must be named first, or older Safari and
  // Firefox rank it above the utilities (the Tower's review round 2).
  "@layer properties,theme,base,components,utilities,frozen-ua;@layer frozen-ua{.frozen-root,.frozen-root *,.frozen-root ::before,.frozen-root ::after{all:revert}}",
  // A link opened straight to a section jumps; later clicks glide (glide.ts).
  // The first rule beats the starter's smooth `html` rule in `@layer base`.
  "html{scroll-behavior:auto}",
  `@media (prefers-reduced-motion:no-preference){html.${GLIDE_CLASS}{scroll-behavior:smooth}}`,
  // Map legend plus/minus glyph: the live CSS centers the horizontal bar at
  // 50% of the chip but hardcodes the vertical bar at top:10px (and the active
  // collapse at 17px), correct only for a 34px chip. Center both bars
  // relatively; the original .25s transition still animates the collapse.
  ".map_icon_plusm:before{top:calc(50% - 7px);height:14px}",
  '.map_icon[data-clicked="1"] .map_icon_plusm:before{top:50%;height:0}',
  // The map's inactive legend chips: live is white on #919fad, 2.70:1, under
  // AA for 14px text. #647586 is live's own blue-grey (hue 210deg, saturation
  // 15%) darkened until white reads 4.74:1. It replaced #5f5f87, the page's
  // ink lightened, which passed but turned the chips purple (Nicole, MarkUp
  // 12-17: "this color is off"). The active chip keeps live's #4b4b6e on
  // white. LEDGER "[a11y] map chips".
  '.map_icon:not([data-clicked="1"]){background-color:#647586}',
  // Two 32px headlines in the narrow text column beside a photograph (the
  // `.text0.margin-60l` box is 40% of its cell, about 0.18 of the screen)
  // hold a word wider than the column, so the word ran past it and under the
  // photograph, as on live (column-relative probe, 2026-12-15, every 10px from
  // 680 to 1440 and at 320 and 390): "entertainment." (199px in live's face)
  // from 810 to 1090px, up to 54px over; "convenience" (165px) from 810 to
  // 900px, up to 20px. Below 801px the columns stack and both fit. The sizes
  // are the largest that fit the word at every width from 801px, and are 32px
  // from about 1123px and 941px up, so wider screens are untouched. Sized for
  // these words: a longer one put in either Prismic slot needs a smaller
  // factor. LEDGER "[patch] headlines".
  "@media not all and (max-width:800px){#page-block-19-item-0 .text0{font-size:min(32px,2.85vw)}#page-block-5-item-0 .text0{font-size:min(32px,3.4vw)}}",
  // The hover-swap band (page-block-3): live's script fades a second
  // photograph over the first on pointer-over (custom_1c0801b7…, 1s
  // ease-out) and back on pointer-out. hover-swap.ts adds the layer; this is
  // its fade.
  ".rd-hover-layer{position:absolute;top:0;right:0;bottom:0;left:0;z-index:1;opacity:0;pointer-events:none;background-position:center center;background-repeat:no-repeat;background-size:cover;transition:opacity 1s ease-out}",
  ".rd-hover-on>.rd-hover-layer{opacity:1}",
  "@media (prefers-reduced-motion:reduce){.rd-hover-layer{transition:none}}",
  // The copper link text on white: live's #ca874e is 2.96:1 there, under AA
  // for text (axe, serious). The site's accent, darkened to 5.0:1 (#9c622f,
  // app.css's --color-accent), on the links only: the copper grounds stay as
  // COPPER_GROUNDS sets them. The links are the nine `a.links` (the template's own
  // class): the seven "Visit Website" links, "within reach" and " FIT Health Club.".
  // LEDGER "[a11y] copper links".
  ".frozen-root a.links{color:#9c622f}",
].join("");

/**
 * The headline serif is FreightText Pro from Reddoor's Adobe Fonts kit noj4tji
 * (12-17, replacing the open Crimson Pro substitute). The committed frozen CSS
 * names the live family `lstb` and stays byte-faithful; at render, `lstb` is
 * pointed at the kit's family. The kit stylesheet is loaded by FrozenPage.svelte.
 */
export function useKitSerif(css: string): string {
  return css.replace(/font-family:\s*lstb\b/g, 'font-family:"freight-text-pro"');
}
