import { describe, it, expect, vi } from "vitest";

// The placeholder starter: no Prismic documents at all. The urlset must be well
// formed, and with the privacy policy published its only entry is /privacy (see
// STATIC_ROUTES in +server.ts). A draft policy is left out: see the draft cases.
// `getAllByType` is a spy so the netlify.app cases can assert the CMS is never
// asked for documents the response would not list.
// The mock answers by type, as Prismic does, so a sitemap that asked for only
// one of the two types would lose the other's pages here, not just live.
const prismic = vi.hoisted(() => ({
  isPlaceholderRepo: true,
  byType: {} as Record<string, unknown[]>,
  getAllByType: vi.fn(),
}));
prismic.getAllByType.mockImplementation(async (type: string) => prismic.byType[type] ?? []);
vi.mock("$lib/prismicio", () => ({
  get isPlaceholderRepo() {
    return prismic.isPlaceholderRepo;
  },
  createClient: () => ({ getAllByType: prismic.getAllByType }),
}));

const { GET, prerender } = await import("./+server");

const body = async (origin = "https://example.com") => {
  // `RequestHandler` returns MaybePromise<Response>, so await it rather than
  // reaching for .then — the union has no such method.
  const response = await GET({
    url: new URL(`${origin}/sitemap.xml`),
    fetch: globalThis.fetch,
  } as unknown as Parameters<typeof GET>[0]);
  return response.text();
};

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

// The draft flag is read when the module loads, so a case that sets it loads
// the handler again through a fresh module graph.
const handlerWithDraft = async (draft: boolean) => {
  vi.resetModules();
  vi.doMock("$lib/privacy/policy", async (importOriginal) => ({
    ...(await importOriginal<typeof import("$lib/privacy/policy")>()),
    PRIVACY_POLICY_DRAFT: draft,
  }));
  const mod = await import("./+server");
  vi.doUnmock("$lib/privacy/policy");
  return mod.GET;
};

describe("GET /sitemap.xml", () => {
  it("lists the privacy page once its policy is published", async () => {
    expect(await body("https://thepinnacleburbank.com")).toContain(
      "<loc>https://thepinnacleburbank.com/privacy</loc>",
    );
  });

  it("does not list the removed /contact route", async () => {
    expect(await body()).not.toContain("/contact");
  });

  it("still emits a well-formed urlset with no Prismic documents", async () => {
    const xml = await body();
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain("<urlset");
    expect(xml).toContain("</urlset>");
  });
});

// #140: rendered per request so the netlify.app mirror can answer differently
// from the production domain — a prerendered sitemap lists the build origin's
// URLs on every host the build is served from.
describe("GET /sitemap.xml on a netlify.app host", () => {
  const wired = () => {
    prismic.isPlaceholderRepo = false;
    prismic.getAllByType.mockClear();
    prismic.byType = {
      frozen_page: [{ uid: "home", last_publication_date: "2026-09-01T00:00:00Z" }],
      page: [{ uid: "about", last_publication_date: "2026-09-01T00:00:00Z" }],
    };
  };

  it("is rendered per request, not baked at build time", () => {
    expect(prerender).toBe(false);
  });

  it("offers no URLs on the mirror", async () => {
    wired();
    const xml = await body("https://reddoor-wireframer.netlify.app");
    expect(locs(xml)).toEqual([]);
    expect(xml).toContain("<urlset");
  });

  it("does not ask Prismic for documents it would not list", async () => {
    wired();
    await body("https://reddoor-wireframer.netlify.app");
    expect(prismic.getAllByType).not.toHaveBeenCalled();
  });

  it("gives each Prismic page its lastmod from the CMS publication date", async () => {
    wired();
    const xml = await body("https://www.example.com");
    expect(xml).toContain("<lastmod>2026-09-01T00:00:00.000Z</lastmod>");
  });

  it("lists every frozen page and /privacy on the production domain", async () => {
    wired();
    const at = "2026-09-01T00:00:00Z";
    prismic.byType = {
      frozen_page: ["home"].map((uid) => ({ uid, last_publication_date: at })),
    };
    expect(locs(await body("https://thepinnacleburbank.com"))).toEqual([
      "https://thepinnacleburbank.com/",
      "https://thepinnacleburbank.com/privacy",
    ]);
  });

  it("lists a uid once when both types publish it, with the frozen page's date", async () => {
    wired();
    prismic.byType = {
      frozen_page: [{ uid: "home", last_publication_date: "2026-09-01T00:00:00Z" }],
      page: [{ uid: "home", last_publication_date: "2026-01-01T00:00:00Z" }],
    };
    const xml = await body("https://thepinnacleburbank.com");
    expect(locs(xml)).toEqual([
      "https://thepinnacleburbank.com/",
      "https://thepinnacleburbank.com/privacy",
    ]);
    expect(xml).toContain("<lastmod>2026-09-01T00:00:00.000Z</lastmod>");
  });

  it("leaves out a frozen_page document that has no committed template", async () => {
    wired();
    prismic.byType = {
      frozen_page: [{ uid: "no-template", last_publication_date: "2026-09-01T00:00:00Z" }],
    };
    expect(locs(await body("https://thepinnacleburbank.com"))).toEqual([
      "https://thepinnacleburbank.com/privacy",
    ]);
  });

  it("gives the static privacy route no lastmod, which would change on every fetch", async () => {
    wired();
    const xml = await body("https://thepinnacleburbank.com");
    expect(xml).toMatch(/<loc>https:\/\/thepinnacleburbank\.com\/privacy<\/loc>\s*<\/url>/);
  });

  it("lists every page on the production domain, on that domain's origin", async () => {
    wired();
    expect(locs(await body("https://www.example.com"))).toEqual([
      "https://www.example.com/",
      "https://www.example.com/about",
      "https://www.example.com/privacy",
    ]);
  });
});

describe("GET /sitemap.xml while the privacy policy is a draft", () => {
  const home = { frozen_page: [{ uid: "home", last_publication_date: "2026-09-01T00:00:00Z" }] };
  const origin = "https://thepinnacleburbank.com";

  it("omits /privacy and lists only the CMS pages", async () => {
    prismic.isPlaceholderRepo = false;
    prismic.byType = home;
    const get = await handlerWithDraft(true);
    const response = await get({
      url: new URL(`${origin}/sitemap.xml`),
      fetch: globalThis.fetch,
    } as unknown as Parameters<typeof get>[0]);
    expect(locs(await response.text())).toEqual([`${origin}/`]);
  });

  it("lists /privacy once the flag is cleared, so the draft case is the flag's doing", async () => {
    prismic.isPlaceholderRepo = false;
    prismic.byType = home;
    const get = await handlerWithDraft(false);
    const response = await get({
      url: new URL(`${origin}/sitemap.xml`),
      fetch: globalThis.fetch,
    } as unknown as Parameters<typeof get>[0]);
    expect(locs(await response.text())).toEqual([`${origin}/`, `${origin}/privacy`]);
  });
});
