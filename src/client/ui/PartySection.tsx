// The party at the top of Tokens & images, for the GM and players alike: each character from their
// sheet (party.ts), in the token they'll have on the map, to place with a click. The GM can choose
// a character's figure (their class's, or any other), or give them a picture of their own instead,
// for every room. Who plays whom is picked here too, by the player (I play them) or the GM, for
// every room: per-player sight sees through it. So are a character's dice (shared/diceSets.ts),
// by their player or the GM: their rolls come in them. So are a character's poses, pictures of them
// lunging, crouching, on horseback..., by their own player or the GM (for anyone, played or not):
// added here and picked on their card (CharacterCard.tsx), and their tokens show the pose in every room.

import { useEffect, useRef, useState } from "preact/hooks";
import { BedDouble, Box, GalleryHorizontalEnd, ImagePlus, PersonStanding, Plus, Sunrise, Trash2, Undo2, UserRound, UserRoundCheck } from "lucide-preact";
import { MAX_POSES, MOUNT_SIZE, SCRIPT_VERSION, characterLabel, longRestGain, type Character, type CharacterPlayer, type CharacterPose, type RestKind } from "../../shared/characters";
import { CHARACTER_DICE, PLAIN_DICE, diceClass, diceSet, type DiceSetId } from "../../shared/diceSets";
import { classFigureOf, figureOf } from "../npcs/pcTokens";
import { PC_FIGURE_CHOICES } from "../npcs/table";
import {
  REST_UNDO_MS,
  addCharacterPose,
  characterPictureUrl,
  clearCharacterPicture,
  drawCharacter,
  mayChooseDice,
  mayChoosePose,
  newPartyDay,
  partyRest,
  placeCharacter,
  poseNameFromFile,
  posePictureUrl,
  removeCharacterPose,
  removePoseModel,
  renameCharacterPose,
  replacePosePicture,
  setCharacterDice,
  setCharacterFigure,
  setCharacterPicture,
  setCharacterPlayer,
  setCharacterPoseSize,
  setPoseModel,
  undoRest,
} from "../party";
import { ConfirmDialog, cx, useRoom, useRoomState } from "./common";

/** A character's token, small: their picture, or their figure drawn. */
function Preview(props: { c: Character }) {
  const room = useRoom();
  const ref = useRef<HTMLCanvasElement>(null);
  const { c } = props;
  useEffect(() => {
    if (c.picture || !ref.current) return;
    void drawCharacter(ref.current, c, Math.ceil(56 * (window.devicePixelRatio || 1))).catch(() => undefined);
  }, [c.id, c.race, c.culture, c.cls, c.cls2, c.subclass, c.picture, c.figure]);
  return c.picture ? (
    <img class="party-preview" src={characterPictureUrl(room.roomId, c)} alt="" />
  ) : (
    <canvas ref={ref} class="party-preview" aria-hidden="true" />
  );
}

/**
 * GM: who plays a character, a player at the table or nobody (a native list over the button, like
 * the figure's). It shows the first of the browsers playing them; picking a player adds theirs.
 */
