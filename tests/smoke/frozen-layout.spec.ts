import { expect, test, type Page } from "@playwright/test";
import { axe } from "../interaction/axe";
import { FROZEN_PATH } from "./frozen-route";

// The frozen home page's repairs to live's layout, checked as rendered
// (src/lib/frozen-page/enhance.ts FROZEN_ENHANCE_CSS; matching/LEDGER.md has
// each one's measurement against live). Each assertion is the visible outcome,
// not the rule's text, so a rule that is present but outranked still fails.
//
// The tests that hold live's own numbers (a gap, an offset, a weight) are
// untagged: they were written to match live, and a design change may move them.

async function open(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(FROZEN_PATH);
  // The slider, map and menu wiring run once the page has hydrated.
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}

test("the starter's base styles stay off the frozen page", async ({ page }) => {
  await open(page, 1280);
  const got = await page.evaluate(() => {
    const html = getComputedStyle(document.documentElement);
    const link = document.querySelector("#page-content a")!;
    return {
      gutter: html.scrollbarGutter,
      lineHeight: html.lineHeight,
      // Tailwind's preflight sets `a{text-decoration:inherit}`; live's links
      // keep the browser's underline.
      underline: getComputedStyle(link).textDecorationLine,
    };
  });
  expect(got).toEqual({ gutter: "auto", lineHeight: "normal", underline: "underline" });
});

test(
  "the narrow-column headlines stay inside their column from 801 to 1076px, every 25px",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page, 1100);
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
  },
);

test("below live's mobile width the page starts under the 40px menu bar, as live's does", async ({
  page,
}) => {
  for (const width of [320, 390, 800]) {
    await open(page, width);
    const gap = await page.evaluate(
      () =>
        document.querySelector("#page-block-0")!.getBoundingClientRect().top -
        document.querySelector("#navigation0")!.getBoundingClientRect().bottom,
    );
    expect(gap, `gap under the bar at ${width}px`).toBe(0);
  }
});

test(
  "the in-page links name their sections, without scripts",
  { tag: "@smoke" },
  async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      javaScriptEnabled: false,
    });
    const page = await context.newPage();
    await page.goto(FROZEN_PATH);
    const targets = await page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll<HTMLAnchorElement>("nav a[href^='#']")].map((a) => [
          a.textContent!.trim(),
          a.getAttribute("href"),
        ]),
      ),
    );
    // Live: Vision /#1, Amenities /#4, Burbank /#16, and Contact Us scrolls to
    // the footer (its own script), though it shares /#16 with Burbank. Here the
    // three bands and the footer go by name (Nicole, 12-22).
    expect(targets).toEqual({
      Vision: "#vision",
      Amenities: "#amenities",
      Burbank: "#burbank",
      "Contact Us": "#contact",
    });
    const reach = page.locator("#page-content a", { hasText: "within reach" });
    await expect(reach).toHaveAttribute("href", "#map");
    for (const href of [...Object.values(targets), "#map"])
      await expect(page.locator(href!), href!).toHaveCount(1);
    await expect(page.locator("a[href^='#page-block-']")).toHaveCount(0);
    await context.close();
  },
);

test("a phone's first band is not under the menu bar", { tag: "@smoke" }, async ({ page }) => {
  for (const width of [320, 390, 800]) {
    await open(page, width);
    const [band, bar] = await page.evaluate(() => [
      document.querySelector("#page-block-0")!.getBoundingClientRect().top,
      document.querySelector("#navigation0")!.getBoundingClientRect().bottom,
    ]);
    expect(band!, `the band's top at ${width}px`).toBeGreaterThanOrEqual(bar!);
  }
});

test(
  "the mobile menu opens, shows Contact Us, and closes again",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page, 390);
    const contact = page.locator("nav a", { hasText: "Contact Us" });
    await expect(contact).not.toBeInViewport();
    await page.locator('label[for="navigation0-menuicon"]').click();
    await expect(contact).toBeInViewport();
    await page.locator('label[for="navigation0-menuicon"]').click();
    await expect(contact).not.toBeInViewport();
  },
);

test("the mobile menu opens where live's does, with live's link weight", async ({ page }) => {
  await open(page, 390);
  const button = page.locator("#navigation0-menu");
  const edge = await button.evaluate((e) => window.innerWidth - e.getBoundingClientRect().right);
  expect(edge, "the closed button's gap to the right edge").toBe(20);
  await page.locator("#navigation0-menuicon").check({ force: true });
  // The menu button moves with a transition, so read it once it settles. Live
  // measures top 10px open, at 320, 390 and 800 (2026-12-15, after round 1).
  await expect
    .poll(() =>
      page.evaluate(() => ({
        top: getComputedStyle(document.querySelector(".navigation0-menu")!).top,
        weight: getComputedStyle(document.querySelector(".navigation0h-d .navigation0ullia")!)
          .fontWeight,
      })),
    )
    .toEqual({ top: "10px", weight: "400" });
});

