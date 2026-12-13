// The user guide at /guide: step-by-step help for the GM and for players. The words
// live in ../guide.ts, so they can be kept up to date without touching the layout.

import { useEffect, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { api } from "../api";
import { guideFor } from "../guide";
import type { GuideSection } from "../guide";
import { Logo } from "./Logo";

const AUDIENCE: Record<GuideSection["audience"], string> = {
  gm: "For the GM",
  player: "For players",
  everyone: "For everyone",
};

/** The guide's {here}: this table's own address, as the page was opened ("table.example.com"). */
export function withAddress(text: string, host: string): string {
  return text.replaceAll("{here}", host);
}

/** Text with **bold** (UI labels), `code` (things to type) and [links](https://…) marked up, and this table's address put in. */
function Rich(props: { text: string }): ComponentChildren {
  const out: ComponentChildren[] = [];
  const re = /\*\*(.+?)\*\*|`(.+?)`|\[(.+?)\]\((https:\/\/[^)\s]+)\)/g;
  const text = withAddress(props.text, location.host);
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<strong key={m.index}>{m[1]}</strong>);
    else if (m[2] !== undefined) out.push(<code key={m.index}>{m[2]}</code>);
    else {
      out.push(
        <a key={m.index} href={m[4]} target="_blank" rel="noopener noreferrer">
          {m[3]}
        </a>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

export function GuidePage() {
  // A table that runs on its GM's own computer has chapters of its own (the server says which it is).
  // Until it has said, and if it can't be asked, the guide is the one every table has.
  const [ownComputer, setOwnComputer] = useState(false);
  const GUIDE = guideFor(ownComputer);
  useEffect(() => {
    document.title = "Guide · Tabletop";
    // Arriving on /guide#fog: the section exists only after the first render.
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    api
      .me()
      .then((me) => setOwnComputer(me.local === true))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    // Arriving on one of those chapters (the server's window gives its address): it's only there now.
    if (ownComputer && location.hash.startsWith("#own-computer")) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [ownComputer]);

  return (
    <div class="guide-page">
      <header class="guide-head">
        <a href="/" class="guide-brand" aria-label="Tabletop start page">
          <Logo size={32} />
          <span>Tabletop</span>
        </a>
        <h1>How to use Tabletop</h1>
        <p class="muted">
          Step by step, for the players at the table and the GM running it. Players: start with{" "}
          <a href="#joining-a-game">Joining a game</a>. The sections marked "For everyone" cover the rest of what you'll use.
        </p>
      </header>

      <nav class="guide-toc card" aria-label="Contents">
        <h2>Contents</h2>
        <ol>
          {GUIDE.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`}>{s.title}</a>
              <span class={`guide-tag ${s.audience}`}>{AUDIENCE[s.audience]}</span>
            </li>
          ))}
        </ol>
      </nav>

      {GUIDE.map((s) => (
        <section key={s.id} id={s.id} class="guide-section">
          <div class="guide-section-head">
            <h2>{s.title}</h2>
            <span class={`guide-tag ${s.audience}`}>{AUDIENCE[s.audience]}</span>
          </div>
          <p>
            <Rich text={s.intro} />
          </p>
          {s.parts.map((p) => (
            <div key={p.title} class="guide-part">
              <h3>{p.title}</h3>
              {p.steps.length > 0 && (
                <ol class="guide-steps">
                  {p.steps.map((step, i) => (
                    <li key={i}>
                      <Rich text={step} />
                    </li>
                  ))}
                </ol>
              )}
              {p.notes.length > 0 && (
                <ul class="guide-notes">
                  {p.notes.map((n, i) => (
                    <li key={i}>
                      <Rich text={n} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          <a class="guide-top small" href="#">
            Back to the top
          </a>
        </section>
      ))}
    </div>
  );
}