function PlayedBy(props: { c: Character; busy: boolean; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const room = useRoom();
  const { c, busy, act } = props;
  const here = useRoomState((s) => s.players);
  const players = c.players ?? [];
  const choices: CharacterPlayer[] = [];
  for (const p of [...players, ...here.filter((h) => h.role !== "gm" && !h.display)]) {
    if (!choices.some((x) => x.userId === p.userId)) choices.push({ userId: p.userId, name: p.name });
  }
  const names = players.map((p) => p.name).join(", ");
  return (
    <span class={cx("icon-btn party-figure", players.length > 0 && "active")} title={names ? `Played by ${names} (every room)` : "Who plays them: nobody yet"}>
      <UserRound size={16} />
      <select
        aria-label={`Who plays ${c.name}`}
        disabled={busy}
        value={players[0]?.userId ?? ""}
        onChange={(e) => {
          const pick = choices.find((p) => p.userId === e.currentTarget.value) ?? null;
          void act(() => setCharacterPlayer(room, c, !!pick, pick));
        }}
      >
        <option value="">Nobody</option>
        {choices.map((p) => (
          <option key={p.userId} value={p.userId}>
            {p.name}
          </option>
        ))}
      </select>
    </span>
  );
}

/**
 * A character's dice: a die in them, with a native list over it (like the figure's). A set another
 * character has can't be picked: no two share one.
 */
function DicePick(props: { c: Character; busy: boolean; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const room = useRoom();
  const others = useRoomState((s) => s.party?.characters ?? []);
  const { c, busy, act } = props;
  const mine = c.dice ?? PLAIN_DICE;
  const set = diceSet(mine);
  const holder = (id: DiceSetId) => (id === PLAIN_DICE ? undefined : others.find((x) => x.id !== c.id && x.dice === id));
  return (
    <span class="icon-btn party-figure party-dice" title={`Their dice: ${set.name}, ${set.look} (every room)`}>
      <span class={cx("party-die", diceClass(mine))} aria-hidden="true">
        <span class="die">20</span>
      </span>
      <select
        aria-label={`Dice for ${c.name}`}
        disabled={busy}
        value={mine}
        onChange={(e) => {
          const dice = e.currentTarget.value as DiceSetId;
          void act(() => setCharacterDice(room, c, dice));
        }}
      >
        {CHARACTER_DICE.map((s) => {
          const other = holder(s.id);
          return (
            <option key={s.id} value={s.id} disabled={!!other}>
              {s.name}: {s.look}
              {other ? ` (${characterLabel(other)}'s)` : ""}
            </option>
          );
        })}
      </select>
    </span>
  );
}

/** One of a character's poses in their row's list (their own player's or the GM's): its picture, its name to change, a new picture, and taking it away. */
function PoseRow(props: { c: Character; pose: CharacterPose; busy: boolean; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const room = useRoom();
  const { c, pose, busy, act } = props;
  const [name, setName] = useState(pose.name);
  const [mount, setMount] = useState(pose.size === MOUNT_SIZE);
  const [asking, setAsking] = useState<"pose" | "model" | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const modelFile = useRef<HTMLInputElement>(null);
  const tall = pose.modelHeight ? `${pose.modelHeight.toFixed(2)} m tall` : "";
  useEffect(() => setName(pose.name), [pose.name]);
  useEffect(() => setMount(pose.size === MOUNT_SIZE), [pose.size]);
  const rename = () => {
    const next = name.trim();
    if (!next || next === pose.name) return setName(pose.name);
    void act(() => renameCharacterPose(room, c, pose, next));
  };
  return (
    <li class="party-pose">
      <img class="party-pose-picture" src={posePictureUrl(room.roomId, c, pose)} alt="" />
      <input
        class="party-pose-name"
        value={name}
        maxLength={40}
        aria-label={`Name of ${c.name}'s pose`}
        disabled={busy}
        onInput={(e) => setName(e.currentTarget.value)}
        onBlur={rename}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setName(pose.name);
        }}
      />
      <button class="icon-btn" disabled={busy} title="A new picture for this pose" aria-label={`New picture for the pose ${pose.name}`} onClick={() => file.current?.click()}>
        <ImagePlus size={16} />
      </button>
      <button
        class={cx("icon-btn", pose.model && "active")}
        disabled={busy}
        title={pose.model ? `3D model${tall ? `, ${tall}` : ""}: choose a new one` : "A 3D model for this pose (.glb), to stand in 3D instead of the picture"}
        aria-label={pose.model ? `New 3D model for the pose ${pose.name}` : `3D model for the pose ${pose.name}`}
        onClick={() => modelFile.current?.click()}
      >
        <Box size={16} />
      </button>
      <button class="icon-btn danger" disabled={busy} title="Take this pose away" aria-label={`Take away the pose ${pose.name}`} onClick={() => setAsking("pose")}>
        <Trash2 size={16} />
      </button>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) void act(() => replacePosePicture(room, c, pose, f));
        }}
      />
      <label class="party-pose-mount small" title="On a mount, their tokens are two squares while they're in this pose, in every room">
        <input
          type="checkbox"
          checked={mount}
          disabled={busy}
          onChange={(e) => {
            const on = e.currentTarget.checked;
            // Ticked at once; untouched again if the Worker says no.
            setMount(on);
            void act(async () => {
              try {
                await setCharacterPoseSize(room, c, pose, on ? MOUNT_SIZE : 1);
              } catch (err) {
                setMount(pose.size === MOUNT_SIZE);
                throw err;
              }
            });
          }}
        />
        Mount: 2 squares
      </label>
      <input
        ref={modelFile}
        type="file"
        accept=".glb,model/gltf-binary"
        hidden
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) void act(() => setPoseModel(room, c, pose, f));
        }}
      />
      {pose.model && (
        <p class="party-pose-model small muted">
          3D model{tall ? ` · ${tall}` : ""}
          <button class="link-btn" disabled={busy} aria-label={`Take away the 3D model of the pose ${pose.name}`} onClick={() => setAsking("model")}>
            Remove
          </button>
        </p>
      )}
      {asking === "pose" && (
        <ConfirmDialog
          title="Take this pose away?"
          message={`${c.name}'s pose "${pose.name}" and its picture${pose.model ? " and 3D model" : ""} go, in every room. If they're in it, they're back in their usual picture.`}
          confirmLabel="Take it away"
          danger
          onConfirm={() => act(() => removeCharacterPose(room, c, pose))}
          onClose={() => setAsking(null)}
        />
      )}
      {asking === "model" && (
        <ConfirmDialog
          title="Take this 3D model away?"
          message={`In 3D, ${c.name} stands as the picture again in the pose "${pose.name}". The pose and its picture stay.`}
          confirmLabel="Take it away"
          onConfirm={() => act(() => removePoseModel(room, c, pose))}
          onClose={() => setAsking(null)}
        />
      )}
    </li>
  );
}

