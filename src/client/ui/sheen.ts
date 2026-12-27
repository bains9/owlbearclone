// The dice tray's sheen: a band of light that crosses a painted dice set's dice now and then, for
// as long as the tray shows (styles.css .die-sheen).
//
// It was an animation that never ends: crossing for the first 2.1 of every 6 seconds, at rest for
// the other 3.9. But an animation that is running, even one at rest, has the browser work out
// every die's style again on each frame the page draws, and while someone pans the map that is
// every frame. So a sweep is one crossing, started here by a timer, and between sweeps nothing
// is running at all.

/** How often the sheen crosses the tray. */
export const SHEEN_EVERY_MS = 6000;
/** On the tray (.dice-row) while its sheen is crossing. */
export const SHEEN_CLASS = "sheen-sweep";

/** As much of the tray's element as this needs (so it can be tried without a page). */
export interface SheenTray {
  classList: { add(name: string): void; remove(name: string): void };
  addEventListener(type: "animationend", fn: (e: { animationName: string }) => void): void;
  removeEventListener(type: "animationend", fn: (e: { animationName: string }) => void): void;
}

/**
 * Sweeps the tray's sheen now, and every six seconds from now, while the page is in sight.
 * Returns what stops it. `visible`: whether the page is in sight (a hidden tab starts no sweep).
 */
export function sweepSheen(tray: SheenTray, o: { visible?: () => boolean } = {}): () => void {
  const visible = o.visible ?? (() => typeof document === "undefined" || document.visibilityState === "visible");
  const sweep = () => {
    if (visible()) tray.classList.add(SHEEN_CLASS);
  };
  // Each die's strip says when it has crossed (the first to say so is enough: they cross together).
  const rest = (e: { animationName: string }) => {
    if (e.animationName === "dice-sheen-slide") tray.classList.remove(SHEEN_CLASS);
  };
  tray.addEventListener("animationend", rest);
  sweep();
  const timer = setInterval(sweep, SHEEN_EVERY_MS);
  return () => {
    clearInterval(timer);
    tray.removeEventListener("animationend", rest);
    tray.classList.remove(SHEEN_CLASS);
  };
}
