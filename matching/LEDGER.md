# Deviations / masks / floors ledger

Append-only, and written at the moment a decision is made — not reconstructed at
the end of a round, when the reason has already been lost. An entry is never
edited to be right: a later entry corrects an earlier one and says which.

Every entry in `matching/floors.mjs` and `matching/census-deviations.mjs`, and
every mask in `matching/harness.json`, needs a line here. Without one the gate
has been quietly widened and nothing records who widened it, or why.

- [deviation | floor | mask | a11y | patch | artifact | instrument] `<region or selector>` — what differs, why
  it is accepted, and the evidence: a spec citation, a census row, a gate run.

## 2026-12-15, the frozen home page (P1-145, branch `claude/frozen-home`)

The page is the live page frozen (`src/lib/frozen-page/frozen/`), so its
geometry is live's by construction: a settled probe at 1440 and 390 gives
every band's y and height identical to live's above the footer
(`matching/SPEC.md` "Section census"). Each line below is a difference made on
purpose, all of them render-time repairs in `src/lib/frozen-page/enhance.ts`
or the page's own scripts, never an edit of the tokenized template, except the
two `[artifact]` lines.

- [instrument] 2026-12-15 — `matching/harness.json` sets `"scrollPageTime": 250`, carried from the Tower (#20), so `gate.sh` runs page-diff with `--scroll-page-time 250`: Blux arms its photo loader from a 200ms scroll debounce, so a capture with the page clock paused photographs empty bands. The census probe for `SPEC.md` used the same 250ms wait per 700px step. `node matching/harness.mjs --check-ref` passes against https://www.thepinnacleburbank.com with refMark `9f707371-…` and refuses a wrong mark (exit 2).
- [artifact] `#burbank_map` — the freeze's `class="blux-frozen-map"` is renamed `class="frozen-map"` in the committed template (the Tower's artifact already carries `frozen-map`). The built-output scan forbids the string "blux" in anything served; the class is the freeze tool's marker, not live's markup, and `frozen-map.ts` selects it.
- [artifact] `<head>` leftovers — the freeze's trailing `<link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Montserrat:300,regular,600&display=swap" … onload=…>` is removed from the committed template. The same three weights are self-hosted (`static/fonts/`, sha256 identical to the capture's `fonts.gstatic.com` files), so the link would only send every visitor to Google.
- [patch] the map (`page-block-20`) — live's Google map is broken (it loads, then shows "This page can't load Google Maps correctly"); the rebuild draws the same 8 KML layers of My Map `1KwcmcCf1kd-8jN7lLt36kQ9lFjLab0bz` (376 placemarks; GeoJSON from this capture byte-identical to the Tower's `static/maps/burbank/`) with MapLibre on OpenFreeMap tiles, the four chips wired as live's script wires them. Pinnacle I and Pinnacle II are drawn larger in the secondary colour (live highlights nothing; the Tower highlights its own building).
- [a11y] map chips — inactive chips are white on `#5f5f87` (6.05:1), not white on live's `#919FAD` (2.70:1, below AA for 14px uppercase). The active chip keeps live's `#4b4b6e` on white.
- [patch] headlines (`#page-block-19-item-0 .text0`, `#page-block-5-item-0 .text0`) — column-relative probe of the `.text0.margin-60l` box (40% of its cell) every 10px from 680 to 1440 and at 320/390: on live "entertainment." runs up to 54px past its column from 810 to 1090, and "Every convenience within" up to 20px from 810 to 900. Above 800 the two are capped at `min(32px, 2.85vw)` and `min(32px, 3.4vw)`; after it, both stay inside their column at every probed width, with the `serif` fallback and with FreightText Pro injected. At 1440 both are 32px, as live.
- [a11y] copper grounds (`page-block-1` 45deg, `page-block-6` vertical) — live is white text on `rgb(204,153,102)`→`rgb(231,217,191)`: 2.53:1 at the dark end and 1.39:1 at the light end. Both ends are darkened, not only the light end the brief named, because the dark end fails too: band 1's 50px line (large text) to `rgb(186,139,93)`→`rgb(157,148,130)`, 3.03:1 and 3.00:1; band 6's labels (18px at phone width, normal text) to `rgb(148,111,74)`→`rgb(125,117,103)`, 4.53:1 and 4.55:1. Band 6 reads noticeably browner than live: a design question for the operator.
- [patch] nav anchors — Vision, Amenities and Burbank are `/#1`, `/#4`, `/#16` on live and land on `page-block-1`, `-4`, `-16` 89px under the bar at 1280 (measured on live). Without JS the rebuild gets there through `scroll-margin-top: 89px` (40px at 800 and below). Contact Us is `/#16` too, but live's script `custom_57e1b14f` sends it to the page's end; the rebuild points it at `#footer0`.
- [patch] mobile top padding — at 800 and below live's `.page0` padding is 40px (measured at 390 and 320; 89 at 900 and 1280), but the freeze baked the desktop 89px into the template, so the hero sat 49px low under the 40px bar. Restored to 40px at 800 and below.
- [patch] mobile menu — the freeze caught the menu button with the builder's script-set `right: 90px; top: 50%; margin-top: -10px`, 70px left of live's served `right: 20px`; restored. The menu checkbox is named "Menu" (it had no accessible name).
- [patch] alt text — every image slot's alt is carried from Prismic onto the rendered image; rule lines, stat icons and the footer rule (`h.i3`, `s0.i0`–`s0.i4`, `s4.i1/3/5/7/9/11/13`, `h.i21`) stay decorative whatever their alt. The two image-only links get names: the header logo "The Pinnacle, home", the footer TBP logo "The Burbank Portfolio".
- [patch] main landmark and skip link — live has no `<main>`; `#page-content` gets `role="main"` and is the layout's skip-link target.
- [patch] Cloudflare emails — live obfuscates two addresses in four places (two `/cdn-cgi/l/email-protection#…` hrefs and two `data-cfemail` spans); off Cloudflare the path 404s and the spans read "[email protected]". All four are decoded at render (Todd.Doney@cbre.com, Doug.Marlow@cbre.com).
- [patch] favicon — live's own 64x64 icon (the capture's `w:96` and `w:192` renditions are the same file), `sizes="64x64"` and as the apple-touch-icon.
- [patch] privacy link — a "Privacy" item at the end of the footer's contact column, in that column's own markup: the footer is 27px taller than live's at every width.
- [deviation] the hover band (`page-block-3`) — live's script `custom_1c0801b7` swaps in a second photograph on pointer-over (1s ease-out fade). The rebuild keeps it with a small local script (`hover-swap.ts`) reading image slot `h.hover`, which the seed must add (the photograph, `b03c96a3-f782-401a-bbac-590134519338.jpg`, is not among the freeze's slots). No fade under reduced motion.
- [deviation] the gallery (`page-block-15`) — live's slider is `autoplay:0, speed:500, transition:"Slide"`. The rebuild uses the Tower's carousel with autoplay off, as live; its transition is a 500ms cross-fade, not a slide. All 7 slides have one fixed ratio (56.25%, min-height 400px), so there is no per-slide height jump (measured at 390, 900, 1280).
- [deviation] display face — `lstb` is FreightText Pro Medium, a commercial Adobe Fonts face in Blux's kit. Not self-hosted, not loaded: `.text7` and `.text0` fall back to `serif` until its licence is settled. Band 19 is 42px shorter at 900 for it; no other band height moves at 1280, 900, 390 or 320.
- [instrument] 2026-12-15 — one local gate run (`bash matching/gate.sh local1 home`, the candidate temporarily pointed at `/dev/frozen/home` on the dev server, harness.json restored after): 17 of 28 region×width cells pass at threshold 0.1, height delta 0 everywhere. The 11 failures are three regions: `page-block-6` (0.885–0.901, the darkened copper ground above), `page-block-20` at 834–1440 (0.121–0.128, the MapLibre map against live's broken Google map) and `page-block-15` (0.31–0.55). The gallery's is the dev render's, not the page's: live draws slide 1 from a `data-opt` crop (`crop:1920x1180x0x101`; slide 3 has `crop:1920x1100x0x67`) and the dev render shows the uncropped original. The seed must carry those crops as an imgix rect, as the Tower's did. Not a gate verdict on the deploy preview, which is where the gate runs.
