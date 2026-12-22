<script lang="ts">
  import { onMount } from "svelte";

  import { enhanceFrozenHtml, FROZEN_ENHANCE_CSS, useKitSerif } from "$lib/frozen-page/enhance";
  import { hydrateCarousels } from "$lib/frozen-page/carousel";
  import { hydrateFrozenMap } from "$lib/frozen-page/frozen-map";
  import { glideOnceLoaded } from "$lib/frozen-page/glide";
  import { hydrateHoverSwap, HOVER_SLOT } from "$lib/frozen-page/hover-swap";
  import { rewindFilmOnFirstPlay } from "$lib/frozen-page/film-start";
  import type { ImageBoxFile } from "$lib/frozen-page/image-size";
  import { imageSizeCss, substitute, styleTag, type SlotValue } from "$lib/frozen-page/substitute";

  // A frozen page = the live page's own settled markup (byte-faithful layout,
  // its inline styles) with editable leaves tokenized. We inject the extracted
  // <style> and substitute the tokens with current content, so the
  // render matches the live site exactly while copy/images stay CMS-editable.

  interface FrozenSlot {
    key: string;
    kind: "text" | "image";
    text?: string;
    url?: string;
    alt?: string;
    width?: number;
    height?: number;
  }

  let {
    template,
    styleCss,
    imageBoxes,
    slots,
  }: {
    /** Tokenized `<body>` inner HTML from the freeze (repo build artifact). */
    template: string;
    /** Extracted `<style>` block + reveal-force override. */
    styleCss: string;
    /** The measured image boxes, which size each image request. */
    imageBoxes?: ImageBoxFile | undefined;
    /** Content slots: image → resolved url, text → HTML-safe string. */
    slots: FrozenSlot[];
  } = $props();

  const values = $derived(
    new Map<string, SlotValue>(
      slots.map((s) => [
        s.key,
        s.kind === "image"
          ? { url: s.url, alt: s.alt, width: s.width, height: s.height }
          : { text: s.text },
      ]),
    ),
  );
  const html = $derived(enhanceFrozenHtml(substitute(template, values, imageBoxes)));
  const sizeCss = $derived(imageSizeCss(template, values, imageBoxes));

  // Progressive enhancement on the frozen markup (the bare frozen route owns
  // the whole document, so page-scoped document queries are safe here):
  // 1. Scroll-reveal: the freeze force-bakes every `.block-effects` element
  //    visible (right for no-JS/SEO/reduced-motion). With JS + motion allowed,
  //    re-arm a fade-up for elements still below the fold — never above-fold
  //    ones, so nothing already visible ever flashes.
  // 2. Map and slider: see the calls below.
  onMount(() => {
    const cleanups: (() => void)[] = [];

    // In-page links glide once the page has loaded, not before (glide.ts).
    cleanups.push(glideOnceLoaded());

    // Sticky nav: the live site's runtime flips the `data-type="sticky"` nav from its
    // settled position:absolute to fixed once the page scrolls (measured on
    // the original: absolute at top, fixed + same white background after
    // scroll). The nav is out of flow either way, so the flip never shifts
    // layout.
    const stickyNav = document.querySelector<HTMLElement>('nav[data-type="sticky"]');
    if (stickyNav) {
      const pin = () => {
        stickyNav.style.position = window.scrollY > 0 ? "fixed" : "absolute";
      };
      pin();
      window.addEventListener("scroll", pin, { passive: true });
      cleanups.push(() => window.removeEventListener("scroll", pin));
    }

    // Mobile menu: the hamburger is a pure-CSS checkbox hack, so without
    // the live site's JS the overlay stays open after tapping an anchor. Close it on
    // any nav-link click.
    const menuToggle = document.querySelector<HTMLInputElement>('input[id$="-menuicon"]');
    if (menuToggle) {
      const closeMenu = (e: Event) => {
        if ((e.target as HTMLElement).closest("a")) menuToggle.checked = false;
      };
      document.addEventListener("click", closeMenu);
      cleanups.push(() => document.removeEventListener("click", closeMenu));
    }

    const reduced =
      typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced && typeof IntersectionObserver !== "undefined") {
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target as HTMLElement;
            io.unobserve(el);
            requestAnimationFrame(() => {
              el.classList.add("rd-fx-run");
              el.classList.remove("rd-fx-wait");
            });
          }
        },
        { rootMargin: "0px 0px -8% 0px" },
      );
      // Only elements FULLY below the viewport animate — anything partially
      // visible at load stays put (hiding it would blink: wait-class, then an
      // immediate IO reveal).
      const foldLine = window.innerHeight;
      for (const el of document.querySelectorAll<HTMLElement>(".block-effects")) {
        if (el.getBoundingClientRect().top > foldLine) {
          el.classList.add("rd-fx-wait");
          io.observe(el);
        }
      }
      cleanups.push(() => io.disconnect());
    }

    // The Burbank map, drawn with MapLibre into the freeze's map mount, and
    // its legend chips (frozen-map.ts).
    cleanups.push(hydrateFrozenMap());

    // The gallery slider: the freeze pins it to its first slide; this
    // rebinds its arrows (carousel.ts). Live's slider is set to `autoplay:0`
    // (its config in matching/spec/capture), so it never advances alone.
    cleanups.push(hydrateCarousels(document, { autoplayMs: 0 }));

    // The hover-swap band: a second photograph fades in on pointer-over
    // (hover-swap.ts).
    cleanups.push(hydrateHoverSwap(values.get(HOVER_SLOT)?.url));

    // The band film opens on its 0:01 still (filmStill); a first play starts
    // it from 0 so the soundtrack's first second is not lost (film-start.ts).
    cleanups.push(rewindFilmOnFirstPlay(document));

    return () => {
      for (const fn of cleanups) fn();
    };
  });
</script>

<svelte:head>
  <!-- Reddoor's Adobe Fonts kit: the headline serif (FreightText Pro, 12-17). -->
  <link rel="preconnect" href="https://use.typekit.net" crossorigin="anonymous" />
  <link rel="preconnect" href="https://p.typekit.net" crossorigin="anonymous" />
  <link rel="stylesheet" href="https://use.typekit.net/noj4tji.css" />
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted freeze-emitted style block (build-time, no user input) -->
  {@html styleTag(useKitSerif(styleCss) + FROZEN_ENHANCE_CSS + sizeCss)}
</svelte:head>

<!-- eslint-disable-next-line svelte/no-at-html-tags -- trusted freeze template; tokens substituted for CMS content -->
{@html html}
