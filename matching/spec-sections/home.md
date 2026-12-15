## home

`/` on the live site (https://www.thepinnacleburbank.com, Blux site
`9f707371-2399-4950-9293-acb43a97f118`) against the frozen home page. Written
2026-12-15 from the capture (`matching/spec/capture/pages/index.html`; the
stylesheet is line 5) and a settled Playwright probe of live and of the local
render (`/dev/frozen/home`, the committed template filled from
`src/lib/frozen-page/fixture/home.slots.json`) at 1440, 1280, 900, 390 and 320
on 2026-12-15, scrolled in 700px steps with 250ms waits so Blux's lazy media
loads, then 1.5s settled.

The rebuild is the freeze itself (`src/lib/frozen-page/frozen/home.html` and
`home.style.css`), so its geometry is live's by construction. What differs is
listed under "Deliberate differences": each is a `matching/LEDGER.md` patch.

### Section census

22 bands (`page-block-0` to `-21`) plus the header and footer. y and height at
1440 wide, 900 tall; the rebuild's are identical to the pixel above the
footer (it is 27px taller: the privacy link).

| #   | band            | content                                                                          | y at 1440 | h at 1440 | h at 390 |
| --- | --------------- | -------------------------------------------------------------------------------- | --------- | --------- | -------- |
| -   | `navigation0`   | fixed bar: logo, Vision, Amenities, Burbank, Contact Us                          | 0         | 89        | 40       |
| 0   | `page-block-0`  | hero photo                                                                       | 89        | 810       | 400      |
| 1   | `page-block-1`  | "Premier office space at the intersection of it all." on the 45deg copper ground | 899       | 499       | 459      |
| 2   | `page-block-2`  | LOCATION, intro text                                                             | 1398      | 444       | 364      |
| 3   | `page-block-3`  | the hover-swap photo band (no text)                                              | 1842      | 400       | 400      |
| 4   | `page-block-4`  | AMENITIES                                                                        | 2242      | 306       | 226      |
| 5   | `page-block-5`  | "Every convenience within reach" + amenity rows                                  | 2547      | 1761      | 1577     |
| 6   | `page-block-6`  | "Make a statement at The Pinnacle." + stats, vertical copper ground              | 4308      | 657       | 1821     |
| 7   | `page-block-7`  | Pinnacle I: 3400 West Olive Ave, 400,000 SF, 6 Stories                           | 4965      | 594       | 573      |
| 8   | `page-block-8`  | spacer                                                                           | 5559      | 80        | 40       |
| 9   | `page-block-9`  | Pinnacle II: 3300 West Olive Ave, 225,000 SF, 6 Stories                          | 5639      | 474       | 382      |
| 10  | `page-block-10` | STACKING PLANS                                                                   | 6113      | 306       | 306      |
| 11  | `page-block-11` | stacking plan image                                                              | 6418      | 920       | 392      |
| 12  | `page-block-12` | spacer                                                                           | 7338      | 80        | 40       |
| 13  | `page-block-13` | stacking plan image                                                              | 7417      | 1042      | 412      |
| 14  | `page-block-14` | spacer                                                                           | 8459      | 80        | 40       |
| 15  | `page-block-15` | the gallery: 7 slides (photo, rule, title, body), arrows 32x32                   | 8538      | 811       | 401      |
| 16  | `page-block-16` | "A collection of 13 buildings…", The Burbank Portfolio                           | 9349      | 562       | 544      |
| 17  | `page-block-17` | the film: an mp4 (67.5 MB) with controls, 16:9                                   | 9909      | 660       | 207      |
| 18  | `page-block-18` | THE CITY OF BURBANK                                                              | 10569     | 444       | 388      |
| 19  | `page-block-19` | "Be part of the community among the biggest names in entertainment." + logos     | 11013     | 1840      | 1755     |
| 20  | `page-block-20` | the Burbank map and its four tabs                                                | 12853     | 1410      | 2440     |
| 21  | `page-block-21` | "Come Be A Part Of It."                                                          | 14263     | 400       | 400      |
| -   | `footer0`       | Leasing Team (Todd Doney, Doug Marlow), logos                                    | 14663     | 596       | 686      |

Page height: live 15259 at 1440 and 14287 at 390; rebuild 15286 and 14314.

### Type ladder (computed on live, 1440 and 390)

| class    | family / weight                     | 1440  | 390   | other                        |
| -------- | ----------------------------------- | ----- | ----- | ---------------------------- |
| `.text7` | `lstb` (FreightText Pro Medium) 500 | 50/60 | 30/40 | white, hero and intro lines  |
| `.text0` | `lstb` 500                          | 32/42 | 32/42 | headings                     |
| `.text6` | Montserrat 600                      | 22/40 | 18/40 | uppercase, ls 1px (eyebrows) |
| `.text1` | Montserrat 300                      | 22/36 | 18/24 |                              |
| `.text3` | Montserrat 300                      | 18/36 | 18/24 | body                         |
| `.text5` | Montserrat 600                      | 18/36 | 15/36 | uppercase, white             |
| `.text8` | Montserrat 400                      | 18/28 | 18/28 | white (gallery titles)       |

Page colour `#4b4b6e` (`.page0`, line 5). The `lstb` face is Adobe Fonts'
FreightText Pro Medium in Blux's kit; it is commercial, so the rebuild falls
back to `serif` until its licence is settled (an open question, not a patch).

### Interactions

- The nav's four links: Vision → `#page-block-1`, Amenities → `#page-block-4`,
  Burbank → `#page-block-16` (each landing 89px under the bar at 1440, 40px
  at 800 and below), Contact Us → the footer (live's script
  `custom_57e1b14f` scrolls to the page's end).
- The hover band (`page-block-3`): on pointer-over a second photograph fades
  in over 1s ease-out (`custom_1c0801b7`), out on pointer-out.
- The gallery (`page-block-15`): `autoplay:0, speed:500, transition:"Slide"`;
  arrows step one slide, wrapping. Every slide has the same fixed ratio
  (56.25%, min-height 400px), so there is no per-slide height jump.
- The map (`custom_bdb7da85`): a Google map (broken on live: "This page can't
  load Google Maps correctly") with four chips toggling the 8 KML layers of
  one My Map (`mid=1KwcmcCf1kd-8jN7lLt36kQ9lFjLab0bz`). The rebuild draws
  the same layers (376 placemarks) with MapLibre on OpenFreeMap tiles.

### Deliberate differences (each a LEDGER line)

- Headlines: on live "entertainment." (band 19) runs up to 54px past its
  column from 810 to 1090 wide, and "Every convenience within" (band 5) up
  to 20px from 810 to 900; the rebuild caps both with a vw size above 800.
- Contrast: white text on the copper grounds (bands 1 and 6) fails on live at
  both ends; both ends are darkened.
- The footer gains a privacy link (+27px).
- Below 801px the freeze baked live's desktop 89px top padding; the rebuild
  restores live's 40px.
- Cloudflare-obfuscated emails are decoded; the three images live's
  rendition host answers 500 for (TBP logo in band 16, the footer rule and
  TBP logo) are served by the rebuild once seeded.
