# The Pinnacle: launch handoff

For the operator. Everything below came up while rebuilding thepinnacleburbank.com from its Blux site. Each item is for the client, the operator or Worthe IT to answer. Nothing here was "fixed" in the rebuild: the site carries the live copy as written (AUTONOMY stop 6). The questions for the client go through Tim; no agent contacts Worthe.

Preview: https://the-pinnacle.netlify.app (the production deploy of `main`). Prismic repository: `the-pinnacle`.

## What an editor gets in Prismic

The home page `/` is the live page's own markup and stylesheet, frozen. Its words and pictures come from the **`frozen_page` document `home`** (the operator's call on 12-14, home base `decisions/2026-12-14-2209-p1-145-switch-to-frozen-page.md`).

Each entry in the document's "slots" list is one piece of text or one image, keyed by where it sits (`s2.t3`, `h.i5`). An editor can change text and swap images, but cannot add, remove or reorder bands.

- **Text is plain.** Bold, italics, links and lists typed into a slot do not show, and a second paragraph joins the first. A slot left empty keeps its line: it shows as a blank line, as on live.
- **Images take their alt text from the image field itself.** When that is empty, Prismic falls back to the media library's alt. The rules and the stat icons beside their own labels are always treated as decorative, whatever their alt says.
- **The hover photo is `h.hover`.** It is the second photograph that fades in when a pointer is over the aerial band. It is the last slot in the list.
- **The film is `h.i26`.** It holds a video address (`media_url`) rather than an image.
- **Some things cannot be changed in Prismic**: the numbers the phone links dial, and every other link target. Each of these is a code edit in `src/lib/frozen-page/frozen/home.html`. The two email addresses can be changed in Prismic: slots `h.t23` and `h.t27` set both the address shown and its `mailto:` link, and emptying one removes the link. The phone slots change only the number shown (see question 1).
- **Deleting a row of the document's `slots` group fails the site's build**, naming the slot the template still needs. To hide a text, empty it instead.
- **Publishing rebuilds the site** through the Netlify build hook. The change is live a few minutes later.

## Questions for the client

1. **Todd Doney's phone number disagrees with itself.** The footer shows `213.613.3330`, but the link dials `213.593.1360`. The Tower has the same mismatch. Which is right?
2. **Typos in the gallery captions.** The rebuild carries these as live has them:
   - "PInnacle I" and "PInnacle II";
   - "Fit health Club" (the next slide has "FIT Health Club");
   - a lowercase "dining".

   Each is a one-slot change in Prismic.

3. **"Ranks as #16 of safest cities in America"** (the Burbank band). Does this need rewording, and is the figure current?
4. **The suite table order.** The Pinnacle I stacking-plan image lists Suite 390 before Suite 315. Is that intended?
5. **Both "Visit Website" links go to this site itself** (the Pinnacle I and Pinnacle II cards). Should they go somewhere else, such as a leasing page per building?
6. **3,100,000 or 3,200,000 SF?** This site says the Burbank Portfolio is "13 buildings / 3,200,000 SF", and so do the Tower, Media Studios and Portfolio. The Pointe's site says 3,100,000 SF.
7. **The privacy policy names Reddoor for now.** `/privacy` gives the legal name **Reddoor Creative**, the contact **info@reddoorla.com** and an effective date of 2026-12-15. The live site names no owner and no privacy contact, so this follows the Tower's answer (home base `decisions/2026-12-13-0059-p1-145-tower-privacy-values.md`). Worthe should give the legal entity that runs the site and a privacy contact. Changing them is a one-line edit to `src/lib/site-config.json`.
8. **A meta description for search results.** Live has none, and its `og:description` is empty. The rebuild drafts one from the page's own words, for sign-off: "Premier office space at the intersection of it all: 625,000 SF in two six-story buildings at 3300 and 3400 West Olive Ave, in the heart of the Media Capital of the World."
9. **Alt text for review.** Every image has alt text written from what it shows, in `scripts/seed/alt-text.json`, each entry marked `clientReview: true`. Seven stay silent: the two double rules, the four stat icons beside their own labels, and the hover layer. The cafe photo shows no sign, so its alt text does not name Olive & Thyme.
10. **Does the film need captions?** The live site has none and neither does the rebuild. If it has speech, captions are a code change.

