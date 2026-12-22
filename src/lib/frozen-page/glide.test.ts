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
  let target: Element | null;
  /** Where the page is: scrolled `scrollY` down, the section `top` px from the
   *  top of the screen, `height` px long. The section's scroll margin is 100. */
  const page = { scrollY: 0, top: 0, height: 0 };
  const aim = vi.fn();

  /** Starts the script, by default on a page the browser has already landed. */
  function open(at: Partial<typeof page> = {}, visit = "navigate") {
    Object.assign(page, { scrollY: 5000, top: 100, height: 20000 }, at);
    document.body.innerHTML = `<div id="map"></div>`;
    const map = document.getElementById("map")!;
    map.getBoundingClientRect = () => ({ top: page.top }) as DOMRect;
    map.scrollIntoView = aim;
    target = map;
    // jsdom matches no `:target` and lays nothing out.
    vi.spyOn(document, "querySelector").mockImplementation((q) =>
      q === ":target" ? target : null,
    );
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockImplementation(() => page.height);
    vi.spyOn(window, "scrollY", "get").mockImplementation(() => page.scrollY);
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      scrollMarginTop: "100px",
    } as CSSStyleDeclaration);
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
    Reflect.deleteProperty(performance, "getEntriesByType");
    Reflect.deleteProperty(document, "fonts");
    document.body.innerHTML = "";
  });

  it("aims once more when the page is in, at once and before the glide goes on", async () => {
    aim.mockImplementation(() => expect(gliding()).toBe(false));
    open();
    page.top = 231;
    await settle();
    expect(aim).not.toHaveBeenCalled();
    await load();
    expect(aim).toHaveBeenCalledExactlyOnceWith({ behavior: "instant" });
    expect(gliding()).toBe(true);
  });

  it("aims when the browser jumped only after the script started", async () => {
    open({ scrollY: 0, top: 5100 });
    Object.assign(page, { scrollY: 5000, top: 170 });
    await load();
    expect(aim).toHaveBeenCalledOnce();
  });

  it("aims when the first fonts had already moved the page a little", async () => {
    open({ top: 114 });
    page.top = 127;
    await load();
    expect(aim).toHaveBeenCalledOnce();
  });

  it.each([
    [-10, 1],
    [10, 0],
  ])("draws the line at half a screen (%ipx past it: %i aims)", async (past, aims) => {
    open();
    page.top = 100 + window.innerHeight / 2 + past;
    await load();
    expect(aim).toHaveBeenCalledTimes(aims);
  });

  it("counts the page's end as landed, for a section too near it to reach the top", async () => {
    open({ top: 500, height: 5000 + window.innerHeight });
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

  it("still listens to the visitor between the load event and the fonts", async () => {
    const arrive = slowFonts();
    open();
    await load();
    window.dispatchEvent(new Event("wheel"));
    arrive();
    await settle();
    expect(aim).not.toHaveBeenCalled();
  });

  it("leaves a visitor whom no input event gave away (voice control, a screen reader)", async () => {
    open();
    Object.assign(page, { scrollY: 0, top: 5100 });
    await load();
    expect(aim).not.toHaveBeenCalled();
  });

  it("leaves a page whose address has come to name another section", async () => {
    open();
    target = document.createElement("div");
    await load();
    expect(aim).not.toHaveBeenCalled();
  });

  it("leaves a page that was scrolled away before this code arrived", async () => {
    open({ top: 160 });
    await load();
    expect(aim).not.toHaveBeenCalled();
  });

  it.each(["reload", "back_forward"])("leaves the place a %s restores", async (visit) => {
    open({}, visit);
    await load();
    expect(aim).not.toHaveBeenCalled();
  });
});