test("the map legend's plus and minus sit in the middle of their button", async ({ page }) => {
  await open(page, 1280);
  // The vertical stroke of the plus: centred when the group is off, gone when on.
  const stroke = (el: Element) => {
    const { top, height } = getComputedStyle(el.querySelector(".map_icon_plusm")!, ":before");
    const box = el.querySelector(".map_icon_plusm")!.clientHeight;
    return { height, offCentre: parseFloat(top) + parseFloat(height) / 2 - box / 2 };
  };
  const icon = await page.locator('.map_icon[data-clicked="1"]').first().elementHandle();
  expect(await icon!.evaluate(stroke)).toEqual({ height: "0px", offCentre: 0 });
  await icon!.evaluate((el) => el.setAttribute("data-clicked", "0"));
  // It grows back over a transition.
  await expect
    .poll(() => icon!.evaluate(stroke))
    .toEqual({
      height: "14px",
      offCentre: 0,
    });
});

test(
  "keyboard focus shows, and the hidden menu toggle is no Tab stop",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page, 1280);
    await expect(page.locator("#navigation0-menuicon")).toHaveCSS("display", "none");
    await page.locator("#page-block-15-right").focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(page.locator("#page-block-15-right")).toBeFocused();
    const outlined = () =>
      page.evaluate(() => {
        const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement!);
        return outlineStyle !== "none" && parseFloat(outlineWidth) > 0;
      });
    await expect.poll(outlined).toBe(true);
  },
);

test("the focus outline is 2px solid", async ({ page }) => {
  await open(page, 1280);
  await page.locator("#page-block-15-right").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  // The template's `transition150` animates the outline in from its initial
  // `medium` black, so read it once it settles.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const cs = getComputedStyle(document.activeElement!);
        return `${cs.outlineWidth} ${cs.outlineStyle}`;
      }),
    )
    .toBe("2px solid");
});

const shownSlides = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("#page-block-15 .caslider > .cagriditem")]
      .map((e, i) => (e.style.display !== "none" ? i : -1))
      .filter((i) => i >= 0),
  );

const WIDTHS = [390, 900, 1280];

test("the gallery steps through its seven slides", { tag: "@smoke" }, async ({ page }) => {
  for (const width of WIDTHS) {
    await open(page, width);
    for (let i = 0; i < 7; i++) {
      await expect.poll(() => shownSlides(page), `slide ${i} at ${width}px`).toEqual([i]);
      await page.locator("#page-block-15-right").dispatchEvent("click");
    }
    await expect.poll(() => shownSlides(page), `back to the first at ${width}px`).toEqual([0]);
  }
});

test("the gallery keeps one height on every slide", async ({ page }) => {
  for (const width of WIDTHS) {
    await open(page, width);
    const heights: number[] = [];
    for (let i = 0; i < 7; i++) {
      await expect.poll(() => shownSlides(page)).toEqual([i]);
      heights.push(
        await page.evaluate(
          () => document.querySelector("#page-block-15")!.getBoundingClientRect().height,
        ),
      );
      await page.locator("#page-block-15-right").dispatchEvent("click");
    }
    expect(Math.max(...heights) - Math.min(...heights), `at ${width}px`).toBeLessThanOrEqual(1);
  }
});

// No request may leave for Blux, Google Fonts or Google Maps, nor for an Adobe
// Fonts host other than Reddoor's kit: the page's faces, images and map are
// self-hosted or replaced, except the kit (use.typekit.net, p.typekit.net).
test(
  "the frozen page asks no Blux or Google host, and only Reddoor's Typekit kit",
  { tag: "@smoke" },
  async ({ page }) => {
    const hosts = new Set<string>();
    page.on("request", (r) => hosts.add(new URL(r.url()).host));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(FROZEN_PATH, { waitUntil: "load" });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForLoadState("networkidle");
    expect(hosts.size, "requests seen").toBeGreaterThan(0);
    const KIT_HOSTS = new Set(["use.typekit.net", "p.typekit.net"]);
    const forbidden = [...hosts].filter(
      (h) =>
        /blux|cloudfront\.net|googleapis\.com|gstatic\.com|google\.com/i.test(h) ||
        (/typekit\.net/i.test(h) && !KIT_HOSTS.has(h)),
    );
    expect(forbidden).toEqual([]);
  },
);

test(
  "every obfuscated email address is served decoded, as a working mailto link",
  { tag: "@smoke" },
  async ({ page }) => {
    // Live obfuscates two addresses in four places (two hrefs, two
    // data-cfemail spans); off Cloudflare the /cdn-cgi/ path 404s and a span
    // reads "[email protected]".
    await page.goto(FROZEN_PATH, { waitUntil: "load" });
    await expect(page.locator('a[href*="cdn-cgi"]')).toHaveCount(0);
    expect(await page.locator("body").innerText()).not.toMatch(/email\s+protected/i);
    const mailtos = await page
      .locator('a[href^="mailto:"]')
      .evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    expect(mailtos).toEqual(
      expect.arrayContaining(["mailto:Todd.Doney@cbre.com", "mailto:Doug.Marlow@cbre.com"]),
    );
  },
);

