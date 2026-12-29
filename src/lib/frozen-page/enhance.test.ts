import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  decodeCfEmail,
  rewriteCfEmails,
  enhanceFrozenHtml,
  FROZEN_ENHANCE_CSS,
  markMainLandmark,
  fixMenuButton,
  contactToFooter,
  nameSectionAnchors,
  COPPER_GROUNDS,
  hasTextOutsideTags,
  filmStill,
  useKitSerif,
} from "./enhance";
import { substitute } from "./substitute";
import template from "./frozen/home.html?raw";
import fixture from "./fixture/home.slots.json";

describe("decodeCfEmail", () => {
  it("decodes a real payload from the-pointe's footer", () => {
    expect(decodeCfEmail("7e2a111a1a503a11101b073e1d1c0c1b501d1113")).toBe("Todd.Doney@cbre.com");
  });
});

describe("rewriteCfEmails", () => {
  it("turns email-protection hrefs into mailto: and fills placeholder text", () => {
    const html =
      '<a class="footer0ullia" href="/cdn-cgi/l/email-protection#7e2a111a1a503a11101b073e1d1c0c1b501d1113">' +
      '<span class="__cf_email__" data-cfemail="7e2a111a1a503a11101b073e1d1c0c1b501d1113">[email&#160;protected]</span></a>';
    const out = rewriteCfEmails(html);
    expect(out).toContain('href="mailto:Todd.Doney@cbre.com"');
    expect(out).toContain(">Todd.Doney@cbre.com<");
    expect(out).not.toContain("email&#160;protected");
    expect(out).not.toContain("cdn-cgi");
  });

  const HEX = "7e2a111a1a503a11101b073e1d1c0c1b501d1113";
  const paired = (text: string) =>
    `<a class="footer0ullia" href="/cdn-cgi/l/email-protection#${HEX}">` +
    `<span class="__cf_email__" data-cfemail="${HEX}">${text}</span></a>`;

  it("fills every spelling of Cloudflare's placeholder from the payload", () => {
    for (const text of ["[email\u00a0protected]", "[email protected]"]) {
      const out = rewriteCfEmails(paired(text));
      expect(out, text).toContain(">Todd.Doney@cbre.com<");
      expect(out, text).toContain('href="mailto:Todd.Doney@cbre.com"');
    }
  });

  it("keeps a quote in the slot text from opening an attribute on the link", () => {
    for (const text of ['a"onclick="alert(1)"x@b.com', 'x@b.c"onclick="alert(1)']) {
      const out = rewriteCfEmails(paired(text));
      const a = new DOMParser().parseFromString(out, "text/html").querySelector("a")!;
      expect(a.getAttributeNames().sort(), text).toEqual(["class", "href"]);
    }
  });

  it("takes the slot's address over the baked payload, in text and href", () => {
    const out = rewriteCfEmails(paired("new.leasing@example.com"));
    expect(out).toContain('href="mailto:new.leasing@example.com"');
    expect(out).toContain(">new.leasing@example.com<");
    expect(out).not.toContain("Todd.Doney");
  });

  // Changed in the G1 fix (review round 2): the payload is only for Cloudflare's
  // placeholder, so editor text with no address drops the stale link.
  it("keeps editor text that is not an address, and drops the stale link", () => {
    const out = rewriteCfEmails(paired("Email Todd"));
    expect(out).toContain(">Email Todd<");
    expect(out).not.toContain("href=");
    expect(out).not.toContain("Todd.Doney");
  });

  it("drops the stale payload when the slot is an &nbsp; or empty", () => {
    for (const text of ["&nbsp;", ""]) {
      const out = rewriteCfEmails(paired(text));
      expect(out, JSON.stringify(text)).not.toContain("Todd.Doney");
      expect(out, JSON.stringify(text)).not.toContain("href=");
    }
  });

  it("points the href at the first address in editor text holding several", () => {
    const out = rewriteCfEmails(paired("a@b.com, c@d.com"));
    expect(out).toContain('href="mailto:a@b.com"');
    expect(out).not.toContain("Todd.Doney");
  });

  it("leaves the punctuation an editor types around an address out of the href", () => {
    for (const text of [
      "mailto:a@b.com",
      "(a@b.com)",
      "[a@b.com]",
      "a@b.com.",
      "Write to a@b.com!",
      "“a@b.com”",
      "'a@b.com'",
      "a@b.com—call",
    ]) {
      const out = rewriteCfEmails(paired(text));
      expect(out, text).toContain('href="mailto:a@b.com"');
      expect(out, text).toContain(`>${text}<`);
    }
    expect(rewriteCfEmails(paired("first.o'last+x@mail.b-c.co.uk"))).toContain(
      `href="mailto:first.o'last+x@mail.b-c.co.uk"`,
    );
  });

  it("fills a lone span's placeholder, one with no link around it", () => {
    const out = rewriteCfEmails(
      `<p><span class="__cf_email__" data-cfemail="${HEX}">[email&#160;protected]</span></p>`,
    );
    expect(out).toContain(">Todd.Doney@cbre.com<");
    expect(out).not.toContain("protected]");
  });

  it("reads the &nbsp; spelling of Cloudflare's placeholder as the placeholder", () => {
    const out = rewriteCfEmails(paired("[email&nbsp;protected]"));
    expect(out).toContain(">Todd.Doney@cbre.com<");
    expect(out).toContain('href="mailto:Todd.Doney@cbre.com"');
  });

  it("leaves a lone span's text alone when it is an address", () => {
    const out = rewriteCfEmails(
      `<span class="__cf_email__" data-cfemail="${HEX}">someone@example.com</span>`,
    );
    expect(out).toContain(">someone@example.com<");
    expect(out).not.toContain("Todd.Doney");
  });
});

