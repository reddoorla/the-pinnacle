import { afterEach, describe, expect, it } from "vitest";
import { hydrateHoverSwap, HOVER_BLOCK_ID } from "./hover-swap";
import template from "./frozen/home.html?raw";

afterEach(() => {
  document.body.innerHTML = "";
});

const band = () => {
  document.body.innerHTML = `<div id="${HOVER_BLOCK_ID}" style="position: relative"><div class="block-holder"></div></div>`;
  return document.getElementById(HOVER_BLOCK_ID)!;
};

describe("the hover-swap band", () => {
  it("is the committed template's photograph band, with no text of its own", () => {
    const start = template.indexOf(`<div id="${HOVER_BLOCK_ID}"`);
    const end = template.indexOf('<div id="page-block-4"');
    expect(start).toBeGreaterThan(-1);
    expect(template.slice(start, end)).toMatch(/background-image:url\(⟦i:h\.i4⟧\)/);
    expect(template.slice(start, end)).not.toMatch(/⟦t:/);
  });

  it("lays the second photograph over the first and fades it on pointer-over and out", () => {
    const el = band();
    const cleanup = hydrateHoverSwap("https://images.prismic.io/r/second.jpg");
    const layer = el.querySelector<HTMLElement>(".rd-hover-layer")!;
    expect(layer.style.backgroundImage).toContain("https://images.prismic.io/r/second.jpg");
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    el.dispatchEvent(new MouseEvent("mouseenter"));
    expect(el.classList.contains("rd-hover-on")).toBe(true);
    el.dispatchEvent(new MouseEvent("mouseleave"));
    expect(el.classList.contains("rd-hover-on")).toBe(false);
    cleanup();
    expect(el.querySelector(".rd-hover-layer")).toBeNull();
    el.dispatchEvent(new MouseEvent("mouseenter"));
    expect(el.classList.contains("rd-hover-on")).toBe(false);
  });

  it("does nothing without a second photograph, or with a URL that is not http(s)", () => {
    for (const url of [undefined, "", "javascript:alert(1)"]) {
      const el = band();
      hydrateHoverSwap(url)();
      el.dispatchEvent(new MouseEvent("mouseenter"));
      expect(el.querySelector(".rd-hover-layer"), String(url)).toBeNull();
      expect(el.classList.contains("rd-hover-on")).toBe(false);
    }
  });

  it("keeps a quote in the URL from closing its url()", () => {
    band();
    hydrateHoverSwap("https://x/a.jpg');background:red;('");
    const layer = document.querySelector<HTMLElement>(".rd-hover-layer")!;
    expect(layer.style.background).not.toContain("red");
    expect(layer.style.backgroundImage).toContain("%27");
  });
});
