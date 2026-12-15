import type { ExpressionSpecification, StyleSpecification } from "maplibre-gl";

// The Burbank Portfolio map, shared by the five TBP Burbank sites.
//
// Tiles: OpenFreeMap's "positron" style (light grey, close to the live
// site's grey Google style). Free for commercial use with no key and no view
// limits, but with no SLA: its terms let it stop without notice. To move,
// change MAP_STYLE_URL and the CSP hosts (docs/band-set.md "Swapping the
// map's tile style").
export const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

/** Where the layers live: GeoJSON converted from the live map's 8 KMZ layers
 *  by scripts/kmz-to-geojson.mjs (static/maps/burbank/). */
export const LAYER_BASE = "/maps/burbank";

/** The four legend tabs and the layers each shows, as the live page wired
 *  them (`clickMap`, band inventory band 11). One tab is active at a time. */
export const MAP_TABS = [
  { id: "portfolio", label: "The Burbank Portfolio", layers: ["the-burbank-portfolio"] },
  { id: "studios", label: "Studio And Offices", layers: ["studios", "office-tenants"] },
  {
    id: "dining",
    label: "Retail And Dining",
    layers: ["food-and-drink", "retail", "entertainment"],
  },
  { id: "hotels", label: "Hotel And Services", layers: ["hotels", "services"] },
] as const;

export type MapTabId = (typeof MAP_TABS)[number]["id"];

/** Every layer any tab draws. */
export const ALL_LAYERS = [...new Set(MAP_TABS.flatMap((t) => t.layers))];

/** The layers a tab shows, and only those: every other layer is hidden. */
export function layersFor(tab: MapTabId): string[] {
  return [...(MAP_TABS.find((t) => t.id === tab)?.layers ?? [])];
}

/** The names the slice's `highlight` field picks out: a comma-separated list
 *  (e.g. "Pinnacle I, The Pointe"), trimmed and lower-cased so the match
 *  ignores case and surrounding spaces. */
export function highlightNames(highlight: string): string[] {
  return highlight
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
}

/** The paint of a layer's placemarks. Every placemark named by `highlight`
 *  (see highlightNames) is drawn larger and in the secondary colour; every
 *  other placemark is the primary colour at the base radius. */
export function highlightPaint(
  highlight: string,
  pin: string,
  own: string,
): { "circle-radius": ExpressionSpecification; "circle-color": ExpressionSpecification } {
  const named: ExpressionSpecification = [
    "in",
    ["downcase", ["get", "name"]],
    ["literal", highlightNames(highlight)],
  ];
  return {
    "circle-radius": ["case", named, 10, 6],
    "circle-color": ["case", named, own, pin],
  };
}

/** The style the map falls back to when MAP_STYLE_URL cannot load (the tile
 *  host is down or blocked): the background alone, so the placemarks, which
 *  are same-origin GeoJSON, still draw. */
export function fallbackStyle(background: string): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [{ id: "background", type: "background", paint: { "background-color": background } }],
  };
}

/** The view that frames the portfolio: the bounds of its nine placemarks
 *  (static/maps/burbank/the-burbank-portfolio.geojson), padded at fit time. */
export const PORTFOLIO_BOUNDS: [[number, number], [number, number]] = [
  [-118.3457323, 34.1524747],
  [-118.3308346, 34.192775],
];

/** The theme tokens the map paints with. Every paint colour is one of these
 *  tokens' values; there is no literal colour to fall back to. */
export const MAP_PAINT_TOKENS = {
  pin: "--color-primary",
  own: "--color-secondary",
  ring: "--color-white",
  background: "--color-light",
} as const;

/** The map's paint colours, each read through `read` (the value of a theme
 *  token). A token the theme does not set is an error: a literal would not
 *  follow the theme, and a silent default hides the gap. */
export function mapPaint(
  read: (token: string) => string,
): Record<keyof typeof MAP_PAINT_TOKENS, string> {
  const out = {} as Record<keyof typeof MAP_PAINT_TOKENS, string>;
  for (const key of Object.keys(MAP_PAINT_TOKENS) as (keyof typeof MAP_PAINT_TOKENS)[]) {
    const token = MAP_PAINT_TOKENS[key];
    const value = read(token).trim();
    if (!value) throw new Error(`the map paints with ${token}, which the theme does not set`);
    out[key] = value;
  }
  return out;
}