// The copper link text (the Visit Website links and "within reach") is 4.5:1
// or better on white, as the browser paints it. axe reads the colour and the
// ground and reports each link's ratio, so the test pins neither the colour
// nor the ground; with the link rule removed, live's copper (2.96:1) fails
// (LEDGER "[a11y] copper links"). Axe applies the 3:1 large-text threshold to
// the 32px headline links, so the ratio is checked directly, not by violations.
test("the copper link text is 4.5:1 or better on white", { tag: "@smoke" }, async ({ page }) => {
  await open(page, 1280);
  await expect(page.locator(".frozen-root a.links").first()).toBeVisible();
  const results = await axe(page)
    .include(".frozen-root a.links")
    .withRules(["color-contrast"])
    .analyze();
  const ratios = [...results.violations, ...results.passes].flatMap((r) =>
    r.nodes.flatMap((n) =>
      n.any.map((c) => (c.data as { contrastRatio?: number } | undefined)?.contrastRatio),
    ),
  );
  expect(ratios.length).toBeGreaterThan(0);
  for (const ratio of ratios) expect(ratio ?? 0).toBeGreaterThanOrEqual(4.5);
});

// Untagged: it measures boxes, so it is scaffold tier. Contact Us is left out:
// its target is the footer, and the page can end before that reaches the bar.
test("each section link lands its section clear of the bar", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [1280, 900, 390]) {
    for (const [name, band] of [
      ["vision", "page-block-1"],
      ["amenities", "page-block-4"],
      ["burbank", "page-block-16"],
      ["map", "page-block-20"],
    ] as const) {
      await open(page, width);
      await page.locator(`a[href="#${name}"]`).first().dispatchEvent("click");
      await expect
        .poll(
          () =>
            page.evaluate((id) => {
              const top = document.getElementById(id)!.getBoundingClientRect().top;
              const bar = document.querySelector("#navigation0")!.getBoundingClientRect().bottom;
              return top - bar >= -1 && top - bar < 80;
            }, band),
          { message: `#${name} at ${width}px` },
        )
        .toBe(true);
    }
  }
});

// Chromium holds a section in place as the page above it changes; WebKit and
// Firefox do not always. The second case is theirs: the growth comes with the
// load event, with Chromium's own hold switched off.
for (const [when, atLoad] of [
  ["late", false],
  ["as it finishes loading, unheld by the browser", true],
] as const)
  test(
    `a link opened straight to a section lands on it when the page above grows ${when}`,
    { tag: "@smoke" },
    async ({ page }) => {
      // The web fonts rewrap the text above a section after the browser has
      // aimed at it. The growth is made here instead, on the first frame the page
      // has scrolled, so the test needs no font to be slow. The gate asks for
      // reduced motion everywhere; the fault needs motion on. It measures a box
      // and is still @smoke: it compares the page with its own scroll margin, so
      // no change of size can turn it red, and a link that misses is a client's
      // bug. Dropping the glide on purpose does turn it red, at the last step.
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.route("**/held-until-started.png", async (route) => {
        // Landed, and the page's own script running: it is what pins the bar.
        await page.waitForFunction(
          () =>
            document.querySelector<HTMLElement>('nav[data-type^="sticky"]')?.style.position ===
            "fixed",
        );
        await route.abort();
      });
      await page.addInitScript((atLoad) => {
        const grow = () => {
          const target = document.getElementById("burbank");
          const above = target?.closest('[id^="page-block-"]')?.previousElementSibling;
          if (!(above instanceof HTMLElement) || window.scrollY === 0)
            return void requestAnimationFrame(grow);
          if (atLoad) document.documentElement.style.overflowAnchor = "none";
          const before = above.offsetHeight;
          above.style.paddingBottom = `${parseFloat(getComputedStyle(above).paddingBottom) + 300}px`;
          document.documentElement.dataset.grew = String(above.offsetHeight - before);
        };
        if (!atLoad) return void requestAnimationFrame(grow);
        window.addEventListener("load", grow);
        // A picture on its way holds the load event back.
        new Image().src = "/held-until-started.png";
      }, atLoad);
      await page.goto(`${FROZEN_PATH}#burbank`);
      await expect
        .poll(() => page.evaluate(() => Number(document.documentElement.dataset.grew ?? 0)))
        .toBeGreaterThan(100);
      // How far the page rests from where the section's own scroll margin puts
      // it, or from the page's end where that comes first.
      const off = () =>
        page.evaluate(() => {
          const target = document.getElementById("burbank")!;
          const wanted =
            target.getBoundingClientRect().top +
            window.scrollY -
            parseFloat(getComputedStyle(target).scrollMarginTop);
          const end = document.documentElement.scrollHeight - window.innerHeight;
          return Math.abs(window.scrollY - Math.min(wanted, end));
        });
      await expect.poll(off).toBeLessThanOrEqual(8);
      // Once the page is in, menu clicks glide, and switching that on moved nothing.
      await expect
        .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior))
        .toBe("smooth");
      await expect.poll(off).toBeLessThanOrEqual(8);
    },
  );