describe("enhanceFrozenHtml + css", () => {
  it("repairs the email links on the way out", () => {
    const html =
      '<a href="/cdn-cgi/l/email-protection#7e2a111a1a503a11101b073e1d1c0c1b501d1113">mail</a>';
    expect(enhanceFrozenHtml(html)).toContain('href="mailto:Todd.Doney@cbre.com"');
  });

  it("ships the reveal + anchor css", () => {
    expect(FROZEN_ENHANCE_CSS).toContain(".rd-fx-wait");
    expect(FROZEN_ENHANCE_CSS).toContain(".rd-fx-run");
    expect(FROZEN_ENHANCE_CSS).toContain("scroll-margin-top");
    expect(FROZEN_ENHANCE_CSS).toContain("prefers-reduced-motion");
  });
});

// The committed frozen style sheet (byte-faithful to the freeze; it names the
// live family `lstb`). FrozenPage rewrites it with useKitSerif at render.
const homeStyle = readFileSync(
  join(process.cwd(), "src/lib/frozen-page/frozen/home.style.css"),
  "utf8",
);

describe("useKitSerif (the headline serif is FreightText Pro from Reddoor's Adobe Fonts kit, 12-17)", () => {
  it("turns the lstb serif stack into the kit family and leaves other families alone", () => {
    const css =
      ".a{font-family:lstb,serif}.b{font-family:Montserrat;font-weight:300}.c{font-family: lstb}";
    const out = useKitSerif(css);
    expect(out).toContain('.a{font-family:"freight-text-pro",serif}');
    expect(out).toContain('.c{font-family:"freight-text-pro"}');
    expect(out).toContain(".b{font-family:Montserrat;font-weight:300}");
  });

  it("leaves no lstb in the committed frozen style sheet, and the kit family in its place", () => {
    expect(homeStyle).toMatch(/font-family:\s*lstb\b/);
    const out = useKitSerif(homeStyle);
    expect(out).not.toMatch(/font-family:\s*lstb\b/);
    expect(out).toContain('font-family:"freight-text-pro"');
  });
});

