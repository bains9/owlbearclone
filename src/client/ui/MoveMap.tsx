// GM: Move to another room… for a map (shared/mapMove.ts), from its row in Scenes. The window that
// picks one of the GM's other rooms and moves the map there with everything it has, or copies it
// (**Leave a copy here**), and says where it went, with a way to open that room on it. A map with
// several levels goes whole unless the GM says otherwise. It lives outside the Scenes panel: the
// map's row goes once it has left, and the window stays to say so.
import { useEffect, useState } from "preact/hooks";
import { api } from "../api";
import { levelsOf, mapNameOf } from "../levels";
import { moveUntilDone } from "../moveMaps";
import { navigate, noteArrival } from "../nav";
import { mapHeld, mapMovedText, mapNames, type MapMoveResult } from "../../shared/mapMove";
import type { RoomSummary, Scene } from "../../shared/types";
import { Modal, useRoom, useRoomState } from "./common";

export function MoveMapDialog() {
  const room = useRoom();
  const id = useRoomState((s) => s.moveMap);
  if (!id || !room.isGm) return null;
  return <MoveMapWindow key={id} sceneId={id} onClose={() => room.store.set({ moveMap: null })} />;
}

/** The maps one move takes: a scene, or a map's levels, by the map's own name (`whole`). */
interface Going {
  maps: Scene[];
  whole: string | undefined;
}

