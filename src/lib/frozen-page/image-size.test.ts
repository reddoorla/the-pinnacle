import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  DPR,
  painted,
  resizable,
  slotWidths,
  TIERS,
  WIDE_MIN,
  withWidth,
  type ImageBoxFile,
  type Sample,
} from "./image-size";

const PRISMIC =
  "https://images.prismic.io/the-burbank-portfolio/K_CJ_2dd09346.jpg?auto=format,compress";

describe("resizable", () => {
  it("is a raster on Prismic's image host", () => {
    expect(resizable(PRISMIC)).toBe(true);
  });
  it("is not an SVG, a GIF, another host, a relative path or nothing", () => {
    expect(resizable("https://images.prismic.io/r/logo.svg?auto=compress")).toBe(false);
    expect(resizable("https://images.prismic.io/r/loop.GIF")).toBe(false);
    expect(resizable("https://cdn.example.com/a.jpg")).toBe(false);
    expect(resizable("/favicon.png")).toBe(false);
    expect(resizable(undefined)).toBe(false);
  });
});

describe("withWidth", () => {
  it("adds a width and keeps Prismic's own parameters as written", () => {
    expect(withWidth(PRISMIC, 960)).toBe(`${PRISMIC}&w=960`);
  });
  it("replaces a width already there", () => {
    expect(withWidth(`${PRISMIC}&w=4000`, 960)).toBe(`${PRISMIC}&w=960`);
  });
  it("drops a crop's height, so the CDN keeps the crop's shape", () => {
    const crop = `${PRISMIC}&rect=0,0,2000,1000&w=2000&h=1000`;
    expect(withWidth(crop, 960)).toBe(`${PRISMIC}&rect=0,0,2000,1000&w=960`);
  });
});

describe("painted", () => {
  it("is the box's width for a picture of the box's own shape", () => {
    expect(painted([400, 200, "cover"], 2)).toBe(400);
    expect(painted([400, 200, "contain"], 2)).toBe(400);
  });
  it("overflows a box narrower than a cover picture's shape: it paints h × aspect and is cropped", () => {
    // /amenities s4.i1: a 6000×4000 photograph in a 375×562 card (R1-1).
    expect(painted([375, 562, "cover"], 1.5)).toBe(843);
  });
  it("letterboxes a contain picture narrower than its box", () => {
    expect(painted([900, 100, "contain"], 2)).toBe(200);
  });
  it("is 0 where the box is not rendered, and the box's width with no aspect known", () => {
    expect(painted([0, 0, "cover"], 1.5)).toBe(0);
    expect(painted([375, 562, "cover"], undefined)).toBe(375);
    expect(painted([375, 562, "auto"], 1.5)).toBe(375);
  });
});

/** A measured file for one slot: `[w, h, size]` samples per tier. */
const file = (
  tiers: [base: Sample[], tablet: Sample[], phone: Sample[]],
  source: number | null = 4048,
): ImageBoxFile => ({
  viewport: 1440,
  boxes: { k: { w: 0, h: 0, source } },
  tiers: [null, ...TIERS].map((max, i) => ({ max, viewports: [], boxes: { k: tiers[i]! } })),
});

