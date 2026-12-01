// The dice thrown on the map (dice3d.ts): a layer over it, under the bars, never in the way of a
// click, where each roll this page gets is thrown in 3D (unless this device has them off). A natural
// 20 or 2 then gets its CRIT! or FUMBLE! (critSplash.ts) as the dice land, or at once if they aren't thrown.
import { useEffect, useRef } from "preact/hooks";
import { announce, clearSplashes, splashOf, whenLanded } from "../critSplash";
import { throwDice } from "../dice3d";
import { useRoom } from "./common";

export function DiceThrow() {
  const room = useRoom();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = room.onRoll((m) => {
      const splash = splashOf(m);
      if (ref.current) void throwDice(ref.current, m, splash ? whenLanded(splash) : undefined);
      else if (splash) announce(splash);
    });
    // Leaving the room: nothing of it splashes in the next one.
    return () => {
      off();
      clearSplashes();
    };
  }, [room]);
  return <div class="dice-throw" ref={ref} aria-hidden="true" />;
}
