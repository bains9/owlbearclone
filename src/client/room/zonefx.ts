// Spell effects that stay on the map (DrawingItem.fx), as the board draws them each frame: fog
// and clouds drifting, darkness, light, moonbeam, plants, spikes, a pit, water, a swirling
// pattern, a marked zone with its spell's name, black tentacles, a globe of black force; and
// conjured things: a glowing weapon, a bridge of light, a path through plants, a quill writing.
// In map pixels, sized by the grid square (`cell`); their details drawn from a seed (the
// drawing's id), so every screen shows the same.

import { ZONE_LOOKS, type ZoneLook } from "../../shared/zones";
import { seeded } from "./spellfx";

export interface Zone {
  look: ZoneLook;
  shape: "circle" | "rect";
  /** Its middle and half its width and height. */
  x: number;
  y: number;
  rx: number;
  ry: number;
  seed: number;
  /** The spell's name, for a marked zone. */
  label?: string;
  /** Its caster's colour, for a marked zone's outline. */
  color: string;
}

/** A zone from a drawing's two corners. */
export function zoneOf(look: ZoneLook, shape: "ellipse" | "rect", points: readonly number[], seed: number, color: string, label?: string): Zone {
  const [x0, y0, x1, y1] = points;
  return {
    look,
    shape: shape === "ellipse" ? "circle" : "rect",
    x: (x0 + x1) / 2,
    y: (y0 + y1) / 2,
    rx: Math.abs(x1 - x0) / 2,
    ry: Math.abs(y1 - y0) / 2,
    seed,
    color,
    ...(label ? { label } : {}),
  };
}

/** A string's seed, for a drawing's id. */
export function seedOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The zone's outline as a path (not filled or stroked). */
export function zonePath(c: CanvasRenderingContext2D, z: Zone, grow = 0): void {
  c.beginPath();
  if (z.shape === "circle") c.ellipse(z.x, z.y, Math.max(0, z.rx + grow), Math.max(0, z.ry + grow), 0, 0, Math.PI * 2);
  else c.rect(z.x - z.rx - grow, z.y - z.ry - grow, 2 * (z.rx + grow), 2 * (z.ry + grow));
}

/** Whether a point is inside the zone. */
export function inZone(z: Zone, x: number, y: number): boolean {
  if (z.shape === "rect") return Math.abs(x - z.x) <= z.rx && Math.abs(y - z.y) <= z.ry;
  if (z.rx <= 0 || z.ry <= 0) return false;
  return ((x - z.x) / z.rx) ** 2 + ((y - z.y) / z.ry) ** 2 <= 1;
}

/** The zone's edge as wall segments for sight: [x0, y0, x1, y1] each, a circle as 24 sides. */
export function zoneEdges(z: Zone): [number, number, number, number][] {
  const pts: [number, number][] = [];
  if (z.shape === "rect") {
    pts.push([z.x - z.rx, z.y - z.ry], [z.x + z.rx, z.y - z.ry], [z.x + z.rx, z.y + z.ry], [z.x - z.rx, z.y + z.ry]);
  } else {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      pts.push([z.x + z.rx * Math.cos(a), z.y + z.ry * Math.sin(a)]);
    }
  }
  return pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    return [p[0], p[1], q[0], q[1]];
  });
}

/** Points spread over the zone (in it), each with a few numbers of its own: for its details. */
function spots(z: Zone, n: number, per = 3): { x: number; y: number; r: number[] }[] {
  const rand = seeded(z.seed);
  const out: { x: number; y: number; r: number[] }[] = [];
  let tries = 0;
  while (out.length < n && tries++ < n * 4) {
    const u = rand() * 2 - 1;
    const v = rand() * 2 - 1;
    const r = Array.from({ length: per }, rand);
    if (z.shape === "circle" && u * u + v * v > 1) continue;
    out.push({ x: z.x + u * z.rx, y: z.y + v * z.ry, r });
  }
  return out;
}

/** How many details to draw for a zone: so many a square, within limits. */
function count(z: Zone, cell: number, perSquare: number, max: number): number {
  const squares = (4 * z.rx * z.ry) / (cell * cell);
  return Math.max(4, Math.min(max, Math.round(squares * perSquare)));
}

