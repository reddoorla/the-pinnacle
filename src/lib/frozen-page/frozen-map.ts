// The frozen page's Burbank map, drawn with MapLibre.
//
// The freeze swapped live's dead Google-Map DOM for an empty, height-keeping
// mount (`#burbank_map`, 600px) and kept the legend chips (`.map_icon`, their
// labels are Prismic slots) and the four logo panels under the map. Live's
// Google KmlLayer map has drawn the wrong place since Google retired KML layers
// (docs/launch-handoff.md), so this draws the same 8 layers from the GeoJSON
// the Tower's band set converted (static/maps/burbank/, reproduced from this
// site's own capture by scripts/kmz-to-geojson.mjs), with that band set's
// config (map-config.ts, copied from the Tower's src/lib/slices/BurbankMap/): tile style, bounds, tabs,
// theme-token paint. LEDGER: "[patch] the map".
//
// The chip and panel wiring is the PoC's (the-tower-burbank-poc
// src/lib/frozen-page/frozen-map.ts), measured there against live's
// `clickMap`: radio chips, exactly one active, `data-clicked="1"` drives the
// active skin, and each chip shows its own logo panel (inline-block) and hides
// the other three (none).

import type { Map as MapLibreMap, Popup } from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

import {
  ALL_LAYERS,
  LAYER_BASE,
  MAP_STYLE_URL,
  MAP_TABS,
  PORTFOLIO_BOUNDS,
  fallbackStyle,
  highlightPaint,
  layersFor,
  mapPaint,
  type MapTabId,
} from "$lib/frozen-page/map-config";

export const MAP_MOUNT_ID = "burbank_map";
/** The placemark drawn larger, in the secondary colour: this site's building. */
export const MAP_HIGHLIGHT = "Pinnacle I, Pinnacle II";
export const MAP_LABEL = "Map of The Burbank Portfolio and nearby amenities";

/** The legend chips beside the mount, in live's order (one per MAP_TABS entry). */
export function mapChips(mount: HTMLElement): HTMLElement[] {
  return [...(mount.parentElement?.querySelectorAll<HTMLElement>(".map_icon") ?? [])];
}

/**
 * The four logo panels under the map: sibling `.cagriditem.grid-1` cells in the
 * map's own band. The largest sibling group with a cell for every tab wins
 * (the PoC's rule; a slider's slides are grid-1 cells too).
 */
export function mapPanels(mount: HTMLElement): HTMLElement[] {
  const band = mount.closest<HTMLElement>('[id^="page-block-"]');
  if (!band) return [];
  const groups = new Map<Element, HTMLElement[]>();
  for (const cell of band.querySelectorAll<HTMLElement>(".cagriditem.grid-1")) {
    const parent = cell.parentElement;
    if (!parent) continue;
    groups.set(parent, [...(groups.get(parent) ?? []), cell]);
  }
  return (
    [...groups.values()]
      .filter((g) => g.length >= MAP_TABS.length)
      .sort((a, b) => b.length - a.length)[0] ?? []
  );
}

/** Mark chip `active` pressed and show its panel; every other chip and panel off. */
export function selectTab(chips: HTMLElement[], panels: HTMLElement[], active: number): void {
  chips.forEach((c, j) => {
    if (j === active) c.setAttribute("data-clicked", "1");
    else c.removeAttribute("data-clicked");
    c.setAttribute("aria-pressed", String(j === active));
  });
  panels.forEach((p, j) => {
    p.style.display = j === active ? "inline-block" : "none";
  });
}

/**
 * Wire the chips and, once the map nears the viewport, draw it. Returns a
 * cleanup (always safe). No mount in the page → no-op.
 */