/** A character's poses, under their row (their own player's or the GM's): each to name, change or take away, and Add a pose (one picture or several). */
function Poses(props: { c: Character; busy: boolean; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const room = useRoom();
  const { c, busy, act } = props;
  const file = useRef<HTMLInputElement>(null);
  const poses = c.poses ?? [];
  const left = MAX_POSES - poses.length;
  return (
    <div class="party-poses">
      <p class="small muted">
        Pictures of {c.name} in other poses. Pick one on their card, under Pose: their tokens show it for everyone, in every room, on the flat map and in 3D. Tick Mount for one on horseback
        or another big mount: their tokens are two squares while they're in it.
        A pose can also have a 3D model (<Box size={12} aria-hidden="true" />, a .glb file up to 2 MB and 10,000 triangles), to stand in the 3D view instead of the picture.
      </p>
      {poses.length > 0 && (
        <ul class="party-pose-list">
          {poses.map((p) => (
            <PoseRow key={p.id} c={c} pose={p} busy={busy} act={act} />
          ))}
        </ul>
      )}
      <button class="btn btn-sm" disabled={busy || left <= 0} title={left > 0 ? "One picture or several: each is a pose, named after its file" : `${MAX_POSES} poses at most`} onClick={() => file.current?.click()}>
        <Plus size={14} /> Add a pose
      </button>
      <input
        ref={file}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.currentTarget.files ?? [])].slice(0, Math.max(0, left));
          e.currentTarget.value = "";
          if (files.length)
            void act(async () => {
              for (const f of files) await addCharacterPose(room, c, f, poseNameFromFile(f.name));
            });
        }}
      />
    </div>
  );
}

