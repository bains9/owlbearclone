// The guide's chapters for a table that runs on its GM's own computer (local-server/): how to
// start it, share it, keep it, update it, and mend it there. They're shown only by such a
// table, and everything they name is checked against what the app and its launcher really
// have: a guide that names a button or an option that isn't there sends someone the wrong way
// at the worst moment.
import { describe, expect, it } from "vitest";
import { GUIDE, guideFor, type GuidePart, type GuideSection } from "../src/client/guide";

const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string; readdirSync(path: URL): string[] };
const read = (file: string) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

const OWN = "own-computer";
const chapters = GUIDE.filter((s) => s.only === OWN);
const added = GUIDE.filter((s) => !s.only).flatMap((s) => s.parts.filter((p) => p.only === OWN).map((p) => ({ section: s, part: p })));
const words = (p: GuidePart) => [p.title, ...p.steps, ...p.notes];
/** Everything those chapters and parts say. */
const said = [...chapters.flatMap((s) => [s.title, s.intro, ...s.parts.flatMap(words)]), ...added.flatMap((a) => words(a.part))];
const all = said.join("\n");
const marked = (re: RegExp) => [...new Set(said.flatMap((t) => [...t.matchAll(re)].map((m) => m[1])))];

describe("the guide, on a table that runs on its GM's own computer", () => {
  it("has a chapter on running it and a chapter on mending it, and a word in the chapters they touch", () => {
    expect(chapters.map((s) => s.id)).toEqual(["own-computer", "own-computer-problems"]);
    expect(chapters.every((s) => s.audience === "gm")).toBe(true);
    expect(chapters[0].parts.map((p) => p.title)).toEqual([
      "Start it and stop it",
      "Let the people in your house join",
      "Let players anywhere join",
      "Keep the same link every time",
      "Dungeon, the map maker",
      "Where your rooms are kept, and keeping a copy",
      "Get a newer version",
      "Change the GM password, the port, or who may join",
    ]);
    expect(chapters[1].parts.length).toBeGreaterThanOrEqual(12);
    for (const title of ["The window says NOT shared over the internet", "A player's link has stopped working"]) expect(chapters[1].parts.map((p) => p.title), title).toContain(title);
    expect(added.map((a) => a.section.id).sort()).toEqual(["backups", "gm-sign-in", "troubleshooting", "voice"]);
    // They sit before Troubleshooting, which stays last, and What's new stays first (tests elsewhere count its entries).
    expect(GUIDE[0].id).toBe("whats-new");
    expect(GUIDE.map((s) => s.id).slice(-3)).toEqual(["own-computer", "own-computer-problems", "troubleshooting"]);
  });

  it("is shown only there: every other table's guide is as it was", () => {
    const elsewhere = guideFor(false);
    expect(elsewhere.some((s) => s.only)).toBe(false);
    expect(elsewhere.flatMap((s) => s.parts).some((p) => p.only)).toBe(false);
    expect(elsewhere.map((s) => s.id)).toEqual(GUIDE.filter((s) => !s.only).map((s) => s.id));
    expect(JSON.stringify(elsewhere)).not.toMatch(/own computer|--setup|settings\.json|workerd/);
    // A section with nothing of this kind in it is the very same one, not a copy.
    const untouched = GUIDE.find((s) => s.id === "tokens")!;
    expect(elsewhere.find((s) => s.id === "tokens")).toBe(untouched);
    // On such a table, all of it.
    const here = guideFor(true);
    expect(here).toHaveLength(GUIDE.length);
    expect(here.flatMap((s) => s.parts)).toHaveLength(GUIDE.flatMap((s) => s.parts).length);
    // The page asks the server which it is, and the server only says so from the local server's own setting.
    const page = read("src/client/ui/GuidePage.tsx");
    expect(page).toContain("const GUIDE = guideFor(ownComputer);");
    expect(page).toContain(".then((me) => setOwnComputer(me.local === true))");
    expect(read("src/worker/index.ts")).toContain("...(env.LOCAL_SERVER ? { local: true } : {}),");
    expect(read("local-server/options.mjs")).toContain('LOCAL_SERVER: "yes",');
    for (const deployed of ["wrangler.jsonc", "local.example.jsonc"]) expect(read(deployed), deployed).not.toContain("LOCAL_SERVER");
  });

  it("names only buttons and boxes the app really has", () => {
    const ui = fs
      .readdirSync(new URL("../src/client/ui/", import.meta.url))
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => read(`src/client/ui/${f}`))
      .join("\n")
      .replace(/\s+/g, " ");
    const titles = new Set(GUIDE.map((s) => s.title));
    const labels = marked(/\*\*(.+?)\*\*/g);
    expect(labels.length).toBeGreaterThan(8);
    // A label the app shows, or the title of a chapter of this guide.
    expect(labels.filter((l) => !ui.includes(l) && !titles.has(l))).toEqual([]);
    for (const must of ["GM sign in", "Copy invite link", "Your rooms", "Dungeon", "From Dungeon", "Download backup", "Restore…", "Back up now", "Join voice"]) expect(labels, must).toContain(must);
  });

  it("points only at parts of the guide that exist", () => {
    const partTitles = new Set(GUIDE.flatMap((s) => s.parts.map((p) => p.title)));
    const quoted = marked(/"([A-Z][^"]{14,})"/g).filter((q) => !/^(Who can join your table\?|NOT shared over the internet|Windows protected your PC|Port 5231 is taken|The update feed isn't signed|Tabletop … is running)/.test(q));
    expect(quoted.filter((q) => !partTitles.has(q))).toEqual([]);
    expect(quoted).toContain("Let the people in your house join");
  });

  it("names only options the launcher takes, settings it reads, and folders it uses", () => {
    const launcher = read("local-server/run.mjs");
    const options = marked(/(--[a-z][a-z-]*)/g);
    expect(options.sort()).toEqual(["--dungeon-port", "--port", "--setup", "--update"]);
    for (const option of options) expect(launcher, option).toContain(`"${option}"`);
    // Settings the guide tells people to type are ones settings.json has, spelt as it spells them.
    const settings = read("local-server/settings.mjs");
    for (const key of marked(/\\?"(port|dungeonPort|updates)\\?"/g)) expect(settings, key).toMatch(new RegExp(`o\\.${key}\\b`));
    expect(all).toContain('`"updates": "off"`');
    expect(settings).toContain('o.updates === "off"');
    // The data folder, as each system has it, and the start scripts' names.
    expect(all).toContain("`%LOCALAPPDATA%\\Tabletop`");
    expect(all).toContain("`~/.local/share/tabletop`");
    expect(settings).toContain('export const DATA_FOLDER = "Tabletop";');
    expect(settings).toContain('join(env.XDG_DATA_HOME || join(home, ".local", "share"), DATA_FOLDER.toLowerCase())');
    const product = read("local-server/product.mjs");
    expect(product).toContain('name: "Tabletop",');
    expect(product).toContain('command: "tabletop",');
    expect(read("local-server/package.mjs")).toContain("writeFileSync(join(to, `${PRODUCT.name}.cmd`)");
    expect(read("local-server/linux/setup.sh")).toContain('dir="$HOME/.local/lib/$COMMAND"');
    // The ports it gives as examples are the ones a fresh copy really uses.
    expect(settings).toContain("port: 5230,");
    expect(all).toContain("5231 beside 5230");
  });

  it("quotes what the window and the installers really say", () => {
    const launcher = read("local-server/run.mjs");
    expect(read("local-server/settings.mjs")).toContain("Who can join your table?");
    expect(all).toContain('"Who can join your table?"');
    expect(all).not.toContain("Let your home network in?");
    // Sharing over the internet: the window's own words, the password's length, and the kind of link it is.
    const tunnel = read("local-server/tunnel.mjs");
    expect(tunnel).toContain("NOT shared over the internet: ");
    expect(all).toContain("NOT shared over the internet");
    // A link Cloudflare is slow to make: the guide says the window keeps trying, and what it says if it gives up.
    expect(tunnel).toContain("for a quarter of an hour, and shows the link here when it works.");
    expect(all).toContain("keeps trying for a quarter of an hour");
    expect(tunnel).toContain("The link still hadn't started answering after a quarter of an hour.");
    expect(all).toContain("the link still hadn't started answering after a quarter of an hour");
    expect(tunnel).toContain("The link for players has CHANGED.");
    expect(tunnel).toContain(".trycloudflare\\.com");
    expect(all).toContain("`trycloudflare.com`");
    expect(read("local-server/settings.mjs")).toContain("export const MIN_PASSWORD_INTERNET = 12;");
    expect(all).toMatch(/at least 12 characters/);
    expect(read("local-server/settings.mjs")).toContain("Do you have a web address of your own for it?");
    expect(all).toContain("a web address of your own");
    // And nothing says any more that players elsewhere can't join, or that voice can never work for them.
    expect(all).not.toMatch(/Players outside the house can't join this way\. For that/);
    expect(launcher).toContain("is running on this computer.");
    expect(launcher).toContain("is taken, and Dungeon would be there.");
    expect(all).toContain("is taken, and Dungeon would be there");
    expect(launcher).toContain('type u and press Enter here');
    expect(all).toMatch(/Type `u` in that window and press Enter/);
    expect(launcher).toContain('about \\"workerd\\"');
    expect(read("local-server/update.mjs")).toContain("The update feed isn't signed by the key this copy was built with");
    expect(read("local-server/windows/Setup.cs")).toContain('Name + "-setup.log"');
    expect(all).toContain("`Tabletop-setup.log`");
    expect(read("local-server/linux/setup.sh")).toContain("The runtime it carries does not run on this system");
    // And the launcher's window sends people to the chapter.
    expect(launcher).toContain("/guide#own-computer`");
    // Nothing in the chapters tells anyone to delete their rooms: a folder is renamed, never removed.
    expect(all).not.toMatch(/\bdelete the (data )?folder|\brm -rf\b|\bdel \/s/i);
    expect(all).toContain("Don't delete it.");
  });

  it("is written as the rest of the guide is: a part is steps and notes, each a sentence or two", () => {
    const parts: { where: GuideSection; part: GuidePart }[] = [...chapters.flatMap((s) => s.parts.map((part) => ({ where: s, part }))), ...added.map((a) => ({ where: a.section, part: a.part }))];
    for (const { where, part } of parts) {
      expect(part.steps.length + part.notes.length, `${where.id}: ${part.title}`).toBeGreaterThan(0);
      for (const line of [...part.steps, ...part.notes]) {
        expect(line.length, line).toBeLessThan(330);
        expect(line, line).not.toMatch(/\s{2,}|—| – /);
        expect(/[.!?:"`…]$/.test(line), line).toBe(true);
      }
    }
    // Part titles are one of a kind across the guide, on any table.
    const titles = guideFor(true).flatMap((s) => s.parts.map((p) => `${s.id}/${p.title}`));
    expect(new Set(titles).size).toBe(titles.length);
  });
});
