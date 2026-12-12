// What the thing a GM installs is called, in one place: the installer's name, the folder it
// goes in, its shortcuts and its entry among the installed apps all come from here, so a new
// name is one change. (The data folder's name is settings.mjs's: a rename mustn't orphan
// anyone's rooms.)

export const PRODUCT = {
  name: "Tabletop",
  /** The command that starts it on Linux, and its folder's name there. */
  command: "tabletop",
  /** The installer's file name, before its version. */
  setup: "Tabletop-Setup",
  about: "A virtual tabletop for your game group, running on your own computer.",
};

/**
 * What a build is called: the day it was made (by the world's clock, UTC, so it reads the
 * same wherever it was built), as "2026.11.14", and the commit it was made from ("" when that
 * isn't known).
 */
export function stamp(now = new Date(), commit = "") {
  const version = `${now.getUTCFullYear()}.${now.getUTCMonth() + 1}.${now.getUTCDate()}`;
  const build = /^[0-9a-f]{7,40}$/.test(commit) ? commit.slice(0, 7) : "";
  return { version, build, label: build ? `${version} (${build})` : version };
}
