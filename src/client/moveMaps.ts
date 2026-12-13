// GM: asking for maps to be moved to another room (ui/MoveMap.tsx, shared/mapMove.ts) until the
// answer says where they went. Their pictures are copied first, a few in each ask, so a map with
// many pictures, or big ones, takes several asks.
import type { MapMoveProgress, MapMoveResult } from "../shared/mapMove";

/** Asks in a row that may copy nothing before it gives up: something's stuck, and asking again won't help. */
export const IDLE_ASKS = 3;

/**
 * Asks (`ask`) until the maps have moved, and gives back where they went. While pictures are still
 * being copied, each answer says how many are left: `onProgress` hears how many are done, of how
 * many there were to copy when the move began. Gives up with `stuck` as its message when several
 * asks in a row copy nothing; an ask that fails is the caller's to hear (nothing has moved).
 */
export async function moveUntilDone(ask: () => Promise<MapMoveResult | MapMoveProgress>, onProgress: (done: number, total: number) => void, stuck: string): Promise<MapMoveResult> {
  let total = 0;
  let idle = 0;
  for (;;) {
    const r = await ask();
    if (!("copying" in r)) return r;
    total = Math.max(total, r.copying.left + r.copying.copied);
    onProgress(total - r.copying.left, total);
    idle = r.copying.copied > 0 ? 0 : idle + 1;
    if (idle >= IDLE_ASKS) throw new Error(stuck);
  }
}
