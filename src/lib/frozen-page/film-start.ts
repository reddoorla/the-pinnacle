// The band film's still is its frame at 0:01 (filmStill in enhance.ts), so the
// film opens there. A visitor who presses play must start from the top of the
// film, or lose the soundtrack's first second. Only the first play rewinds, and
// only while the playhead is still at the fragment start: a seek the visitor
// made before pressing play is kept. Each listener removes itself.
//
// Pressed before the film's metadata is in, the playhead still reads 0 and the
// browser moves it to 0:01 afterwards, so the check waits for the metadata.

/** How close the playhead must be to the 0:01 still to count as untouched. */
const STILL_AT = 1;
const STILL_TOLERANCE = 0.25;

/**
 * Rewind every non-autoplay film on the page to 0 on its first play, unless
 * the visitor has moved the playhead off the still. Returns a cleanup that
 * removes the listeners. No film, or only autoplay loops, is a no-op.
 */
export function rewindFilmOnFirstPlay(root: ParentNode = document): () => void {
  const films = Array.from(root.querySelectorAll<HTMLVideoElement>("video:not([autoplay])"));
  const listeners = films.map((film) => {
    const rewind = () => {
      if (Math.abs(film.currentTime - STILL_AT) < STILL_TOLERANCE) film.currentTime = 0;
    };
    const onFirstPlay = () => {
      if (film.readyState < 1) film.addEventListener("loadedmetadata", rewind, { once: true });
      else rewind();
    };
    film.addEventListener("play", onFirstPlay, { once: true });
    return () => {
      film.removeEventListener("play", onFirstPlay);
      film.removeEventListener("loadedmetadata", rewind);
    };
  });
  return () => listeners.forEach((remove) => remove());
}
