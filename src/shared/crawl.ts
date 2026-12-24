// The opening crawl (23 December 2026): the GM's "last time…" for session night. A heading, then the
// GM's own words scrolling slowly up everyone's screen, from one of their campaign notes or typed in.
// The room only passes it on (worker/room.ts): it's never kept, so whoever joins later doesn't get
// it. Its words are plain text, never HTML, and only the words the GM sent: nothing else of a note.
//
// How long it runs depends only on the words and the speed, never on the screen: every page takes
// the same time, so the GM is told the running time before playing it, and a pause holds everyone
// at the same place.

export const CRAWL_LIMITS = {
  /** The words, in characters. */
  text: 4000,
  /** The heading. */
  title: 60,
} as const;

/** The heading when the GM gives none. */
export const CRAWL_TITLE = "Last time…";

export type CrawlSpeed = "slow" | "medium" | "fast";

/**
 * The speeds, by the characters a second that come up the screen: Medium is about 130 words a
 * minute, an easy pace to read along with or to read aloud to.
 */
export const CRAWL_SPEEDS: readonly { id: CrawlSpeed; label: string; rate: number }[] = [
  { id: "slow", label: "Slow", rate: 9 },
  { id: "medium", label: "Medium", rate: 13 },
  { id: "fast", label: "Fast", rate: 18 },
];

export function isCrawlSpeed(v: unknown): v is CrawlSpeed {
  return CRAWL_SPEEDS.some((s) => s.id === v);
}

export type CrawlLook = "lean" | "flat";

/**
 * How the words go up the screen. Leaning: on a page tipped back from the bottom edge, each line
 * smaller as it climbs towards a horizon, as a film's opening does. Flat: full size all the way up,
 * the easiest to read from across a room. The GM picks, and everyone gets the one picked. Either
 * runs the same time.
 */
export const CRAWL_LOOKS: readonly { id: CrawlLook; label: string }[] = [
  { id: "lean", label: "Leaning" },
  { id: "flat", label: "Flat" },
];

/** The look when none is picked. */
export const CRAWL_LOOK: CrawlLook = "lean";

export function isCrawlLook(v: unknown): v is CrawlLook {
  return CRAWL_LOOKS.some((l) => l.id === v);
}

/** The heading has the screen to itself for this long, before the words come up. */
export const CRAWL_INTRO_MS = 5000;
/** The last of it fades out over this long. */
export const CRAWL_OUTRO_MS = 1200;
/** About the characters a screen holds: the last line has that far to go after it comes up. */
export const CRAWL_SCREEN = 600;
/** Plays closer together than this are one (a double click). */
export const CRAWL_GAP_MS = 1000;

/** How many characters, counting a letter with an accent or an emoji as one. */
export function crawlLength(text: string): number {
  return Array.from(text).length;
}

/**
 * The words tidied, however many: one kind of line end, nothing left at a line's end, at most one
 * blank line between paragraphs. What the GM's window counts, so it can say how many are too many.
 */
export function tidyCrawlText(v: unknown): string {
  if (typeof v !== "string") return "";
  return (
    v
      .replace(/\r\n?/g, "\n")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
      .replace(/[ \t]+$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

/** The words as they're sent and shown: tidied, and no more than the limit. */
export function cleanCrawlText(v: unknown): string {
  return Array.from(tidyCrawlText(v)).slice(0, CRAWL_LIMITS.text).join("").trimEnd();
}

/** The heading: the GM's, on one line, or "Last time…". */
export function cleanCrawlTitle(v: unknown): string {
  if (typeof v !== "string") return CRAWL_TITLE;
  // eslint-disable-next-line no-control-regex
  const tidy = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return Array.from(tidy).slice(0, CRAWL_LIMITS.title).join("").trimEnd() || CRAWL_TITLE;
}

/** Its paragraphs: a blank line starts a new one, and a new line inside one stays a new line. */
export function crawlParagraphs(text: string): string[] {
  return text.split(/\n{2,}/).filter((p) => p.trim() !== "");
}

/** How long the words take to come up and go, after the heading. */
export function crawlScrollMs(text: string, speed: CrawlSpeed): number {
  const rate = CRAWL_SPEEDS.find((s) => s.id === speed)?.rate ?? CRAWL_SPEEDS[1].rate;
  return Math.round(((CRAWL_SCREEN + text.length) / rate) * 1000);
}

/** How long all of it runs, from the heading to the last of the fade. */
export function crawlMs(text: string, speed: CrawlSpeed): number {
  return CRAWL_INTRO_MS + crawlScrollMs(text, speed) + CRAWL_OUTRO_MS;
}

/** A running time for the GM, to the nearest five seconds: "45 s", "2 min 20 s". */
export function crawlTime(ms: number): string {
  const total = Math.max(5, Math.round(ms / 5000) * 5);
  const min = Math.floor(total / 60);
  const s = total % 60;
  return [min ? `${min} min` : "", s ? `${s} s` : ""].filter(Boolean).join(" ");
}
