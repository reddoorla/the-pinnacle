# The Blux reference for thepinnacleburbank.com

Blux serves the site this repo replaces. Its site id is
`9f707371-2399-4950-9293-acb43a97f118`, which is `refMark` in
`matching/harness.json` (`node matching/harness.mjs --check-ref` passes; a
wrong mark is refused). This directory keeps the reference, so it outlives the
Blux account. The plan is P1-145 in reddoorla/reddoor-workspace, which ported
the Tower (reddoorla/the-tower-burbank) first; this site follows it.

The same id also appears on the Tower's live page, for four images it
serves from this site's folder, so the mark proves "a Blux page that uses
this site's media", not "this page". The harness's other checks (no
redirect, not a self host, no candidate mark) still apply.

## `capture/`: the live site (2026-12-15T18:12:08Z)

Taken with `matching/blux-capture.mjs` (the Tower's capture script, unchanged):
`node matching/blux-capture.mjs https://www.thepinnacleburbank.com matching/spec/capture`.
Its output is what is committed, with **one step by hand**: the Typekit font
file is deleted (below).

**1 page, 75 files in the manifest, 18 of them committed (656 KB); 0 failed.**

- `pages/index.html`: the one page as served (143,597 bytes, title
  "The Pinnacle - The Pinnacle"), with its Google Maps browser key replaced
  by `REDACTED-GOOGLE-API-KEY` (`keysRedacted: 1`; the page as served has
  sha256 `231eea6c…` in `manifest.json`, beside the committed copy's
  `savedSha256`).
- `sitemap.xml`.
- `files/`: every asset fetched, except what the script hashes and never
  saves (`notCommitted` in the manifest): the **originals** on
  `dv4tl7yyk1zlp.cloudfront.net` (54 images, 39.4 MB, and the band-17 film,
  **67.5 MB**), and Blux's `__analytics.js`. The seed fetches each original
  from Blux and checks it against its sha256 here.
- The 8 KML layers of the Burbank map (one Google My Map,
  `mid=1KwcmcCf1kd-8jN7lLt36kQ9lFjLab0bz`, the same map the Tower's page
  uses), under `files/www.google.com/`. Converted by
  `scripts/kmz-to-geojson.mjs`, they give GeoJSON byte-identical to the
  Tower's `static/maps/burbank/` (376 placemarks).
- `manifest.json`: every page and file with its URL, bytes and sha256, plus
  the page's `data-media` ids, its video, its KML layers and its Typekit face.

### What the capture found

- **54 images and one film.** 49 images are under this site's id. 5 are
  under another Blux site, `48547cc1-bd7a-48ac-b9bd-b3a23118e374`:
  `Line-50px.png`, `TBP-Outline-Web.png`, `worthe.png`, `Blackstone.png` and
  `40px_lines.png`. Their originals answer 200, so the seed can fetch them,
  but a browser load of live gets **500** from the rendition host for three
  of them (the TBP logo in band 16, the footer rule and the footer TBP logo):
  a visitor sees none of the three today.
- **The display face `lstb` is FreightText Pro Medium** (weight 500), loaded
  from Blux's Adobe Fonts kit. The file's name table reads "FreightText Pro
  Medium" (GarageFonts; licence at fonts.adobe.com). It is a **commercial**
  face, so the font file the script saved
  (`files/use.typekit.net/af/463b3c/…/31/l.q806d5471`, 16,088 bytes, sha256
  `a6fd6504…` in the manifest's `files`) is **deleted from the committed
  capture**: Reddoor holds no licence to redistribute it. The manifest still
  names it. The rebuild falls back to `serif` until the licence question is
  settled. The kit loader script (`files/use.typekit.net/*.js`) is kept: it
  is the evidence of which kit and face the page used.
- The page also loads Montserrat 300/400/600 from Google Fonts
  (`files/fonts.gstatic.com/`, open licence); the rebuild self-hosts the same
  files (`static/fonts/`, sha256 identical).