## For the operator

- **The display face is an open substitute.** Blux served "lstb" from its own Adobe Fonts kit. It is **FreightText Pro Medium**, a commercial face, unlike the Tower's "ysxc" (Montserrat, open licence). Reddoor chose an open substitute on 12-15: the serif lines ("Premier office space at the intersection of it all.", the amenity lines) are set in Crimson Pro Medium (open licence, self-hosted), which keeps the page's bands at live's heights at 1280, 900 and 390; at other widths (a 320px phone, and some between 680 and 1010) a serif line wraps at a different word than live's (one line more or less, up to 59px on one band; at 320 "Come Be A Part Of It." fits on one line where live wraps "It."), and "Morton's" shows a straight apostrophe where FreightText curves it. If the client wants live's exact face, a FreightText Pro web licence that allows self-hosting would let us swap it in.
- **The darkened copper is a look to confirm.** White text sits on the copper gradients, so both ends are darkened to pass contrast (the 12-10 answer: darken under white text). On live even the dark end fails, at 2.53:1 (`matching/LEDGER.md` has each measurement). The copper link text on white is darkened from 2.96:1 to 5.0:1, the theme's own `#9c622f`.

## Findings on the live site (for the client's information)

- **The map shows the wrong place.** Since Google retired KML layers in Maps JS 3.66, the live map errors and shows no pins, legend or tenant logos. The rebuild draws the same eight layers on an open-source map (MapLibre with OpenFreeMap tiles: no key, no Google account). Pinnacle I and II are drawn in the highlight colour.
- **Three images on the live site do not show.** Blux's image server answers 500 for the Burbank Portfolio logo in the "13 buildings" band, the footer rule and the footer's Burbank Portfolio logo. Their original files exist, so the rebuild shows them, and visitors will see them for the first time.
- **The Vubiquity/CBS Interactive logo strip is half the size of the other strips** (851×202) and has a transparent background, not white.
- **The page title repeats itself.** Live's is "The Pinnacle - The Pinnacle"; the rebuild's is "The Pinnacle".
- **The live site's analytics tag is dead.** Its only tag is `UA-67566170-3`, a Universal Analytics property Google shut down in 2024. The rebuild ships no analytics; a GA4 property is a launch decision (runbook step 7). Live also loads Cloudflare's insights beacon; the rebuild does not.
- **Two email addresses are hidden by Cloudflare** in four places (Doug Marlow and Todd Doney at cbre.com). The rebuild writes them as plain `mailto:` links, which work on Netlify.

## DNS for batch 1 (the Tower, the Pointe, the Pinnacle)

Worthe IT makes these changes in Cloudflare (the account shared with worthe.com), asked by the operator through Tim. No agent sends the request.

Today the domain is **proxied** by Cloudflare (orange cloud): the public answers for the apex and `www` are Cloudflare's own addresses (`104.21.26.232`, `172.67.168.148` and two AAAA records). The records behind them may be A records or a CNAME to `h.blux.com`; only the Cloudflare dashboard shows which.

1. Remove every A, AAAA and CNAME record on the apex `thepinnacleburbank.com` and on `www`.
2. Add these two:

| Name                            | Type  | Value                      | Proxy                                                     |
| ------------------------------- | ----- | -------------------------- | --------------------------------------------------------- |
| `thepinnacleburbank.com` (apex) | A     | `75.2.60.5`                | **DNS only (grey)**, so Netlify can issue the certificate |
| `www`                           | CNAME | `the-pinnacle.netlify.app` | **DNS only (grey)**                                       |

**Do not touch the TXT record** (`google-site-verification=T7wNbZzAc1gk770XmjeuaYl0Am_3444eFBcUC6kMpa4`). The domain has no MX record, so no mail is affected.

The apex becomes the primary address and `www` redirects to it (fleet rule). Read A, AAAA, MX and TXT before and after, for the launch notes. Blux stays paid and serving until 14 days after the batch with no rollback.
