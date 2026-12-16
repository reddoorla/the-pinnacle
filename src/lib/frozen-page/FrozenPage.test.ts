import { render, cleanup } from "@testing-library/svelte";
import { describe, it, expect, afterEach } from "vitest";
import FrozenPage from "./FrozenPage.svelte";

afterEach(() => cleanup());

describe("FrozenPage", () => {
  it("substitutes text + background-image slots, leaks no token", () => {
    const { container } = render(FrozenPage, {
      props: {
        template: `<div class="frozen-root"><h1>⟦t:s0.t0⟧</h1><div class="bg" style="background-image:url(⟦i:s0.i0⟧)"></div></div>`,
        styleCss: ".x{color:red}",
        slots: [
          { key: "s0.t0", kind: "text", text: "Distinguished Design" },
          { key: "s0.i0", kind: "image", url: "https://img.prismic.io/x.jpg" },
        ],
      },
    });
    expect(container.querySelector("h1")?.textContent).toBe("Distinguished Design");
    expect(container.querySelector(".bg")?.getAttribute("style")).toContain(
      "url('https://img.prismic.io/x.jpg')",
    );
    expect(container.innerHTML).not.toContain("⟦");
    // The freeze's stylesheet lands in the head: without it the page renders
    // unstyled and nothing else here would notice.
    expect(document.head.innerHTML).toContain(".x{color:red}");
  });

  it("renders missing slots as empty without leaving a raw token", () => {
    const { container } = render(FrozenPage, {
      props: {
        template: `<div class="frozen-root"><p>⟦t:absent⟧</p></div>`,
        styleCss: "",
        slots: [],
      },
    });
    expect(container.innerHTML).not.toContain("⟦");
  });

  it("sizes a background by the width its picture paints, in the markup and in the head's tier rules", () => {
    // A 6000×4000 photograph in a 375×562 cover card paints 843px wide (R1-1):
    // the picture's own shape has to reach the sizing.
    const url = "https://images.prismic.io/r/card.jpg?auto=format,compress";
    const card = (w: number): [number, number, string][] => [[w, 562, "cover"]];
    const { container } = render(FrozenPage, {
      props: {
        template: `<div class="frozen-root"><div class="bg" style="background-image:url(⟦i:s0.i0⟧)"></div></div>`,
        styleCss: "",
        imageBoxes: {
          viewport: 1440,
          boxes: { "s0.i0": { w: 375, h: 562, source: 4048 } },
          tiers: [
            { max: null, viewports: [1440], boxes: { "s0.i0": card(375) } },
            { max: 900, viewports: [900], boxes: { "s0.i0": card(900) } },
            { max: 480, viewports: [480], boxes: { "s0.i0": card(375) } },
          ],
        },
        slots: [{ key: "s0.i0", kind: "image", url, width: 6000, height: 4000 }],
      },
    });
    expect(container.querySelector(".bg")?.getAttribute("style")).toContain(`${url}&w=1686`);
    expect(document.head.innerHTML).toContain(`${url}&w=1800`);
  });
});
