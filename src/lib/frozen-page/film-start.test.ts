import { describe, it, expect, afterEach } from "vitest";
import { rewindFilmOnFirstPlay } from "./film-start";

// MarkUp 12-17 (film finding): the band film's still is 0:01 (filmStill), so a
// visitor who presses play must start at the top of the film, not at 0:01.
// Only the first play rewinds; later plays, pauses and seeks are untouched.

let cleanup: (() => void) | undefined;

/** jsdom never loads or plays a film: say how far it has loaded, and whether it is paused. */
function set(film: HTMLVideoElement, state: { readyState?: number; paused?: boolean }) {
  for (const [key, value] of Object.entries(state))
    Object.defineProperty(film, key, { value, configurable: true });
}

function mountFilm(): HTMLVideoElement {
  document.body.innerHTML =
    '<video src="https://x.cdn.prismic.io/a/film.mp4#t=1" playsinline="playsinline" controls="controls"></video>';
  const film = document.querySelector("video") as HTMLVideoElement;
  set(film, { readyState: 2, paused: true });
  return film;
}

/** Press play: the film stops being paused, then says so. */
function play(film: HTMLVideoElement) {
  set(film, { paused: false });
  film.dispatchEvent(new Event("play"));
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  document.body.innerHTML = "";
});

describe("rewindFilmOnFirstPlay", () => {
  it("rewinds the film to 0 on its first play", () => {
    const film = mountFilm();
    cleanup = rewindFilmOnFirstPlay(document);
    film.currentTime = 1;
    play(film);
    expect(film.currentTime).toBe(0);
  });

  it("a seek made before the first play is kept", () => {
    const film = mountFilm();
    cleanup = rewindFilmOnFirstPlay(document);
    film.currentTime = 40;
    play(film);
    expect(film.currentTime).toBe(40);
  });

  it("rewinds every non-autoplay film on the page, not just the first", () => {
    document.body.innerHTML =
      '<video src="https://x/a.mp4#t=1"></video><video src="https://x/b.mp4#t=1"></video>';
    const [a, b] = Array.from(document.querySelectorAll("video")) as HTMLVideoElement[];
    for (const film of [a!, b!]) set(film, { readyState: 2, paused: true });
    cleanup = rewindFilmOnFirstPlay(document);
    a!.currentTime = 1;
    b!.currentTime = 1;
    play(a!);
    play(b!);
    expect(a!.currentTime).toBe(0);
    expect(b!.currentTime).toBe(0);
  });

  it.each([0, 1])(
    "a play pressed at readyState %i rewinds once the first frame is in, as Safari jumps to the still only then",
    (readyState) => {
      const film = mountFilm();
      cleanup = rewindFilmOnFirstPlay(document);
      set(film, { readyState });
      play(film);
      film.dispatchEvent(new Event("loadedmetadata"));
      film.currentTime = 1;
      film.dispatchEvent(new Event("loadeddata"));
      expect(film.currentTime).toBe(0);
      // Once: a source loaded again later is left where it opens.
      film.currentTime = 1;
      film.dispatchEvent(new Event("loadeddata"));
      expect(film.currentTime).toBe(1);
    },
  );

  it("a film paused again before it loads keeps its still, and rewinds on the next play", () => {
    const film = mountFilm();
    cleanup = rewindFilmOnFirstPlay(document);
    set(film, { readyState: 0 });
    play(film);
    set(film, { readyState: 2, paused: true });
    film.currentTime = 1;
    film.dispatchEvent(new Event("loadeddata"));
    expect(film.currentTime).toBe(1);
    play(film);
    expect(film.currentTime).toBe(0);
  });

  it("the cleanup also drops a rewind still waiting for the film to load", () => {
    const film = mountFilm();
    const stop = rewindFilmOnFirstPlay(document);
    set(film, { readyState: 0 });
    play(film);
    stop();
    film.currentTime = 1;
    film.dispatchEvent(new Event("loadeddata"));
    expect(film.currentTime).toBe(1);
  });

  it.each([
    ["with its first frame in", 2],
    ["before its first frame", 0],
  ])("a film already playing when the page's scripts arrive rewinds, %s", (_, readyState) => {
    const film = mountFilm();
    set(film, { readyState, paused: false });
    film.currentTime = 1;
    cleanup = rewindFilmOnFirstPlay(document);
    film.dispatchEvent(new Event("loadeddata"));
    expect(film.currentTime).toBe(0);
  });

  it("does nothing on a later play: a seek the visitor made is kept", () => {
    const film = mountFilm();
    cleanup = rewindFilmOnFirstPlay(document);
    film.currentTime = 1;
    play(film);
    film.currentTime = 5;
    play(film);
    expect(film.currentTime).toBe(5);
  });

  it("is a no-op when the page has no film", () => {
    document.body.innerHTML = "<p>no video here</p>";
    cleanup = rewindFilmOnFirstPlay(document);
    expect(() => document.body.dispatchEvent(new Event("play"))).not.toThrow();
  });

  it("leaves an autoplay loop alone", () => {
    document.body.innerHTML = '<video src="https://x/loop.mp4" autoplay muted></video>';
    const loop = document.querySelector("video") as HTMLVideoElement;
    cleanup = rewindFilmOnFirstPlay(document);
    loop.currentTime = 2;
    loop.dispatchEvent(new Event("play"));
    expect(loop.currentTime).toBe(2);
  });

  it("the cleanup removes the listener before any play", () => {
    const film = mountFilm();
    const stop = rewindFilmOnFirstPlay(document);
    stop();
    film.currentTime = 1;
    play(film);
    expect(film.currentTime).toBe(1);
  });
});
