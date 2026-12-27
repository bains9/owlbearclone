// Which picture the board shows for a map: its smaller copy, or the whole of it
// (src/client/room/mapPicture.ts; shared/mapSmall.ts says why there are two).
import { describe, expect, it } from "vitest";
import { GUIDE } from "../src/client/guide";
import { SMALL_SIDE } from "../src/shared/mapSmall";
import { UPLOAD_LIMITS, bigPictureNote } from "../src/client/pictureSize";
import { SmallCopies, lowMemory, mapSource, wholeAllowed, meanwhile } from "../src/client/room/mapPicture";

const { readFile } = (await import("node:" + "fs/promises")) as { readFile(p: URL, e: string): Promise<string> };
const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const settle = () => new Promise((r) => setTimeout(r, 10));

/** A 7200 x 7200 map on a 1600-pixel-wide view: fitting the whole map is a zoom of about 0.12. */
const big = { width: 7200, height: 7200, pixelRatio: 1, small: true as boolean | null, wholeAllowed: true, inSeason: false, showing: "small" as "small" | "whole" };

describe("which picture of a map the board shows", () => {
  it("is the map itself when it's no bigger than a smaller copy would be", () => {
    expect(mapSource({ ...big, width: 4096, height: 3000, zoom: 3, small: null })).toBe("whole");
  });

  it("is the smaller copy while the map is drawn no sharper than that copy is", () => {
    // The whole map on screen, and ordinary play: 4096 pixels of picture is plenty.
    expect(mapSource({ ...big, zoom: 0.12 })).toBe("small");
    expect(mapSource({ ...big, zoom: 0.5 })).toBe("small");
    // Up to a quarter past its own sharpness, so a small zoom doesn't fetch 200 MB.
    expect(mapSource({ ...big, zoom: 0.7 })).toBe("small");
  });

  it("is the whole map once someone zooms in past that", () => {
    expect(mapSource({ ...big, zoom: 0.72 })).toBe("whole");
    expect(mapSource({ ...big, zoom: 1 })).toBe("whole");
    // A sharper screen needs the whole picture sooner.
    expect(mapSource({ ...big, zoom: 0.4, pixelRatio: 2 })).toBe("whole");
  });

  it("doesn't flap at the edge: once on the whole map, it goes back only when the smaller copy is enough by itself", () => {
    expect(mapSource({ ...big, zoom: 0.65, showing: "whole" })).toBe("whole");
    expect(mapSource({ ...big, zoom: 0.56, showing: "whole" })).toBe("small");
  });

  it("is never the whole map on a device that mustn't open it, however far in", () => {
    expect(mapSource({ ...big, zoom: 3, wholeAllowed: false })).toBe("small");
  });

  it("is the whole map when there's no smaller copy yet, and waits to hear whether there is one", () => {
    expect(mapSource({ ...big, zoom: 0.12, small: false })).toBe("whole");
    expect(mapSource({ ...big, zoom: 0.12, small: null })).toBe("wait");
    // Even a device that mustn't open the whole map has to, when that's all there is.
    expect(mapSource({ ...big, zoom: 0.12, small: false, wholeAllowed: false })).toBe("whole");
  });

  it("is the smaller copy for a scene in season at any zoom: a seasonal picture is made hardly any sharper than that copy is", () => {
    // Zoomed right in, on a device that would open the whole map for a scene out of season.
    expect(mapSource({ ...big, zoom: 3, inSeason: true })).toBe("small");
    expect(mapSource({ ...big, zoom: 3, inSeason: true, showing: "whole" })).toBe("small");
    expect(mapSource({ ...big, zoom: 0.12, inSeason: true })).toBe("small");
  });

  it("waits to hear whether a scene in season has a smaller copy, and is the whole map when it has none", () => {
    expect(mapSource({ ...big, zoom: 3, inSeason: true, small: null })).toBe("wait");
    expect(mapSource({ ...big, zoom: 3, inSeason: true, small: false })).toBe("whole");
    // A map with no smaller copy to have is its own picture, in season or out.
    expect(mapSource({ ...big, width: 4096, height: 3000, zoom: 3, inSeason: true, small: null })).toBe("whole");
  });
});

describe("what stays on screen until the wanted picture has come", () => {
  it("is the smaller copy while the whole map is on its way, when the map has one", () => {
    expect(meanwhile("whole", { small: true, showing: "small" })).toBe("small");
    expect(meanwhile("whole", { small: false, showing: "small" })).toBe(null);
  });

  it("is the whole map this page has open while the smaller copy is on its way: the map never blinks off", () => {
    // A GM's page has just made the copy from the whole map it is showing, or someone zoomed back out.
    expect(meanwhile("small", { small: true, showing: "whole" })).toBe("whole");
  });

  it("is nothing when this page has neither open: the whole map is never fetched just to fill the wait", () => {
    expect(meanwhile("small", { small: true, showing: "small" })).toBe(null);
  });
});

