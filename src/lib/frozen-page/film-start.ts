// The band film's still is its frame at 0:01 (filmStill in enhance.ts), so the
// film opens there. A visitor who presses play must start from the top of the
// film, or lose the soundtrack's first second. Only the first play rewinds: the
// listener removes itself, so later plays, pauses and seeks are the visitor's.

/**
 * Rewind the page's non-autoplay film to 0 on its first play. Returns a
 * cleanup that removes the listener. No film, or only an autoplay loop, is a
 * no-op.
 */
export function rewindFilmOnFirstPlay(root: ParentNode = document): () => void {
  const film = root.querySelector<HTMLVideoElement>("video:not([autoplay])");
  if (!film) return () => {};

  const onFirstPlay = () => {
    film.removeEventListener("play", onFirstPlay);
    film.currentTime = 0;
  };
  film.addEventListener("play", onFirstPlay);
  return () => film.removeEventListener("play", onFirstPlay);
}
