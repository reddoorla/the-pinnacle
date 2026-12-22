import { afterEach, describe, expect, it, vi } from "vitest";

import { GLIDE_CLASS, glideOnceLoaded } from "./glide";

const gliding = () => document.documentElement.classList.contains(GLIDE_CLASS);
/** Past the fonts promise and the frame after it. */
const settle = () => new Promise((r) => setTimeout(r, 40));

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

describe("glideOnceLoaded, on an address that names a section", () => {
  let undo = () => {};
  const aim = vi.fn();

  /** Starts the page up on `#map`, `top` px down, scrolled to `scrollY`. */
  function open({ scrollY = 0, top = 900, visit = "navigate" } = {}) {
    document.body.innerHTML = `<div id="map"></div>`;
    const map = document.getElementById("map")!;
    map.getBoundingClientRect = () => ({ top }) as DOMRect;
    map.scrollIntoView = aim;
    // jsdom matches no `:target` and lays nothing out.
    vi.spyOn(document, "querySelector").mockImplementation((q) => (q === ":target" ? map : null));
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(20000);
    vi.stubGlobal("scrollY", scrollY);
    Object.defineProperty(performance, "getEntriesByType", {
      value: () => [{ type: visit }],
      configurable: true,
    });
    readyState("interactive");
    undo = glideOnceLoaded();
  }
  const load = () => {
    window.dispatchEvent(new Event("load"));
    return settle();
  };

  afterEach(() => {
    undo();
    aim.mockReset();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(performance, "getEntriesByType");
    document.body.innerHTML = "";
  });

  it("aims once more when the page is in, at once and before the glide goes on", async () => {
    aim.mockImplementation(() => expect(gliding()).toBe(false));
    open();
    await settle();
    expect(aim).not.toHaveBeenCalled();
    await load();
    expect(aim).toHaveBeenCalledExactlyOnceWith({ behavior: "instant" });
    expect(gliding()).toBe(true);
  });

  it("aims when the browser had already jumped to the section", async () => {
    open({ scrollY: 5000, top: 0 });
    await load();
    expect(aim).toHaveBeenCalledOnce();
  });

  it.each(["wheel", "touchstart", "pointerdown", "keydown"])(
    "leaves the page to a visitor who has moved it (%s)",
    async (type) => {
      open();
      window.dispatchEvent(new Event(type));
      await load();
      expect(aim).not.toHaveBeenCalled();
      expect(gliding()).toBe(true);
    },
  );

  it("leaves a page that was scrolled away before this code arrived", async () => {
    open({ scrollY: 300, top: 900 });
    await load();
    expect(aim).not.toHaveBeenCalled();
  });

  it.each(["reload", "back_forward"])("leaves the place a %s restores", async (visit) => {
    open({ visit });
    await load();
    expect(aim).not.toHaveBeenCalled();
  });
});
