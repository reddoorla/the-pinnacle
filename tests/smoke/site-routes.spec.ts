import { expect, test } from "@playwright/test";
import { smokeRoutes } from "./routes";

// The site's route contract, asserted over HTTP: the pages a visitor and a
// crawler reach answer 200, and the removed or never-built paths answer 404.
// It reads only the status line, so it needs no page to hydrate and no clock.
// `/` follows the same expectation as pages.spec.ts (a bare placeholder repo
// answers 404 there), so a green run means the same thing in both specs.
const homeStatus = smokeRoutes.find((route) => route.path === "/")?.expectStatus ?? 200;

const routes: [path: string, status: number][] = [
  ["/", homeStatus],
  ["/privacy", 200],
  ["/robots.txt", 200],
  ["/sitemap.xml", 200],
  // The contact route was removed; the dynamic uid route must not answer it.
  ["/contact", 404],
  ["/this-path-does-not-exist", 404],
];

for (const [path, status] of routes) {
  test(`${path} answers ${status}`, { tag: "@smoke" }, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), `HTTP status for ${path}`).toBe(status);
  });
}

// /privacy is rendered per request, so the build-time title scan in
// built-output.spec.ts never sees its <title>; / is prerendered and also
// scanned there, and is read here too as the page a visitor lands on. Read it over HTTP. The
// layout composes the title from the page's own, so a page that writes its own
// <svelte:head> title is seen here too: every <title> in the response counts.
for (const path of ["/", "/privacy"]) {
  test(
    `${path} is served with a <title> that does not name Reddoor`,
    { tag: "@smoke" },
    async ({ request }) => {
      const html = await (await request.get(path, { maxRedirects: 0 })).text();
      const titles = [...html.matchAll(/<title>([^<]*)<\/title>/gi)].map((m) => m[1]);
      expect(titles.length, `<title> elements in ${path}`).toBeGreaterThan(0);
      expect(
        titles.filter((title) => /reddoor/i.test(title)),
        `titles on ${path} that name Reddoor`,
      ).toEqual([]);
    },
  );
}

// /privacy is the one page drawn with the starter's chrome (the home page
// draws live's own header). Its home link must show the site's logo image,
// which must load. With no `nav.logo` in site-config.json the starter shows
// the placeholder word "Logo" instead, as it did on the mirror until 12-16.
test(
  "/privacy's home link shows the site's logo image, not a placeholder",
  { tag: "@smoke" },
  async ({ page, request }) => {
    await page.goto("/privacy");
    const home = page.locator('nav a[href="/"]').first();
    await expect(home).not.toHaveText(/\bLogo\b/);
    const logo = home.locator("img");
    await expect(logo).toHaveCount(1);
    const src = await logo.getAttribute("src");
    expect(src, "the logo's src").toBeTruthy();
    const response = await request.get(src!);
    expect(response.status(), `HTTP status for the logo ${src}`).toBe(200);
    expect(response.headers()["content-type"] ?? "", `content type of ${src}`).toMatch(/^image\//);
  },
);
