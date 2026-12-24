// A table on someone's own computer (the standalone app) runs the nightly job, its backup into
// Google Drive, by asking miniflare to trigger it at an address of miniflare's own. The launcher
// asked at /cdn-cgi/handler/scheduled; the miniflare the app ships with answers at
// /cdn-cgi/local/scheduled, so the request fell through to the app's own pages, nothing looked at
// the answer, and the job never ran (23 December 2026). This holds the two together: if miniflare
// moves the address again, this fails rather than the backups stopping quietly.
import { describe, expect, it } from "vitest";

const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string; existsSync(path: URL): boolean };
const read = (p: string) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("the nightly job on a table of one's own", () => {
  const run = read("local-server/run.mjs");
  const asked = /mf\.dispatchFetch\(`http:\/\/localhost(\/cdn-cgi\/[a-z/-]+)\?cron=/.exec(run)?.[1];

  it("is asked for at an address the installed miniflare answers", () => {
    expect(asked).toBeTruthy();
    const miniflare = read("node_modules/miniflare/dist/src/index.js");
    // The address is in miniflare's own code (its triggers for the handlers a Worker has)...
    expect(miniflare).toContain(asked!);
    // ...and it's the one for the scheduled handler.
    expect(asked).toMatch(/\/scheduled$/);
  });

  it("is counted as not run when the answer isn't a good one", () => {
    expect(run).toContain("if (!answer.ok) throw new Error(");
    // The app's own page answering (as it did at the old address) isn't the job running.
    expect(run).toContain('if ((answer.headers.get("Content-Type") ?? "").includes("text/html")) throw new Error(');
  });
});
