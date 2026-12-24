// The opening crawl (shared/crawl.ts, crawl.ts): the GM's "last time…" for session night.
//
// CrawlScreen is what everyone in the room gets, over the map and every panel: the heading alone
// for a moment, then the words rising slowly from the bottom and fading into the dark before the
// top: on a page that leans back into the distance, or flat and full size, as the GM picked. A player has Close, for their own screen; the GM has Pause and Stop for everyone (a preview:
// Close preview); a table display has nothing to press. With reduced motion it's the same words as
// a still page to scroll. The words are only ever shown as words: nothing in a crawl is read as HTML.
//
// CrawlDialog is the GM's window: a heading, the words (typed, pasted, or taken from one of their
// campaign notes, read as Campaign notes reads it), the look (leaning or flat), the speed with how
// long it will run, Preview (their own screen only) and Play for everyone.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Eye, Pause, Play, Search, Square, X } from "lucide-preact";
import { CRAWL_INTRO_MS, CRAWL_LIMITS, CRAWL_LOOKS, CRAWL_SPEEDS, CRAWL_TITLE, crawlLength, crawlMs, crawlParagraphs, crawlScrollMs, crawlTime, tidyCrawlText, type CrawlLook, type CrawlSpeed } from "../../shared/crawl";
import { noteRef, parseNoteRef, type VaultSearchHit } from "../../shared/vault";
import { crawlAt, loadCrawlDraft, noteWords, saveCrawlDraft, type CrawlShow } from "../crawl";
import { safeHtml } from "../safeHtml";
import { fetchNote, loadVault, searchVault, vaultPart } from "../vault";
import { renderNote } from "../vaultRender";
import { Modal, cx, useRoom, useRoomState } from "./common";

