import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { kmlToGeoJson } from "./kmz-to-geojson.mjs";

describe("kmz-to-geojson", () => {
  it("reproduces the committed map layers byte for byte from the capture", () => {
    const out = mkdtempSync(join(tmpdir(), "kmz-"));
    execFileSync(process.execPath, [
      "scripts/kmz-to-geojson.mjs",
      "matching/spec/capture/files/www.google.com/maps/d/u/0",
      out,
    ]);
    const committed = readdirSync("static/maps/burbank").sort();
    expect(readdirSync(out).sort()).toEqual(committed);
    for (const f of committed) {
      expect(readFileSync(join(out, f), "utf8"), f).toBe(
        readFileSync(join("static/maps/burbank", f), "utf8"),
      );
    }
  });

  // The first test compares the converter with its own committed output, so a
  // [lat,lng] swap would pass it. This one is an outside fact: The Tower sits
  // near 34.15 N, 118.34 W. GeoJSON order is [lng, lat], so lng is the one in
  // about -118.3 and lat the one in about 34.1. Checked on the converter's
  // fresh output and on the committed file the map loads.
  it("places The Tower in Burbank, longitude first, from a fresh conversion", () => {
    const out = mkdtempSync(join(tmpdir(), "kmz-"));
    execFileSync(process.execPath, [
      "scripts/kmz-to-geojson.mjs",
      "matching/spec/capture/files/www.google.com/maps/d/u/0",
      out,
    ]);
    for (const dir of [out, "static/maps/burbank"]) {
      const layer = JSON.parse(
        readFileSync(join(dir, "the-burbank-portfolio.geojson"), "utf8"),
      ) as {
        features: { properties: { name: string }; geometry: { coordinates: number[] } }[];
      };
      const tower = layer.features.find((f) => f.properties.name === "The Tower");
      expect(tower, dir).toBeDefined();
      const [lng, lat] = tower!.geometry.coordinates;
      expect(lng, `${dir} lng`).toBeGreaterThanOrEqual(-118.4);
      expect(lng, `${dir} lng`).toBeLessThanOrEqual(-118.28);
      expect(lat, `${dir} lat`).toBeGreaterThanOrEqual(34.1);
      expect(lat, `${dir} lat`).toBeLessThanOrEqual(34.2);
    }
  });

  it("refuses a placemark that is not a point rather than dropping it", () => {
    const kml = `<kml><Document><name>X</name><Placemark><name>Area</name><Polygon/></Placemark></Document></kml>`;
    expect(() => kmlToGeoJson(kml)).toThrow(/not a Point/);
  });

  // A Placemark may carry attributes (KML's id="…" is common in My Maps
  // exports); the converter must keep it, not drop it silently.
  it("keeps a placemark that carries an attribute such as id", () => {
    const kml = `<kml><Document><name>X</name><Placemark id="p1"><name>Kept</name><Point><coordinates>-118.3,34.1,0</coordinates></Point></Placemark></Document></kml>`;
    const fc = kmlToGeoJson(kml);
    expect(fc.features.map((f) => f.properties.name)).toEqual(["Kept"]);
  });

  // Entities decode once, in text. A numeric reference decodes; an entity
  // inside CDATA is text, not markup, so it stays as written.
  it("decodes numeric entities once, and leaves CDATA as written", () => {
    const kml = `<kml><Document><name>X</name><Placemark><name>Caf&#233; &amp;amp; <![CDATA[A &amp; B]]></name><Point><coordinates>-118.3,34.1,0</coordinates></Point></Placemark></Document></kml>`;
    expect(kmlToGeoJson(kml).features[0].properties.name).toBe("Caf\u00e9 &amp; A &amp; B");
  });

  // A My Maps export names its Document with an attribute (`<Document id="d1">`)
  // and then the layer name is taken as "". The layer name must be read from
  // any Document tag, and an empty name must stop the conversion, not write a
  // file called ".geojson".
  it("reads the layer name from a Document tag that carries an attribute", () => {
    const kml = `<kml><Document id="d1"><name>Hotels</name><Placemark><name>A</name><Point><coordinates>-118.3,34.1,0</coordinates></Point></Placemark></Document></kml>`;
    expect(kmlToGeoJson(kml).name).toBe("Hotels");
  });

  it("refuses a layer with no name rather than writing an unnamed file", () => {
    const kml = `<kml><Document><name>   </name><Placemark><name>A</name><Point><coordinates>-118.3,34.1,0</coordinates></Point></Placemark></Document></kml>`;
    expect(() => kmlToGeoJson(kml)).toThrow(/no name/);
  });

  // A whole-map export is a Document of Folders, one layer per Folder. Merging
  // them into one layer would draw every folder under the map's title, so the
  // converter refuses it and names the problem.
  it("refuses a whole-map export with folders rather than merging them into one layer", () => {
    const kml = `<kml><Document><name>My Map</name><Folder><name>Hotels</name><Placemark><name>A</name><Point><coordinates>-118.3,34.1,0</coordinates></Point></Placemark></Folder></Document></kml>`;
    expect(() => kmlToGeoJson(kml)).toThrow(/Folder/);
  });

  // A Point may carry altitudeMode before its coordinates; KML allows it.
  it("accepts a Point whose altitudeMode comes before its coordinates", () => {
    const kml = `<kml><Document><name>X</name><Placemark><name>A</name><Point><altitudeMode>clampToGround</altitudeMode><coordinates>-118.3,34.1,0</coordinates></Point></Placemark></Document></kml>`;
    const fc = kmlToGeoJson(kml);
    expect(fc.features[0].geometry.coordinates).toEqual([-118.3, 34.1]);
  });

  // A <name> inside a description's CDATA is description text, not the
  // placemark's name, whichever comes first in the placemark.
  it("takes the placemark's own name, not a <name> quoted inside its description", () => {
    const kml = `<kml><Document><name>X</name><Placemark><description><![CDATA[<name>Wrong</name>]]></description><name>Right</name><Point><coordinates>-118.3,34.1,0</coordinates></Point></Placemark></Document></kml>`;
    expect(kmlToGeoJson(kml).features[0].properties.name).toBe("Right");
  });

  // An unnamed placemark would be a feature with name "", a blank label on the
  // map and an empty list item. Refuse it, naming the layer.
  it("refuses a placemark with no name, naming its layer", () => {
    const kml = `<kml><Document><name>Hotels</name><Placemark><Point><coordinates>-118.3,34.1,0</coordinates></Point></Placemark></Document></kml>`;
    expect(() => kmlToGeoJson(kml)).toThrow(/Hotels.*no name/);
  });

  it("refuses a placemark whose coordinates are not numbers", () => {
    const kml = `<kml><Document><name>X</name><Placemark><name>Bad</name><Point><coordinates>abc,34.1,0</coordinates></Point></Placemark></Document></kml>`;
    expect(() => kmlToGeoJson(kml)).toThrow(/bad coordinates/);
  });

  // The script runs as a CLI only when it is the entry point. A path with a
  // space is a file URL with %20 in it, so a bare `file://${argv[1]}` never
  // matches and the run silently does nothing. Copied under such a path, the
  // converter must still write its output.
  it("runs as the entry point from a path that contains a space", () => {
    const dir = mkdtempSync(join(tmpdir(), "kmz with space-"));
    const script = join(dir, "kmz-to-geojson.mjs");
    copyFileSync("scripts/kmz-to-geojson.mjs", script);
    const out = join(dir, "out");
    mkdirSync(out);
    execFileSync(process.execPath, [
      script,
      resolve("matching/spec/capture/files/www.google.com/maps/d/u/0"),
      out,
    ]);
    expect(readdirSync(out)).toContain("the-burbank-portfolio.geojson");
  });

  // An empty part is not 0: Number("") is 0, so `-118.3,` would pin a
  // placemark at latitude 0. Longitude is in [-180, 180], latitude in [-90, 90].
  it.each([
    ["an empty latitude", "-118.3,"],
    ["an empty longitude", ",34.1"],
    ["a longitude past 180", "-181,34.1"],
    ["a latitude past 90", "-118.3,91"],
  ])("refuses a placemark with %s", (_label, coords) => {
    const kml = `<kml><Document><name>X</name><Placemark><name>Bad</name><Point><coordinates>${coords}</coordinates></Point></Placemark></Document></kml>`;
    expect(() => kmlToGeoJson(kml)).toThrow(/bad coordinates/);
  });

  // KML allows other elements inside a Point, such as extrude; they are not an
  // error, and the coordinates are still read.
  it("accepts a Point with an extrude element before its coordinates", () => {
    const kml = `<kml><Document><name>X</name><Placemark><name>A</name><Point><extrude>1</extrude><altitudeMode>clampToGround</altitudeMode><coordinates>-118.3,34.1,0</coordinates></Point></Placemark></Document></kml>`;
    expect(kmlToGeoJson(kml).features[0].geometry.coordinates).toEqual([-118.3, 34.1]);
  });

  // The Document's name is its own <name>, wherever it sits among the
  // Document's other children (a description or a Style may come first).
  it("reads the layer name when the Document's name is not its first child", () => {
    const kml = `<kml><Document id="d1"><description>Notes</description><Style id="s1"><IconStyle/></Style><name>Hotels</name><Placemark><name>A</name><Point><coordinates>-118.3,34.1,0</coordinates></Point></Placemark></Document></kml>`;
    expect(kmlToGeoJson(kml).name).toBe("Hotels");
  });
});