/** The point `u` of the way round the zone's edge (0 to 1, from the right, or its top left corner). */
function edgePoint(z: Zone, u: number): [number, number] {
  if (z.shape === "circle") return [z.x + z.rx * Math.cos(u * Math.PI * 2), z.y + z.ry * Math.sin(u * Math.PI * 2)];
  const w = 2 * z.rx, h = 2 * z.ry;
  let d = (((u % 1) + 1) % 1) * 2 * (w + h);
  const left = z.x - z.rx, top = z.y - z.ry;
  if (d < w) return [left + d, top];
  d -= w;
  if (d < h) return [left + w, top + d];
  d -= h;
  if (d < w) return [left + w - d, top + h];
  return [left, top + h - (d - w)];
}

let puffCanvas: HTMLCanvasElement | null = null;

/** A soft, lumpy white puff (made once), drawn many times over for fog and clouds. */
function puff(): HTMLCanvasElement | null {
  if (puffCanvas || typeof document === "undefined") return puffCanvas;
  const size = 128;
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const c = cv.getContext("2d");
  if (!c) return null;
  const rand = seeded(97);
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2;
    const d = size * 0.22 * Math.sqrt(rand());
    const x = size / 2 + d * Math.cos(a);
    const y = size / 2 + d * Math.sin(a);
    const r = size * (0.12 + 0.14 * rand());
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.32)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  puffCanvas = cv;
  return cv;
}

/** A #rrggbb colour at an opacity, for canvas. */
export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

/** A glow of `color` filling the zone, solid out to `solid` of the way and fading to its edge. */
function softFill(c: CanvasRenderingContext2D, z: Zone, color: string, a: number, solid = 0.6): void {
  const r = Math.max(z.rx, z.ry);
  if (r <= 0) return;
  const g = c.createRadialGradient(z.x, z.y, 0, z.x, z.y, r);
  g.addColorStop(0, rgba(color, a));
  g.addColorStop(solid, rgba(color, a));
  g.addColorStop(1, rgba(color, z.shape === "rect" ? a * 0.7 : 0));
  c.fillStyle = g;
  zonePath(c, z);
  c.fill();
}

/** Whether a zone's look keeps moving (the board keeps drawing while one is on the map). */
export function zoneMoves(look: ZoneLook): boolean {
  return ZONE_LOOKS[look].moving;
}

/**
 * Draws a zone as it is `now`. `px` is one screen pixel in map pixels. `gm`: the GM's view, where
 * fog and darkness are thinner, so what's under them still shows.
 */
