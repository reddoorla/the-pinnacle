// The hover-swap image band (live's page-block-3).
//
// Live runs a site script (`custom_1c0801b7…` in matching/spec/capture/pages/
// index.html) on the band: on pointer-over it clones the band's photograph
// layer, points the clone at a second photograph, and fades the clone in over
// 1s ease-out; on pointer-out it fades it back. The freeze kept the first
// photograph (slot `h.i4`) and dropped the script, and with it the second
// photograph, which lives only in the script. The second photograph is a slot
// of its own here, HOVER_SLOT, so an editor changes it in Prismic like any
// other image; with no image in that slot the band simply does not swap.
//
// The layer sits under the band's content (`.block-holder`, z-index 2) and is
// decorative: the swap is a hover effect on a band with no text, so the
// second photograph gets no name.

/** The `frozen_page` image slot holding the band's second photograph. */
export const HOVER_SLOT = "h.hover";

/** The band the script runs on. */
export const HOVER_BLOCK_ID = "page-block-3";

/** A URL safe inside `url('…')` in a style property set from script. */
function cssUrl(url: string): string {
  return url.replace(
    /['"()\\<>\s]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase(),
  );
}

/**
 * Add the second photograph's layer to the band and fade it on pointer-over
 * and pointer-out (the fade is CSS: `.rd-hover-layer` in enhance.ts). Returns
 * a cleanup. No band, or no second photograph, is a no-op.
 */
export function hydrateHoverSwap(url: string | undefined, root: Document = document): () => void {
  const band = root.getElementById(HOVER_BLOCK_ID);
  const src = (url ?? "").trim();
  if (!band || !/^(https?:\/\/|\/)/i.test(src)) return () => {};

  const layer = root.createElement("div");
  layer.className = "rd-hover-layer";
  layer.setAttribute("aria-hidden", "true");
  layer.style.backgroundImage = `url('${cssUrl(src)}')`;
  band.append(layer);

  const on = () => band.classList.add("rd-hover-on");
  const off = () => band.classList.remove("rd-hover-on");
  band.addEventListener("mouseenter", on);
  band.addEventListener("mouseleave", off);
  return () => {
    band.removeEventListener("mouseenter", on);
    band.removeEventListener("mouseleave", off);
    off();
    layer.remove();
  };
}
