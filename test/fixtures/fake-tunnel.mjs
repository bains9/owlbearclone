// Stands in for cloudflared in test/tunnel.test.ts, so starting and stopping the tunnel program
// can be tested without it and without the internet. FAKE_TUNNEL says what it does:
//   ok      prints cloudflared's banner with an address, then stays running
//   silent  stays running and says nothing
//   dies    says it couldn't get a tunnel, and stops with 1
//   refused says Cloudflare turned it down for asking too often (429), and stops with 1
//   token   says a connection is registered and stays running; stops with 3 unless the token
//           came in the environment and not among its arguments
const mode = process.env.FAKE_TUNNEL ?? "ok";
const say = (level, text) => process.stderr.write(`${new Date().toISOString().replace(/\.\d+Z$/, "Z")} ${level} ${text}\n`);
const stay = () => setInterval(() => undefined, 1000);

if (mode === "dies") {
  say("INF", "Requesting new quick Tunnel on trycloudflare.com...");
  say("ERR", "failed to request quick Tunnel: dial tcp: no such host");
  process.exit(1);
} else if (mode === "refused") {
  // As cloudflared 2026.12.2 said it on 2026-12-24, after about a dozen Quick Tunnels in two hours.
  say("INF", "Requesting new quick Tunnel on trycloudflare.com...");
  process.stderr.write("quick tunnel provisioning failed with status 429\n");
  process.exit(1);
} else if (mode === "silent") {
  stay();
} else if (mode === "token") {
  if (!process.env.TUNNEL_TOKEN || process.argv.includes("--token") || process.argv.some((a) => a === process.env.TUNNEL_TOKEN)) process.exit(3);
  say("INF", "Starting tunnel tunnelID=00000000-0000-0000-0000-000000000000");
  setTimeout(() => say("INF", "Registered tunnel connection connIndex=0 location=ewr14 protocol=quic"), 100);
  stay();
} else {
  say("INF", "Requesting new quick Tunnel on trycloudflare.com...");
  setTimeout(() => {
    say("INF", "+--------------------------------------------------------------------------------------------+");
    say("INF", "|  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |");
    say("INF", "|  https://fake-words-here.trycloudflare.com                                                 |");
    say("INF", "+--------------------------------------------------------------------------------------------+");
  }, 100);
  stay();
}
