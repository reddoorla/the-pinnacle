// A link opened straight to a section lands on it, and the glide on in-page
// links waits until it has.
//
// `html{scroll-behavior:smooth}` also applies to the browser's own first jump
// to a `#section` address. That glide aims once, at the start; the web fonts
// then arrive, the text above rewraps, and the page comes to rest where the
// section used to be (131px from the top instead of 89 on the Pinnacle's map at
// 900 wide, reddoorla/the-pinnacle#25). So the smooth rule waits for this class
// (FROZEN_ENHANCE_CSS), which goes on after the load event and the fonts. Menu
// clicks then glide as before.
//
// Chromium keeps an instant first jump on its section while the page above
// changes height. WebKit and Firefox do not always: the slider measures its
// slides on the way in, and the Tower's Burbank rested 131px low in WebKit, the
// Pointe's 70px high in Firefox. So the page is aimed once more just before the
// glide goes on, and only for a visitor who has not moved it.

/** On `<html>` once in-page links may glide. */
export const GLIDE_CLASS = "rd-glide";

/** What a visitor does to move the page. A scroll event can't tell: the
 *  browser's own jump fires it too. */
const VISITOR_INPUT = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** How far the page rests from where `section`'s scroll margin puts it, or from
 *  the page's end where that comes first. */
function offAim(section: Element): number {
  const margin = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
  const wanted = window.scrollY + section.getBoundingClientRect().top - margin;
  const end = document.documentElement.scrollHeight - window.innerHeight;
  return Math.abs(window.scrollY - Math.min(wanted, end));
}

/** How far off the section a page may be when this code starts and still count
 *  as landed. The first fonts can already have moved it 14px (Firefox, the
 *  Pointe's Contact); one notch of a mouse wheel is 100. */
const LANDED_WITHIN = 48;

/** The section the address names, unless the visitor has already left it: a
 *  reload or a step back restores their own place, and a page that is neither
 *  at its top nor on the section was scrolled before this code arrived. */
function sectionToHold(): Element | null {
  const [visit] = performance.getEntriesByType?.("navigation") ?? [];
  if (visit && (visit as PerformanceNavigationTiming).type !== "navigate") return null;
  const section = document.querySelector(":target");
  return section && (window.scrollY === 0 || offAim(section) <= LANDED_WITHIN) ? section : null;
}

/** Whether the page has only slipped off `section`. Some visitors move it with
 *  none of the events above (voice control, a screen reader, an edited
 *  address), so the address must still name the section, and it must be near:
 *  the page's own late changes moved it by up to about 150px. */
function onlySlipped(section: Element): boolean {
  return document.querySelector(":target") === section && offAim(section) < window.innerHeight / 2;
}

/** Once the page has loaded, aim at the address's section a last time and turn
 *  the glide on. Returns its undo. */
export function glideOnceLoaded(): () => void {
  const root = document.documentElement;
  let mounted = true;
  let section = sectionToHold();
  const letGo = () => (section = null);
  for (const type of VISITOR_INPUT) window.addEventListener(type, letGo, { passive: true });
  const stopListening = () => {
    for (const type of VISITOR_INPUT) window.removeEventListener(type, letGo);
  };
  const turnOn = async () => {
    await document.fonts?.ready;
    // The slider and the grids lay out again on the same promise: let them.
    await new Promise(requestAnimationFrame);
    stopListening();
    if (!mounted) return;
    if (section && onlySlipped(section)) section.scrollIntoView({ behavior: "instant" });
    root.classList.add(GLIDE_CLASS);
  };
  if (document.readyState === "complete") void turnOn();
  else window.addEventListener("load", turnOn, { once: true });
  return () => {
    mounted = false;
    stopListening();
    window.removeEventListener("load", turnOn);
    root.classList.remove(GLIDE_CLASS);
  };
}
