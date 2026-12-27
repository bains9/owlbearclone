// A launcher that is made to exit at once, with its tunnel running, for test/tunnel.test.ts:
// it starts the stand-in tunnel program the way the launcher starts cloudflared, says the
// tunnel's process number, and exits as the runtime's own interrupt handler does (miniflare
// answers SIGINT, SIGTERM and SIGHUP by calling process.exit(130) straight away, before the
// launcher's own stop has run).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startTunnel } from "../../local-server/tunnel.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const t = await startTunnel({ exe: process.execPath, port: 5230, env: { TABLETOP_CLOUDFLARED_ARGS: JSON.stringify([join(here, "fake-tunnel.mjs")]), FAKE_TUNNEL: "ok" } });
process.stdout.write(String(t.pid));
process.exit(130);