describe("slotWidths", () => {
  it("sizes /central-park's full-bleed hero for a 2x screen in each tier", () => {
    const hero = file([[[1440, 810, "cover"]], [[900, 506, "cover"]], [[480, 270, "cover"]]]);
    expect(slotWidths("k", hero, { width: 4048, height: 2277 })).toEqual({
      base: 1440 * DPR,
      tiers: [
        [TIERS[0], 900 * DPR],
        [TIERS[1], 480 * DPR],
      ],
    });
  });

  it("sizes a cover picture by the width it paints, not its box (R1-1)", () => {
    const card = file([[[375, 562, "cover"]], [[442, 562, "cover"]], [[442, 562, "cover"]]]);
    // 562 × 1.5 = 843 CSS px painted at every tier.
    expect(slotWidths("k", card, { width: 6000, height: 4000 })).toEqual({
      base: 843 * DPR,
      tiers: [],
    });
  });

  it("serves a phone's min-height hero the width it paints, not the viewport's (R1-2)", () => {
    // 390×400 on a phone, a 1921×991 picture: it paints 775px.
    const hero = file([[[1440, 810, "cover"]], [[900, 464, "cover"]], [[390, 400, "cover"]]]);
    const widths = slotWidths("k", hero, { width: 1921, height: 991 })!;
    expect(widths.tiers.at(-1)).toEqual([TIERS[1], Math.ceil(400 * (1921 / 991) * DPR)]);
  });

  it("takes the widest sample in a tier", () => {
    const k = file([
      [
        [600, 300, "contain"],
        [700, 350, "contain"],
      ],
      [],
      [],
    ]);
    expect(slotWidths("k", k, { width: 4000, height: 2000 })?.base).toBe(700 * DPR);
  });

  it("never asks for more than the picture's own width, or live's widest rendition when that is unknown", () => {
    const k = file([[[1440, 810, "cover"]], [[900, 506, "cover"]], [[480, 270, "cover"]]], 1200);
    expect(slotWidths("k", k, { width: 1000, height: 625 })).toEqual({
      base: 1000,
      tiers: [[TIERS[1], 960]],
    });
    expect(slotWidths("k", k)).toEqual({ base: 1200, tiers: [[TIERS[1], 960]] });
  });

  it("serves a contain picture whole when it would be asked for at least half its width (R2 wordmark)", () => {
    // The header wordmark: 300×18 contain, a 996px original. 600 would be
    // resized again by the browser into ~584 device px, greying its strokes.
    const mark = file([[[300, 18, "contain"]], [[300, 18, "contain"]], [[150, 9, "contain"]]]);
    expect(slotWidths("k", mark, { width: 1000, height: 60 })).toEqual({
      base: 1000,
      tiers: [[TIERS[1], 300]],
    });
    // A cover photograph is still asked for its painted width.
    const photo = file([[[300, 200, "cover"]], [[300, 200, "cover"]], [[300, 200, "cover"]]]);
    expect(slotWidths("k", photo, { width: 996, height: 664 })?.base).toBe(600);
  });

  it("sizes a JPEG photograph in a contain box like any other, and serves only other pictures whole (the Pinnacle, 12-16 decision (b))", () => {
    // Blux's `imgfit` puts the Pinnacle's gallery slides in `contain` boxes, so
    // "contain is line art" served a 1920px photograph whole to a 390 phone.
    // The operator chose (b): the whole-serve rule is for non-JPEG pictures.
    const slide = file([
      [[1440, 885, "contain"]],
      [[900, 553, "contain"]],
      [[480, 295, "contain"]],
    ]);
    const dims = { width: 1920, height: 1180 };
    expect(
      slotWidths("k", slide, { ...dims, url: "https://images.prismic.io/r/slide.jpg?w=1920" }),
    ).toEqual({
      base: 1920,
      tiers: [
        [TIERS[0], 1800],
        [TIERS[1], 960],
      ],
    });
    expect(
      slotWidths("k", slide, { ...dims, url: "https://images.prismic.io/r/a.JPEG" })?.tiers,
    ).toHaveLength(2);
    // A PNG of the same shape is still served whole, as #6 serves line art.
    expect(
      slotWidths("k", slide, { ...dims, url: "https://images.prismic.io/r/plan.png" }),
    ).toEqual({ base: 1920, tiers: [] });
  });

  it("writes a phone tier that only equals the desktop width, so the tablet rule does not reach the phone", () => {
    const k = file([[[480, 300, "cover"]], [[900, 562, "cover"]], [[480, 300, "cover"]]]);
    expect(slotWidths("k", k, { width: 4000, height: 2500 })?.tiers).toEqual([
      [TIERS[0], 1800],
      [TIERS[1], 960],
    ]);
  });

  it("writes no rule for a tier that does not render the slot, and compares the next past it", () => {
    // The nav logo, hidden under 834px: nothing is fetched there.
    const logo = file([[[300, 18, "contain"]], [[0, 0, "contain"]], [[0, 0, "contain"]]]);
    expect(slotWidths("k", logo, { width: 1000, height: 60 })).toEqual({ base: 1000, tiers: [] });
    const back = file([[[300, 18, "contain"]], [[0, 0, "contain"]], [[200, 12, "contain"]]]);
    expect(slotWidths("k", back, { width: 1000, height: 60 })?.tiers).toEqual([[TIERS[1], 400]]);
  });

  it("sizes the markup for a narrower tier when the slot is hidden above 900px", () => {
    const k = file([[[0, 0, "cover"]], [[700, 350, "cover"]], [[400, 200, "cover"]]]);
    expect(slotWidths("k", k, { width: 4000, height: 2000 })).toEqual({
      base: 1400,
      tiers: [[TIERS[1], 800]],
    });
  });

  it("leaves a slot it cannot size alone", () => {
    const k = file([[[300, 10, "cover"]], [], []], null);
    expect(slotWidths("k", undefined)).toBeNull();
    expect(slotWidths("k", { viewport: 1440, boxes: {} })).toBeNull();
    expect(slotWidths("other", k, { width: 900, height: 30 })).toBeNull();
    expect(slotWidths("k", k)).toBeNull();
    expect(slotWidths("k", file([[[0, 0, "cover"]], [], []]), { width: 9, height: 9 })).toBeNull();
  });

  it("asks for more above 1440 wherever the picture paints wider there, and leaves the markup's own width alone (#11)", () => {
    const band = file([[[1440, 400, "cover"]], [[900, 400, "cover"]], [[480, 400, "cover"]]]);
    const wide = (w: number, h: number): ImageBoxFile => ({
      ...band,
      tiers: [
        { min: WIDE_MIN, max: null, viewports: [2560], boxes: { k: [[w, h, "cover"]] } },
        ...band.tiers!,
      ],
    });
    const picture = { width: 6000, height: 1600 };
    const today = slotWidths("k", band, picture)!;
    expect(today).toEqual({ base: 1500 * DPR, tiers: [] });
    expect(slotWidths("k", wide(2560, 400), picture)).toEqual({ ...today, wide: 2560 * DPR });
    // Never past the picture's own width.
    expect(slotWidths("k", wide(2560, 400), { width: 4000, height: 1067 })?.wide).toBe(4000);
    // A picture that stops growing, or is not shown up there, needs no rule.
    expect(slotWidths("k", wide(1440, 400), picture)).toEqual(today);
    expect(slotWidths("k", wide(0, 0), picture)).toEqual(today);
  });

  it("orders the tiers widest first, so the narrower rule comes later and wins (a decision: DPR 2)", () => {
    expect([...TIERS].sort((a, b) => b - a)).toEqual([...TIERS]);
    expect(DPR).toBe(2);
  });
});

