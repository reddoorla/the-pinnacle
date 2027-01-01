import { expect, test } from "@playwright/test";
import { FROZEN_PATH } from "../smoke/frozen-route";

// Nightly, not in the merge gate: it needs Adobe Fonts to answer, and it races
// the rewrap after each resize (1.48px over at 876px in 15 of 40 runs under
// load, 2027-01-01; never on the production build in 45 loads).
test("the narrow-column headlines stay inside their column from 801 to 1076px, every 25px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto(FROZEN_PATH);
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
  // The headlines are set in Adobe's font; the fallback serif is wider, so measure once it is in.
  // `document.fonts.check` would say yes to a font the page never heard of, so ask for the face.
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          [...document.fonts].some(
            (face) => /freight-text-pro/.test(face.family) && face.status === "loaded",
          ),
        ),
      { message: "FreightText Pro never arrived from Adobe Fonts (kit noj4tji)" },
    )
    .toBe(true);
  for (let w = 801; w <= 1100; w += 25) {
    await page.setViewportSize({ width: w, height: 900 });
    // Polled: in the frame of a resize a line can sit past its column before
    // it rewraps, and a visitor sees the settled page.
    const furthest = () =>
      page.evaluate(() =>
        Math.max(
          ...["#page-block-19-item-0 .text0", "#page-block-5-item-0 .text0"].map((sel) => {
            const el = document.querySelector(sel)!;
            const r = document.createRange();
            r.selectNodeContents(el);
            return r.getBoundingClientRect().right - el.getBoundingClientRect().right;
          }),
        ),
      );
    await expect
      .poll(furthest, { message: `overflow at ${w}px`, timeout: 2000 })
      .toBeLessThanOrEqual(0);
  }
});