/** The poses button on a character's row, for their own player, and for the GM beside every character. It opens their poses under the row. */
function PosesButton(props: { c: Character; busy: boolean; open: boolean; toggle: () => void }) {
  const { c } = props;
  return (
    <button
      class={cx("icon-btn", props.open && "active")}
      disabled={props.busy}
      aria-expanded={props.open}
      title={c.poses?.length ? `Poses (${c.poses.length}): pictures of ${c.name} lunging, crouching, on horseback...` : `Poses: pictures of ${c.name} lunging, crouching, on horseback...`}
      aria-label={`Poses for ${c.name}`}
      onClick={props.toggle}
    >
      <GalleryHorizontalEnd size={16} />
    </button>
  );
}

function PartyRow(props: { c: Character; gm: boolean }) {
  const room = useRoom();
  const { c, gm } = props;
  const [busy, setBusy] = useState(false);
  const [posing, setPosing] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const act = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      room.toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const who = [c.player, c.summary || [c.race, c.cls].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
  const classFigure = classFigureOf(c);
  const nameOf = (icon: string) => PC_FIGURE_CHOICES.find((f) => f.icon === icon)?.name ?? icon;
  // Who plays them, picked in this list: this browser ("you"), and the names the others joined under.
  const meId = useRoomState((s) => s.me?.userId);
  const players = c.players ?? [];
  const mine = !gm && players.some((p) => p.userId === meId);
  const playedBy = players.map((p) => (!gm && p.userId === meId ? "you" : p.name)).join(", ");
  return (
    <li class="party-row">
      <button class="party-place" disabled={busy} title={`Place ${c.name} in the middle of your view`} onClick={() => void act(() => placeCharacter(room, c))}>
        <Preview c={c} />
        <span class="party-text">
          <span class="party-name">{c.name}</span>
          <span class="small muted">{who}</span>
          {playedBy && <span class="small muted">Played by {playedBy}</span>}
        </span>
      </button>
      {!gm && (
        <span class="party-gm">
          <button
            class={cx("icon-btn", mine && "active")}
            disabled={busy}
            aria-pressed={mine}
            title={mine ? `You play ${c.name} (click if you don't)` : `I play ${c.name}`}
            aria-label={mine ? `You play ${c.name}` : `I play ${c.name}`}
            onClick={() => void act(() => setCharacterPlayer(room, c, !mine))}
          >
            {mine ? <UserRoundCheck size={16} /> : <UserRound size={16} />}
          </button>
          {mayChooseDice(room, c) && <DicePick c={c} busy={busy} act={act} />}
          {mayChoosePose(room, c) && <PosesButton c={c} busy={busy} open={posing} toggle={() => setPosing(!posing)} />}
        </span>
      )}
      {gm && (
        <span class="party-gm gm">
          <PlayedBy c={c} busy={busy} act={act} />
          <DicePick c={c} busy={busy} act={act} />
          <PosesButton c={c} busy={busy} open={posing} toggle={() => setPosing(!posing)} />
          {/* The figure: a native list over the button, so it opens the browser's own picker. */}
          <span class="icon-btn party-figure" title={`Their figure: ${nameOf(figureOf(c))} (every room)`}>
            <PersonStanding size={16} />
            <select
              aria-label={`Figure for ${c.name}`}
              disabled={busy}
              value={figureOf(c) === classFigure ? "" : figureOf(c)}
              onChange={(e) => {
                const figure = e.currentTarget.value;
                void act(() => setCharacterFigure(room, c, figure || null));
              }}
            >
              <option value="">Their class's: {nameOf(classFigure)}</option>
              {PC_FIGURE_CHOICES.filter((f) => f.icon !== classFigure).map((f) => (
                <option key={f.icon} value={f.icon}>
                  {f.name}
                </option>
              ))}
            </select>
          </span>
          <button class="icon-btn" disabled={busy} title="Use a picture of your own for their token (every room)" aria-label={`Picture for ${c.name}`} onClick={() => file.current?.click()}>
            <ImagePlus size={16} />
          </button>
          {c.picture && (
            <button class="icon-btn" disabled={busy} title="Back to their figure" aria-label={`Figure for ${c.name}`} onClick={() => void act(() => clearCharacterPicture(room, c))}>
              <Undo2 size={16} />
            </button>
          )}
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (f) void act(() => setCharacterPicture(room, c, f));
            }}
          />
        </span>
      )}
      {posing && mayChoosePose(room, c) && <Poses c={c} busy={busy} act={act} />}
    </li>
  );
}

