#!/usr/bin/env node
// Measure every sized background's box at sample viewports in each image-size
// tier, and write them into `src/lib/frozen-page/frozen/<uid>.image-boxes.json`
// as its `tiers` (read by src/lib/frozen-page/image-size.ts).
//
// Why: the freeze measured each box at 1440 only, and that says nothing about a
// phone. A 400px-min-height `cover` hero is 390×400 on a phone and paints a
// 1921×991 picture 775px wide; sizing it from the viewport served it soft
// (review round 1, R1-2), and sizing from the 1440 box missed every `cover`
// crop (R1-1). So each tier is sampled at several widths, tall viewports
// included (a `vh` box grows with height), and each slot keeps every box seen.
// The painted width is worked out at render time from these boxes and the
// content's own aspect, so a new picture of another shape is still right.
//
// Usage: build, serve, then measure (NO_PROXY so the browser reaches it):
//   pnpm build && pnpm preview --port 4173 &
//   NO_PROXY=localhost,127.0.0.1 node scripts/measure-image-boxes.mjs http://localhost:4173
// Measure a build of THIS code: it finds each slot by its `data-rd-img` stamp,
// which substitute.ts writes on every slot the CDN can size.

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = (() => {
  try {
    return require("playwright");
  } catch {
    return require("/opt/node-tools/node_modules/playwright");
  }
})();

const base = (process.argv[2] ?? "http://localhost:4173").replace(/\/$/, "");
const dir = join(import.meta.dirname, "..", "src", "lib", "frozen-page", "frozen");

/** Each tier's `max-width` (null for the markup's own width) and its sample
 *  viewports, [width, height]. Widest first, as image-size.ts `TIERS` orders
 *  them; `min` is its `WIDE_MIN`, the tier above the markup's. */
export const SAMPLES = [
  {
    min: 1441,
    max: null,
    viewports: [
      [2560, 1600],
      [1920, 1200],
      [1728, 1117],
      [1441, 900],
    ],
  },
  {
    max: null,
    viewports: [
      [1440, 900],
      [1280, 800],
      [1024, 1366],
      [901, 1200],
    ],
  },
  {
    max: 900,
    viewports: [
      [900, 1200],
      [834, 1194],
      [768, 1024],
      [600, 960],
      [481, 1000],
    ],
  },
  {
    max: 480,
    viewports: [
      [480, 1000],
      [430, 932],
      [390, 844],
      [320, 640],
    ],
  },
];

/** The widths to sample beyond `SAMPLES`: every `max-width`/`min-width`
 *  breakpoint in a page's own CSS and the frozen-page repairs, a pixel either
 *  side, since a box jumps there (review round 2: 699 and 719 were never
 *  sampled, and `/central-park` `h.i2` got 0.86 of what it paints at 699). */
function breakpoints(uid) {
  const css = [
    readFileSync(join(dir, `${uid}.style.css`), "utf8"),
    readFileSync(join(dir, "..", "enhance.ts"), "utf8"),
  ].join("\n");
  const out = new Set();
  for (const [, px] of css.matchAll(/\((?:max|min)-width:\s*(\d+(?:\.\d+)?)px\)/g)) {
    const b = Math.floor(Number(px));
    if (b > 0) for (const w of [b - 1, b, b + 1]) if (w >= 320 && w <= 2560) out.add(w);
  }
  // And every 20px: a layout can change where no CSS says so (the masonry
  // grid on /properties drops a column when the grid, not the viewport,
  // crosses 900), and a box can grow towards either end of a band (a cover
  // column that narrows grows taller). Round 2 found both.
  for (let w = 320; w <= 2560; w += 20) out.add(w);
  return [...out];
}

/** Keep only samples no other beats on both width and height with the same
 *  `background-size`: a painted width never falls as either grows, whatever
 *  the picture's shape, so the rest can never be a tier's widest. */
function frontier(samples) {
  return samples.filter(
    (a, i) =>
      !samples.some(
        (b, j) =>
          j !== i &&
          b[2] === a[2] &&
          b[0] >= a[0] &&
          b[1] >= a[1] &&
          (b[0] > a[0] || b[1] > a[1] || j < i),
      ),
  );
}

