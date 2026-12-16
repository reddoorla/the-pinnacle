import { asText } from "@prismicio/client";

// Map a Prismic `frozen_page` document's slots into the shape <FrozenPage> wants.
// The migrate (reddoor-maintenance migrate-frozen command) writes each slot as
// { key, kind, text? (Rich Text), image? (Image), media_url? (Text) }. Image
// slots carry a Prismic Image; non-image media (video/pdf) carry a url in
// media_url instead (an Image field rejects them). Text is decoded by Prismic,
// so re-encode it for the template's {@html} substitution — matching the frozen
// template's raw (entity-encoded) form.

export interface FrozenDocSlot {
  key: string;
  kind: string;
  text?: unknown;
  image?: {
    url?: string | null;
    alt?: string | null;
    dimensions?: { width?: number | null; height?: number | null } | null;
  } | null;
  media_url?: string | null;
}

export interface FrozenRenderSlot {
  key: string;
  kind: "text" | "image";
  text?: string;
  url?: string;
  alt?: string;
  /** The Prismic image's own pixel size: its shape sizes the request
   *  (image-size.ts). Absent for a `media_url` slot. */
  width?: number;
  height?: number;
}

const escapeHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function frozenSlotsFromDoc(slots: FrozenDocSlot[]): FrozenRenderSlot[] {
  return slots.map((s) => {
    if (s.kind === "image") {
      const url = s.image?.url || s.media_url || undefined;
      const { width, height } = s.image?.dimensions ?? {};
      return {
        key: s.key,
        kind: "image",
        url,
        alt: s.image?.alt ?? "",
        ...(width && height ? { width, height } : {}),
      };
    }
    // An empty text slot renders `&nbsp;`, as live's markup has where a slot
    // is blank (the footer's blank spacer line between the two leasing agents, which the template holds as a literal `&nbsp;`, not a slot): an
    // empty string would collapse that line.
    const text: string = asText(s.text as never) ?? "";
    return { key: s.key, kind: "text", text: text.trim() ? escapeHtml(text) : "&nbsp;" };
  });
}
