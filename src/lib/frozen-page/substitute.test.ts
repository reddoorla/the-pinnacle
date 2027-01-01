import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TIERS, WIDE_MIN, type ImageBoxFile, type Sample } from "./image-size";
import {
  imageSizeCss,
  substitute,
  styleTag,
  ANY_TOKEN_RE,
  DECORATIVE_SLOTS,
  type SlotValue,
} from "./substitute";

const vals = (o: Record<string, SlotValue>) => new Map(Object.entries(o));

describe("substitute", () => {
  it("replaces text tokens", () => {
    const out = substitute("<h1>⟦t:s0.t0⟧</h1>", vals({ "s0.t0": { text: "Hello" } }));
    expect(out).toBe("<h1>Hello</h1>");
  });

  it("replaces background-image tokens with a quoted url (comma-safe)", () => {
    const out = substitute(
      `<div style="background-image:url(⟦i:s0.i0⟧)"></div>`,
      vals({ "s0.i0": { url: "https://img/x.jpg?auto=format,compress" } }),
    );
    expect(out).toContain(`url('https://img/x.jpg?auto=format,compress')`);
  });

  it("replaces bare image tokens in src/href", () => {
    const out = substitute(
      `<video src="⟦i:s1.i0⟧"></video>`,
      vals({ "s1.i0": { url: "https://cdn/v.mp4" } }),
    );
    expect(out).toBe(`<video src="https://cdn/v.mp4"></video>`);
  });

  it("resolves a missing key to empty and never leaves a raw token", () => {
    const out = substitute(
      "<p>⟦t:missing⟧</p><i style='background-image:url(⟦i:gone⟧)'></i>",
      vals({}),
    );
    expect(ANY_TOKEN_RE.test(out)).toBe(false);
  });
});

describe("styleTag", () => {
  it("wraps css in a style element", () => {
    expect(styleTag(".x{color:red}")).toBe("<style>.x{color:red}</style>");
  });

  describe("alt text on background images", () => {
    const tpl =
      `<div class="img" data-media="a.jpg" style="width: 10px;background-image:url(⟦i:s1.i0⟧)"><div class="mediaRatio"></div></div>` +
      `<div class="img" style="background-image:url(⟦i:s2.i0⟧)"></div>`;

    it("makes an image with alt text an img with that name", () => {
      const out = substitute(
        tpl,
        new Map([
          ["s1.i0", { url: "https://images.prismic.io/a.jpg", alt: 'Lobby "east" & desk' }],
          ["s2.i0", { url: "https://images.prismic.io/b.png", alt: "" }],
        ]),
      );
      const doc = new DOMParser().parseFromString(out, "text/html");
      const [named, decorative] = [...doc.querySelectorAll<HTMLElement>(".img")];
      expect(named!.getAttribute("role")).toBe("img");
      expect(named!.getAttribute("aria-label")).toBe('Lobby "east" & desk');
      expect(named!.getAttribute("style")).toContain("url('https://images.prismic.io/a.jpg')");
      // Empty alt is decorative: nothing names it, as nothing names a CSS background.
      expect(decorative!.hasAttribute("role")).toBe(false);
      expect(decorative!.hasAttribute("aria-label")).toBe(false);
    });

    it("leaves an image with no slot value unnamed", () => {
      const out = substitute(tpl, new Map());
      expect(out).not.toContain("role=");
      expect(out).not.toContain("⟦");
    });
  });
});

