import { describe, expect, it } from "vitest";
import { frozenSlotsFromDoc } from "./from-doc";

describe("frozenSlotsFromDoc", () => {
  it("maps image → url and alt, media_url fallback, and re-encodes decoded text", () => {
    const out = frozenSlotsFromDoc([
      {
        key: "s0.i0",
        kind: "image",
        image: { url: "https://images.prismic.io/x.jpg", alt: "Lobby with navy sofas" },
        media_url: null,
      },
      {
        key: "s8.i2",
        kind: "image",
        image: {},
        media_url: "https://r.cdn.prismic.io/v.mp4",
      },
      {
        key: "s0.t0",
        kind: "text",
        text: [{ type: "paragraph", text: "2255 & 2233 Ontario", spans: [] }],
      },
    ]);
    expect(out).toEqual([
      {
        key: "s0.i0",
        kind: "image",
        url: "https://images.prismic.io/x.jpg",
        alt: "Lobby with navy sofas",
      },
      { key: "s8.i2", kind: "image", url: "https://r.cdn.prismic.io/v.mp4", alt: "" },
      { key: "s0.t0", kind: "text", text: "2255 &amp; 2233 Ontario" },
    ]);
  });

  it("carries the image's own pixel size, which sizes its request", () => {
    const [sized, bare] = frozenSlotsFromDoc([
      {
        key: "s4.i1",
        kind: "image",
        image: {
          url: "https://images.prismic.io/x.jpg",
          dimensions: { width: 6000, height: 4000 },
        },
      },
      { key: "s4.i2", kind: "image", image: { url: "https://images.prismic.io/y.jpg" } },
    ]);
    expect(sized).toMatchObject({ width: 6000, height: 4000 });
    expect(bare).not.toHaveProperty("width");
  });

  it("yields undefined url for an empty image with no media_url", () => {
    const [slot] = frozenSlotsFromDoc([{ key: "s0.i0", kind: "image", image: {} }]);
    expect(slot!.url).toBeUndefined();
  });

  it("keeps a text slot's edge spaces, which carry the words around a link", () => {
    const [before, after] = frozenSlotsFromDoc([
      {
        key: "h.t1",
        kind: "text",
        text: [{ type: "paragraph", text: "Every convenience ", spans: [] }],
      },
      {
        key: "h.t2",
        kind: "text",
        text: [{ type: "paragraph", text: " FIT Health Club.", spans: [] }],
      },
    ]);
    expect(before.text).toBe("Every convenience ");
    expect(after.text).toBe(" FIT Health Club.");
  });

  it("renders an empty text slot as &nbsp;, keeping the line live's markup keeps", () => {
    const [blank, spaces] = frozenSlotsFromDoc([
      { key: "h.t10", kind: "text", text: [] },
      { key: "h.t11", kind: "text", text: [{ type: "paragraph", text: "  ", spans: [] }] },
    ]);
    expect(blank.text).toBe("&nbsp;");
    expect(spaces.text).toBe("&nbsp;");
  });
});
