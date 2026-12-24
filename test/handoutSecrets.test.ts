// @vitest-environment happy-dom
// "Show to players" with part of a note highlighted sent the GM's own callouts ([!secret], [!gm])
// and the note's properties along, when the highlight ran across them: only the whole-note path
// took them out, though the button says "Your own callouts and properties stay hidden" of both
// (23 December 2026). What's cleaned for players now leaves them out itself, wherever they sit, so
// no path to a handout can carry them, and a handout already sent with one no longer shows it.
import { describe, expect, it } from "vitest";
import { safeHtml } from "../src/client/safeHtml";
import { renderNote } from "../src/client/vaultRender";

const NOTE = "---\nvillain: the vicar\n---\nThe temple stands on the hill.\n\n> [!secret] The truth\n> The vicar is the traitor.\n\nIts doors are open.";

/** The note as the GM reads it, in the page. */
function shown(): HTMLElement {
  const el = document.createElement("div");
  el.innerHTML = safeHtml(renderNote(NOTE, "Temple.md", { notes: [], files: [] }));
  document.body.append(el);
  return el;
}

describe("what's cleaned for players", () => {
  it("leaves out the GM's own callouts and a note's properties", () => {
    const el = shown();
    // The GM's own reading has both.
    expect(el.innerHTML).toContain("The vicar is the traitor.");
    expect(el.innerHTML).toContain("note-props");
    const out = safeHtml(el.innerHTML, { players: true });
    expect(out).not.toContain("traitor");
    expect(out).not.toContain("data-secret");
    expect(out).not.toContain("vicar");
    expect(out).not.toContain("note-props");
    expect(out).toContain("The temple stands on the hill.");
    expect(out).toContain("Its doors are open.");
  });

  it("leaves them out of a highlighted part that runs across them, as Show to players takes it", () => {
    const el = shown();
    // From inside the first paragraph to inside the last, the secret callout between them: the
    // selection's ranges, cloned, as NotesPanel's show() does.
    const range = document.createRange();
    range.setStart(el.querySelector("p:not(.callout-title)")!.firstChild!, 4);
    range.setEnd(el.lastElementChild!.firstChild!, 3);
    const div = document.createElement("div");
    div.appendChild(range.cloneContents());
    expect(div.innerHTML).toContain("traitor");
    const out = safeHtml(div.innerHTML, { players: true });
    expect(out).not.toContain("traitor");
    expect(out).not.toContain("data-secret");
    expect(out).toContain("temple stands");
  });

  it("still keeps a callout that isn't the GM's own, and the GM's own reading keeps everything", () => {
    const html = '<blockquote class="callout" data-callout="note"><p>For all to read.</p></blockquote><blockquote class="callout" data-callout="secret" data-secret=""><p>Eyes only.</p></blockquote>';
    const players = safeHtml(html, { players: true });
    expect(players).toContain("For all to read.");
    expect(players).not.toContain("Eyes only.");
    expect(safeHtml(html)).toContain("Eyes only.");
  });
});
