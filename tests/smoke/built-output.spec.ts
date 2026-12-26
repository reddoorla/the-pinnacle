import { expect, test } from "@playwright/test";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The built output must not carry the template's brand or the stock CDN hosts
// the client's own copy was pulled from. This reads what `pnpm build` wrote:
// `build/` is the directory netlify.toml publishes, and `.svelte-kit/output/`
// holds the server bundle the functions are made from. The text of both is
// scanned, because a string in either one reaches a visitor. A source map is
// not scanned: its `sourcesContent` copies every source file, comments
// included, and a map is read only by a debugger, so a comment in source is not
// a string a visitor is served (the Nav comment that failed this gate on
// 2026-12-14 was in a map and nowhere in the bundle's code).
//
// Positive evidence is required: a missing or empty directory fails, because a
// scan of nothing finds nothing and would pass.

const BUILD = fileURLToPath(new URL("../../build/", import.meta.url));
const KIT_OUTPUT = fileURLToPath(new URL("../../.svelte-kit/output/", import.meta.url));

const BINARY = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".ico",
  ".woff",
  ".woff2",
  ".mp4",
  ".webm",
  ".mp3",
  ".gz",
]);

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

// Maps are skipped only in the server bundle: a map under build/ is served to
// any visitor who asks for it, so there it is scanned like everything else.
const textFiles = (dir: string, { skipMaps = false } = {}) =>
  walk(dir).filter(
    (f) => !BINARY.has(extname(f).toLowerCase()) && !(skipMaps && f.endsWith(".map")),
  );

const FORBIDDEN: [label: string, pattern: RegExp][] = [
  ["the Blux template name", /blux/i],
  ["the Blux CDN host dv4tl7yyk1zlp", /dv4tl7yyk1zlp\.cloudfront\.net/i],
  ["the Blux CDN host d3syaxnfm3oj0e", /d3syaxnfm3oj0e\.cloudfront\.net/i],
  // The live page loads its display face from Adobe Fonts and its map from
  // Google Maps. Adobe Fonts is the one kit Reddoor owns (noj4tji, the headline
  // serif), so only use.typekit.net and p.typekit.net may appear; any other
  // Typekit host is refused. The map is replaced (the MapLibre map).
  [
    "an Adobe Fonts host other than the kit's, or another kit on use.typekit.net",
    /\/\/(?:(?!use\.typekit\.net(?![\w.-])|p\.typekit\.net(?![\w.-]))[\w.-]*typekit\.net|use\.typekit\.net\/(?!noj4tji\.css|af\/)[\w-]+\.css)/i,
  ],
  ["a Google Maps host", /maps\.(?:googleapis|google|gstatic)\.com/i],
];
// Google Fonts is not here: the starter's CSP still names its hosts (an
// allowance, not a request), so the bundle carries the strings. That no
// request leaves for them is asserted on the rendered page instead
// (frozen-layout.spec.ts "the frozen page asks no Blux, Typekit or Google host").

const hits = (files: string[], pattern: RegExp) =>
  files.filter((file) => pattern.test(readFileSync(file, "utf8")));

test("the build wrote a site: build/ holds html and js", { tag: "@smoke" }, () => {
  const files = walk(BUILD);
  expect(files.filter((f) => f.endsWith(".html")).length, "html files in build/").toBeGreaterThan(
    0,
  );
  expect(files.filter((f) => f.endsWith(".js")).length, "js files in build/").toBeGreaterThan(0);
  expect(walk(KIT_OUTPUT).length, ".svelte-kit/output holds files").toBeGreaterThan(0);
});

for (const [label, pattern] of FORBIDDEN) {
  test(`no built file carries ${label}`, { tag: "@smoke" }, () => {
    const offending = [
      ...hits(textFiles(BUILD), pattern),
      ...hits(textFiles(KIT_OUTPUT, { skipMaps: true }), pattern),
    ];
    expect(offending, `${pattern} in the built output`).toEqual([]);
  });
}