const restName = (kind: RestKind) => (kind === "successive" ? "successive long rest" : "long rest");
const NO_CHARACTERS: Character[] = [];

/**
 * One character in the GM's "rest first?" list: what the long rest gives them back on their sheet,
 * with a tick on their HP to leave it out (someone who lost body points and has since got fatigue
 * back shows HP above their body points, so the sheet can't tell).
 */
function RestRow(props: { c: Character; kind: RestKind; noHp: boolean; toggle: (on: boolean) => void }) {
  const { c, kind } = props;
  const g = longRestGain(c, kind);
  return (
    <li>
      <span class="party-rest-name">{characterLabel(c)}</span>
      {g.hp ? (
        <label title="Untick it for someone who has lost body points and since got fatigue back: their sheet can't show it, and a long rest gives them no HP">
          <input type="checkbox" checked={!props.noHp} onChange={(e) => props.toggle(e.currentTarget.checked)} />
          +{g.hp} HP ({c.hp} → {(c.hp ?? 0) + g.hp})
        </label>
      ) : (
        <span class="muted">{g.held ? "no HP back: lost body points" : g.hp === 0 ? "HP full" : "HP: their sheets' script needs updating"}</span>
      )}
      {g.sp ? <span>+{g.sp} SP</span> : null}
    </li>
  );
}

/**
 * GM: rests for the whole party, under the date and under the party. **New day for the party**:
 * nothing prayed for and ki full on every card, with the long rest picked. **Long rest for the
 * party**: the long rest alone (8 hours: a second or third in a day), prayers kept, ki full. A
 * long rest puts spell points back by its kind, and HP by each sheet's own "Long rest (8 hours)",
 * only at full body points. Either asks first, listing what each character gets back, since it
 * changes every sheet, and can be taken back for half an hour after.
 */