export function hydrateFrozenMap(root: Document = document): () => void {
  const mount = root.getElementById(MAP_MOUNT_ID);
  if (!mount) return () => {};

  const ac = new AbortController();
  const chips = mapChips(mount);
  const panels = mapPanels(mount);
  let active = Math.max(
    0,
    chips.findIndex((c) => c.getAttribute("data-clicked") === "1"),
  );
  let map: MapLibreMap | undefined;
  let popup: Popup | undefined;
  let cancelled = false;

  const closePopup = () => {
    popup?.remove();
    popup = undefined;
  };
  const applyLayers = () => {
    closePopup();
    if (!map) return;
    const id = (MAP_TABS[active]?.id ?? "portfolio") as MapTabId;
    const shown = new Set<string>(layersFor(id));
    for (const layer of ALL_LAYERS) {
      if (map.getLayer(layer)) {
        map.setLayoutProperty(layer, "visibility", shown.has(layer) ? "visible" : "none");
      }
    }
  };

  // The chips are spans in the frozen markup: give them a button's role and
  // keyboard, as the PoC did (WCAG 2.1.1, 4.1.2).
  chips.forEach((chip, i) => {
    chip.setAttribute("role", "button");
    chip.setAttribute("tabindex", "0");
    const select = () => {
      if (i === active) return;
      active = i;
      selectTab(chips, panels, active);
      applyLayers();
    };
    chip.addEventListener("click", select, { signal: ac.signal });
    chip.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          select();
        }
      },
      { signal: ac.signal },
    );
  });
  selectTab(chips, panels, active);
  window.addEventListener("keydown", (e) => e.key === "Escape" && closePopup(), {
    signal: ac.signal,
  });

  // MapLibre is about 305 KB gzipped and the map is near the end of the page:
  // load it only when the mount nears the viewport, so first paint never waits.
  let io: IntersectionObserver | undefined;
  if (typeof IntersectionObserver !== "undefined") {
    io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io?.disconnect();
        void draw();
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(mount);
  }

  async function draw() {
    const [maplibregl] = await Promise.all([
      import("maplibre-gl"),
      import("maplibre-gl/dist/maplibre-gl.css"),
    ]);
    if (cancelled || !mount) return;
    maplibregl.setWorkerUrl(maplibreWorkerUrl);
    const css = getComputedStyle(mount);
    const paint = mapPaint((token) => css.getPropertyValue(token));
    let created: MapLibreMap;
    try {
      created = new maplibregl.Map({
        container: mount,
        style: MAP_STYLE_URL,
        bounds: PORTFOLIO_BOUNDS,
        fitBoundsOptions: { padding: 60 },
        cooperativeGestures: true,
        attributionControl: { compact: true },
      });
    } catch {
      // No WebGL2: MapLibre throws synchronously. Say so in the mount; the
      // property list below the map is plain HTML and still answers the page.
      const note = document.createElement("p");
      note.textContent =
        "This browser cannot draw the map, which needs WebGL 2. The properties are listed below.";
      note.style.cssText = "padding:24px 4%;font-size:18px;line-height:28px";
      mount.style.height = "auto";
      mount.append(note);
      return;
    }
    map = created;
    created.getCanvas().setAttribute("aria-label", MAP_LABEL);
    created.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    // Before the style loads, MapLibre emits `error` and `load` never fires:
    // fall back once to the background alone; the placemarks still draw.
    let styleReady = false;
    let fellBack = false;
    created.once("style.load", () => {
      styleReady = true;
      for (const layer of ALL_LAYERS) {
        created.addSource(layer, { type: "geojson", data: `${LAYER_BASE}/${layer}.geojson` });
        created.addLayer({
          id: layer,
          type: "circle",
          source: layer,
          paint: {
            ...highlightPaint(MAP_HIGHLIGHT, paint.pin, paint.own),
            "circle-stroke-width": 2,
            "circle-stroke-color": paint.ring,
          },
        });
        created.on("click", layer, (e) => {
          const feature = e.features?.[0];
          if (!feature || feature.geometry.type !== "Point") return;
          closePopup();
          popup = new maplibregl.Popup({ offset: 10 })
            .setLngLat(feature.geometry.coordinates as [number, number])
            .setText(String(feature.properties?.name ?? ""))
            .addTo(created);
        });
        created.on("mouseenter", layer, () => (created.getCanvas().style.cursor = "pointer"));
        created.on("mouseleave", layer, () => (created.getCanvas().style.cursor = ""));
      }
      applyLayers();
    });
    created.on("error", () => {
      if (styleReady || fellBack) return;
      fellBack = true;
      created.setStyle(fallbackStyle(paint.background));
    });

    // Test hook, fixtures build only (VITE_REDDOOR_GATE_FIXTURES=1): the gate
    // reads layer visibility. Vite drops the branch from a production build.
    if (import.meta.env.VITE_REDDOOR_GATE_FIXTURES === "1") {
      (window as unknown as { __burbankMap?: MapLibreMap }).__burbankMap = created;
    }
  }

  return () => {
    cancelled = true;
    ac.abort();
    io?.disconnect();
    closePopup();
    map?.remove();
    map = undefined;
  };
}
