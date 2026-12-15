import { describe, expect, it } from "vitest";
import { createExpression } from "@maplibre/maplibre-gl-style-spec";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  ALL_LAYERS,
  MAP_TABS,
  PORTFOLIO_BOUNDS,
  highlightPaint,
  layersFor,
  mapPaint,
  type MapTabId,
} from "./map-config";
import { MAP_HIGHLIGHT } from "./frozen-map";

// Adapted from the Tower's BurbankMap.test.ts (the map-config sections; the
// Pinnacle has no BurbankMap slice, only the frozen page's map).

const layerFile = (slug: string) =>
  JSON.parse(readFileSync(resolve("static/maps/burbank", `${slug}.geojson`), "utf8")) as {
    name: string;
    features: { properties: { name: string }; geometry: { coordinates: [number, number] } }[];
  };

describe("the map's paint colours", () => {
  // The theme's own values, read from the @theme block of app.css.
  const theme = (() => {
    const css = readFileSync(resolve("src/app.css"), "utf8");
    const block = /@theme\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    return Object.fromEntries(
      [...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim()]),
    ) as Record<string, string>;
  })();

  it("has the theme tokens the map paints with", () => {
    for (const token of [
      "--color-primary",
      "--color-secondary",
      "--color-white",
      "--color-light",
    ]) {
      expect(theme[token], token).toBeTruthy();
    }
  });

  it("reads every paint colour from its own token, not from a literal", () => {
    expect(mapPaint((name) => `value of ${name}`)).toEqual({
      pin: "value of --color-primary",
      own: "value of --color-secondary",
      ring: "value of --color-white",
      background: "value of --color-light",
    });
  });

  it("paints the theme's own values", () => {
    expect(mapPaint((name) => theme[name])).toEqual({
      pin: theme["--color-primary"],
      own: theme["--color-secondary"],
      ring: theme["--color-white"],
      background: theme["--color-light"],
    });
  });

  it("refuses a missing token rather than painting a fallback colour", () => {
    expect(() => mapPaint(() => "")).toThrow(/--color-/);
  });
});

describe("the Burbank map's layers", () => {
  it("every tab layer has a converted GeoJSON file, 376 placemarks in all", () => {
    const total = ALL_LAYERS.reduce((n, slug) => n + layerFile(slug).features.length, 0);
    expect(ALL_LAYERS).toHaveLength(8);
    expect(total).toBe(376);
  });

  it("the four tabs are the live legend's, in its order", () => {
    expect(MAP_TABS.map((t) => t.label)).toEqual([
      "The Burbank Portfolio",
      "Studio And Offices",
      "Retail And Dining",
      "Hotel And Services",
    ]);
  });

  it("the opening view contains every portfolio building, the Pinnacle's two buildings among them", () => {
    const portfolio = layerFile("the-burbank-portfolio").features;
    const [[w, s], [e, n]] = PORTFOLIO_BOUNDS;
    for (const f of portfolio) {
      const [lng, lat] = f.geometry.coordinates;
      expect(lng >= w && lng <= e && lat >= s && lat <= n, f.properties.name).toBe(true);
    }
    expect(portfolio.map((f) => f.properties.name)).toEqual(
      expect.arrayContaining(["Pinnacle I", "Pinnacle II"]),
    );
  });
});

describe("the map's tab visibility", () => {
  it("each tab shows exactly its own layers, in the live legend's wiring", () => {
    expect(layersFor("portfolio")).toEqual(["the-burbank-portfolio"]);
    expect(layersFor("studios")).toEqual(["studios", "office-tenants"]);
    expect(layersFor("dining")).toEqual(["food-and-drink", "retail", "entertainment"]);
    expect(layersFor("hotels")).toEqual(["hotels", "services"]);
  });

  it("every map layer belongs to exactly one tab, so no tab hides a layer another shows", () => {
    const owners = ALL_LAYERS.map((layer) =>
      MAP_TABS.filter((t) => (layersFor(t.id as MapTabId) as string[]).includes(layer)),
    );
    for (const [i, tabs] of owners.entries()) {
      expect(tabs, ALL_LAYERS[i]).toHaveLength(1);
    }
  });
});

// Evaluates the highlight paint the way MapLibre does, against real placemarks
// from the converted layers: the style spec's own expression parser and
// evaluator, not a reading of the expression's shape. A feature is the
// `{ properties }` MapLibre passes; the result is the paint value for it.
function paintOf(expr: unknown, name: string): number | string {
  const parsed = createExpression(expr, "layers[0].paint.circle-radius");
  if (parsed.result !== "success") throw new Error(JSON.stringify(parsed.value));
  return parsed.value.evaluate({ zoom: 0 }, { properties: { name }, type: 1 }) as number | string;
}

const allPlacemarks = ALL_LAYERS.flatMap((slug) =>
  layerFile(slug).features.map((f) => f.properties.name),
);

describe("the map's highlight paint", () => {
  const pin = "#1e3b51";
  const own = "#c8a24a";
  const paint = highlightPaint("The Tower", pin, own);

  it("draws the highlighted placemark larger, in the secondary colour", () => {
    const base = paintOf(paint["circle-radius"], "Pinnacle I");
    const big = paintOf(paint["circle-radius"], "The Tower");
    expect(typeof big).toBe("number");
    expect(big as number).toBeGreaterThan(base as number);
    expect(paintOf(paint["circle-color"], "The Tower")).toBe(own);
  });

  it("draws every other placemark at the base size, in the primary colour", () => {
    expect(paintOf(paint["circle-color"], "Pinnacle I")).toBe(pin);
    expect(paintOf(paint["circle-radius"], "Pinnacle I")).toBe(
      paintOf(paint["circle-radius"], "Hotel Burbank"),
    );
  });

  it("matches the highlight regardless of case and surrounding spaces", () => {
    const loose = highlightPaint("  the tower ", pin, own);
    expect(paintOf(loose["circle-color"], "The Tower")).toBe(own);
    expect(paintOf(loose["circle-color"], "Pinnacle I")).toBe(pin);
  });

  it("highlights every name in a comma-separated list", () => {
    const list = highlightPaint("Pinnacle I, the pointe ,The Tower", pin, own);
    for (const name of ["Pinnacle I", "The Pointe", "The Tower"]) {
      expect(paintOf(list["circle-color"], name), name).toBe(own);
    }
    expect(paintOf(list["circle-color"], "Hotel Burbank")).toBe(pin);
  });

  it("highlights nothing when the field is empty", () => {
    const none = highlightPaint("", pin, own);
    for (const name of allPlacemarks.slice(0, 50)) {
      expect(paintOf(none["circle-color"], name), name).toBe(pin);
    }
  });
});

describe("the Pinnacle's own highlight", () => {
  // Live's Google map highlights nothing (its script only toggles layers).
  // The Tower's frozen map highlights its own building; this site's own
  // buildings are Pinnacle I and Pinnacle II, so both are highlighted.
  const pin = "#1e3b51";
  const own = "#c8a24a";
  const paint = highlightPaint(MAP_HIGHLIGHT, pin, own);

  it("draws Pinnacle I and Pinnacle II in the secondary colour, and The Tower in the primary", () => {
    expect(paintOf(paint["circle-color"], "Pinnacle I")).toBe(own);
    expect(paintOf(paint["circle-color"], "Pinnacle II")).toBe(own);
    expect(paintOf(paint["circle-color"], "The Tower")).toBe(pin);
  });
});