export function drawZone(c: CanvasRenderingContext2D, z: Zone, now: number, cell: number, px: number, gm: boolean): void {
  if (z.rx <= 0 || z.ry <= 0) return;
  c.save();
  switch (z.look) {
    case "fog":
    case "poison-cloud": {
      const tint = z.look === "fog" ? "#e6eaee" : "#c2d850";
      const thick = gm ? 0.55 : 0.92;
      softFill(c, z, tint, 0.55 * thick, 0.55);
      const p = puff();
      if (p) {
        // Puffs drift and turn slowly, kept inside the zone.
        c.save();
        zonePath(c, z, cell * 0.3);
        c.clip();
        for (const s of spots(z, count(z, cell, 0.5, 70), 4)) {
          const size = cell * (1.6 + 1.6 * s.r[0]);
          const t = now / (5000 + 4000 * s.r[1]);
          const x = s.x + Math.sin(t * Math.PI * 2 + s.r[2] * 9) * cell * 0.35;
          const y = s.y + Math.cos(t * Math.PI * 2 + s.r[3] * 9) * cell * 0.25;
          c.save();
          c.globalAlpha = thick * (z.look === "fog" ? 0.9 : 0.8);
          c.translate(x, y);
          c.rotate(t + s.r[0] * 6);
          c.drawImage(p, -size / 2, -size / 2, size, size);
          c.restore();
        }
        c.restore();
        if (z.look === "poison-cloud") {
          // Tinted: a wash of yellow-green over the white puffs.
          c.globalCompositeOperation = "source-atop";
          softFill(c, z, "#b8d040", 0.35 * thick, 0.7);
        }
      }
      break;
    }
    case "darkness": {
      softFill(c, z, "#020205", gm ? 0.6 : 0.97, 0.82);
      c.strokeStyle = rgba("#000000", gm ? 0.5 : 0.8);
      c.lineWidth = cell * 0.15;
      zonePath(c, z);
      c.stroke();
      break;
    }
    case "light": {
      c.globalCompositeOperation = "lighter";
      softFill(c, z, "#ffd88a", 0.18, 0.2);
      const g = c.createRadialGradient(z.x, z.y, 0, z.x, z.y, cell * 0.35);
      g.addColorStop(0, "rgba(255, 252, 230, 0.95)");
      g.addColorStop(1, "rgba(255, 220, 140, 0)");
      c.fillStyle = g;
      c.beginPath();
      c.arc(z.x, z.y, cell * 0.35, 0, Math.PI * 2);
      c.fill();
      break;
    }
    case "moonbeam": {
      c.globalCompositeOperation = "lighter";
      softFill(c, z, "#cfe0ff", 0.22 + 0.05 * Math.sin(now / 400), 0.5);
      c.fillStyle = "rgba(240, 246, 255, 0.85)";
      for (const s of spots(z, count(z, cell, 3, 40), 3)) {
        const tw = Math.max(0, Math.sin(now / 250 + s.r[0] * 20));
        const k = cell * 0.05 * tw;
        if (k <= 0) continue;
        c.beginPath();
        c.arc(s.x, s.y - ((now / 1500 + s.r[1]) % 1) * cell * 0.5, k, 0, Math.PI * 2);
        c.fill();
      }
      break;
    }
    case "vines": {
      softFill(c, z, "#1e3a14", 0.35, 0.8);
      c.lineCap = "round";
      for (const s of spots(z, count(z, cell, 2.2, 140), 5)) {
        const sway = Math.sin(now / 900 + s.r[0] * 9) * cell * 0.06;
        const len = cell * (0.4 + 0.5 * s.r[1]);
        const a = s.r[2] * Math.PI * 2;
        c.strokeStyle = s.r[3] < 0.5 ? "#2f6a22" : "#4c8a2e";
        c.lineWidth = Math.max(cell * (0.04 + 0.04 * s.r[4]), px);
        c.beginPath();
        c.moveTo(s.x, s.y);
        c.quadraticCurveTo(s.x + Math.cos(a + 1) * len * 0.6 + sway, s.y + Math.sin(a + 1) * len * 0.6, s.x + Math.cos(a) * len + sway, s.y + Math.sin(a) * len);
        c.stroke();
        c.fillStyle = "#6aaa3a";
        c.beginPath();
        c.ellipse(s.x + Math.cos(a) * len + sway, s.y + Math.sin(a) * len, cell * 0.09, cell * 0.045, a, 0, Math.PI * 2);
        c.fill();
      }
      break;
    }
    case "spikes": {
      softFill(c, z, "#3a2a1a", 0.3, 0.85);
      c.fillStyle = "#6b5233";
      c.strokeStyle = "#2a1f12";
      c.lineWidth = Math.max(cell * 0.015, px * 0.7);
      c.beginPath();
      for (const s of spots(z, count(z, cell, 6, 500), 2)) {
        const k = cell * (0.06 + 0.06 * s.r[0]);
        c.moveTo(s.x - k, s.y + k * 0.6);
        c.lineTo(s.x, s.y - k * 1.4);
        c.lineTo(s.x + k, s.y + k * 0.6);
        c.closePath();
      }
      c.fill();
      c.stroke();
      break;
    }
    case "pit": {
      const r = Math.max(z.rx, z.ry);
      const g = c.createRadialGradient(z.x, z.y, 0, z.x, z.y, r * 1.2);
      g.addColorStop(0, "#000000");
      g.addColorStop(0.65, "#0e0b08");
      g.addColorStop(1, "#3a3128");
      c.fillStyle = g;
      zonePath(c, z);
      c.fill();
      c.strokeStyle = "#8a8072";
      c.lineWidth = Math.max(cell * 0.06, px);
      c.setLineDash([cell * 0.25, cell * 0.15]);
      c.stroke();
      break;
    }
    case "water": {
      softFill(c, z, "#2a6aa0", 0.55, 0.85);
      c.save();
      zonePath(c, z);
      c.clip();
      c.strokeStyle = "rgba(220, 240, 255, 0.55)";
      c.lineWidth = Math.max(cell * 0.03, px);
      const step = cell * 0.45;
      const shift = ((now / 1600) % 1) * step;
      for (let y = z.y - z.ry - step + shift; y < z.y + z.ry + step; y += step) {
        c.beginPath();
        for (let x = z.x - z.rx; x <= z.x + z.rx; x += cell * 0.25) {
          const yy = y + Math.sin(x / (cell * 0.35) + now / 500) * cell * 0.06;
          if (x === z.x - z.rx) c.moveTo(x, yy);
          else c.lineTo(x, yy);
        }
        c.stroke();
      }
      c.restore();
      break;
    }
    case "hypnotic": {
      c.save();
      zonePath(c, z);
      c.clip();
      const cols = ["#ff5ad0", "#5ad4ff", "#ffe35a", "#8a5aff"];
      const r = Math.max(z.rx, z.ry);
      const turn = now / 2500;
      c.lineWidth = cell * 0.22;
      c.lineCap = "round";
      cols.forEach((col, k) => {
        c.strokeStyle = rgba(col, 0.45);
        c.beginPath();
        for (let i = 0; i <= 120; i++) {
          const a = i * 0.16 + (k * Math.PI) / 2 + turn;
          const d = (i / 120) * r * 1.1;
          if (i) c.lineTo(z.x + d * Math.cos(a), z.y + d * Math.sin(a));
          else c.moveTo(z.x + d * Math.cos(a), z.y + d * Math.sin(a));
        }
        c.stroke();
      });
      c.restore();
      break;
    }
    case "spirit-weapon": {
      // A glowing mace that hovers, bobs and swings a little.
      const r = Math.max(z.rx, z.ry);
      const turn = (z.seed % 628) / 100;
      c.translate(z.x, z.y + Math.sin(now / 600 + turn) * r * 0.12);
      c.globalCompositeOperation = "lighter";
      const glow = c.createRadialGradient(0, 0, 0, 0, 0, r * 1.3);
      glow.addColorStop(0, "rgba(255, 236, 170, 0.45)");
      glow.addColorStop(1, "rgba(255, 220, 120, 0)");
      c.fillStyle = glow;
      c.beginPath();
      c.arc(0, 0, r * 1.3, 0, Math.PI * 2);
      c.fill();
      c.rotate(-0.7 + Math.sin(now / 900 + turn) * 0.35);
      c.lineCap = "round";
      c.strokeStyle = "rgba(255, 246, 214, 0.9)";
      c.lineWidth = r * 0.12;
      c.beginPath();
      c.moveTo(0, r * 0.85);
      c.lineTo(0, -r * 0.3);
      c.stroke();
      const hy = -r * 0.5;
      const h = r * 0.26;
      c.fillStyle = "rgba(255, 240, 190, 0.85)";
      c.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        const ca = Math.cos(a), sa = Math.sin(a);
        c.moveTo(ca * h * 1.5, hy + sa * h * 1.5);
        c.lineTo(-sa * h * 0.4, hy + ca * h * 0.4);
        c.lineTo(sa * h * 0.4, hy - ca * h * 0.4);
        c.closePath();
      }
      c.arc(0, hy, h, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "rgba(255, 210, 110, 0.9)";
      c.lineWidth = Math.max(px, r * 0.04);
      c.stroke();
      break;
    }
    case "bridge": {
      // A pale glowing deck along the rectangle's long side, with planks across and rails.
      const across = z.rx >= z.ry;
      c.fillStyle = "rgba(190, 205, 245, 0.32)";
      zonePath(c, z);
      c.fill();
      c.lineCap = "round";
      const len = across ? z.rx : z.ry;
      const half = across ? z.ry : z.rx;
      const line = (a: number, b: number, d: number, e: number) => {
        // From (a along, b across) to (d, e), turned to the bridge's way.
        c.beginPath();
        if (across) {
          c.moveTo(z.x + a, z.y + b);
          c.lineTo(z.x + d, z.y + e);
        } else {
          c.moveTo(z.x + b, z.y + a);
          c.lineTo(z.x + e, z.y + d);
        }
        c.stroke();
      };
      c.strokeStyle = "rgba(235, 242, 255, 0.5)";
      c.lineWidth = Math.max(px, cell * 0.025);
      for (let s = -len + cell * 0.2; s < len; s += cell * 0.35) line(s, -half * 0.85, s, half * 0.85);
      for (const side of [-1, 1]) {
        c.strokeStyle = "rgba(170, 190, 255, 0.25)";
        c.lineWidth = cell * 0.2;
        line(-len, side * half, len, side * half);
        c.strokeStyle = "rgba(240, 246, 255, 0.9)";
        c.lineWidth = Math.max(px, cell * 0.06);
        line(-len, side * half, len, side * half);
      }
      break;
    }
    case "path": {
      // Bare earth, and plants pushed back along both long sides.
      const across = z.rx >= z.ry;
      c.fillStyle = "rgba(120, 92, 58, 0.6)";
      zonePath(c, z);
      c.fill();
      const len = across ? z.rx : z.ry;
      const half = across ? z.ry : z.rx;
      const rand = seeded(z.seed);
      for (const side of [-1, 1]) {
        for (let s = -len; s <= len; s += cell * 0.22) {
          const a = s + (rand() - 0.5) * cell * 0.15;
          const b = side * (half + (rand() - 0.2) * cell * 0.18);
          const [lx, ly] = across ? [z.x + a, z.y + b] : [z.x + b, z.y + a];
          const lean = across ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : side > 0 ? 0 : Math.PI;
          for (let k = 0; k < 3; k++) {
            const t = lean + (rand() - 0.5) * 1.6;
            const l = cell * (0.12 + 0.12 * rand());
            c.fillStyle = rand() < 0.5 ? "#3e7a2e" : "#5c9a3a";
            c.beginPath();
            c.ellipse(lx + Math.cos(t) * l * 0.6, ly + Math.sin(t) * l * 0.6, l * 0.6, l * 0.25, t, 0, Math.PI * 2);
            c.fill();
          }
        }
      }
      break;
    }
    case "fire-ring": {
      // Flames all round the edge, flickering, and a warm glow inside (it lights the dark too).
      c.globalCompositeOperation = "lighter";
      softFill(c, z, "#ff8a3a", 0.12, 0.3);
      const around = z.shape === "circle" ? Math.PI * (z.rx + z.ry) : 4 * (z.rx + z.ry);
      const n = Math.max(12, Math.min(160, Math.round(around / (cell * 0.22))));
      const rand = seeded(z.seed);
      for (let i = 0; i < n; i++) {
        const [fx, fy] = edgePoint(z, i / n);
        const tall = 0.28 + 0.16 * rand();
        const flick = 0.7 + 0.3 * Math.sin(now / 80 + i * 1.7 + rand() * 6);
        const h = cell * tall * flick;
        c.fillStyle = "rgba(230, 80, 20, 0.55)";
        c.beginPath();
        c.ellipse(fx, fy - h * 0.35, cell * 0.12, h * 0.7, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "rgba(255, 215, 110, 0.75)";
        c.beginPath();
        c.ellipse(fx, fy - h * 0.25, cell * 0.06, h * 0.4, 0, 0, Math.PI * 2);
        c.fill();
      }
      break;
    }
    case "acid": {
      // A green pool: bubbles swell and pop, drops fall into it.
      softFill(c, z, "#4f8a1a", 0.45, 0.85);
      c.save();
      zonePath(c, z);
      c.clip();
      c.lineWidth = Math.max(px, cell * 0.015);
      for (const s of spots(z, count(z, cell, 2.5, 120), 3)) {
        const ph = (now / (900 + 700 * s.r[0]) + s.r[1]) % 1;
        c.strokeStyle = rgba("#c8f070", 0.8 * (1 - ph));
        c.beginPath();
        c.arc(s.x, s.y, cell * 0.09 * ph, 0, Math.PI * 2);
        c.stroke();
      }
      c.strokeStyle = "rgba(170, 230, 90, 0.7)";
      c.lineWidth = Math.max(px, cell * 0.02);
      c.beginPath();
      for (const s of spots(z, count(z, cell, 1.2, 80), 2)) {
        const y = s.y + (((now / 400 + s.r[0]) % 1) - 0.5) * cell * 0.8;
        c.moveTo(s.x, y);
        c.lineTo(s.x - cell * 0.03, y + cell * 0.15);
      }
      c.stroke();
      c.restore();
      break;
    }
    case "web": {
      // Sticky webs stretched across the area, spokes and rings, over whoever's in it.
      c.fillStyle = "rgba(240, 240, 235, 0.08)";
      zonePath(c, z);
      c.fill();
      c.save();
      zonePath(c, z);
      c.clip();
      c.strokeStyle = "rgba(235, 235, 230, 0.6)";
      c.lineWidth = Math.max(px * 0.8, cell * 0.018);
      for (const s of spots(z, count(z, cell, 0.18, 30), 3)) {
        const R = cell * (1 + 0.6 * s.r[0]);
        const turn = s.r[1] * Math.PI;
        const spokes = 8;
        c.beginPath();
        for (let k = 0; k < spokes; k++) {
          const a = turn + (k / spokes) * Math.PI * 2;
          c.moveTo(s.x, s.y);
          c.lineTo(s.x + Math.cos(a) * R, s.y + Math.sin(a) * R);
        }
        for (let ring = 1; ring <= 4; ring++) {
          const rr = (R * ring) / 4.5;
          for (let k = 0; k <= spokes; k++) {
            const a = turn + (k / spokes) * Math.PI * 2;
            if (k) c.lineTo(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr);
            else c.moveTo(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr);
          }
        }
        c.stroke();
      }
      c.restore();
      break;
    }
    case "grease": {
      // A dark, oily patch with a sheen of colours and bright glints.
      softFill(c, z, "#2a2216", 0.6, 0.85);
      c.save();
      zonePath(c, z);
      c.clip();
      const sheen = ["#8a5aff", "#3ac0a0", "#e0b040"];
      for (const s of spots(z, count(z, cell, 0.6, 40), 3)) {
        c.fillStyle = rgba(sheen[Math.floor(s.r[0] * 3) % 3], 0.18);
        c.beginPath();
        c.ellipse(s.x, s.y, cell * (0.25 + 0.3 * s.r[1]), cell * (0.12 + 0.15 * s.r[2]), s.r[1] * 3, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = "rgba(255, 255, 255, 0.55)";
      for (const s of spots(z, count(z, cell, 0.8, 50), 2)) {
        c.beginPath();
        c.ellipse(s.x, s.y, cell * 0.08, cell * 0.025, -0.5, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
      break;
    }
    case "force-dome": {
      // A faint shimmering dome (or a wall, as a rectangle), a sheen sweeping across it.
      const R = Math.max(z.rx, z.ry);
      if (z.shape === "circle") {
        const g = c.createRadialGradient(z.x, z.y, R * 0.5, z.x, z.y, R);
        g.addColorStop(0, "rgba(150, 190, 255, 0.04)");
        g.addColorStop(1, "rgba(150, 190, 255, 0.28)");
        c.fillStyle = g;
      } else {
        c.fillStyle = "rgba(150, 190, 255, 0.18)";
      }
      zonePath(c, z);
      c.fill();
      c.strokeStyle = "rgba(205, 225, 255, 0.85)";
      c.lineWidth = Math.max(px, cell * 0.035);
      c.stroke();
      c.save();
      zonePath(c, z);
      c.clip();
      const at = ((now / 2600) % 1) * 4 * R - 2 * R;
      const sweep = c.createLinearGradient(z.x + at - R * 0.4, z.y - R * 0.4, z.x + at + R * 0.4, z.y + R * 0.4);
      sweep.addColorStop(0, "rgba(255, 255, 255, 0)");
      sweep.addColorStop(0.5, "rgba(230, 240, 255, 0.22)");
      sweep.addColorStop(1, "rgba(255, 255, 255, 0)");
      c.fillStyle = sweep;
      c.fillRect(z.x - z.rx, z.y - z.ry, 2 * z.rx, 2 * z.ry);
      c.restore();
      if (z.shape === "circle") {
        c.beginPath();
        c.ellipse(z.x, z.y, z.rx * 0.82, z.ry * 0.82, 0, -2.6, -1.7);
        c.strokeStyle = "rgba(255, 255, 255, 0.4)";
        c.lineWidth = cell * 0.06;
        c.lineCap = "round";
        c.stroke();
      }
      break;
    }
    case "tentacles": {
      // Black, rubbery tentacles springing from the ground all over it, thick at the root, writhing
      // and curling at the tip, pale suckers along them; a dark stain under them.
      softFill(c, z, "#0e0b12", 0.42, 0.85);
      c.lineCap = "round";
      c.lineJoin = "round";
      for (const s of spots(z, count(z, cell, 1.6, 60), 5)) {
        const len = cell * (0.55 + 0.5 * s.r[0]);
        const steps = 12;
        const seg = len / steps;
        const phase = s.r[1] * 20;
        const turn = s.r[3] < 0.5 ? -1 : 1;
        let ang = s.r[2] * Math.PI * 2;
        let x = s.x, y = s.y;
        const pts: [number, number][] = [[x, y]];
        for (let i = 1; i <= steps; i++) {
          const u = i / steps;
          // Curling more towards the tip, swaying as it writhes.
          ang += turn * (0.05 + 0.5 * u * u) + Math.sin(now / 480 + phase + u * 2.5) * 0.22 * u;
          x += Math.cos(ang) * seg;
          y += Math.sin(ang) * seg;
          pts.push([x, y]);
        }
        const w = cell * (0.13 + 0.07 * s.r[4]);
        for (let i = 1; i < pts.length; i++) {
          const k = 1 - (i - 1) / pts.length;
          c.strokeStyle = "#1a1422";
          c.lineWidth = Math.max(px, w * (0.25 + 0.75 * k));
          c.beginPath();
          c.moveTo(pts[i - 1][0], pts[i - 1][1]);
          c.lineTo(pts[i][0], pts[i][1]);
          c.stroke();
        }
        // A sheen along one side, and suckers.
        c.strokeStyle = "rgba(130, 110, 160, 0.5)";
        c.lineWidth = Math.max(px * 0.8, w * 0.16);
        c.beginPath();
        c.moveTo(pts[1][0], pts[1][1]);
        for (let i = 2; i < pts.length - 1; i++) c.lineTo(pts[i][0], pts[i][1]);
        c.stroke();
        c.fillStyle = "rgba(200, 180, 210, 0.55)";
        for (let i = 2; i < pts.length - 2; i += 2) {
          const k = 1 - i / pts.length;
          c.beginPath();
          c.arc(pts[i][0], pts[i][1], Math.max(px * 0.6, w * 0.16 * k), 0, Math.PI * 2);
          c.fill();
        }
        // The root, where it bursts from the ground.
        c.fillStyle = "rgba(8, 6, 10, 0.7)";
        c.beginPath();
        c.ellipse(s.x, s.y, w * 0.8, w * 0.5, 0, 0, Math.PI * 2);
        c.fill();
      }
      break;
    }
    case "black-sphere": {
      // A globe of black force: solid black for players (they can't see into it), its rim
      // glowing violet, darker currents turning inside, a shine as on glass.
      const R = Math.max(z.rx, z.ry);
      softFill(c, z, "#06040a", gm ? 0.6 : 0.96, 0.9);
      c.save();
      zonePath(c, z);
      c.clip();
      c.lineCap = "round";
      c.lineWidth = cell * 0.12;
      for (let k = 0; k < 4; k++) {
        const turn = now / (2600 + k * 500) + k * 1.6;
        c.strokeStyle = rgba(k % 2 ? "#2a1a44" : "#3a2460", 0.55);
        c.beginPath();
        c.ellipse(z.x, z.y, z.rx * (0.3 + 0.17 * k), z.ry * (0.3 + 0.17 * k), turn, 0.2, 2.2);
        c.stroke();
      }
      c.restore();
      const pulse = 0.6 + 0.4 * Math.sin(now / 700 + (z.seed % 628) / 100);
      zonePath(c, z);
      c.strokeStyle = rgba("#8a5ae0", 0.35 + 0.35 * pulse);
      c.lineWidth = Math.max(px, cell * 0.12);
      c.stroke();
      c.strokeStyle = rgba("#d8c4ff", 0.7);
      c.lineWidth = Math.max(px, cell * 0.03);
      c.stroke();
      c.beginPath();
      c.ellipse(z.x, z.y, z.rx * 0.8, z.ry * 0.8, 0, -2.6, -1.8);
      c.strokeStyle = "rgba(220, 200, 255, 0.35)";
      c.lineWidth = Math.max(px, R * 0.06);
      c.lineCap = "round";
      c.stroke();
      break;
    }
    case "quill": {
      // A quill pen floating beside its caster, bobbing, writing line after line in the air.
      const r = Math.max(z.rx, z.ry, cell * 0.35);
      const phase = (z.seed % 628) / 100;
      const write = (now / 2200 + phase) % 1;
      const bob = Math.sin(now / 500 + phase) * r * 0.08;
      c.translate(z.x, z.y);
      const halo = c.createRadialGradient(0, 0, 0, 0, 0, r * 1.5);
      halo.addColorStop(0, "rgba(255, 230, 160, 0.3)");
      halo.addColorStop(1, "rgba(255, 220, 140, 0)");
      c.fillStyle = halo;
      c.beginPath();
      c.arc(0, 0, r * 1.5, 0, Math.PI * 2);
      c.fill();
      // The line it's writing, under its tip.
      const tipX = -r * 0.9 + write * r * 1.8, tipY = r * 0.75;
      c.strokeStyle = "rgba(40, 30, 60, 0.85)";
      c.lineWidth = Math.max(px, r * 0.05);
      c.beginPath();
      for (let i = 0; i <= 30; i++) {
        const u = i / 30;
        const x = -r * 0.9 + u * write * r * 1.8;
        const y = tipY + Math.sin(u * write * 40 + phase) * r * 0.06;
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.stroke();
      // The quill: a feather leaning over, its nib at the end of the line.
      c.translate(tipX, tipY + bob - r * 0.05);
      c.rotate(-0.75 + Math.sin(now / 90) * 0.06);
      c.fillStyle = "rgba(246, 242, 232, 0.95)";
      c.strokeStyle = "rgba(120, 110, 100, 0.9)";
      c.lineWidth = Math.max(px * 0.7, r * 0.025);
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(r * 0.32, -r * 0.7, r * 0.06, -r * 1.55);
      c.quadraticCurveTo(-r * 0.24, -r * 0.8, 0, 0);
      c.fill();
      c.stroke();
      c.strokeStyle = "rgba(150, 130, 110, 0.9)";
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(r * 0.05, -r * 1.5);
      c.stroke();
      break;
    }
    case "marked": {
      c.fillStyle = rgba(z.color, 0.08);
      zonePath(c, z);
      c.fill();
      c.strokeStyle = z.color;
      c.lineWidth = Math.max(cell * 0.04, 2 * px);
      c.setLineDash([cell * 0.25, cell * 0.17]);
      c.stroke();
      c.setLineDash([]);
      if (z.label) {
        const size = Math.max(cell * 0.32, 12 * px);
        c.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        const w = c.measureText(z.label).width + size;
        const y = z.y - z.ry;
        c.fillStyle = "rgba(0, 0, 0, 0.6)";
        c.beginPath();
        c.roundRect(z.x - w / 2, y - size * 0.75, w, size * 1.5, size * 0.75);
        c.fill();
        c.fillStyle = "#ffffff";
        c.fillText(z.label, z.x, y);
      }
      break;
    }
  }
  c.restore();
}
