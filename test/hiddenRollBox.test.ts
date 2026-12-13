// The dice tray's Hidden (GM) and To GM (players) box, 1 December 2026: it read "Hidden" whether it
// was ticked or not, because its tick box was hidden (display: none), which also took it out of
// the keyboard's reach. Now the box shows, as on a monster's card, and ticked it turns amber.
import { describe, expect, it } from "vitest";
import { GUIDE } from "../src/client/guide";

const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string };
const read = (p: string) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

/** Every rule in styles.css whose selector list names `selector` exactly. */
function rules(css: string, selector: string): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    // Comments first: one can hold a comma.
    const selectors = m[1].replace(/\/\*[\s\S]*?\*\//g, "").split(",").map((s) => s.trim());
    if (selectors.includes(selector)) out.push(m[2]);
  }
  return out;
}

describe("the dice tray's Hidden box", () => {
  const css = read("src/client/styles.css");

  it("shows its tick box, so it says whether it's on, and Tab reaches it", () => {
    const box = rules(css, ".secret-toggle input").join("\n");
    expect(box).not.toMatch(/display:\s*none/);
    expect(box).not.toMatch(/visibility:\s*hidden/);
    expect(rules(css, ".secret-toggle:has(input:focus-visible)").join("\n")).toMatch(/outline:\s*2px solid var\(--accent\)/);
  });

  it("turns the amber of the scene preview when ticked, not a colour of its own", () => {
    const on = rules(css, ".secret-toggle.on").join("\n");
    expect(on).toContain("border-color: var(--warn)");
    expect(on).not.toMatch(/#b45fd6|180, 95, 214/);
    expect(rules(css, ".secret-toggle.on input").join("\n")).toContain("accent-color: var(--warn)");
  });

  it("is still a real tick box with the guide's names", () => {
    const tsx = read("src/client/ui/ChatPanel.tsx");
    expect(tsx).toMatch(/class=\{cx\("check", "secret-toggle", secret && "on"\)\}[\s\S]{0,200}<input type="checkbox" checked=\{secret\}/);
    expect(tsx).toContain('{gm ? "Hidden" : "To GM"}');
  });

  it("leads What's new", () => {
    const news = GUIDE.find((s) => s.id === "whats-new")!;
    expect(news.intro).toContain("The latest updates came out on 13 December 2026.");
    expect(news.parts[10].title).toBe("Hidden in the dice tray shows when it's ticked (1 December 2026)");
    expect(news.parts[10].steps.join(" ")).toContain("**To GM**");
  });
});
