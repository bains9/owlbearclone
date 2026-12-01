// CRIT! and FUMBLE! across the whole screen (critSplash.ts): the word in chunky block letters made of
// squares, a hard outline and a drop shadow, and under it who rolled it. Over everything, in the way of
// nothing: no click, drag or the map is ever stopped by it (styles.css .crit-splash).
import { useEffect, useState } from "preact/hooks";
import { SPLASH_WORDS, currentSplash, splashLine, subscribeSplash, type Splash } from "../critSplash";
import { bevelPaths, pixelWord, squaresPath } from "./pixelWord";

/** The letters' paint: bright red for a natural 20, a sickly olive for a natural 2, top to bottom. */
const PAINT: Record<Splash["kind"], { stops: [number, string][]; outline: string; shadow: string }> = {
  hit: {
    stops: [
      [0, "#ffc2b8"],
      [0.18, "#ff5a45"],
      [0.5, "#ff1a1a"],
      [0.78, "#d0001a"],
      [1, "#78000e"],
    ],
    outline: "#160003",
    shadow: "#3a0008",
  },
  fail: {
    stops: [
      [0, "#eef4a4"],
      [0.2, "#c9d653"],
      [0.55, "#97a52d"],
      [0.8, "#68751c"],
      [1, "#3b430f"],
    ],
    outline: "#101403",
    shadow: "#252b08",
  },
};

/** How far the outline reaches past the squares, and the drop shadow falls, in squares. */
const OUTLINE = 0.4;
const DROP = 0.75;

/** The word, each letter its own group so it can move on its own (FUMBLE!'s letters droop and fall). */
export function PixelWordView(props: { text: string; kind: Splash["kind"] }) {
  const { letters, width, height } = pixelWord(props.text);
  const pad = OUTLINE + 0.1;
  const w = width + pad * 2 + DROP;
  const h = height + pad * 2 + DROP;
  const paint = PAINT[props.kind];
  const fill = `crit-paint-${props.kind}`;
  return (
    <svg class="crit-word" viewBox={`${-pad} ${-pad} ${w} ${h}`} style={{ "--ratio": String(w / h) }} aria-hidden="true">
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
          {paint.stops.map(([at, color]) => (
            <stop key={at} offset={at} stop-color={color} />
          ))}
        </linearGradient>
      </defs>
      {letters.map((l, i) => {
        const cells = l.cells.map(([x, y]) => [x + l.x, y] as [number, number]);
        const bevel = bevelPaths(cells);
        return (
          <g key={i} class="crit-letter" style={{ "--i": String(i) }}>
            <path d={squaresPath(cells, OUTLINE)} fill={paint.shadow} transform={`translate(${DROP} ${DROP})`} />
            <path d={squaresPath(cells, OUTLINE)} fill={paint.outline} />
            <path d={squaresPath(cells)} fill={`url(#${fill})`} />
            <path d={bevel.light} fill="#ffffff" opacity="0.55" />
            <path d={bevel.shade} fill="#000000" opacity="0.35" />
          </g>
        );
      })}
    </svg>
  );
}

/** The splash on screen now, if any, from start to finish: its animations are styles.css's. */
export function CritSplash() {
  const [s, setS] = useState(currentSplash);
  useEffect(() => subscribeSplash(() => setS(currentSplash())), []);
  if (!s) return null;
  const word = SPLASH_WORDS[s.kind];
  return (
    <div key={s.id} class={`crit-splash crit-${s.kind}`} role="status">
      <div class="crit-back" />
      <div class="crit-flash" />
      <div class="crit-body">
        <PixelWordView text={word} kind={s.kind} />
        <div class="crit-who">
          <span class="crit-say">{word} </span>
          {splashLine(s)}
        </div>
      </div>
    </div>
  );
}
