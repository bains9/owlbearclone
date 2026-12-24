// The dice tray's Hidden box (To GM, for players) forgot it was ticked whenever the Chat panel was
// taken down: opening Initiative, Tokens or any other panel, or closing the panel on a tablet to
// see the map. The GM came back to an unticked box, and the next roll went to everyone (23
// December 2026; seen in a browser, tabletop-work/code-pass-2026-12-23/measure/checks.mjs 4).
// It's now kept for as long as the page is open, room by room.
import { describe, expect, it } from "vitest";

const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string };
const tsx = fs.readFileSync(new URL("../src/client/ui/ChatPanel.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("the dice tray's Hidden box", () => {
  it("starts as it was left in this room, not unticked", () => {
    expect(tsx).toContain("const traySecret = new Map<string, boolean>();");
    expect(tsx).toContain("useState(() => traySecret.get(room.roomId) ?? false)");
    expect(tsx).not.toContain("const [secret, setSecret] = useState(false);");
  });

  it("remembers every change to it", () => {
    expect(tsx).toMatch(/const setSecret = \(on: boolean\) => \{\n\s*traySecret\.set\(room\.roomId, on\);\n\s*tickSecret\(on\);\n\s*\};/);
    // The box itself is as it was (test/hiddenRollBox.test.ts pins its look).
    expect(tsx).toContain("<input type=\"checkbox\" checked={secret} onChange={(e) => setSecret(e.currentTarget.checked)} />");
  });
});
