// Keeps this process to this computer. The app itself is served by the runtime, a separate
// program, on the port and address it's given. But miniflare, which starts the runtime, also
// opens a helper server in this process for the runtime to call, and opens it on the same
// address: shared with a home network, that helper would list the rooms' files and write
// temporary ones for any device that found its port, without a password. Only the runtime,
// on this computer, has any business with it.

import { Server } from "node:net";

const HERE = "127.0.0.1";

/** listen()'s arguments with the address made this computer's own. Pipes and the like, which have no address, are left alone. */
export function onlyHere(args) {
  const [first, ...rest] = args;
  if (first !== null && typeof first === "object") return "port" in first ? [{ ...first, host: HERE }, ...rest] : args;
  if (typeof first === "string" && !/^\d+$/.test(first)) return args;
  // listen(), listen(callback), listen(port, [host], [backlog], [callback])
  const ported = first === undefined || typeof first === "function" ? [0, ...args.filter((a) => a !== undefined)] : args;
  const [port, ...more] = ported;
  return [port, HERE, ...(typeof more[0] === "string" || more[0] == null ? more.slice(1) : more)];
}

/** From here on, no server this process opens can be reached from another computer. */
export function listenOnlyHere() {
  const listen = Server.prototype.listen;
  if (listen.onlyHere) return;
  Server.prototype.listen = Object.assign(
    function (...args) {
      return listen.apply(this, onlyHere(args));
    },
    { onlyHere: true },
  );
}