describe("the Pinnacle's render-time patches, on the committed template", () => {
  // Rendered as production renders it: substitution, then the repairs. With no
  // slot values every image is empty, which is what live shows for the
  // footer's broken Burbank Portfolio logo.
  const page = (values = new Map()) =>
    new DOMParser().parseFromString(enhanceFrozenHtml(substitute(template, values)), "text/html");

  it("asks no other host for fonts: Montserrat is self-hosted", () => {
    expect(template).not.toMatch(/<link\b[^>]*fonts\.googleapis\.com/);
  });

  it("names the image-only links when their images have no alt text", () => {
    const doc = page();
    expect(doc.querySelector('nav a[href="/"]')?.getAttribute("aria-label")).toBe(
      "The Pinnacle, home",
    );
    expect(
      doc
        .querySelector('footer a[href="https://www.theburbankportfolio.com/"]')
        ?.getAttribute("aria-label"),
    ).toBe("The Burbank Portfolio");
  });

  it("leaves a link's name to its image once the image has alt text", () => {
    const doc = page(
      new Map([
        ["h.i22", { url: "https://images.prismic.io/l.png", alt: "The Burbank Portfolio" }],
      ]),
    );
    const link = doc.querySelector('footer a[href="https://www.theburbankportfolio.com/"]');
    expect(link?.hasAttribute("aria-label")).toBe(false);
    expect(link?.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(
      "The Burbank Portfolio",
    );
  });

  it("links the privacy policy from the footer", () => {
    const links = [...page().querySelectorAll<HTMLAnchorElement>("footer a")];
    expect(links.map((a) => a.getAttribute("href"))).toContain("/privacy");
  });

  it("turns every Cloudflare email into a working address, link and text", () => {
    // The two email slots hold Cloudflare's placeholder, as the dev fixture
    // does; an empty slot is no longer the placeholder (G1).
    const emailSlots = new Map(
      (fixture as { key: string; text?: string }[])
        .filter((f) => f.key === "h.t23" || f.key === "h.t27")
        .map((f) => [f.key, { text: f.text }]),
    );
    const doc = page(emailSlots);
    const hrefs = [...doc.querySelectorAll<HTMLAnchorElement>("footer a")].map((a) =>
      a.getAttribute("href"),
    );
    expect(hrefs.filter((h) => h?.startsWith("mailto:")).sort()).toEqual([
      "mailto:Doug.Marlow@cbre.com",
      "mailto:Todd.Doney@cbre.com",
    ]);
    const spans = [...doc.querySelectorAll("[data-cfemail]")].map((e) => e.textContent);
    expect(spans.sort()).toEqual(["Doug.Marlow@cbre.com", "Todd.Doney@cbre.com"]);
    expect(doc.body.innerHTML).not.toContain("cdn-cgi");
  });

  // The links' own text, as the freeze captured it.
  const texts = new Map(
    (fixture as { key: string; text?: string }[]).map((f) => [f.key, { text: f.text }]),
  );

  it("sends Contact Us to the footer, as live's script does, and Burbank to its band", () => {
    const nav = Object.fromEntries(
      [...page(texts).querySelectorAll<HTMLAnchorElement>("nav a[href^='#']")].map((a) => [
        a.textContent,
        a.getAttribute("href"),
      ]),
    );
    expect(nav["Contact Us"]).toBe("#contact");
    expect(nav["Burbank"]).toBe("#burbank");
    expect(contactToFooter('<a href="#page-block-16">Burbank</a>')).toBe(
      '<a href="#page-block-16">Burbank</a>',
    );
  });

  it("still sends the nav's contact link to the footer when an editor rewords it", () => {
    for (const text of ["Get in touch", ""]) {
      const doc = page(new Map(texts).set("h.t4", { text }));
      const nav = [...doc.querySelectorAll<HTMLAnchorElement>("nav a[href^='#']")];
      expect(
        nav.map((a) => a.getAttribute("href")),
        JSON.stringify(text),
      ).toEqual(["#vision", "#amenities", "#burbank", "#contact"]);
    }
  });

  it("links each section by name, and each name lands in its own band (Nicole, 12-22)", () => {
    const doc = page(texts);
    const links = [...doc.querySelectorAll<HTMLAnchorElement>("a[href^='#']")];
    for (const [text, name, band] of [
      ["Vision", "vision", "page-block-1"],
      ["Amenities", "amenities", "page-block-4"],
      ["Burbank", "burbank", "page-block-16"],
      ["within reach", "map", "page-block-20"],
    ] as const) {
      const link = links.find((a) => a.textContent?.trim() === text);
      expect(link?.getAttribute("href"), text).toBe(`#${name}`);
      const targets = doc.querySelectorAll(`[id="${name}"]`);
      expect(targets.length, `#${name}`).toBe(1);
      expect(targets[0]!.closest('[id^="page-block-"]')?.id, `#${name}`).toBe(band);
      // An old link still lands: the band keeps the id the freeze gave it.
      expect(doc.querySelectorAll(`[id="${band}"]`).length, `#${band}`).toBe(1);
    }
    expect(links.filter((a) => /^#page-block-\d+$/.test(a.getAttribute("href")!))).toEqual([]);
    // Contact Us goes to the footer, by name too.
    const contact = links.find((a) => a.textContent?.trim() === "Contact Us");
    expect(contact?.getAttribute("href")).toBe("#contact");
    expect(doc.querySelectorAll('[id="contact"]').length).toBe(1);
    expect(doc.getElementById("contact")?.closest("footer")?.id).toBe("footer0");
  });

  it("leaves a link to a band with no name alone", () => {
    const html = '<a href="#page-block-7">x</a><div id="page-block-7"></div>';
    expect(nameSectionAnchors(html)).toBe(html);
  });
});

describe("contrast on the copper grounds behind white text", () => {
  const lum = (rgb: number[]) => {
    const [r, g, b] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const onWhite = (rgb: number[]) => 1.05 / (lum(rgb) + 0.05);
  const rgb = (s: string) => s.match(/\d+/g)!.map(Number);
  // Every stop of every gradient whose band sets white text on it.
  const stops = (html: string, angle: string) =>
    [
      ...html.matchAll(
        new RegExp(`linear-gradient\\(${angle}(rgb\\([^)]*\\)) 0%, (rgb\\([^)]*\\)) 100%\\)`, "g"),
      ),
    ].flatMap((m) => [rgb(m[1]!), rgb(m[2]!)]);

  it("finds both copper grounds in the committed template, under AA as live has them", () => {
    for (const angle of ["45deg, ", ""]) {
      const live = stops(template, angle);
      expect(live, angle || "180deg").toHaveLength(2);
      for (const stop of live) expect(onWhite(stop)).toBeLessThan(3);
    }
  });

  it("gives the intro headline (large text) at least 3:1 at both ends", () => {
    const patched = stops(enhanceFrozenHtml(template), "45deg, ");
    expect(patched).toEqual(COPPER_GROUNDS.intro.map(rgb));
    for (const stop of patched) expect(onWhite(stop)).toBeGreaterThanOrEqual(3);
  });

  it("gives the stat labels (18px at phone width) at least 4.5:1 at both ends", () => {
    const patched = stops(enhanceFrozenHtml(template), "");
    expect(patched).toEqual(COPPER_GROUNDS.stats.map(rgb));
    for (const stop of patched) expect(onWhite(stop)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the menu toggle", () => {
  it("is named on the committed template", () => {
    expect(template).toMatch(/<input id="navigation0-menuicon" type="checkbox" style/);
    expect(enhanceFrozenHtml(template)).toContain(
      'id="navigation0-menuicon" type="checkbox" aria-label="Menu"',
    );
  });
});

describe("the main landmark", () => {
  it("marks the bands' container on the committed template", () => {
    expect(enhanceFrozenHtml(template)).toContain(
      '<div id="page-content" role="main" tabindex="-1">',
    );
    expect(markMainLandmark("<div>x</div>")).toBe("<div>x</div>");
  });
});

describe("hasTextOutsideTags", () => {
  it("is false for an image with no text, and for whitespace around tags", () => {
    expect(hasTextOutsideTags('<img alt="">')).toBe(false);
    expect(hasTextOutsideTags(" <span> </span> ")).toBe(false);
  });

  it("is true for text inside tags, and for a bare < after text", () => {
    expect(hasTextOutsideTags("<b>Hi</b>")).toBe(true);
    expect(hasTextOutsideTags("a<")).toBe(true);
  });
});

describe("live's deep links", () => {
  it("land /#1, /#4 and /#16 on their bands, on the committed template", () => {
    const doc = new DOMParser().parseFromString(enhanceFrozenHtml(template), "text/html");
    for (const n of ["1", "4", "16"]) {
      const targets = doc.querySelectorAll(`[id="${n}"]`);
      expect(targets.length, `#${n}`).toBe(1);
      expect(targets[0]!.closest('[id^="page-block-"]')?.id, `#${n}`).toBe(`page-block-${n}`);
    }
  });
});

describe("the mobile menu button", () => {
  // Where it sits is measured in tests/smoke/frozen-layout.spec.ts, untagged.
  it("loses the place the freeze caught it in, on the page production renders", () => {
    const caught = "right: 90px; top: 50%";
    expect(template).toContain(caught);
    expect(enhanceFrozenHtml(template)).not.toContain(caught);
    expect(fixMenuButton("<div>x</div>")).toBe("<div>x</div>");
  });
});

describe("filmStill (MarkUp 12-17: the band film's still is 0:01, not black)", () => {
  it("points a band film at 0:01", () => {
    const out = filmStill(
      '<video src="https://x.cdn.prismic.io/a/film.mp4" playsinline="playsinline" controls="controls">',
    );
    expect(out).toContain('src="https://x.cdn.prismic.io/a/film.mp4#t=1"');
  });
  it("leaves a looping autoplay film, a named fragment and an empty source alone", () => {
    for (const tag of [
      '<video src="https://x/loop.mp4" autoplay muted>',
      '<video src="https://x/film.mp4#t=5" controls>',
      '<video src="" controls>',
    ])
      expect(filmStill(tag)).toBe(tag);
  });
  it("is in the repairs production runs on the substituted page", () => {
    const film = new Map([["h.i26", { url: "https://x.cdn.prismic.io/a/film.mp4" }]]);
    expect(enhanceFrozenHtml(substitute(template, film))).toContain("film.mp4#t=1");
  });
});