function MoveMapWindow(props: { sceneId: string; onClose: () => void }) {
  const room = useRoom();
  const scenes = useRoomState((s) => s.scenes);
  const live = useRoomState((s) => s.activeSceneId);
  const placed = useRoomState((s) => s.placed);
  // While it's moving and after, as it was: it leaves this room before the answer comes.
  const [sent, setSent] = useState<Going | null>(null);
  const scene = scenes[props.sceneId];
  const levels = scene ? levelsOf(scenes, scene) : [];
  const [allLevels, setAllLevels] = useState(true);
  const [keep, setKeep] = useState(false);
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<MapMoveResult | null>(null);

  useEffect(() => {
    api.listRooms().then(
      (list) => setRooms(list.filter((r) => r.id !== room.roomId)),
      (err: Error) => {
        setRooms([]);
        setError(err.message);
      },
    );
  }, [room.roomId]);

  const whole = levels.length > 1 && allLevels;
  const going: Going = sent ?? { maps: scene ? (whole ? levels : [scene]) : [], whole: whole ? mapNameOf(levels) : undefined };
  const one = going.maps.length === 1;
  const names = mapNames(
    going.maps.map((s) => s.name),
    going.whole,
  );
  // A map players are on stays (it can be copied): moving one never changes what anyone sees.
  const held = keep || sent ? null : mapHeld(going.maps, Object.keys(scenes).length, live, Object.values(placed));
  // A room's every map can go, players on one or not: worth saying before it does.
  const last = !keep && !sent && going.maps.length > 0 && going.maps.length >= Object.keys(scenes).length;

  // Not while it's moving: the answer would have nowhere to go.
  const close = () => {
    if (!busy) props.onClose();
  };

  if (done) {
    const single = done.moved.length === 1;
    const open = (e: MouseEvent) => {
      // A plain click opens it here; Ctrl+click or the middle button, in a tab of its own.
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      noteArrival(`${mapNames(done.moved, going.whole)} ${single ? "is" : "are"} here now. Players don't see ${single ? "it" : "them"} until you show ${single ? "it" : "them"}.`, done.maps[0]?.id);
      props.onClose();
      navigate(`/r/${done.room.id}`);
    };
    return (
      <Modal title={done.copied ? "Copied to another room" : "Moved to another room"} onClose={props.onClose}>
        <p class="confirm-message">{mapMovedText(done, going.whole)}</p>
        {done.stuck && (
          <p class="error-text small">
            {done.stuck} {single ? "It's" : "They're"} in both rooms now: look at both, then delete {single ? "it" : "them"} in one.
          </p>
        )}
        {!done.stuck && !done.copied && going.maps.some((s) => s.mapAssetId) && (
          <p class="muted small">{single ? "Its picture stays" : "Their pictures stay"} in this room's uploaded maps, to use again or delete.</p>
        )}
        <div class="dialog-actions">
          <button class="btn" onClick={props.onClose}>
            Close
          </button>
          <a class="btn btn-primary" href={`/r/${done.room.id}`} onClick={open}>
            Open {done.room.name}
          </a>
        </div>
      </Modal>
    );
  }

  const move = async () => {
    const ids = going.maps.map((s) => s.id);
    setSent(going);
    setBusy(true);
    setProgress(null);
    setError(null);
    try {
      // Its pictures go first, a few in each ask: asked until it answers with where the map went.
      const its = one ? "its" : "their";
      setDone(
        await moveUntilDone(
          () => api.moveMaps(room.roomId, to, ids, keep),
          (copied, total) => setProgress(`Copying ${its} pictures: ${copied} of ${total}…`),
          `${keep ? "Nothing was copied" : "Nothing moved"}: ${its} pictures couldn't be copied. Try again.`,
        ),
      );
    } catch (err) {
      setError((err as Error).message);
      setSent(null);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <Modal title="Move to another room" onClose={close}>
      {going.maps.length ? (
        <p class="confirm-message">
          <strong>{names}</strong> {one ? "goes" : "go"} to the room you choose, as {one ? "a new scene" : "new scenes"} after that room's own, with everything on{" "}
          {one ? "it" : "them"}: the picture and map data, grid, fog, lighting and walls, what the party has explored, drawings and notes, and every token with its picture,
          stats and HP. {keep ? "A copy stays in this room." : `${one ? "It leaves" : "They leave"} this room.`}
        </p>
      ) : (
        <p class="confirm-message">That map isn't in this room any more.</p>
      )}
      {going.maps.length > 0 &&
        (!rooms ? (
          <p class="muted small">Loading your rooms…</p>
        ) : !rooms.length && !error ? (
          <p class="muted small">You have no other room. Make one on the start page first.</p>
        ) : (
          <>
            <label class="field">
              <span>Room</span>
              <select value={to} disabled={busy} onChange={(e) => setTo(e.currentTarget.value)}>
                <option value="">Choose a room…</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            {levels.length > 1 && (
              <div>
                <label class="check" title="Unticked, only this level goes, and the map's levels are in two rooms">
                  <input type="checkbox" checked={allLevels} disabled={busy} onChange={(e) => setAllLevels(e.currentTarget.checked)} />{" "}
                  {`All ${levels.length} levels of “${mapNameOf(levels)}”`}
                </label>
              </div>
            )}
            <div>
              <label class="check" title="The map stays in this room too. The two are separate from then on">
                <input type="checkbox" checked={keep} disabled={busy} onChange={(e) => setKeep(e.currentTarget.checked)} /> Leave a copy here
              </label>
            </div>
            {held && <p class="error-text small">{held}</p>}
            {last && <p class="muted small">{one ? "It's this room's only map" : "They're this room's only maps"}: players here will have no map until you make one.</p>}
            <p class="muted small">Players there don't see it until you show it to them. Nothing leaves this room until the other room has all of it.</p>
          </>
        ))}
      {progress && (
        <p class="muted small" role="status">
          {progress}
        </p>
      )}
      {error && <p class="error-text small">{error}</p>}
      <div class="dialog-actions">
        <button class="btn" onClick={close} disabled={busy}>
          Cancel
        </button>
        <button class="btn btn-primary" disabled={busy || !going.maps.length || !to || !!held} onClick={move}>
          {busy ? (keep ? "Copying…" : "Moving…") : keep ? "Copy" : "Move"}
        </button>
      </div>
    </Modal>
  );
}
