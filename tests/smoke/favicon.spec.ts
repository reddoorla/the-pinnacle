import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FROZEN_PATH } from "./frozen-route";

// The Pinnacle's favicon is live's own, not the starter's. Live links a w:96
// and a w:192 rendition of one icon (`45406584…`), and the builder serves both
// as the same 64x64 file. Each icon the page links is fetched from the server
// and must be byte-for-byte that captured file.
const manifest = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../../matching/spec/capture/manifest.json", import.meta.url)),
    "utf8",
  ),
) as { files: { url: string; sha256: string }[] };
const captured = (width: number) =>
  manifest.files.find((f) => f.url.includes(`/w:${width}/`) && f.url.includes("45406584"))!.sha256;

test(
  "the page's icons are live's Pinnacle icon, the capture's w:96 and w:192 file",
  { tag: "@smoke" },
  async ({ page, request }) => {
    expect(captured(96)).toBe(captured(192));
    await page.goto(FROZEN_PATH);
    const links = await page
      .locator('head link[rel="icon"], head link[rel="apple-touch-icon"]')
      .evaluateAll((els) => els.map((e) => (e as HTMLLinkElement).href));
    expect(links.length).toBeGreaterThan(0);
    for (const href of links) {
      const res = await request.get(href);
      expect(res.status(), href).toBe(200);
      expect(
        createHash("sha256")
          .update(await res.body())
          .digest("hex"),
        href,
      ).toBe(captured(96));
    }
  },
);