/** The tier a viewport width falls in, by `SAMPLES` order. */
const tierOf = (w) => (w > 1440 ? 0 : w > 900 ? 1 : w > 480 ? 2 : 3);

/** A height for a breakpoint sample: tall, since a `vh` box grows with it. */
const heightFor = (w) => Math.min(w > 1440 ? 1600 : 1366, Math.max(800, Math.round(w * 1.4)));

/** Runs in the page: every stamped element's box, hidden panels included:
 *  a slider's slides and `/burbank`'s logo panels under the map are sibling
 *  `.cagriditem`s, all but one `display:none`, and each is shown alone, as
 *  carousel.ts `show()` and the map's legend chips show it. */
function measure() {
  const out = {};
  const round = (n) => Math.ceil(n * 100) / 100;
  const record = (root) => {
    for (const el of root.querySelectorAll("[data-rd-img]")) {
      const key = el.getAttribute("data-rd-img");
      const r = el.getBoundingClientRect();
      const sample = [round(r.width), round(r.height), getComputedStyle(el).backgroundSize];
      (out[key] ??= []).push(sample);
    }
  };
  record(document);
  const groups = new Set(
    [...document.querySelectorAll(".cagriditem")]
      .filter((el) => el.style.display === "none")
      .map((el) => el.parentElement),
  );
  for (const track of groups) {
    const slides = [...track.children].filter((el) => el.classList.contains("cagriditem"));
    const saved = slides.map((el) => [el.style.display, el.style.transform, el.style.opacity]);
    for (const slide of slides) {
      for (const other of slides) other.style.display = "none";
      slide.style.display = "block";
      slide.style.transform = "translateX(0%)";
      slide.style.opacity = "1";
      record(slide);
    }
    slides.forEach((el, i) => {
      [el.style.display, el.style.transform, el.style.opacity] = saved[i];
    });
  }
  return out;
}

const uids = readdirSync(dir)
  .filter((f) => f.endsWith(".image-boxes.json"))
  .map((f) => f.slice(0, -".image-boxes.json".length));

const browser = await chromium.launch();
try {
  for (const uid of uids) {
    const path = uid === "home" ? "/" : `/${uid}`;
    const tiers = [];
    const extra = breakpoints(uid);
    for (const [i, { min, max, viewports: fixed }] of SAMPLES.entries()) {
      const viewports = [...fixed];
      for (const w of extra) {
        if (tierOf(w) === i && !viewports.some(([v]) => v === w)) viewports.push([w, heightFor(w)]);
      }
      viewports.sort((a, b) => b[0] - a[0]);
      const boxes = {};
      for (const [width, height] of viewports) {
        const page = await browser.newPage({ viewport: { width, height } });
        // `load`, not `networkidle`: `/`'s splash film never goes idle.
        await page.goto(base + path, { waitUntil: "load", timeout: 120_000 });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(800);
        const seen = await page.evaluate(measure);
        await page.close();
        for (const [key, samples] of Object.entries(seen)) {
          const list = (boxes[key] ??= []);
          for (const s of samples) {
            if (!list.some((t) => t[0] === s[0] && t[1] === s[1] && t[2] === s[2])) list.push(s);
          }
        }
      }
      for (const key of Object.keys(boxes)) boxes[key] = frontier(boxes[key]);
      if (!Object.keys(boxes).length) throw new Error(`${uid}: no [data-rd-img] at ${min ?? max}`);
      tiers.push({ ...(min ? { min } : {}), max, viewports: viewports.map(([w]) => w), boxes });
    }
    const file = join(dir, `${uid}.image-boxes.json`);
    const json = JSON.parse(readFileSync(file, "utf8"));
    writeFileSync(file, JSON.stringify({ ...json, tiers }, null, 2) + "\n");
    const keys = Object.keys(tiers[0].boxes).length;
    console.log(`${uid}: ${keys} slots × ${SAMPLES.length} tiers`);
  }
} finally {
  await browser.close();
}