// Cloudflare's email obfuscation path 404s off Cloudflare, so every address
// must be decoded before it is served. Only the pages' markup is scanned: the
// freeze artifact in the bundle (and the page's own hydration data, which
// carries the template as a JSON string) keeps the obfuscated hrefs
// byte-faithful, and the render-time repair that decodes them (enhance.ts
// rewriteCfEmails) has to name the path to find it. What a visitor is served
// as markup is a real href attribute or visible text, so that is what is
// matched: an unescaped `href="/cdn-cgi/`, or the placeholder as element text.
const CF_MARKUP = [/href="\/cdn-cgi\//i, />\s*\[email(?:&nbsp;|&#160;|\s|\u00a0)protected\]/i];

// The two page scans below read whatever html was built, and a build without the
// home page still holds other html. This says the page they are about is there.
test("the built pages include the frozen home page", { tag: "@smoke" }, () => {
  const home = join(BUILD, "index.html");
  expect(existsSync(home), "build/index.html").toBe(true);
  const html = readFileSync(home, "utf8");
  expect(html).toContain('class="frozen-root');
  expect(html).toMatch(/<title>[^<]+<\/title>/i);
  expect(html, "the decoded footer addresses").toContain('href="mailto:');
});

test("no built page carries a Cloudflare email-protection link", { tag: "@smoke" }, () => {
  const pages = walk(BUILD).filter((f) => f.endsWith(".html"));
  for (const pattern of CF_MARKUP) {
    expect(hits(pages, pattern), `${pattern} in a built page`).toEqual([]);
  }
});

test("no built page title carries the Reddoor brand", { tag: "@smoke" }, () => {
  const pages = walk(BUILD).filter((f) => f.endsWith(".html"));
  const titled = pages.flatMap((file) => {
    const titles = [...readFileSync(file, "utf8").matchAll(/<title>([^<]*)<\/title>/gi)];
    return titles.filter((m) => /reddoor/i.test(m[1])).map(() => file);
  });
  expect(titled, "pages whose <title> names Reddoor").toEqual([]);
});

// The removed /contact route must not be answered by a redirect or rewrite
// either. Netlify reads a `_redirects` file from the project root, which the
// adapter copies into the published directory, and `[[redirects]]` blocks from
// netlify.toml. Each source is read when present; netlify.toml is always read,
// so a missing file cannot pass by being absent.
const NETLIFY_TOML = fileURLToPath(new URL("../../netlify.toml", import.meta.url));
const ROOT_REDIRECTS = fileURLToPath(new URL("../../_redirects", import.meta.url));
const BUILT_REDIRECTS = join(BUILD, "_redirects");
// A source matches whether written as a path, a splat (`/contact/*`) or a
// domain-qualified URL (`https://www.example.com/contact`).
const isContact = (source: string) => {
  const path = source
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\/[^/]+/, "")
    .replace(/\/\*$/, "")
    .replace(/\/+$/, "");
  return path === "/contact" || path.startsWith("/contact/");
};

const redirectSources = (file: string) =>
  existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#"))
        .map((line) => line.split(/\s+/)[0])
    : [];

test("no redirect or rewrite rule takes /contact as its source", { tag: "@smoke" }, () => {
  const toml = readFileSync(NETLIFY_TOML, "utf8");
  expect(toml, "netlify.toml read").toContain("[build]");
  // `from` in a [[redirects]] block or an inline table, and `path` of an edge
  // function, which can answer a route the same way.
  const tomlSources = [...toml.matchAll(/\b(?:from|path)\s*=\s*["']([^"']+)["']/g)].map(
    (m) => m[1],
  );

  const offending = [
    ...tomlSources,
    ...redirectSources(ROOT_REDIRECTS),
    ...redirectSources(BUILT_REDIRECTS),
  ].filter(isContact);
  expect(offending, "rules whose source is /contact").toEqual([]);
});
