// The glide on in-page links, held back until the page has stopped moving.
//
// `html{scroll-behavior:smooth}` also applies to the browser's own first jump
// to a `#section` address. That glide aims once, at the start; the web fonts
// then arrive, the text above rewraps, and the page comes to rest where the
// section used to be (131px from the top instead of 89 on the Pinnacle's map at
// 900 wide, reddoorla/the-pinnacle#25). An instant first jump has no aim to go
// stale: the browser keeps the section in place as the page above it grows.
//
// So the smooth rule waits for this class (FROZEN_ENHANCE_CSS), which goes on
// after the load event and the fonts. Menu clicks then glide as before.

/** On `<html>` once in-page links may glide. */
export const GLIDE_CLASS = "rd-glide";

/** Turn the glide on once the page has loaded. Returns its undo. */
export function glideOnceLoaded(): () => void {
  const root = document.documentElement;
  let mounted = true;
  const turnOn = async () => {
    await document.fonts?.ready;
    if (mounted) root.classList.add(GLIDE_CLASS);
  };
  if (document.readyState === "complete") void turnOn();
  else window.addEventListener("load", turnOn, { once: true });
  return () => {
    mounted = false;
    window.removeEventListener("load", turnOn);
    root.classList.remove(GLIDE_CLASS);
  };
}
