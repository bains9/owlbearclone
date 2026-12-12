// The address links are made with. It's this page's own, except on the computer a home table
// runs on (local-server/): there the GM's page is at localhost, which on any other device means
// that device, so a link uses the address the server says the home network knows it by.

import { isLocalHost } from "../shared/table";

let home: string | null = null;

/** What the server said: where the home network opens this table, or null for a table that has no such address. */
export function setHomeAddress(address: string | null): void {
  home = address;
}

type Here = Pick<Location, "hostname" | "origin">;

/** What a link to this table starts with, for someone on another device. */
export function linkOrigin(here: Here = location): string {
  return home && isLocalHost(here.hostname) ? home : here.origin;
}

/** Whether a link made here opens on this computer alone: a table run on it that isn't shared. */
export function linksStayHere(here: Here = location): boolean {
  return isLocalHost(here.hostname) && !home;
}
