// @vitest-environment happy-dom
// The opening crawl on the page (23 December 2026): the screen everyone gets (ui/Crawl.tsx
// CrawlScreen: the heading, then the words, as plain words whatever is in them; Close for a player,
// Pause and Stop for everyone for the GM, nothing to press on a table display), the GM's window
// (CrawlDialog: a heading, the words, a campaign note's words, the look, the speed with its running time,
// Preview and Play for everyone), a note's words for it, and the guide. Its rules, the room's side
// and the page's state are in crawl.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, render, type Context, type FunctionComponent } from "preact";
import { act } from "preact/test-utils";
import { GUIDE } from "../src/client/guide";
import { RoomClient } from "../src/client/room/client";
import { loadCrawlDraft, noteWords, saveCrawlDraft, type CrawlShow } from "../src/client/crawl";
import { safeHtml } from "../src/client/safeHtml";
import { renderNote } from "../src/client/vaultRender";
import { CRAWL_TITLE, crawlMs, crawlTime } from "../src/shared/crawl";
import type { Player } from "../src/shared/types";

// The page's parts, loaded as the test runs, so the type check of the tests doesn't take in the whole app.
const ui = <T>(file: string) => import(/* @vite-ignore */ `../src/client/ui/${file}`) as Promise<T>;
const { CrawlScreen, CrawlDialog } = await ui<{ CrawlScreen: FunctionComponent; CrawlDialog: FunctionComponent }>("Crawl.tsx");
const { RoomContext } = await ui<{ RoomContext: Context<RoomClient | null> }>("common.tsx");

// The app's own files, by their path on disk: this page's URL isn't one Node's file reader takes.
const { readFile } = (await import("node:" + "fs/promises")) as { readFile(p: string, e: string): Promise<string> };
const { fileURLToPath } = (await import("node:" + "url")) as { fileURLToPath(u: string): string };
const { resolve } = (await import("node:" + "path")) as { resolve(...p: string[]): string };
const source = (path: string) => readFile(resolve(fileURLToPath(import.meta.url), "../..", path), "utf8").then((t) => t.replace(/\r\n/g, "\n"));

const RECAP = "The party crossed the river at dusk.\nNobody saw the boat.\n\nBy morning the bridge was gone.";
const ROOM = "AbCdEf123456";

