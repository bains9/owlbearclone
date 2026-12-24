// The opening crawl on the page (shared/crawl.ts): the one on screen and how far in it is, what the
// GM's window keeps between openings, and a campaign note's words for it. The room sends a crawl to
// every page there (RoomClient); a preview is the GM's page alone and is never sent.
import { CRAWL_LOOK, CRAWL_TITLE, crawlMs, isCrawlLook, isCrawlSpeed, tidyCrawlText, type CrawlLook, type CrawlSpeed } from "../shared/crawl";

/** The crawl on this page's screen. */
export interface CrawlShow {
  /** As the room named it ("preview" for the GM's own preview). */
  id: string;
  title: string;
  text: string;
  speed: CrawlSpeed;
  /** Leaning back into the distance, or flat (shared/crawl.ts CRAWL_LOOKS). */
  look: CrawlLook;
  /** The GM trying it out: on this page only. */
  preview: boolean;
  /** With reduced motion: the same words as a still page to scroll, which stays until it's closed. */
  still: boolean;
  /** How far in it was (ms) when it last started running, or where it's paused. */
  at: number;
  /** When it last started running (Date.now()), or null while paused. */
  since: number | null;
}

/** How far in it is now, in ms: never past its end. */
export function crawlAt(c: Pick<CrawlShow, "at" | "since" | "text" | "speed">, now = Date.now()): number {
  const at = c.since === null ? c.at : c.at + (now - c.since);
  return Math.max(0, Math.min(crawlMs(c.text, c.speed), at));
}

/** Whether this device asks for less motion: the crawl is then a still page. */
export function crawlStill(): boolean {
  try {
    return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** What the GM's window holds: kept on the device for each room, so a crawl written before the game is there on the night. */
export interface CrawlDraft {
  title: string;
  text: string;
  speed: CrawlSpeed;
  look: CrawlLook;
}

const draftKey = (roomId: string) => `tabletop-crawl:${roomId}`;

export function loadCrawlDraft(roomId: string): CrawlDraft {
  const empty: CrawlDraft = { title: CRAWL_TITLE, text: "", speed: "medium", look: CRAWL_LOOK };
  try {
    const kept = JSON.parse(localStorage.getItem(draftKey(roomId)) ?? "null") as Partial<CrawlDraft> | null;
    if (!kept || typeof kept !== "object") return empty;
    return {
      title: typeof kept.title === "string" ? kept.title : empty.title,
      text: typeof kept.text === "string" ? kept.text : "",
      speed: isCrawlSpeed(kept.speed) ? kept.speed : "medium",
      look: isCrawlLook(kept.look) ? kept.look : CRAWL_LOOK,
    };
  } catch {
    return empty;
  }
}

export function saveCrawlDraft(roomId: string, draft: CrawlDraft): void {
  try {
    localStorage.setItem(draftKey(roomId), JSON.stringify(draft));
  } catch {
    // It lasts as long as the window.
  }
}

const BLOCKS = new Set(["P", "DIV", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "TR", "PRE", "UL", "OL", "TABLE", "DL", "DT", "DD", "HR", "DETAILS", "SUMMARY"]);

/**
 * A campaign note's words for the crawl, from its HTML as Campaign notes shows it (vaultRender.ts,
 * cleaned by safeHtml.ts): what a handout of the whole note would show, as plain words. Its
 * properties and the GM's own callouts are left out, as are pictures; each paragraph, heading and
 * list item is a paragraph of its own. All of them, however many: the GM's window says when there
 * are too many, and never cuts them itself.
 */
export function noteWords(html: string): string {
  const root = document.createElement("div");
  root.innerHTML = html;
  root.querySelectorAll("[data-secret], .note-props, img, input").forEach((n) => n.remove());
  let out = "";
  const walk = (node: Node): void => {
    if (node.nodeType === 3) {
      out += (node.textContent ?? "").replace(/\s+/g, " ");
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    if (el.tagName === "BR") {
      out += "\n";
      return;
    }
    const block = BLOCKS.has(el.tagName);
    if (block) out += "\n\n";
    // A table's cells, side by side.
    if ((el.tagName === "TD" || el.tagName === "TH") && el.previousElementSibling) out += " · ";
    el.childNodes.forEach(walk);
    if (block) out += "\n\n";
  };
  walk(root);
  return tidyCrawlText(out.replace(/[ \t]*\n[ \t]*/g, "\n"));
}