describe("which devices open a whole big map", () => {
  it("is one with memory to spare, by what the browser says; a touch device that says nothing is taken to have little", () => {
    expect(lowMemory({ deviceMemory: 8, maxTouchPoints: 0 })).toBe(false);
    expect(lowMemory({ deviceMemory: 4, maxTouchPoints: 0 })).toBe(true);
    expect(lowMemory({ deviceMemory: 2, maxTouchPoints: 5 })).toBe(true);
    expect(lowMemory({ maxTouchPoints: 5 })).toBe(true);
    expect(lowMemory({ maxTouchPoints: 0 })).toBe(false);
    expect(lowMemory({})).toBe(false);
  });

  it("can be set either way on the device itself", () => {
    expect(wholeAllowed("auto", false)).toBe(true);
    expect(wholeAllowed("auto", true)).toBe(false);
    expect(wholeAllowed("on", true)).toBe(true);
    expect(wholeAllowed("off", false)).toBe(false);
  });
});

describe("knowing whether a map has a smaller copy", () => {
  it("asks the server once for each map, and tells whoever waited", async () => {
    const asked: string[] = [];
    const copies = new SmallCopies(async (url) => (asked.push(url), url.includes("has")));
    let told = 0;
    expect(copies.has("/api/files/r/has", () => told++)).toBeNull();
    expect(copies.has("/api/files/r/has", () => told++)).toBeNull();
    await settle();
    expect(told).toBe(2);
    expect(copies.has("/api/files/r/has", () => told++)).toBe(true);
    expect(copies.has("/api/files/r/none", () => told++)).toBeNull();
    await settle();
    expect(copies.has("/api/files/r/none", () => told++)).toBe(false);
    expect(asked).toEqual(["/api/files/r/has?small=1", "/api/files/r/none?small=1"]);
  });

  it("takes a failure to ask as none for now, and takes the GM's word once one is made", async () => {
    const copies = new SmallCopies(async () => {
      throw new Error("offline");
    });
    copies.has("/api/files/r/a", () => undefined);
    await settle();
    expect(copies.has("/api/files/r/a", () => undefined)).toBe(false);
    copies.made("/api/files/r/a");
    expect(copies.has("/api/files/r/a", () => undefined)).toBe(true);
  });
});

describe("the board and the page", () => {
  it("choose the picture by these rules, look again when the zoom settles, and let the whole map go", async () => {
    const board = await source("src/client/room/board.ts");
    expect(board).toContain("mapSource({");
    expect(board).toContain("this.mapZoomSettled()");
    expect(board).toContain("dropImage(");
  });

  it("lets a scene's pictures go once the board has moved to another scene", async () => {
    // Measured 2026-12-26: five scenes visited in turn left five smaller copies open, 65 to 80 MB each.
    const board = await source("src/client/room/board.ts");
    expect(board).toMatch(/if \(this\.mapUrl !== left\) \{\s*dropImage\(left\);\s*dropImage\(smallUrl\(left\)\);/);
  });

  it("only a GM's page makes a map's smaller copy, from the whole map it already has open", async () => {
    const board = await source("src/client/room/board.ts");
    expect(board).toMatch(/if \(this\.isGm && has === false\) this\.makeSmallCopy\(/);
    const make = await source("src/client/room/mapPicture.ts");
    expect(make).toContain('method: "PUT"');
    expect(make).toContain("createImageBitmap(whole, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: \"high\" })");
  });

  it("has the switch among a device's own settings", async () => {
    const page = await source("src/client/ui/RoomPage.tsx");
    expect(page).toContain("Sharp maps on this device");
    expect(page).toContain("room.setSharpMaps(");
  });
});

describe("the guide on very big maps", () => {
  const part = (section: string, title: string) => GUIDE.find((s) => s.id === section)!.parts.find((p) => p.title === title);
  const text = (p: { steps: string[]; notes: string[] } | undefined) => (p ? [...p.steps, ...p.notes].join("\n") : "");
  const thousands = (n: number) => n.toLocaleString("en-US");

  it("tells a GM about the smaller copy, who makes it, and the message a very big map brings", () => {
    const t = text(part("adding-maps", "Very big maps"));
    // The sizes are the code's own.
    expect(t).toContain(`${thousands(SMALL_SIDE)} pixels`);
    expect(t).toContain(`${thousands(UPLOAD_LIMITS.map.maxDim)} pixels`);
    expect(t).toMatch(/smaller copy/);
    expect(t).toMatch(/the first time/i);
    expect(t).toMatch(/season/);
    expect(t).toContain("**Sharp maps on this device**");
    // The message is the one the app gives: for a map the guide's size gets one, and one a little smaller doesn't.
    expect(bigPictureNote(6800, 6800)).not.toBeNull();
    expect(bigPictureNote(6700, 6700)).toBeNull();
    expect(t).toContain("6,800");
  });

  it("tells anyone how to keep to the smaller copy on their own device, in the app's own words", async () => {
    const t = text(part("phone-and-tablet", "If a very big map is slow, or closes the browser"));
    const page = await source("src/client/ui/RoomPage.tsx");
    for (const label of ["This device", "Sharp maps on this device", "Automatic", "Always, when zoomed in", "Never"]) {
      expect(t).toContain(`**${label}**`);
      expect(page).toContain(`>${label}<`);
    }
    expect(t).toContain("**Change your name or colour**");
  });

  it("no longer gives the map limit of before 16 November 2026", () => {
    expect(JSON.stringify(GUIDE.filter((s) => s.id !== "whats-new")).includes("6,144")).toBe(false);
  });
});
