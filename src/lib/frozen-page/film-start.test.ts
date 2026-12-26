import { describe, it, expect, afterEach } from "vitest";
import { rewindFilmOnFirstPlay } from "./film-start";

// MarkUp 12-17 (film finding): the band film's still is 0:01 (filmStill), so a
// visitor who presses play must start at the top of the film, not at 0:01.
// Only the first play rewinds; later plays, pauses and seeks are untouched.

let cleanup: (() => void) | undefined;

function mountFilm(): HTMLVideoElement {
  document.body.innerHTML =
    '<video src="https://x.cdn.prismic.io/a/film.mp4#t=1" playsinline="playsinline" controls="controls"></video>';
  const film = document.querySelector("video") as HTMLVideoElement;
  Object.defineProperty(film, "readyState", { value: 1, configurable: true });
  return film;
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
    film.dispatchEvent(new Event("play"));
    expect(film.currentTime).toBe(0);
  });

  it("a seek made before the first play is kept", () => {
    const film = mountFilm();
    cleanup = rewindFilmOnFirstPlay(document);
    film.currentTime = 40;
    film.dispatchEvent(new Event("play"));
    expect(film.currentTime).toBe(40);
  });

  it("rewinds every non-autoplay film on the page, not just the first", () => {
    document.body.innerHTML =
      '<video src="https://x/a.mp4#t=1"></video><video src="https://x/b.mp4#t=1"></video>';
    const [a, b] = Array.from(document.querySelectorAll("video")) as HTMLVideoElement[];
    for (const film of [a!, b!]) Object.defineProperty(film, "readyState", { value: 1 });
    cleanup = rewindFilmOnFirstPlay(document);
    a!.currentTime = 1;
    b!.currentTime = 1;
    a!.dispatchEvent(new Event("play"));
    b!.dispatchEvent(new Event("play"));
    expect(a!.currentTime).toBe(0);
    expect(b!.currentTime).toBe(0);
  });

  it("rewinds a film played before its metadata came, once the browser has put it on the still", () => {
    const film = mountFilm();
    cleanup = rewindFilmOnFirstPlay(document);
    let ready = 0;
    Object.defineProperty(film, "readyState", { get: () => ready });
    film.dispatchEvent(new Event("play"));
    ready = 1;
    film.currentTime = 1;
    film.dispatchEvent(new Event("loadedmetadata"));
    expect(film.currentTime).toBe(0);
    // Once: a source loaded again later is left where it opens.
    film.currentTime = 1;
    film.dispatchEvent(new Event("loadedmetadata"));
    expect(film.currentTime).toBe(1);
  });

  it("the cleanup also drops a rewind still waiting for the metadata", () => {
    const film = mountFilm();
    const stop = rewindFilmOnFirstPlay(document);
    Object.defineProperty(film, "readyState", { get: () => 0 });
    film.dispatchEvent(new Event("play"));
    stop();
    film.currentTime = 1;
    film.dispatchEvent(new Event("loadedmetadata"));
    expect(film.currentTime).toBe(1);
  });

  it("does nothing on a later play: a seek the visitor made is kept", () => {
    const film = mountFilm();
    cleanup = rewindFilmOnFirstPlay(document);
    film.currentTime = 1;
    film.dispatchEvent(new Event("play"));
    film.currentTime = 5;
    film.dispatchEvent(new Event("play"));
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
    film.dispatchEvent(new Event("play"));
    expect(film.currentTime).toBe(1);
  });
});
