#!/usr/bin/env node
// Converts the Burbank map's 8 KMZ layers (the Google My Map the live site
// loaded with KmlLayer, saved in matching/spec/capture) into the GeoJSON the
// burbank_map slice draws with MapLibre. Re-runnable, byte-stable output:
//
//   node scripts/kmz-to-geojson.mjs [captureDir] [outDir]
//
// A KMZ is a zip holding doc.kml and an icon. Only Point placemarks exist in
// these layers; anything else fails loudly rather than being dropped.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { inflateRawSync } from "node:zlib";

const captureDir = process.argv[2] ?? "matching/spec/capture/files/www.google.com/maps/d/u/0";
const outDir = process.argv[3] ?? "static/maps/burbank";

/** Reads one named entry from a zip buffer via its central directory. */
export function readZipEntry(buf, wanted) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error("not a zip: no end-of-central-directory record");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    if (name === wanted) {
      const lName = buf.readUInt16LE(local + 26);
      const lExtra = buf.readUInt16LE(local + 28);
      const data = buf.subarray(local + 30 + lName + lExtra, local + 30 + lName + lExtra + size);
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data);
      throw new Error(`unsupported zip method ${method}`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`${wanted} not in zip`);
}

const NAMED = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };

// Decodes character references in one pass, so `&amp;amp;` is `&amp;` and not
// `&`. A numeric reference (`&#233;`, `&#xE9;`) is a character; a name the
// converter does not know is left as written.
const decodeText = (s) =>
  s.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (whole, body) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X"
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED[body] ?? whole;
  });

// CDATA is text, not markup: its contents are taken as written, never decoded.
const decode = (s) =>
  s
    .split(/(<!\[CDATA\[[\s\S]*?\]\]>)/)
    .map((part) => (part.startsWith("<![CDATA[") ? part.slice(9, -3) : decodeText(part)))
    .join("")
    .trim();

/** The Document's own name: a <name> outside its Placemarks, Styles,
 *  ExtendedData and descriptions, so it is found whatever order the tags come in. */
function documentName(kml) {
  const doc = /<Document\b[^>]*>([\s\S]*)<\/Document>/.exec(kml)?.[1] ?? "";
  const own = doc.replace(
    /<(Placemark|Style|StyleMap|ExtendedData|description)\b[^>]*>[\s\S]*?<\/\1>/g,
    "",
  );
  return decode(/<name>([\s\S]*?)<\/name>/.exec(own)?.[1] ?? "");
}

/** The layer slug the map's tabs refer to, e.g. "Food and Drink" → "food-and-drink". */
export const slugify = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function kmlToGeoJson(kml) {
  // One KMZ is one layer. A whole-map export is a Document of Folders; merging
  // them would draw every folder under the map's title, so refuse it.
  if (/<Folder\b/.test(kml)) {
    throw new Error(
      `${documentName(kml) || "(unnamed)"}: contains a <Folder>; export one layer per file`,
    );
  }
  // The layer's name is the Document's own name, whatever attributes or children it has.
  const layerName = documentName(kml);
  if (!layerName) throw new Error("a layer has no name: its Document needs a <name>");
  const color = /<Style id="icon-\d+-([0-9A-F]{6})/.exec(kml)?.[1];
  const features = [];
  for (const [, body] of kml.matchAll(/<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/g)) {
    // A <name> quoted inside a description is text: look for the placemark's
    // own name with descriptions removed.
    const head = body.replace(/<description>[\s\S]*?<\/description>/g, "");
    const name = decode(/<name>([\s\S]*?)<\/name>/.exec(head)?.[1] ?? "");
    const description = /<description>([\s\S]*?)<\/description>/.exec(body);
    // A Point may carry other elements (altitudeMode, extrude) before its coordinates.
    const point = /<Point\b[^>]*>([\s\S]*?)<\/Point>/.exec(body);
    const coords = point && /<coordinates>([\s\S]*?)<\/coordinates>/.exec(point[1]);
    if (!name) throw new Error(`${layerName}: a placemark has no name`);
    if (!point) throw new Error(`${layerName}: placemark "${name}" is not a Point`);
    // lng,lat[,alt]. An empty part is not 0 (Number("") is 0), and the ranges are the globe's.
    const parts = (coords?.[1] ?? "")
      .trim()
      .split(",")
      .map((part) => part.trim());
    const [lng, lat] = parts.map(Number);
    const valid =
      (parts.length === 2 || parts.length === 3) &&
      parts[0] !== "" &&
      parts[1] !== "" &&
      Number.isFinite(lng) &&
      Number.isFinite(lat) &&
      lng >= -180 &&
      lng <= 180 &&
      lat >= -90 &&
      lat <= 90;
    if (!valid) {
      throw new Error(
        `${layerName}: placemark "${name}" has bad coordinates "${(coords?.[1] ?? "").trim()}"`,
      );
    }
    const properties = { name };
    if (description) properties.description = decode(description[1]);
    features.push({
      type: "Feature",
      properties,
      geometry: { type: "Point", coordinates: [lng, lat] },
    });
  }
  return {
    type: "FeatureCollection",
    name: layerName,
    color: color ? `#${color}` : null,
    features,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync(outDir, { recursive: true });
  const index = [];
  for (const file of readdirSync(captureDir).sort()) {
    const kml = readZipEntry(readFileSync(join(captureDir, file)), "doc.kml").toString("utf8");
    const fc = kmlToGeoJson(kml);
    const slug = slugify(fc.name);
    writeFileSync(join(outDir, `${slug}.geojson`), JSON.stringify(fc) + "\n");
    index.push({ slug, name: fc.name, color: fc.color, count: fc.features.length });
  }
  index.sort((a, b) => a.slug.localeCompare(b.slug));
  writeFileSync(join(outDir, "layers.json"), JSON.stringify(index, null, 2) + "\n");
  for (const l of index) console.log(`${l.slug}\t${l.count}\t${l.color}`);
  console.log(`total\t${index.reduce((n, l) => n + l.count, 0)}`);
}
