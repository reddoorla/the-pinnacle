import { afterEach, describe, expect, it, vi } from "vitest";

import { GLIDE_CLASS, glideOnceLoaded } from "./glide";

const gliding = () => document.documentElement.classList.contains(GLIDE_CLASS);
const settle = () => new Promise((r) => setTimeout(r));

/** jsdom has no `document.fonts`: a stand-in whose fonts arrive on demand. */
function slowFonts() {
  let arrive = () => {};
  const ready = new Promise<void>((r) => (arrive = r));
  Object.defineProperty(document, "fonts", { value: { ready }, configurable: true });
  return () => arrive();
}

function readyState(state: DocumentReadyState) {
  vi.spyOn(document, "readyState", "get").mockReturnValue(state);
}

describe("glideOnceLoaded", () => {
  let undo = () => {};
  afterEach(() => {
    undo();
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, "fonts");
  });

  it("waits for the load event, then for the fonts", async () => {
    const arrive = slowFonts();
    readyState("interactive");
    undo = glideOnceLoaded();
    await settle();
    expect(gliding()).toBe(false);
    window.dispatchEvent(new Event("load"));
    await settle();
    expect(gliding()).toBe(false);
    arrive();
    await settle();
    expect(gliding()).toBe(true);
  });

  it("does not turn on before the load event, fonts or no fonts", async () => {
    slowFonts()();
    readyState("interactive");
    undo = glideOnceLoaded();
    await settle();
    expect(gliding()).toBe(false);
  });

  it("turns on when the page had already loaded (arrived from another page)", async () => {
    readyState("complete");
    undo = glideOnceLoaded();
    await settle();
    expect(gliding()).toBe(true);
  });

  it("leaves nothing behind when the page goes, even with fonts on the way", async () => {
    const arrive = slowFonts();
    readyState("complete");
    glideOnceLoaded()();
    arrive();
    await settle();
    expect(gliding()).toBe(false);
  });
});