describe("the committed boxes", () => {
  // Every frozen page carries its measured boxes, and every image slot of its
  // template has them: a slot without them goes out at full size, the defect.
  const dir = join(__dirname, "frozen");
  const pages = readdirSync(dir)
    .filter((f) => f.endsWith(".html"))
    .map((f) => f.slice(0, -5));

  it.each(pages)("%s is measured in every tier, for every background slot", (uid) => {
    const boxes = JSON.parse(
      readFileSync(join(dir, `${uid}.image-boxes.json`), "utf8"),
    ) as ImageBoxFile;
    const [wide, ...tiers] = boxes.tiers!;
    expect(wide?.min).toBe(WIDE_MIN);
    expect(Math.min(...wide!.viewports)).toBe(WIDE_MIN);
    expect(Math.max(...wide!.viewports)).toBeGreaterThanOrEqual(2560);
    expect(tiers.map((t) => t.max)).toEqual([null, ...TIERS]);
    expect(Math.max(...tiers[0]!.viewports)).toBeLessThan(WIDE_MIN);
    // Each tier was sampled inside its own bounds, or its widths are another's.
    tiers.forEach((t, i) => {
      const below = TIERS[i] ?? 0;
      for (const v of t.viewports) {
        expect(v, `${t.max} sampled at ${v}`).toBeGreaterThan(below);
        if (t.max !== null) expect(v, `${t.max} sampled at ${v}`).toBeLessThanOrEqual(t.max);
      }
    });
    const template = readFileSync(join(dir, `${uid}.html`), "utf8");
    const keys = [...template.matchAll(/background-image:url\(⟦i:([^⟧]+)⟧\)/g)].map((m) => m[1]!);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      for (const t of boxes.tiers!) expect(t.boxes[key], `${key} at ${t.max}`).toBeDefined();
      const widths = slotWidths(key, boxes, { width: 4000, height: 3000 });
      expect(widths, key).not.toBeNull();
      expect(widths!.base, key).toBeGreaterThan(0);
    }
  });
});

describe("the gallery's editor crops (the Pinnacle, s4.i0 and s4.i2)", () => {
  // Each crop was fixed in Prismic on 12-15 (the second Migration publish): the
  // URL's `rect` IS the crop. A width must not drop it or move it after `w`,
  // or the CDN serves the uncropped photograph.
  const crop = (rect: string, h: number) =>
    `https://images.prismic.io/the-pinnacle/a.jpg?auto=format%2Ccompress&rect=${rect}&w=1920&h=${h}`;

  it.each([
    ["s4.i0", "0%2C101%2C1920%2C1180", 1180],
    ["s4.i2", "0%2C67%2C1920%2C1100", 1100],
  ])("%s keeps its rect, ahead of the new width", (_key, rect, h) => {
    const out = new URL(withWidth(crop(rect, h), 960));
    expect([...out.searchParams.keys()]).toEqual(["auto", "rect", "w"]);
    expect(out.searchParams.get("rect")).toBe(decodeURIComponent(rect));
    expect(out.searchParams.get("w")).toBe("960");
  });
});