export function NewPartyDay() {
  const room = useRoom();
  const characters = useRoomState((s) => s.party?.characters ?? NO_CHARACTERS);
  const undos = useRoomState((s) => s.restUndo);
  const undo = undos.at(-1) ?? null;
  const [rest, setRest] = useState<RestKind | "none">("long");
  const [asking, setAsking] = useState<"day" | "rest" | null>(null);
  const [noHp, setNoHp] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // An Undo goes when its half hour is up.
  useEffect(() => {
    if (!undos.length) return;
    const first = Math.min(...undos.map((u) => u.at));
    const t = setTimeout(() => room.store.set((s) => ({ restUndo: s.restUndo.filter((u) => Date.now() - u.at < REST_UNDO_MS) })), Math.max(0, first + REST_UNDO_MS - Date.now()));
    return () => clearTimeout(t);
  }, [undos, room]);
  const kind = rest === "none" ? null : rest;
  const ask = (what: "day" | "rest") => {
    setNoHp([]);
    setAsking(what);
  };
  const go = async () => {
    const what = asking;
    setAsking(null);
    setBusy(true);
    try {
      const { error } = what === "day" ? await newPartyDay(room, kind, { noHp }) : await partyRest(room, { newDay: false, rest: kind, noHp });
      if (error) room.toast(error, "error");
      else if (what === "rest" && kind) room.toast(`A ${restName(kind)}: HP and spell points back on the sheets, and ki full.`);
      else room.toast(kind ? `A new day: prayers cleared, ki full, and a ${restName(kind)}'s HP and spell points back on the sheets.` : "A new day: prayers cleared and ki full.");
    } finally {
      setBusy(false);
    }
  };
  const back = async () => {
    setBusy(true);
    try {
      const what = undo?.what === "rest" ? "long rest" : "new day";
      const error = await undoRest(room);
      room.toast(error ?? `The ${what} is taken back: prayers, ki, HP and spell points as they were.`, error ? "error" : undefined);
    } finally {
      setBusy(false);
    }
  };
  const count = characters.length;
  const who = `${count} character${count === 1 ? "" : "s"}`;
  return (
    <div class="party-day">
      {asking ? (
        <div class="party-day-ask" role="group" aria-label={asking === "day" ? "Start a new day?" : "Give the party a long rest?"}>
          <span class="small">
            {asking === "day"
              ? `A new day for ${who}: prayers cleared and ki full${kind ? `, and a ${restName(kind)}` : ""}.`
              : `A ${restName(kind ?? "long")} for ${who}: 8 hours, prayers kept, ki full.`}
            {kind ? " Back on their sheets:" : ""}
          </span>
          {kind && (
            <ul class="party-rest-list">
              {characters.map((c) => (
                <RestRow key={c.id} c={c} kind={kind} noHp={noHp.includes(c.id)} toggle={(on) => setNoHp((ids) => (on ? ids.filter((id) => id !== c.id) : [...ids, c.id]))} />
              ))}
            </ul>
          )}
          <span class="party-day-buttons">
            <button class="btn btn-sm btn-primary" onClick={() => void go()}>
              {asking === "day" ? "Start the new day" : "Give the long rest"}
            </button>
            <button class="btn btn-sm" onClick={() => setAsking(null)}>
              Cancel
            </button>
          </span>
        </div>
      ) : (
        <>
          <button class="btn btn-sm" disabled={busy || !count} title="Every character: nothing prayed for, and ki full, with the rest picked" onClick={() => ask("day")}>
            <Sunrise size={14} /> New day for the party
          </button>
          <button
            class="btn btn-sm"
            disabled={busy || !count || !kind}
            title="8 hours of rest without a new day (prayers kept): HP and spell points back, and ki full. For a second or third long rest in a day."
            onClick={() => ask("rest")}
          >
            <BedDouble size={14} /> Long rest for the party
          </button>
        </>
      )}
      <label class="field inline small" title="A long rest gives back HP by each sheet's Long rest (8 hours), only at full body points, and spell points: 3 × level + CON + spell stat, or 3 × (level + CON + spell stat) for a successive one (a second day of rest)">
        <span>Rest</span>
        <select value={rest} onChange={(e) => setRest(e.currentTarget.value as RestKind | "none")}>
          <option value="long">Long rest</option>
          <option value="successive">Successive long rest</option>
          <option value="none">No rest</option>
        </select>
      </label>
      {undo && !asking && (
        <button class="btn btn-sm" disabled={busy} title="Prayers, ki, HP and spell points as they were before it" onClick={() => void back()}>
          <Undo2 size={14} /> Undo the {undo.what === "rest" ? "long rest" : "new day"} ({new Date(undo.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })})
        </button>
      )}
    </div>
  );
}

export function PartySection() {
  const party = useRoomState((s) => s.party);
  const gm = useRoomState((s) => s.me?.role === "gm");
  if (!party) return null;
  if (!party.configured) {
    return gm ? (
      <div class="party">
        <h3>Party</h3>
        <p class="small muted">Link the party's character sheets in Room settings › Character sheets, and their tokens show here.</p>
      </div>
    ) : null;
  }
  return (
    <div class="party">
      <h3>Party</h3>
      {party.error && <p class="small error-text">{party.error}</p>}
      {gm && !party.error && (party.scriptVersion ?? 0) < SCRIPT_VERSION && (
        <p class="small muted script-old">
          The character sheets' script is {party.scriptVersion ? `version ${party.scriptVersion}` : "an older version"}; version {SCRIPT_VERSION} is out. Put the new one in
          (Help › Set up the character sheets) for everything on the cards to work.
        </p>
      )}
      {party.characters.length ? (
        <>
          <ul class="party-list">
            {party.characters.map((c) => (
              <PartyRow key={c.id} c={c} gm={gm} />
            ))}
          </ul>
          {gm && <NewPartyDay />}
        </>
      ) : (
        !party.error && <p class="small muted">No character sheets in the folder yet.</p>
      )}
    </div>
  );
}