describe("substitute — editor-typed URLs", () => {
  const one = (template: string, url: string) =>
    substitute(template, new Map<string, SlotValue>([["k", { url }]]));

  it("cannot break out of a video src attribute", () => {
    const out = one('<video src="⟦i:k⟧" controls>', 'https://x/a.mp4" onloadstart="alert(1)');
    expect(out).toBe('<video src="https://x/a.mp4&quot; onloadstart=&quot;alert(1)" controls>');
  });

  it("cannot break out of a CSS url() or its style attribute", () => {
    const out = one(
      '<div style="background-image: url(⟦i:k⟧);">',
      'https://x/a.png\') ;" onmouseover="alert(1)',
    );
    expect(out).not.toMatch(/onmouseover="/);
    expect(out).toMatch(
      /^<div style="background-image: url\('https:\/\/x\/a\.png%27%29%20;%22%20onmouseover=%22alert%281%29'\);">$/,
    );
  });

  it("cannot break out through an entity the HTML parser decodes", () => {
    const out = one(
      '<div style="background-image: url(⟦i:k⟧);">',
      "https://x/a.png&apos;&#41;;position:fixed;x:&apos;",
    );
    // Every & reaches the parser as &amp;, so no entity decodes into a quote
    // or a parenthesis that would close the url().
    expect(out.match(/&(?!amp;)/g)).toBeNull();
    expect(out).toBe(
      "<div style=\"background-image: url('https://x/a.png&amp;apos;&amp;#41;;position:fixed;x:&amp;apos;');\">",
    );
  });

  it("keeps a Prismic image URL's query string intact once the attribute is parsed", () => {
    const url = "https://images.prismic.io/r/a.png?auto=format,compress&rect=0,0,10,10&w=10&h=10";
    const out = one('<div style="background-image: url(⟦i:k⟧);">', url);
    expect(out).toContain(`url('${url.replace(/&/g, "&amp;")}')`);
  });

  it("drops a URL that is not http(s) or root-relative", () => {
    expect(one('<video src="⟦i:k⟧">', "javascript:alert(1)")).toBe('<video src="">');
  });

  it("keeps a root-relative URL (the self-hosted film)", () => {
    expect(one('<video src="⟦i:k⟧">', "/media/film.mp4")).toBe('<video src="/media/film.mp4">');
  });
});

describe("substitute — decorative slots", () => {
  it("never names a rule line or a stats icon beside its own label, whatever its alt", () => {
    const tpl = '<div class="ib" style="background-image: url(⟦i:s0.i1⟧);"></div>';
    const out = substitute(
      tpl,
      new Map<string, SlotValue>([["s0.i1", { url: "https://x/acres.png", alt: "Acres icon" }]]),
    );
    expect([...DECORATIVE_SLOTS].sort()).toEqual(
      [
        "h.i21",
        "h.i3",
        "s0.i0",
        "s0.i1",
        "s0.i2",
        "s0.i3",
        "s0.i4",
        "s4.i1",
        "s4.i11",
        "s4.i13",
        "s4.i3",
        "s4.i5",
        "s4.i7",
        "s4.i9",
      ].sort(),
    );
    expect(out).not.toContain("aria-label");
    expect(out).not.toContain('role="img"');
  });
});

describe("image widths (image-size.ts)", () => {
  const hero = "https://images.prismic.io/r/hero.jpg?auto=format,compress";
  const icon = "https://images.prismic.io/r/arrow.png?auto=format,compress";
  const tpl =
    `<div id="hero" class="img" style="background-size: cover;background-image:url(⟦i:s0.i0⟧)"></div>` +
    `<div id="icon" style="width: 51px;background-image:url(⟦i:s0.i1⟧)"></div>` +
    `<div id="logo" data-rd-swap="700,500" style="--rd-swap-700:url(⟦i:x.logo_700⟧);background-image:url(⟦i:s0.i2⟧)"></div>` +
    `<div id="ext" style="background-image:url(⟦i:s0.i3⟧)"></div>`;
  const values = new Map<string, SlotValue>([
    ["s0.i0", { url: hero, alt: "", width: 4048, height: 2277 }],
    ["s0.i1", { url: icon, alt: "", width: 51, height: 7 }],
    [
      "s0.i2",
      {
        url: "https://images.prismic.io/r/logo.png?auto=format,compress",
        alt: "",
        // Wide enough that it is not served whole, so it would get tier rules.
        width: 4000,
        height: 900,
      },
    ],
    ["x.logo_700", { url: "https://images.prismic.io/r/logo700.png?auto=format,compress" }],
    ["s0.i3", { url: "https://cdn.example.com/a.jpg", alt: "" }],
  ]);
  /** Each slot's box in the widest, tablet and phone tiers. */
  const measured: Record<string, [Sample, Sample, Sample]> = {
    "s0.i0": [
      [1440, 810, "cover"],
      [900, 506, "cover"],
      [480, 270, "cover"],
    ],
    "s0.i1": [
      [51, 7, "contain"],
      [51, 7, "contain"],
      [51, 7, "contain"],
    ],
    "s0.i2": [
      [900, 200, "contain"],
      [700, 160, "contain"],
      [480, 100, "contain"],
    ],
    "s0.i3": [
      [1440, 810, "cover"],
      [900, 506, "cover"],
      [480, 270, "cover"],
    ],
  };
  const boxes: ImageBoxFile = {
    viewport: 1440,
    boxes: {
      "s0.i0": { w: 1440, h: 810, source: 4048 },
      "s0.i1": { w: 51, h: 7, source: 51 },
      "s0.i2": { w: 900, h: 200, source: 1600 },
      "s0.i3": { w: 1440, h: 810, source: 4048 },
    },
    tiers: [null, ...TIERS].map((max, i) => ({
      max,
      viewports: [],
      boxes: Object.fromEntries(Object.entries(measured).map(([k, t]) => [k, [t[i]!]])),
    })),
  };
  const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");

  it("asks the CDN for twice the painted width, capped at the picture's own", () => {
    const doc = parse(substitute(tpl, values, boxes));
    expect(doc.getElementById("hero")!.getAttribute("style")).toContain(`url('${hero}&w=2880')`);
    expect(doc.getElementById("icon")!.getAttribute("style")).toContain(`url('${icon}&w=51')`);
  });

  it("leaves a URL off Prismic's image host, and a slot with no box, as written", () => {
    const doc = parse(substitute(tpl, values, boxes));
    expect(doc.getElementById("ext")!.getAttribute("style")).toContain(
      `url('https://cdn.example.com/a.jpg')`,
    );
    expect(doc.getElementById("logo")!.getAttribute("style")).toContain(
      `--rd-swap-700:url('https://images.prismic.io/r/logo700.png?auto=format,compress')`,
    );
    // Without boxes at all, nothing changes: the pre-fix render.
    expect(substitute(tpl, values)).toContain(`url('${hero}')`);
  });

  it("serves a phone and a tablet their own width from a stylesheet, so no script is needed", () => {
    const html = substitute(tpl, values, boxes);
    const css = imageSizeCss(tpl, values, boxes);
    expect(parse(html).getElementById("hero")!.getAttribute("data-rd-img")).toBe("s0.i0");
    expect(css).toBe(
      `@media (max-width:900px){[data-rd-img="s0.i0"]{background-image:url('${hero}&w=1800')!important}}` +
        `@media (max-width:480px){[data-rd-img="s0.i0"]{background-image:url('${hero}&w=960')!important}}`,
    );
  });

  it("serves a screen wider than 1440 a bigger file from the same stylesheet, except the swapped logo", () => {
    const wide: ImageBoxFile = {
      ...boxes,
      tiers: [
        {
          min: WIDE_MIN,
          max: null,
          viewports: [2560],
          boxes: { "s0.i0": [[2000, 1125, "cover"]], "s0.i2": [[2000, 400, "contain"]] },
        },
        ...boxes.tiers!,
      ],
    };
    expect(imageSizeCss(tpl, values, wide)).toBe(
      `@media (min-width:1441px) and (min-resolution:1.01dppx),(min-width:2561px){[data-rd-img="s0.i0"]{background-image:url('${hero}&w=4000')!important}}` +
        imageSizeCss(tpl, values, boxes),
    );
    expect(substitute(tpl, values, wide)).toBe(substitute(tpl, values, boxes));
  });

  it("stamps every slot it sizes, measured or not, so the measuring script can find it", () => {
    const doc = parse(substitute(tpl, values, { viewport: 1440, boxes: {} }));
    expect(doc.getElementById("hero")!.getAttribute("data-rd-img")).toBe("s0.i0");
    expect(doc.getElementById("ext")!.hasAttribute("data-rd-img")).toBe(false);
    // Unmeasured, it is not resized.
    expect(doc.getElementById("hero")!.getAttribute("style")).toContain(`url('${hero}')`);
  });

  it("gives no rule to an icon already at its size, the swapped splash logo, or another host", () => {
    expect(imageSizeCss(tpl, values, boxes)).not.toMatch(/s0\.i[123]/);
    // The logo's own URL is still sized for the desktop.
    const logo = parse(substitute(tpl, values, boxes)).getElementById("logo")!;
    expect(logo.getAttribute("style")).toContain("logo.png?auto=format,compress&w=1778");
  });

  it("gives no rule to a swapped slot's key wherever else it appears", () => {
    // A rule selects by key, so it would reach the swapped element too.
    const twice = tpl + `<div id="again" style="background-image:url(⟦i:s0.i2⟧)"></div>`;
    expect(imageSizeCss(twice, values, boxes)).not.toContain("s0.i2");
  });

  it("gives no rule to a key that could not sit in a selector as it is", () => {
    const odd = `<div style="background-image:url(⟦i:a]{x⟧)"></div>`;
    const vals = new Map<string, SlotValue>([["a]{x", { url: hero, width: 4048, height: 2277 }]]);
    const b: ImageBoxFile = {
      ...boxes,
      tiers: boxes.tiers!.map((t) => ({ ...t, boxes: { "a]{x": t.boxes["s0.i0"]! } })),
    };
    expect(imageSizeCss(odd, vals, b)).toBe("");
  });

  it("keeps a rule's URL from closing its url(), declaration or style element", () => {
    for (const url of [
      "https://images.prismic.io/r/a.jpg?x=')}</style><script>alert(1)</script>",
      // In the fragment, which withWidth leaves as it is (review round 1, R1-4).
      "https://images.prismic.io/r/a.jpg?auto=format,compress#')}body{display:none}",
    ]) {
      const evil = new Map(values).set("s0.i0", { url, alt: "", width: 4048, height: 2277 });
      const css = imageSizeCss(tpl, evil, boxes);
      expect(css, url).toContain("data-rd-img");
      expect(css, url).not.toContain("</style");
      expect(css, url).not.toMatch(/'\)\}/);
    }
  });

  it("still names a sized picture by its alt text", () => {
    // `s0.i0` is one of this site's DECORATIVE_SLOTS (the copper rule), which
    // never get a name, so the hero sits under a key that can carry one here.
    const key = "s2.i0";
    const named = new Map(values).set(key, { url: hero, alt: "The lobby" });
    const keyed: ImageBoxFile = {
      ...boxes,
      tiers: boxes.tiers!.map((t) => ({ ...t, boxes: { [key]: t.boxes["s0.i0"]! } })),
    };
    const el = parse(
      substitute(tpl.replace("⟦i:s0.i0⟧", `⟦i:${key}⟧`), named, keyed),
    ).getElementById("hero")!;
    expect(el.getAttribute("role")).toBe("img");
    expect(el.getAttribute("aria-label")).toBe("The lobby");
    expect(el.getAttribute("data-rd-img")).toBe(key);
  });
});

describe("the Pinnacle's gallery through the committed boxes", () => {
  // The real template, the measured tiers and the published crop URLs: the
  // path a visitor's page takes. Each crop must reach every request it makes,
  // the markup's and each tier rule's, with `rect` ahead of the width.
  const template = readFileSync(join(__dirname, "frozen", "home.html"), "utf8");
  const boxes = JSON.parse(
    readFileSync(join(__dirname, "frozen", "home.image-boxes.json"), "utf8"),
  ) as ImageBoxFile;
  const base = "https://images.prismic.io/the-pinnacle";
  const crops = new Map<string, SlotValue>([
    [
      "s4.i0",
      {
        url: `${base}/buikLdk89CG1UYTj_25578c26-da12-4eaa-ac2a-c3f060d14e12.jpg?auto=format%2Ccompress&rect=0%2C101%2C1920%2C1180&w=1920&h=1180`,
        alt: "",
        width: 1920,
        height: 1180,
      },
    ],
    [
      "s4.i2",
      {
        url: `${base}/q3_gnOYLTtPNxebY_a6022ce9-1b21-4522-89a7-e24ed1e89851.jpg?auto=format%2Ccompress&rect=0%2C67%2C1920%2C1100&w=1920&h=1100`,
        alt: "",
        width: 1920,
        height: 1100,
      },
    ],
  ]);
  const rect = { "s4.i0": "rect=0,101,1920,1180", "s4.i2": "rect=0,67,1920,1100" } as const;

  it.each(Object.entries(rect))(
    "%s keeps its crop in the markup and in every tier rule",
    (key, r) => {
      expect(template).toContain(`url(⟦i:${key}⟧)`);
      const sized = substitute(template, crops, boxes);
      const el = new DOMParser()
        .parseFromString(sized, "text/html")
        .querySelector(`[data-rd-img="${key}"]`)!;
      const inline = /url\('([^']+)'\)/.exec(el.getAttribute("style")!)![1]!;
      expect(inline).toMatch(new RegExp(`\\?auto=format,compress&${r}&w=\\d+$`));
      const rules = [
        ...imageSizeCss(template, crops, boxes).matchAll(
          new RegExp(
            `\\[data-rd-img="${key.replace(".", "\\.")}"\\]\\{background-image:url\\('([^']+)'\\)`,
            "g",
          ),
        ),
      ].map((m) => m[1]!);
      // A JPEG photograph in a contain box gets a phone rule (decision (b)).
      expect(rules.length).toBeGreaterThan(0);
      for (const u of rules) expect(u).toMatch(new RegExp(`\\?auto=format,compress&${r}&w=\\d+$`));
    },
  );
});