/** "1:42": minutes and seconds left, counted up to the whole second. */
function clock(ms: number): string {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The crawl on screen now, if any. */
export function CrawlScreen() {
  const crawl = useRoomState((s) => s.crawl);
  if (!crawl) return null;
  return <Screen key={crawl.id} crawl={crawl} />;
}

function Screen(props: { crawl: CrawlShow }) {
  const c = props.crawl;
  const room = useRoom();
  const gm = useRoomState((s) => s.me?.role === "gm");
  const display = room.display;
  const paused = c.since === null;
  const total = crawlMs(c.text, c.speed);
  const root = useRef<HTMLDivElement>(null);
  // Where it is as this is drawn: its start, part-way in, or where it's held. Drawn again (a new
  // stage) only when it's paused or carried on with, so nothing restarts in between.
  const at = useMemo(() => Math.round(crawlAt(c)), [c.id, c.at, c.since]);
  const paragraphs = useMemo(() => crawlParagraphs(c.text), [c.text]);

  // The time left, for the GM's bar.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!gm || display || paused) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [gm, display, paused]);

  // The keys are the crawl's while it's up, not the room's underneath: Escape closes a player's own
  // and the GM's preview (the real one takes Stop for everyone), and Tab stays among its buttons.
  useEffect(() => {
    if (display) return;
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        if (!gm) room.closeCrawl();
        else if (c.preview) room.stopCrawl();
      } else if (e.key === "Tab") {
        const buttons = [...(root.current?.querySelectorAll<HTMLElement>("button") ?? [])];
        if (!buttons.length) return;
        const i = buttons.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [room, gm, display, c.preview]);

  // Its first button takes the keyboard; what had it gets it back afterwards.
  useEffect(() => {
    if (display) return;
    const before = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, [display]);

  const left = `${clock(total - crawlAt(c))} left`;
  return (
    <div
      ref={root}
      class={cx("crawl", c.look === "lean" && !c.still && "lean", paused && "paused", c.still && "still", c.preview && "preview", display && "on-display")}
      role="dialog"
      aria-modal="true"
      aria-label={`Opening crawl: ${c.title}`}
    >
      <div
        key={`${c.at}:${c.since}`}
        class="crawl-stage"
        style={{ "--at": `${at}ms`, "--intro": `${CRAWL_INTRO_MS}ms`, "--scroll": `${crawlScrollMs(c.text, c.speed)}ms`, "--total": `${total}ms` }}
        tabIndex={c.still ? 0 : undefined}
      >
        <div class="crawl-back" />
        <h1 class="crawl-title">{c.title}</h1>
        <div class="crawl-lens">
          {/* The page the words are on: upright, or tipped back from the bottom edge (.crawl.lean). */}
          <div class="crawl-plane">
            <div class="crawl-words">
              {paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </div>
        </div>
      </div>
      {gm && !display && (
        <div class="crawl-bar" role="group" aria-label="Opening crawl">
          <span class="crawl-bar-state">
            {c.preview && <Eye size={14} aria-hidden="true" />}
            {c.preview ? "Preview: only you see this" : paused ? "Paused for everyone" : "Playing for everyone"} · {left}
          </span>
          {paused ? (
            <button class="btn btn-sm" title={c.preview ? "Carry on with the preview" : "Carry on, for everyone"} onClick={() => room.resumeCrawl()}>
              <Play size={14} aria-hidden="true" /> Resume
            </button>
          ) : (
            <button class="btn btn-sm" title={c.preview ? "Hold the preview where it is" : "Hold it where it is, for everyone"} onClick={() => room.pauseCrawl()}>
              <Pause size={14} aria-hidden="true" /> Pause
            </button>
          )}
          <button class="btn btn-sm" title={c.preview ? "Back to the Opening crawl window" : "Take it off every screen in the room"} onClick={() => room.stopCrawl()}>
            {c.preview ? <X size={14} aria-hidden="true" /> : <Square size={14} aria-hidden="true" />} {c.preview ? "Close preview" : "Stop for everyone"}
          </button>
        </div>
      )}
      {!gm && !display && (
        <>
          {paused && (
            <div class="crawl-note" role="status">
              Paused by the GM
            </div>
          )}
          <button class="btn btn-sm crawl-close" title="Close it on your screen. Everyone else's carries on." onClick={() => room.closeCrawl()}>
            <X size={14} aria-hidden="true" /> Close
          </button>
        </>
      )}
    </div>
  );
}

/** GM: the Opening crawl window, while it's open (from More in the top bar, or from a campaign note). */
export function CrawlDialog() {
  const room = useRoom();
  const edit = useRoomState((s) => s.crawlEdit);
  const gm = useRoomState((s) => s.me?.role === "gm");
  if (!edit || !gm) return null;
  return <CrawlWindow edit={edit} onClose={() => room.store.set({ crawlEdit: null })} />;
}

function CrawlWindow(props: { edit: { text?: string; from?: string }; onClose: () => void }) {
  const room = useRoom();
  const vault = useRoomState((s) => s.vault);
  const draft = useMemo(() => loadCrawlDraft(room.roomId), [room.roomId]);
  const given = props.edit.text;
  const [title, setTitle] = useState(draft.title);
  const [text, setText] = useState(given ?? draft.text);
  const [speed, setSpeed] = useState<CrawlSpeed>(draft.speed);
  const [look, setLook] = useState<CrawlLook>(draft.look);
  // The note the words in the box came from, and what was in the box before them.
  const [from, setFrom] = useState<string | null>(given !== undefined ? (props.edit.from ?? "your note") : null);
  const [before, setBefore] = useState<string | null>(given !== undefined && draft.text.trim() && draft.text !== given ? draft.text : null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<VaultSearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  // Kept on the device as it's written: a crawl made before the game is here on the night.
  useEffect(() => saveCrawlDraft(room.roomId, { title, text, speed, look }), [room.roomId, title, text, speed, look]);
  // The words are what's being worked on: the caret starts there.
  useEffect(() => box.current?.focus(), []);
  useEffect(() => {
    if (room.state.vault === null) void loadVault(room).catch(() => undefined);
  }, [room]);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits(null);
      return;
    }
    const t = setTimeout(() => void searchVault(q, null).then(setHits, () => setHits([])), 250);
    return () => clearTimeout(t);
  }, [query]);

  const words = tidyCrawlText(text);
  const count = crawlLength(words);
  const over = count - CRAWL_LIMITS.text;
  const ready = count > 0 && over <= 0;
  const many = (vault?.vaults.length ?? 0) > 1;

  const take = async (ref: string, name: string) => {
    const at = parseNoteRef(ref);
    if (!at || !vault) return;
    setBusy(true);
    try {
      const body = await fetchNote(at.vault, at.path);
      const part = vaultPart(vault, at.vault);
      const taken = noteWords(safeHtml(renderNote(body, at.path, part)));
      if (!taken) {
        room.toast(`There are no words to show in ${name}.`, "error");
        return;
      }
      setBefore(text.trim() && text !== taken ? text : null);
      setText(taken);
      setFrom(name);
      setQuery("");
    } catch (err) {
      room.toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Opening crawl" onClose={props.onClose} width={560}>
      <p class="small muted crawl-what">
        A heading, then your words, scrolling slowly up every screen in the room to open the session. It has no sound, so you can read it aloud.
      </p>
      <label class="field">
        <span>Heading</span>
        <input value={title} maxLength={CRAWL_LIMITS.title} placeholder={CRAWL_TITLE} aria-label="Heading" onInput={(e) => setTitle(e.currentTarget.value)} />
      </label>
      <label class="field crawl-box">
        <span>Words</span>
        <textarea ref={box} value={text} rows={9} placeholder="Type or paste the story so far." aria-label="Words" onInput={(e) => setText(e.currentTarget.value)} />
      </label>
      <div class="crawl-count small muted">
        <span>Only these words go to the players. A blank line starts a new paragraph.</span>
        <span class={cx("crawl-count-n", over > 0 && "error-text")}>
          {count.toLocaleString("en-CA")} of {CRAWL_LIMITS.text.toLocaleString("en-CA")} characters
        </span>
      </div>
      {over > 0 && (
        <p class="small error-text crawl-over" role="alert">
          That's {over.toLocaleString("en-CA")} too many. Shorten the words to play it.
        </p>
      )}
      {from && (
        <p class="small crawl-from">
          The words of “{from}” are in the box, without your own callouts and properties.{" "}
          {before !== null && (
            <button
              class="link-btn"
              onClick={() => {
                setText(before);
                setBefore(null);
                setFrom(null);
              }}
            >
              Put back what was there
            </button>
          )}
        </p>
      )}
      {!!vault?.notes.length && (
        <div class="crawl-pick">
          <label class="field">
            <span>Take the words from a note</span>
            <span class="notes-search">
              <Search size={14} aria-hidden="true" />
              <input value={query} placeholder="Find a note" aria-label="Find a note to take the words from" onInput={(e) => setQuery(e.currentTarget.value)} />
            </span>
          </label>
          {hits && (
            <ul class="note-hits crawl-hits">
              {hits.length === 0 && <li class="small muted">Nothing found.</li>}
              {hits.slice(0, 6).map((hit) => (
                <li key={`${hit.vault}|${hit.path}`}>
                  <button class="link-btn note-link" disabled={busy} onClick={() => void take(noteRef(hit.vault, hit.path), hit.title)}>
                    {hit.title}
                    {many ? <span class="muted small"> · {hit.vault}</span> : null}
                  </button>
                  <span class="small muted">{hit.snippet}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div class="crawl-speed">
        <div class="field">
          <span>Look</span>
          <div class="seg" role="group" aria-label="Look">
            {CRAWL_LOOKS.map((l) => (
              <button
                key={l.id}
                class={cx("seg-btn wide", look === l.id && "active")}
                aria-pressed={look === l.id}
                title={l.id === "lean" ? "The words on a page that leans back into the distance, smaller as they climb" : "The words full size all the way up: the easiest to read from across a room"}
                onClick={() => setLook(l.id)}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <div class="field">
          <span>Speed</span>
          <div class="seg" role="group" aria-label="Speed">
            {CRAWL_SPEEDS.map((s) => (
              <button key={s.id} class={cx("seg-btn wide", speed === s.id && "active")} aria-pressed={speed === s.id} onClick={() => setSpeed(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
        {ready && (
          <span class="crawl-runs" title="How long it runs, on every screen">
            <b>Runs</b> {crawlTime(crawlMs(words, speed))}
          </span>
        )}
      </div>
      <div class="dialog-actions crawl-actions">
        <span class="small muted">It plays on every screen in the room at once. Anyone who joins after it starts doesn't see it.</span>
        <button class="btn" disabled={!ready} title="Play it on your screen only: nobody else sees it" onClick={() => room.previewCrawl(title, text, speed, look)}>
          Preview
        </button>
        <button
          class="btn btn-primary"
          disabled={!ready}
          onClick={() => {
            if (room.playCrawl(title, text, speed, look)) props.onClose();
          }}
        >
          Play for everyone
        </button>
      </div>
    </Modal>
  );
}