let kept: Map<string, string>;
let el: HTMLElement;
beforeEach(() => {
  kept = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
  el = document.createElement("div");
  document.body.append(el);
});
afterEach(() => {
  act(() => render(null, el));
  el.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function aPage(role: Player["role"], display = false): RoomClient {
  const room = new RoomClient(ROOM, { uid: "user1abcdefg", name: "Ann", color: "#00ff00" }, display ? "key" : null);
  const me: Player = { connId: "c1", userId: "user1abcdefg", name: "Ann", color: "#00ff00", role, ...(display ? { display: true } : {}) };
  room.store.set({ me, players: [me] });
  return room;
}
const crawl = (over: Partial<CrawlShow> = {}): CrawlShow => ({ id: "crawl00001", title: CRAWL_TITLE, text: RECAP, speed: "medium", look: "lean", preview: false, still: false, at: 0, since: Date.now(), ...over });
const show = (room: RoomClient, what: FunctionComponent) => act(() => render(h(RoomContext.Provider, { value: room }, h(what, {})), el));
const button = (words: string) => Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.trim() === words);
const click = (b: Element | undefined) => act(() => void (b as HTMLElement).click());
const type = (field: Element | null, value: string) =>
  act(() => {
    (field as HTMLInputElement).value = value;
    field!.dispatchEvent(new Event("input", { bubbles: true }));
  });

// ---------------------------------------------------------------- the screen

describe("the screen everyone gets", () => {
  it("is nothing until there's a crawl, then the heading and each paragraph of the words, in order", () => {
    const room = aPage("player");
    show(room, CrawlScreen);
    expect(el.querySelector(".crawl")).toBeNull();
    act(() => room.store.set({ crawl: crawl() }));
    const screen = el.querySelector(".crawl")!;
    expect(screen.getAttribute("role")).toBe("dialog");
    expect(screen.getAttribute("aria-label")).toBe("Opening crawl: Last time…");
    expect(screen.querySelector(".crawl-title")!.textContent).toBe("Last time…");
    expect(Array.from(screen.querySelectorAll(".crawl-words p")).map((p) => p.textContent)).toEqual(["The party crossed the river at dusk.\nNobody saw the boat.", "By morning the bridge was gone."]);
  });

  it("puts the words on a leaning page or a flat one, as the GM picked", async () => {
    const room = aPage("player");
    show(room, CrawlScreen);
    act(() => room.store.set({ crawl: crawl({ look: "lean" }) }));
    expect(el.querySelector(".crawl")!.classList.contains("lean")).toBe(true);
    // The words are on the page that leans, which is inside what fades them out.
    expect(el.querySelector(".crawl-lens > .crawl-plane > .crawl-words")).not.toBeNull();
    act(() => room.store.set({ crawl: crawl({ id: "crawl00002", look: "flat" }) }));
    expect(el.querySelector(".crawl")!.classList.contains("lean")).toBe(false);
    expect(el.querySelector(".crawl-lens > .crawl-plane > .crawl-words")).not.toBeNull();
    // Leaning is a tip back from the bottom edge towards a horizon above the screen; flat has no tip.
    const css = await source("src/client/styles.css");
    expect(css).toMatch(/\n\.crawl\.lean \.crawl-plane \{\s*transform-origin: 50% 100%;\s*transform: rotateX\(32deg\);\s*\}/);
    expect(css).toMatch(/\n\.crawl\.lean \.crawl-lens \{\s*perspective: 78vh;\s*perspective-origin: 50% 100%;/);
    expect(css).not.toMatch(/\n\.crawl-plane \{[^}]*transform/);
    // Either way the words travel the length of their page in the same time.
    expect(css).toContain("transform: translateY(calc(-100% - var(--crawl-reach)));");
  });

  it("shows the words as words, whatever is in them: nothing in a crawl is ever read as HTML", async () => {
    const room = aPage("player");
    show(room, CrawlScreen);
    act(() => room.store.set({ crawl: crawl({ title: "<img src=x onerror=alert(1)>", text: '<script>alert(1)</script>\n\n<b>bold</b> & <a href="https://example.com">a link</a>' }) }));
    expect(el.querySelector(".crawl script, .crawl img, .crawl b, .crawl a")).toBeNull();
    expect(el.querySelector(".crawl-title")!.textContent).toBe("<img src=x onerror=alert(1)>");
    expect(el.querySelector(".crawl-words")!.textContent).toContain("<script>alert(1)</script>");
    expect(await source("src/client/ui/Crawl.tsx")).not.toContain("dangerouslySetInnerHTML");
  });

  it("gives a player one thing to press: Close, for their own screen only", () => {
    const room = aPage("player");
    const close = vi.spyOn(room, "closeCrawl");
    show(room, CrawlScreen);
    act(() => room.store.set({ crawl: crawl() }));
    expect(Array.from(el.querySelectorAll(".crawl button")).map((b) => b.textContent?.trim())).toEqual(["Close"]);
    expect(button("Close")!.title).toBe("Close it on your screen. Everyone else's carries on.");
    click(button("Close"));
    expect(close).toHaveBeenCalledTimes(1);
    expect(el.querySelector(".crawl")).toBeNull();
  });

  it("closes for a player on Escape too, and keeps the keys from the room underneath", () => {
    const room = aPage("player");
    show(room, CrawlScreen);
    act(() => room.store.set({ crawl: crawl() }));
    const under: string[] = [];
    const listen = (e: KeyboardEvent) => void under.push(e.key);
    window.addEventListener("keydown", listen);
    act(() => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "v", bubbles: true })));
    expect(el.querySelector(".crawl")).not.toBeNull();
    act(() => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    window.removeEventListener("keydown", listen);
    expect(el.querySelector(".crawl")).toBeNull();
    expect(under).toEqual([]);
  });

  it("tells a player when the GM has paused it", () => {
    const room = aPage("player");
    show(room, CrawlScreen);
    act(() => room.store.set({ crawl: crawl() }));
    expect(el.querySelector(".crawl")!.classList.contains("paused")).toBe(false);
    expect(el.textContent).not.toContain("Paused by the GM");
    act(() => room.store.set({ crawl: crawl({ at: 8_000, since: null }) }));
    expect(el.querySelector(".crawl")!.classList.contains("paused")).toBe(true);
    expect(el.querySelector(".crawl-note")!.textContent).toBe("Paused by the GM");
  });

  it("gives the GM Pause and Stop for everyone, and says it's playing for everyone and how long is left", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-23T19:00:00Z"));
    const room = aPage("gm");
    const pause = vi.spyOn(room, "pauseCrawl");
    const resume = vi.spyOn(room, "resumeCrawl");
    const stop = vi.spyOn(room, "stopCrawl");
    show(room, CrawlScreen);
    act(() => room.store.set({ crawl: crawl() }));
    const total = crawlMs(RECAP, "medium");
    const left = (ms: number) => `${Math.floor(Math.ceil(ms / 1000) / 60)}:${String(Math.ceil(ms / 1000) % 60).padStart(2, "0")} left`;
    expect(el.querySelector(".crawl-bar-state")!.textContent).toBe(`Playing for everyone · ${left(total)}`);
    expect(Array.from(el.querySelectorAll(".crawl button")).map((b) => b.textContent?.trim())).toEqual(["Pause", "Stop for everyone"]);
    // The time left counts down.
    act(() => void vi.advanceTimersByTime(10_000));
    expect(el.querySelector(".crawl-bar-state")!.textContent).toBe(`Playing for everyone · ${left(total - 10_000)}`);
    click(button("Pause"));
    expect(pause).toHaveBeenCalledTimes(1);
    expect(el.querySelector(".crawl-bar-state")!.textContent).toContain("Paused for everyone");
    click(button("Resume"));
    expect(resume).toHaveBeenCalledTimes(1);
    click(button("Stop for everyone"));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(el.querySelector(".crawl")).toBeNull();
  });

  it("marks the GM's preview as theirs alone, with Close preview in place of Stop for everyone", () => {
    const room = aPage("gm");
    const stop = vi.spyOn(room, "stopCrawl");
    show(room, CrawlScreen);
    act(() => room.store.set({ crawl: crawl({ id: "preview", preview: true }) }));
    expect(el.querySelector(".crawl")!.classList.contains("preview")).toBe(true);
    expect(el.querySelector(".crawl-bar-state")!.textContent).toContain("Preview: only you see this");
    expect(Array.from(el.querySelectorAll(".crawl button")).map((b) => b.textContent?.trim())).toEqual(["Pause", "Close preview"]);
    // Escape closes a preview; the real one takes Stop for everyone.
    act(() => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(stop).toHaveBeenCalledTimes(1);
    act(() => room.store.set({ crawl: crawl() }));
    act(() => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(el.querySelector(".crawl")).not.toBeNull();
  });

  it("has nothing to press on a table display, and lets nothing through to it", () => {
    const room = aPage("player", true);
    show(room, CrawlScreen);
    act(() => room.store.set({ crawl: crawl() }));
    expect(el.querySelector(".crawl")!.classList.contains("on-display")).toBe(true);
    expect(el.querySelectorAll(".crawl button")).toHaveLength(0);
  });

  it("starts each page where the crawl is: at its start, part-way in for one that's been running, and held where it's paused", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-23T19:00:00Z"));
    const room = aPage("player");
    show(room, CrawlScreen);
    const at = () => (el.querySelector(".crawl-stage") as HTMLElement).style.getPropertyValue("--at");
    act(() => room.store.set({ crawl: crawl() }));
    expect(at()).toBe("0ms");
    act(() => room.store.set({ crawl: crawl({ at: 4_000, since: Date.now() - 2_500 }) }));
    expect(at()).toBe("6500ms");
    act(() => room.store.set({ crawl: crawl({ at: 9_000, since: null }) }));
    expect(at()).toBe("9000ms");
    // How long the words take is the same on every screen: it's set from the words and the speed.
    expect((el.querySelector(".crawl-stage") as HTMLElement).style.getPropertyValue("--total")).toBe(`${crawlMs(RECAP, "medium")}ms`);
  });

  it("is a still page with reduced motion: the same heading and words, to scroll, and Close", () => {
    const room = aPage("player");
    show(room, CrawlScreen);
    act(() => room.store.set({ crawl: crawl({ still: true, look: "lean" }) }));
    const screen = el.querySelector(".crawl")!;
    expect(screen.classList.contains("still")).toBe(true);
    // A still page doesn't lean, whatever was picked.
    expect(screen.classList.contains("lean")).toBe(false);
    expect(screen.querySelector(".crawl-title")!.textContent).toBe("Last time…");
    expect(screen.querySelectorAll(".crawl-words p")).toHaveLength(2);
    expect(button("Close")).toBeTruthy();
  });

  it("is on every page in a room, over everything but a natural 20, and on the table display", async () => {
    const page = await source("src/client/ui/RoomPage.tsx");
    expect(page).toMatch(/<Guard name="the opening crawl">\s*<CrawlScreen \/>\s*<\/Guard>\s*\{\/\* A natural 20/);
    const display = await source("src/client/ui/TableDisplay.tsx");
    expect(display).toContain("{hasHello && <CrawlScreen />}");
    const css = await source("src/client/styles.css");
    const z = (rule: string) => Number(new RegExp(`\\n\\.${rule} \\{[^}]*?z-index: (\\d+);`).exec(css)![1]);
    expect(z("crawl")).toBeGreaterThan(z("modal-backdrop"));
    expect(z("crawl")).toBeLessThan(z("crit-splash"));
  });
});

// ---------------------------------------------------------------- a note's words

describe("a campaign note's words for the crawl", () => {
  const NOTE = [
    "---",
    "session: 12",
    "tags: [recap]",
    "---",
    "# Session 12",
    "",
    "The party crossed the **river** at dusk, with [[Hanna the Ferrywoman|Hanna]].",
    "Nobody saw the boat. %% she was paid by the Red Sash %%",
    "",
    "> [!secret] For me",
    "> The boat was stolen.",
    "",
    "- A bridge, gone",
    "- A debt, unpaid",
    "",
    "![[map.png]]",
    "",
    "> [!quote] The ferrywoman",
    "> Mind the current.",
  ].join("\n");
  const index = { notes: [{ vault: "V", path: "People/Hanna the Ferrywoman.md", title: "Hanna the Ferrywoman", size: 10 }], files: [{ vault: "V", path: "map.png", hash: "a".repeat(64), mime: "image/png", bytes: 10 }] };
  const words = () => noteWords(safeHtml(renderNote(NOTE, "Sessions/Session 12.md", index)));

  it("are what a handout of the whole note would show, as plain words in paragraphs", () => {
    expect(words()).toBe(
      ["Session 12", "The party crossed the river at dusk, with Hanna.\nNobody saw the boat.", "A bridge, gone", "A debt, unpaid", "The ferrywoman", "Mind the current."].join("\n\n"),
    );
  });

  it("never have the GM's own callouts, the note's properties, its comments or its pictures", () => {
    const got = words();
    for (const secret of ["stolen", "For me", "session", "recap", "Red Sash", "map", "png"]) expect(got).not.toContain(secret);
  });

  it("are read from the note as Campaign notes shows it, not by a second reader", async () => {
    const win = await source("src/client/ui/Crawl.tsx");
    expect(win).toContain("noteWords(safeHtml(renderNote(body, at.path, part)))");
    expect(win).toContain("fetchNote(at.vault, at.path)");
    expect(win).toContain("searchVault(");
    const panel = await source("src/client/ui/NotesPanel.tsx");
    // From the open note: the part picked, or all of it, as for Show to players.
    expect(panel).toContain("room.store.set({ crawlEdit: { text: noteWords(picked ?? el.innerHTML), from: title } })");
  });

  it("aren't cut short: a long note comes whole, and the window says how much is too much", () => {
    const long = Array.from({ length: 120 }, (_, i) => `Paragraph ${i} of a very long recap, well past what a crawl holds.`).join("\n\n");
    expect(noteWords(safeHtml(renderNote(long, "Long.md", { notes: [], files: [] }))).length).toBeGreaterThan(4000);
  });
});

// ---------------------------------------------------------------- the GM's window

describe("the GM's window", () => {
  const open = (room: RoomClient, edit: { text?: string; from?: string } = {}) => {
    show(room, CrawlDialog);
    act(() => room.store.set({ crawlEdit: edit }));
  };
  const heading = () => el.querySelector<HTMLInputElement>('input[aria-label="Heading"]')!;
  const box = () => el.querySelector<HTMLTextAreaElement>("textarea")!;

  const speed = () => el.querySelector('[aria-label="Speed"]')!;
  const looks = () => el.querySelector('[aria-label="Look"]')!;
  const pick = (group: Element, words: string) => click(Array.from(group.querySelectorAll(".seg-btn")).find((b) => b.textContent === words));

  it("is the GM's only, and opens on a heading of Last time…, an empty box, Leaning and Medium", () => {
    const player = aPage("player");
    show(player, CrawlDialog);
    act(() => player.store.set({ crawlEdit: {} }));
    expect(el.querySelector(".modal")).toBeNull();
    act(() => render(null, el));
    open(aPage("gm"));
    expect(el.querySelector(".modal")!.getAttribute("aria-label")).toBe("Opening crawl");
    expect(heading().value).toBe("Last time…");
    expect(heading().maxLength).toBe(60);
    expect(box().value).toBe("");
    expect(speed().querySelector(".seg-btn.active")!.textContent).toBe("Medium");
    expect(Array.from(speed().querySelectorAll(".seg-btn")).map((b) => b.textContent)).toEqual(["Slow", "Medium", "Fast"]);
    expect(looks().querySelector(".seg-btn.active")!.textContent).toBe("Leaning");
    expect(Array.from(looks().querySelectorAll(".seg-btn")).map((b) => b.textContent)).toEqual(["Leaning", "Flat"]);
    expect(el.textContent).toContain("0 of 4,000 characters");
    expect(el.textContent).toContain("Only these words go to the players. A blank line starts a new paragraph.");
    // Nothing to play yet.
    expect(button("Preview")!.disabled).toBe(true);
    expect(button("Play for everyone")!.disabled).toBe(true);
  });

  it("says how long it will run before Play is pressed, for the words and the speed picked", () => {
    open(aPage("gm"));
    type(box(), RECAP);
    expect(el.textContent).toContain(`${RECAP.length} of 4,000 characters`);
    expect(el.querySelector(".crawl-runs")!.textContent).toBe(`Runs ${crawlTime(crawlMs(RECAP, "medium"))}`);
    pick(speed(), "Slow");
    expect(el.querySelector(".crawl-runs")!.textContent).toBe(`Runs ${crawlTime(crawlMs(RECAP, "slow"))}`);
    expect(speed().querySelector(".seg-btn.active")!.getAttribute("aria-pressed")).toBe("true");
    // The look changes how it goes up the screen, not how long it takes.
    pick(looks(), "Flat");
    expect(looks().querySelector(".seg-btn.active")!.textContent).toBe("Flat");
    expect(looks().querySelector(".seg-btn.active")!.getAttribute("aria-pressed")).toBe("true");
    expect(el.querySelector(".crawl-runs")!.textContent).toBe(`Runs ${crawlTime(crawlMs(RECAP, "slow"))}`);
  });

  it("Preview plays it for the GM alone and keeps the window; Play for everyone sends it and closes the window", () => {
    const room = aPage("gm");
    const preview = vi.spyOn(room, "previewCrawl").mockImplementation(() => undefined);
    const play = vi.spyOn(room, "playCrawl").mockReturnValue(true);
    open(room);
    type(heading(), "The Thaw");
    type(box(), RECAP);
    click(button("Preview"));
    expect(preview).toHaveBeenCalledWith("The Thaw", RECAP, "medium", "lean");
    pick(looks(), "Flat");
    click(button("Preview"));
    expect(preview).toHaveBeenLastCalledWith("The Thaw", RECAP, "medium", "flat");
    expect(play).not.toHaveBeenCalled();
    expect(el.querySelector(".modal")).not.toBeNull();
    click(button("Play for everyone"));
    expect(play).toHaveBeenCalledWith("The Thaw", RECAP, "medium", "flat");
    expect(room.state.crawlEdit).toBeNull();
    expect(el.querySelector(".modal")).toBeNull();
  });

  it("stays open when it couldn't be sent, so the words aren't lost", () => {
    const room = aPage("gm");
    vi.spyOn(room, "playCrawl").mockReturnValue(false);
    open(room);
    type(box(), RECAP);
    click(button("Play for everyone"));
    expect(el.querySelector(".modal")).not.toBeNull();
    expect(box().value).toBe(RECAP);
  });

  it("keeps the heading, the words, the look and the speed on the device for the room, for the night of the game", () => {
    const room = aPage("gm");
    open(room);
    type(heading(), "The Thaw");
    type(box(), RECAP);
    pick(speed(), "Fast");
    pick(looks(), "Flat");
    expect(loadCrawlDraft(ROOM)).toEqual({ title: "The Thaw", text: RECAP, speed: "fast", look: "flat" });
    // Closed and opened again, another day.
    act(() => room.store.set({ crawlEdit: null }));
    act(() => room.store.set({ crawlEdit: {} }));
    expect(heading().value).toBe("The Thaw");
    expect(box().value).toBe(RECAP);
    expect(speed().querySelector(".seg-btn.active")!.textContent).toBe("Fast");
    expect(looks().querySelector(".seg-btn.active")!.textContent).toBe("Flat");
    // Another room's is its own; and what isn't a draft is none.
    expect(loadCrawlDraft("ZyXwVu987654")).toEqual({ title: "Last time…", text: "", speed: "medium", look: "lean" });
    kept.set(`tabletop-crawl:${ROOM}`, "{not json");
    expect(loadCrawlDraft(ROOM)).toEqual({ title: "Last time…", text: "", speed: "medium", look: "lean" });
    kept.set(`tabletop-crawl:${ROOM}`, JSON.stringify({ title: 4, text: ["x"], speed: "warp", look: "sideways" }));
    expect(loadCrawlDraft(ROOM)).toEqual({ title: "Last time…", text: "", speed: "medium", look: "lean" });
  });

  it("won't play more than 4,000 characters, and says how many too many rather than cutting them", () => {
    const room = aPage("gm");
    const play = vi.spyOn(room, "playCrawl").mockReturnValue(true);
    open(room);
    type(box(), "x".repeat(4312));
    expect(el.textContent).toContain("4,312 of 4,000 characters");
    expect(el.querySelector(".crawl-over")!.textContent).toBe("That's 312 too many. Shorten the words to play it.");
    expect(button("Play for everyone")!.disabled).toBe(true);
    expect(button("Preview")!.disabled).toBe(true);
    expect(box().value).toHaveLength(4312);
    type(box(), "x".repeat(4000));
    expect(el.querySelector(".crawl-over")).toBeNull();
    expect(button("Play for everyone")!.disabled).toBe(false);
    expect(play).not.toHaveBeenCalled();
  });

  it("opened from a note, starts with that note's words, and can put back what was there", () => {
    saveCrawlDraft(ROOM, { title: "The Thaw", text: "What I wrote on Tuesday.", speed: "slow", look: "lean" });
    const room = aPage("gm");
    open(room, { text: RECAP, from: "Session 12" });
    expect(box().value).toBe(RECAP);
    expect(heading().value).toBe("The Thaw");
    expect(el.querySelector(".crawl-from")!.textContent).toContain("The words of “Session 12” are in the box, without your own callouts and properties.");
    click(button("Put back what was there"));
    expect(box().value).toBe("What I wrote on Tuesday.");
    expect(el.querySelector(".crawl-from")).toBeNull();
  });

  it("offers a note's words only to a GM who has notes in Table", () => {
    const room = aPage("gm");
    open(room);
    expect(el.querySelector('input[aria-label="Find a note to take the words from"]')).toBeNull();
    act(() => room.store.set({ vault: { vaults: [{ name: "V", importedAt: 1, notes: 1 }], notes: [{ vault: "V", path: "Session 12.md", title: "Session 12", size: 10 }], files: [] } }));
    expect(el.querySelector('input[aria-label="Find a note to take the words from"]')).not.toBeNull();
  });

  it("is opened from More in the top bar and from the note open in Campaign notes, by the GM", async () => {
    const page = await source("src/client/ui/RoomPage.tsx");
    expect(page).toMatch(/\{props\.gm && \(\s*<button class="more-item" role="menuitem" onClick=\{pick\(props\.onCrawl\)\}>\s*<Clapperboard size=\{16\} \/> Opening crawl\s*<\/button>\s*\)\}/);
    expect(page).toContain("onCrawl={() => room.store.set({ crawlEdit: {} })}");
    expect(page).toContain("<CrawlDialog />");
    const panel = await source("src/client/ui/NotesPanel.tsx");
    expect(panel).toMatch(/<Clapperboard size=\{14\} \/> Opening crawl/);
  });
});

// ---------------------------------------------------------------- the guide

describe("the guide", () => {
  const all = (p: { steps: string[]; notes: string[] }) => [...p.steps, ...p.notes].join("\n");

  it("leads What's new with it", () => {
    const news = GUIDE.find((s) => s.id === "whats-new")!;
    expect(news.intro).toContain("The latest updates came out on 23 December 2026.");
    expect(news.parts[0].title).toBe("GM: an opening crawl for session night (23 December 2026)");
    const words = all(news.parts[0]);
    for (const w of ["**More**", "**Opening crawl**", "**Heading**", "**Words**", "**Leaning**", "**Flat**", "**Preview**", "**Play for everyone**", "**Pause**", "**Stop for everyone**", "**Close**", "4,000", "joins", "no sound"]) expect(words).toContain(w);
  });

  it("has a part of its own in Campaign notes, naming everything as the window and the screen do", async () => {
    const part = GUIDE.find((s) => s.id === "campaign-notes")!.parts.find((p) => p.title === "An opening crawl for session night")!;
    const words = all(part);
    const win = await source("src/client/ui/Crawl.tsx");
    const shared = await source("src/shared/crawl.ts");
    // Every label it quotes is one the app shows.
    const labels = [...words.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1]);
    const elsewhere = ["More", "Campaign notes", "Sound", "Show to players", "Handouts"];
    for (const label of labels) {
      if (elsewhere.includes(label)) continue;
      expect(win.includes(label) || shared.includes(`"${label}"`), label).toBe(true);
    }
    for (const w of ["**Opening crawl**", "**Heading**", "**Words**", "**Take the words from a note**", "**Look**", "**Leaning**", "**Flat**", "**Slow**", "**Medium**", "**Fast**", "**Runs**", "**Preview**", "**Play for everyone**", "**Pause**", "**Resume**", "**Stop for everyone**", "**Close**", "**Close preview**", "**Put back what was there**"]) {
      expect(words).toContain(w);
    }
    // What it promises: only the words in the box go, nothing is kept, and who doesn't see it.
    for (const w of ["4,000 characters", "Only the words in the box", "your own callouts", "joins after", "reduced motion", "table display", "no sound", "this device", "same time"]) expect(words).toContain(w);
  });

  it("tells players what it is and how to close it", () => {
    const around = GUIDE.find((s) => s.id === "finding-your-way-around")!;
    const part = around.parts.find((p) => p.title === "When the GM plays an opening crawl")!;
    const words = all(part);
    for (const w of ["**Close**", "Esc", "**Paused by the GM**", "reduced motion"]) expect(words).toContain(w);
  });
});
