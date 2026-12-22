// Opens every named section link of a Worthe mirror directly, each in a new
// browser context (cold cache), and compares where the page comes to rest with
// where an instant scroll to the same target puts it. Exits 1 on any miss.
//
//   node landing-check.mjs <site|all> [--base URL] [--font-delay MS] [--loads N]
//                          [--no-fonts --image-delay MS]  (control: photos late, no web font)
//                          [--browser chromium|webkit|firefox]
//                          [--widths 1280,900,390] [--shots DIR] [--json FILE]
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const SITES = {
  "the-pinnacle": { "/": ["vision", "amenities", "burbank", "map", "contact"] },
  "the-pointe-burbank": { "/": ["vision", "amenities", "burbank", "contact"] },
  "the-tower-burbank": { "/": ["vision", "amenities", "burbank", "contact"] },
  "media-studios": { "/": ["vision", "amenities", "burbank", "contact"] },
  "fit-health-club": { "/": ["memberships", "locations", "classes", "contact"] },
  "the-burbank-portfolio": {
    "/": ["footer0"],
    "/properties": ["footer0"],
    "/burbank": ["footer0"],
    "/amenities": ["footer0"],
    "/central-park": ["footer1"],
    "/3800-alameda": ["footer0"],
  },
};
const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const which = argv[0];
const noFonts = argv.includes("--no-fonts"),
  imageDelay = +opt("--image-delay", 0);
const delay = +opt("--font-delay", 0),
  loads = +opt("--loads", 1),
  shots = opt("--shots");
const widths = opt("--widths", "1280,900,390").split(",").map(Number);
const TOLERANCE = 8,
  HEIGHT = { 1280: 900, 900: 1000, 390: 844 };
if (shots) mkdirSync(shots, { recursive: true });
const jobs = [];
for (const [site, pages] of Object.entries(SITES))
  if (which === "all" || which === site)
    for (const [path, ids] of Object.entries(pages))
      for (const id of ids)
        for (const width of widths)
          for (let n = 0; n < loads; n++) jobs.push({ site, path, id, width, n });
if (!jobs.length) {
  console.error(`no such site: ${which}`);
  process.exit(2);
}
const engine = opt("--browser", "chromium");
const browser = await playwright[engine].launch();
const results = [];
async function run(j) {
  const context = await browser.newContext({
    viewport: { width: j.width, height: HEIGHT[j.width] ?? 900 },
  });
  try {
    if (delay || noFonts || imageDelay)
      await context.route("**/*", async (r) => {
        const type = r.request().resourceType();
        if (type === "font" && noFonts) return r.abort().catch(() => {});
        if (type === "image" && imageDelay) await new Promise((d) => setTimeout(d, imageDelay));
        if (type === "font" && delay) await new Promise((d) => setTimeout(d, delay));
        await r.continue().catch(() => {});
      });
    const page = await context.newPage();
    const base = opt("--base", `https://${j.site}.netlify.app`);
    const t0 = Date.now();
    await page.goto(`${base}${j.path}#${j.id}`, { waitUntil: "commit", timeout: 30000 });
    // A film can hold the load event for a minute; go on after 12s and say so.
    j.loaded = await page.waitForLoadState("load", { timeout: 12000 }).then(
      () => true,
      () => false,
    );
    const top = () =>
      page.evaluate((id) => document.getElementById(id)?.getBoundingClientRect().top ?? null, j.id);
    j.atLoad = await top();
    const name = `${j.site}${j.path.replace(/\//g, "-").replace(/-$/, "")}-${j.id}-${j.width}`;
    if (shots && j.n === 0)
      await page.screenshot({ path: `${shots}/${name}-load.jpg`, type: "jpeg", quality: 60 });
    // Settled: fonts in, and position and page height still for 1.2s.
    let key = "",
      still = Date.now();
    while (Date.now() - t0 < 25000) {
      const k = await page.evaluate(() =>
        [scrollY, document.documentElement.scrollHeight, document.fonts.status].join(),
      );
      if (k !== key) {
        key = k;
        still = Date.now();
      }
      if (
        k.endsWith("loaded") &&
        Date.now() - still > 1200 &&
        Date.now() - t0 > Math.max(delay, imageDelay) + 2500
      )
        break;
      await page.waitForTimeout(100);
    }
    j.settled = await top();
    // Read before the instant scroll below: a page that never scrolled proves nothing.
    j.scrolled = await page.evaluate(() => scrollY > 0);
    if (shots && j.n === 0)
      await page.screenshot({ path: `${shots}/${name}-settled.jpg`, type: "jpeg", quality: 60 });
    j.expected = await page.evaluate((id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      document.documentElement.style.scrollBehavior = "auto";
      el.scrollIntoView({ behavior: "instant" });
      return el.getBoundingClientRect().top;
    }, j.id);
    j.off = j.settled === null || j.expected === null ? null : Math.round(j.settled - j.expected);
    j.ok = j.off !== null && j.scrolled && Math.abs(j.off) <= TOLERANCE;
  } catch (e) {
    j.ok = false;
    j.error = e.message.split("\n")[0];
  }
  await context.close();
  results.push(j);
}
const queue = [...jobs];
await Promise.all(
  [...Array(6)].map(async () => {
    for (let j; (j = queue.shift());) await run(j);
  }),
);
await browser.close();
const r = (x) => (typeof x === "number" ? Math.round(x) : x);
console.log(`# ${new Date().toISOString()} ${opt("--base", "production")} ${argv.join(" ")}`);
for (const j of jobs)
  console.log(
    `${j.ok ? "ok  " : "MISS"} ${j.site}${j.path}#${j.id} ${j.width} load ${r(j.atLoad)} settled ${r(j.settled)} expected ${r(j.expected)} off ${j.off}${j.loaded === false ? " (load event not seen in 12s)" : ""}${j.error ? " " + j.error : ""}`,
  );
if (opt("--json")) writeFileSync(opt("--json"), JSON.stringify(jobs, null, 1));
const miss = jobs.filter((j) => !j.ok).length;
console.log(
  `${jobs.length - miss}/${jobs.length} landed within ${TOLERANCE}px (${engine}, font delay ${delay}ms${noFonts ? ", web fonts blocked" : ""}${imageDelay ? `, images delayed ${imageDelay}ms` : ""})`,
);
process.exit(miss ? 1 : 0);
