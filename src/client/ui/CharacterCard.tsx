// A character's card when their token is selected (anyone at the table), above the selection bar on
// the right (over it, on a phone). It folds down to its name, HP, AC, initiative and SP, as each
// device last chose (folded to begin with on a phone). Open, it has the rest:
// HP, AC, initiative and spell points as their sheet has them now, their attacks as one-tap rolls
// (to hit, and damage) in the chat, and a link to open the sheet itself. After your own natural 20
// to hit with an attack (a critical hit), its damage button rolls the crit's damage until you roll it.
// A rogue's card has a Sneak attack box: ticked, the next damage roll adds the sheet's sneak attack
// dice for that weapon (fewer when it's ranged or thrown, as the sheet has them), then unticks.
// Adv or Dis over the attacks makes the card's next roll, to hit or damage, one made twice by the
// handbook (advantage the higher total of two goes, disadvantage the lower), then it's back to normal;
// a natural 20 on the go kept is still a critical hit.
// A caster's card lists their spells, with what they've prayed for today: one the map can show is
// cast from their token with the Spells tool, any other from the card itself, as a line in the chat.
// After a fight their player or the GM can take a Combat rest from the card: the dice their sheet
// works out for their class (or a spellcaster's after magical damage, where their class gives the
// choice) are rolled into the chat and added to their HP on the sheet, up to what fatigue gives back.
// Either can take their Long rest from it too: a player while it would give them something back.

import { useState } from "preact/hooks";
import { BedDouble, ChevronDown, ChevronUp, Dices, ExternalLink, Undo2 } from "lucide-preact";
import { twiceExpr, type Keep } from "../../shared/dice";
import {
  DAMAGE_ROLLS,
  INITIATIVE_DIE,
  MAX_PRAYED,
  castCost,
  spellCost,
  TO_HIT_DIE,
  attackLabel,
  attackWays,
  characterLabel,
  combatRestText,
  critOf,
  damageRoll,
  fatigueToRegain,
  longRestGain,
  magicRestDice,
  stepsLeft,
  weaponStep,
  withModifier,
  type Character,
} from "../../shared/characters";
import { castList, highestLevel, type CastSpell } from "../../shared/spellfx";
import type { ChatMessage } from "../../shared/types";
import { REST_UNDO_MS, castAs, castFromCard, castLevel, castingCost, giveStepBack, kiLeft, mayChoosePose, mayPray, newPrayerDay, partyRest, setCharacterPose, setCharacterStrMatched, setKi, setPrayed, spendKi, startStep, takeCombatRest, undoRest } from "../party";
import { NARROW, cx, useRoom, useRoomState } from "./common";

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Whether your last roll with an attack was a critical hit to hit, its damage not rolled yet. */
export function critPending(messages: readonly ChatMessage[], userId: string | undefined, who: string, weapon: string): boolean {
  const hit = attackLabel(who, weapon, "to hit");
  const damage = DAMAGE_ROLLS.map((kind) => attackLabel(who, weapon, kind));
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.kind !== "roll" || m.userId !== userId) continue;
    if (m.text === hit) return critOf(m) === "hit";
    if (damage.includes(m.text)) return false;
  }
  return false;
}

/** What a roll from a card is, with Adv or Dis pressed: "adv 2d10+3"; without, the roll itself. */
export function cardRoll(expr: string, keep: Keep | null): string {
  return keep ? twiceExpr(keep, expr) : expr;
}

/** A card's Adv or Dis for its next roll, as a word on its roll buttons. */
export function TwiceTag(props: { keep: Keep | null }) {
  return props.keep ? <span class="twice-tag">{props.keep === "higher" ? "adv" : "dis"}</span> : null;
}

/** Said of a card's roll made twice, in its button's tooltip. */
export function twiceWords(keep: Keep | null): string {
  return keep === "higher" ? " twice, keeping the higher total (advantage)" : keep === "lower" ? " twice, keeping the lower total (disadvantage)" : "";
}

/**
 * Adv and Dis for a card's next roll (to hit or damage): pressed, it's made twice by the handbook,
 * the higher total kept (advantage) or the lower (disadvantage), then it's back to normal. Pressing
 * it again lets it go.
 */
export function TwicePick(props: { keep: Keep | null; onChange: (keep: Keep | null) => void }) {
  return (
    <div class="card-twice" role="group" aria-label="The card's next roll">
      <span class="small muted">Next roll</span>
      {(["higher", "lower"] as const).map((k) => (
        <button
          key={k}
          type="button"
          class={cx("twice-pick", props.keep === k && "on")}
          aria-pressed={props.keep === k}
          title={
            k === "higher"
              ? "Advantage: the card's next roll (to hit or damage) is made twice and the higher total kept, then it's back to normal"
              : "Disadvantage: the card's next roll (to hit or damage) is made twice and the lower total kept, then it's back to normal"
          }
          onClick={() => props.onChange(props.keep === k ? null : k)}
        >
          {k === "higher" ? "Adv" : "Dis"}
        </button>
      ))}
    </div>
  );
}

/**
 * A character's spells that the Spells tool can show (from their sheet's Spells tab): a click picks
 * one to cast from their token. One that has to be prayed for (Pray or Memorize on the sheet) can
 * be cast as many times as it's been prayed for today: their player or the GM chooses that here,
 * and each cast uses one up. New day clears them.
 */
/** A spell with nothing on the map, cast from the card: at which level (for one that can take more points), then Cast. */
function CardCast(props: { c: Character; s: CastSpell; chosen: number | null; onLevel: (level: number) => void; onClose: () => void }) {
  const room = useRoom();
  const { c, s } = props;
  const own = s.sheet.level;
  const top = s.raise && own !== null ? Math.max(own, highestLevel(castList(c))) : null;
  const level = castLevel(c, s, props.chosen);
  const cost = castingCost({ entry: s, level });
  return (
    <div class="spell-cast">
      <span class="spell-cast-name">{s.name}</span>
      {own !== null && top !== null && top > own && (
        <label class="field inline">
          <span>Level</span>
          <select value={level ?? own} onChange={(e) => props.onLevel(Number(e.currentTarget.value))}>
            {Array.from({ length: top - own + 1 }, (_, i) => own + i).map((n) => (
              <option key={n} value={n}>
                {`${n} (${castCost(s.sheet.sp, own, n)} SP)`}
              </option>
            ))}
          </select>
        </label>
      )}
      <span class="small muted">
        {cost ? `${cost} SP` : "No SP"}
        {s.prayer ? `, 1 of ${s.left} prayed` : ""}
      </span>
      <button class="btn btn-sm btn-primary" onClick={() => castFromCard(room, c, s, props.chosen) && props.onClose()}>
        Cast
      </button>
      <button class="btn btn-sm" onClick={props.onClose}>
        Cancel
      </button>
    </div>
  );
}

function CardSpells(props: { c: Character; tokenId: string | null }) {
  const room = useRoom();
  const { c, tokenId } = props;
  const [prayingFor, setPrayingFor] = useState<string | null>(null);
  // A spell with nothing on the map, picked to cast from the card (for this character only), and the level chosen.
  const [picked, setPicked] = useState<{ id: string; name: string; level: number | null } | null>(null);
  const list = castList(c);
  if (!list.length) return null;
  const can = mayPray(room, c);
  const praying = prayingFor === c.id && can;
  const castable = list.filter((s) => !s.locked);
  const locked = list.filter((s) => s.locked);
  // Prayed for by the sheet's name: Light (R) once, though it's cast as Light or its reverse.
  const prayers = castable.filter((s, i) => s.prayer && castable.findIndex((x) => x.sheet.name === s.sheet.name) === i);
  // The sheet's own Prayed for today list counts, when it lists any: prayed for there, not here.
  const fromSheet = !!c.prayedToday?.length;
  const pray = (spell: string, left: number) => void setPrayed(room, c, spell, left).catch((err: Error) => room.toast(err.message, "error"));
  const who = characterLabel(c);
  const casting = !praying && picked?.id === c.id ? castable.find((s) => s.name === picked.name && !s.onMap) : undefined;
  // What can't be cast now (not prayed for today, or too dear for the spell points left), greyed.
  const outNow = (s: CastSpell) => {
    const cost = spellCost(s.sheet.sp);
    return (s.prayer && s.left <= 0) || (cost > 0 && c.sp !== null && cost > c.sp);
  };
  // What can be cast now first, each part still by level.
  const shown = [...castable].sort((a, b) => Number(outNow(a)) - Number(outNow(b)));
  return (
    <div class="character-spells">
      <div class="character-spells-head">
        <span>Spells</span>
        {fromSheet && (
          <span class="small muted" title={`What ${who} has prayed for today comes from their sheet's Prayed for today list; casting one here ticks Cast there.`}>
            prayed for on the sheet
          </span>
        )}
        {can && prayers.length > 0 && !fromSheet && (
          <button class="link-btn" title={praying ? "Back to casting" : `Choose what ${who} has prayed for today, and how many times`} onClick={() => setPrayingFor(praying ? null : c.id)}>
            {praying ? "Done" : "Pray for today"}
          </button>
        )}
        {can && !praying && (Object.keys(c.prayed ?? {}).length > 0 || c.kiLeft !== undefined) && (
          <button class="link-btn" title="A new day: nothing prayed for, and ki full" onClick={() => void newPrayerDay(room, c).catch((err: Error) => room.toast(err.message, "error"))}>
            New day
          </button>
        )}
      </div>
      {praying ? (
        <ul class="character-prayers">
          {prayers.map((s) => (
            <li key={s.sheet.name}>
              <span title={s.sheet.prayer === "Memorize" ? "Memorised" : "Prayed for"}>{s.sheet.name}</span>
              <button class="icon-btn" aria-label={`One fewer ${s.sheet.name}`} disabled={s.left <= 0} onClick={() => pray(s.sheet.name, s.left - 1)}>
                −
              </button>
              <span class="prayed-count">{s.left}</span>
              <button class="icon-btn" aria-label={`One more ${s.sheet.name}`} disabled={s.left >= MAX_PRAYED} onClick={() => pray(s.sheet.name, s.left + 1)}>
                +
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div class="spell-chips">
          {shown.map((s) => {
            const cost = spellCost(s.sheet.sp);
            const broke = cost > 0 && c.sp !== null && cost > c.sp;
            const out = outNow(s);
            const how = s.prayer ? (s.left <= 0 ? "Not prayed for today" : `Prayed for: ${s.left} left today`) : s.sheet.prayer === "Ask DM" ? "Ask the GM" : "";
            const pays = cost ? (broke ? `Costs ${cost} SP: not enough left` : `${cost} SP off their sheet`) : `${s.sheet.sp || "No"} SP`;
            const what = s.onMap ? `Cast ${s.name} from ${who}` : can ? `Cast ${s.name} as ${who}: nothing on the map, a line in the chat` : `Only the GM or ${who}'s player can cast ${s.name}`;
            return (
              <button
                key={s.name}
                class={cx("chip spell-chip", !s.onMap && "plain", out && "out", casting === s && "picked")}
                disabled={(s.onMap ? !tokenId : !can) || out}
                title={[what, pays, how].filter(Boolean).join(" · ")}
                onClick={() => (s.onMap ? tokenId && castAs(room, tokenId, s.name) : setPicked({ id: c.id, name: s.name, level: null }))}
              >
                {s.name}
                <span class="spell-sp">{s.sheet.sp}</span>
                {s.prayer && <span class="spell-left">{s.left <= 0 ? "–" : `×${s.left}`}</span>}
              </button>
            );
          })}
        </div>
      )}
      {casting && (
        <CardCast
          c={c}
          s={casting}
          chosen={picked?.level ?? null}
          onLevel={(level) => setPicked({ id: c.id, name: casting.name, level })}
          onClose={() => setPicked(null)}
        />
      )}
      {!praying && locked.length > 0 && <div class="small muted">Not castable yet: {locked.map((s) => s.name).join(", ")}</div>}
    </div>
  );
}

/**
 * A Samurai's ki: how much is left today, which their player or the GM can change, and their ki
 * abilities, each a chip that uses it (its cost off, a line in the chat). A new day fills it.
 */
function CardKi(props: { c: Character }) {
  const room = useRoom();
  const { c } = props;
  if (!c.ki) return null;
  const can = mayPray(room, c);
  const left = kiLeft(c);
  const set = (n: number) => void setKi(room, c, n).catch((err: Error) => room.toast(err.message, "error"));
  return (
    <div class="character-spells character-ki">
      <div class="character-spells-head">
        <span>Ki</span>
        {can && (
          <button class="icon-btn" aria-label="One less ki" disabled={left <= 0} onClick={() => set(left - 1)}>
            −
          </button>
        )}
        <span class="prayed-count" title="Ki left today (a new day fills it)">
          {left} / {c.ki.max}
        </span>
        {can && (
          <button class="icon-btn" aria-label="One more ki" disabled={left >= c.ki.max} onClick={() => set(left + 1)}>
            +
          </button>
        )}
      </div>
      {c.ki.abilities.length > 0 && (
        <div class="spell-chips">
          {c.ki.abilities.map((a) => (
            <button
              key={a.name}
              class={cx("chip spell-chip", a.cost > left && "out")}
              disabled={!can || a.cost > left}
              title={[can ? `Use ${a.name}: ${a.cost} ki, and a line in the chat` : `Only the GM or ${characterLabel(c)}'s player can use it`, a.note].filter(Boolean).join(" · ")}
              onClick={() => spendKi(room, c, a)}
            >
              {a.name}
              <span class="spell-sp">{a.cost} ki</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * What a magic weapon lets its wielder do a few times a day: a step, in an instant, to a place they
 * can see (its attack row on the sheet says "step 10 m, 1/day"). Their player or the GM draws it
 * out on the map from their token; a new day gives it back.
 */
function CardSteps(props: { c: Character; tokenId: string | null }) {
  const room = useRoom();
  const { c, tokenId } = props;
  const steps = c.attacks.map(weaponStep).filter((s) => s !== null);
  if (!steps.length) return null;
  const can = mayPray(room, c);
  return (
    <>
      {steps.map((s) => {
        const left = stepsLeft(c, s);
        return (
          <div key={s.weapon} class="character-spells">
            <div class="character-spells-head">
              <span>{s.weapon}</span>
              {can && left < s.perDay && (
                <button class="link-btn" title="Used by mistake, or a new day has come: it can be used again" onClick={() => giveStepBack(room, c, s)}>
                  Give it back
                </button>
              )}
            </div>
            <div class="spell-chips">
              <button
                class={cx("chip spell-chip", left <= 0 && "out")}
                disabled={!can || !tokenId || left <= 0}
                title={
                  !can
                    ? `Only the GM or ${characterLabel(c)}'s player can use it`
                    : left <= 0
                      ? "Used today: a new day gives it back"
                      : `Then draw it out from ${characterLabel(c)}'s token on the map, up to ${s.metres} m, to a free place they can see`
                }
                onClick={() => tokenId && startStep(room, tokenId, s.weapon)}
              >
                Step {s.metres} m<span class="spell-left">{left <= 0 ? "used today" : `×${left}`}</span>
              </button>
            </div>
          </div>
        );
      })}
    </>
  );
}

/** Where this device keeps whether character cards are folded ("1") or open ("0"). */
const CARD_FOLDED = "tabletop-card-folded";

/** Whether this device shows character cards folded: as last chosen here, else folded on a phone. */
export function useCardFolded(): [boolean, (folded: boolean) => void] {
  const [folded, setFolded] = useState(() => {
    try {
      const kept = localStorage.getItem(CARD_FOLDED);
      if (kept === "1" || kept === "0") return kept === "1";
    } catch {
      // No storage (a private window, say): the default.
    }
    return typeof matchMedia === "function" && matchMedia(NARROW).matches;
  });
  const choose = (next: boolean) => {
    setFolded(next);
    try {
      localStorage.setItem(CARD_FOLDED, next ? "1" : "0");
    } catch {
      // Not kept: it's still folded or open until the page is reloaded.
    }
  };
  return [folded, choose];
}

/**
 * The pose a character is in (their poses: pictures their player or the GM added in the Party list),
 * for their own player or the GM to change: Usual, or one of them. Whoever picks last, it's theirs.
 * Their tokens show it, in every room, on every page.
 */
function PosePick(props: { c: Character }) {
  const room = useRoom();
  const { c } = props;
  const [busy, setBusy] = useState(false);
  const pick = (pose: string | null) => {
    if (busy || (c.pose ?? null) === pose) return;
    setBusy(true);
    setCharacterPose(room, c, pose)
      .catch((err: Error) => room.toast(err.message, "error"))
      .finally(() => setBusy(false));
  };
  const options: [string | null, string][] = [[null, "Usual"], ...(c.poses ?? []).map((p): [string, string] => [p.id, p.name])];
  return (
    <div class="card-twice card-pose" role="group" aria-label={`${c.name}'s pose`}>
      <span class="small muted">Pose</span>
      {options.map(([id, name]) => (
        <button
          key={id ?? ""}
          type="button"
          class={cx("twice-pick", (c.pose ?? null) === id && "on")}
          aria-pressed={(c.pose ?? null) === id}
          disabled={busy}
          title={id ? `${name}: their tokens show this picture, for everyone, in every room` : "Their usual picture"}
          onClick={() => pick(id)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

export function CharacterCard(props: { c: Character; tokenId?: string | null }) {
  const room = useRoom();
  const messages = useRoomState((s) => s.messages);
  const me = useRoomState((s) => s.me?.userId);
  const { c } = props;
  const who = characterLabel(c);
  const share = c.hp !== null && c.maxHp ? Math.max(0, Math.min(1, c.hp / c.maxHp)) : null;
  // In their own dice (shared/diceSets.ts), whoever rolls.
  const roll = (expr: string, label: string) => room.roll(expr, { label, character: c.id });
  const gm = useRoomState((s) => s.me?.role === "gm");
  const ways = c.attacks.flatMap((a) => attackWays(a, { sneakRank: c.sneakRank, strBonus: c.strBonus, strMatched: c.strMatched }));
  const matchStr = (weapon: string, matched: boolean) =>
    void setCharacterStrMatched(room, c, weapon, matched).catch((err: Error) => room.toast(err.message, "error"));
  // Ticked for this character only (the card stays up when another token is picked).
  const [sneakFor, setSneakFor] = useState<string | null>(null);
  const sneak = sneakFor === c.id;
  // Adv or Dis for this character's next roll from the card, the same way.
  const [twiceFor, setTwiceFor] = useState<{ id: string; keep: Keep } | null>(null);
  const twice = twiceFor?.id === c.id ? twiceFor.keep : null;
  /** An attack roll from the card: made twice with Adv or Dis pressed, which then lets go. */
  const attackRoll = (expr: string, label: string) => {
    roll(cardRoll(expr, twice), label);
    setTwiceFor(null);
  };
  const [folded, setFolded] = useCardFolded();
  const more = c.attacks.length > 0 || (c.spells?.length ?? 0) > 0;
  // Their player or the GM: a long rest for this one character (8 hours, prayers kept): HP by
  // their sheet's own Long rest (8 hours), only at full body points, spell points, and ki full. The
  // chat says what came back. The GM's button shows whenever any of the three is below full, not
  // only when the rest would give it: a character whose body points are down still needs the rest,
  // and the label says the HP is held rather than hiding the button. Their player's shows only when
  // the rest would give them something. Undo is beside New day for the party for the GM, and
  // beside this button for a player.
  const gain = mayPray(room, c) ? longRestGain(c, "long") : null;
  const needHp = c.hp !== null && c.maxHp !== null && c.hp < c.maxHp;
  const needSp = c.sp !== null && c.maxSp !== null && c.sp < c.maxSp;
  const needKi = !!c.ki && kiLeft(c) < c.ki.max;
  const canRest = !!gain && (gm || !!gain.hp || !!gain.sp || needKi);
  const restBits = gain && canRest
    ? [
        needHp ? (gain.hp ? `+${gain.hp} HP` : gain.held ? "HP held" : gain.hp === null ? "HP (sheet script 11)" : "") : "",
        needSp ? (gain.sp ? `+${gain.sp} SP` : "SP") : "",
        needKi ? "ki" : "",
      ].filter(Boolean)
    : [];
  // The rest gives them nothing: the message says why, not that it's on their sheet.
  const noRest =
    !gain || gain.hp || needSp || needKi
      ? null
      : gain.held
        ? `${who} got no HP back: they've lost body points, so heal those first.`
        : `${who} got no HP back: their sheet's script is older than version 11.`;
  const [filling, setFilling] = useState(false);
  const longRest = () => {
    setFilling(true);
    partyRest(room, { newDay: false, rest: "long", only: [c.id] })
      .then(({ error }) =>
        room.toast(error ?? noRest ?? `${who}'s long rest is on their sheet (${gm ? "Undo is beside New day for the party" : "Undo is on their card"}).`, error ? "error" : undefined),
      )
      .finally(() => setFilling(false));
  };
  // A player's own rest, to take back for half an hour: the last one from this page, if it gave them anything.
  const lastRest = useRoomState((s) => s.restUndo).at(-1);
  const undoable = !gm && !!gain && !!lastRest && Date.now() - lastRest.at < REST_UNDO_MS && lastRest.characters.some((x) => x.id === c.id && (x.hp || x.added || x.kiLeft !== undefined));
  const takeBack = () => {
    setFilling(true);
    undoRest(room)
      .then((error) => room.toast(error ?? `${who}'s long rest is taken back: HP, spell points and ki as they were.`, error ? "error" : undefined))
      .finally(() => setFilling(false));
  };
  // Their player or the GM: a combat rest after a fight, while they have fatigue to get back.
  const mayRest = mayPray(room, c) && fatigueToRegain(c);
  const magicDice = mayRest ? magicRestDice(c, highestLevel(castList(c))) : null;
  const [resting, setResting] = useState(false);
  const takeRest = (magical: boolean) => {
    setResting(true);
    takeCombatRest(room, c, magical)
      .catch((err: Error) => room.toast(err.message, "error"))
      .finally(() => setResting(false));
  };
  return (
    <div class={cx("character-card", folded && "folded")} onPointerDown={(e) => e.stopPropagation()}>
      <div class="character-head">
        <div>
          <div class="character-name">{c.name}</div>
          <div class="small muted">{[c.player, c.summary].filter(Boolean).join(" · ")}</div>
        </div>
        <div class="character-head-actions">
          {more && (
            <button
              class="icon-btn"
              aria-expanded={!folded}
              title={folded ? "Open the card: attacks and spells" : "Fold the card: name, HP and stats only"}
              aria-label={folded ? "Open the card" : "Fold the card"}
              onClick={() => setFolded(!folded)}
            >
              {folded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          )}
          <a class="icon-btn" href={c.url} target="_blank" rel="noopener noreferrer" title="Open the character sheet" aria-label="Open the character sheet">
            <ExternalLink size={16} />
          </a>
        </div>
      </div>
      {share !== null && (
        <div class="character-hp" title="Hit points, from the sheet">
          <div class="character-hp-bar">
            <div class={share > 0.5 ? "ok" : share > 0.25 ? "low" : "bad"} style={{ width: `${share * 100}%` }} />
          </div>
          <span>
            HP {c.hp} / {c.maxHp}
          </span>
        </div>
      )}
      {((mayRest && (c.combatRest || magicDice)) || restBits.length > 0 || undoable) && (
        <div class="character-rest">
          {mayRest && c.combatRest && (
            <button
              class="btn btn-sm"
              disabled={resting}
              title={`After a fight: roll ${combatRestText(c.combatRest)} (their class's combat rest, from their sheet) into the chat and add it to their HP on the sheet. It gives back fatigue only, never lost body points.`}
              onClick={() => takeRest(false)}
            >
              Combat rest · {combatRestText(c.combatRest)}
            </button>
          )}
          {magicDice && (
            <button
              class="btn btn-sm"
              disabled={resting}
              title={`After a fight where at least half the damage was magical: roll ${combatRestText(magicDice)} (d3 and their highest spell level) instead of their usual combat rest. Not both after one fight.`}
              onClick={() => takeRest(true)}
            >
              Magical damage · {combatRestText(magicDice)}
            </button>
          )}
          {restBits.length > 0 && (
            <button
              class="btn btn-sm"
              disabled={filling}
              title={`A long rest for ${who} (8 hours, prayers kept): HP back by their sheet's Long rest (8 hours), only at full body points${gain?.held ? " (they've lost body points, so none now: heal those first)" : gain?.hp === null && needHp ? " (their sheet's script is older than version 11, so none until it's updated)" : ""}, spell points by the handbook (3 × level + CON + spell stat), and ki full.`}
              onClick={longRest}
            >
              <BedDouble size={14} /> Long rest · {restBits.join(" · ")}
            </button>
          )}
          {undoable && (
            <button class="btn btn-sm" disabled={filling} title="HP, spell points and ki as they were before the long rest" onClick={takeBack}>
              <Undo2 size={14} /> Undo the long rest
            </button>
          )}
        </div>
      )}
      <div class="character-stats">
        {c.ac && (
          <span title="Combat AC (with a shield on the attack's side)">
            AC {c.ac}
            {c.acShield && c.acShield !== c.ac ? ` (${c.acShield})` : ""}
          </span>
        )}
        {c.init !== null && (
          <button
            class="link-btn"
            title={`Roll initiative: a d10 with ${who}'s INT bonus (10 at most), into the chat and the initiative list`}
            onClick={() => {
              const initiative = props.tokenId ? { tokenId: props.tokenId } : undefined;
              room.roll(withModifier(INITIATIVE_DIE, c.init ?? 0), { label: `${who}: initiative`, initiative, character: c.id });
            }}
          >
            Initiative {signed(c.init)}
          </button>
        )}
        {c.sp !== null && c.maxSp !== null && (
          <span title="Spell points">
            SP {c.sp} / {c.maxSp}
          </span>
        )}
        {c.ki && (
          <span title="Ki left today">
            Ki {kiLeft(c)} / {c.ki.max}
          </span>
        )}
      </div>
      {!folded && ways.some((w) => w.sneak) && (
        <label class="character-sneak" title="Tick it for a hit that's a sneak attack: the damage roll adds the sneak attack dice from the sheet, then it unticks">
          <input type="checkbox" checked={sneak} onChange={(e) => setSneakFor(e.currentTarget.checked ? c.id : null)} />
          Sneak attack
        </label>
      )}
      {!folded && (c.poses?.length ?? 0) > 0 && mayChoosePose(room, c) && <PosePick c={c} />}
      {!folded && ways.length > 0 && <TwicePick keep={twice} onChange={(keep) => setTwiceFor(keep ? { id: c.id, keep } : null)} />}
      {!folded && ways.length > 0 && (
        <ul class="character-attacks">
          {ways.map((w, i) => {
            const hit = withModifier(TO_HIT_DIE, w.toHit);
            const crit = critPending(messages, me, who, w.name);
            const sneaking = sneak && !!w.sneak;
            const dmg = damageRoll(w, { crit, sneak: sneaking });
            const kind = crit ? (sneaking ? "crit sneak damage" : "crit damage") : sneaking ? "sneak damage" : "damage";
            return (
              <li key={`${i}:${w.name}`}>
                <span class="character-weapon" title={w.detail}>
                  {w.name}
                </span>
                {w.ranged && c.strBonus != null && (gm || w.strMatched) && (
                  <button
                    class={cx("str-match", w.strMatched && "on")}
                    disabled={!gm}
                    aria-pressed={w.strMatched}
                    title={
                      w.strMatched
                        ? `Matched to their strength: its damage adds their STR bonus (${signed(c.strBonus)})${gm ? ". Click to unmark it" : ""}`
                        : `GM: mark it as matched to their strength, so its damage adds their STR bonus (${signed(c.strBonus)})`
                    }
                    onClick={() => matchStr(w.weapon, !w.strMatched)}
                  >
                    STR
                  </button>
                )}
                <button
                  class={cx("btn btn-sm", twice && "twice")}
                  title={`Roll ${hit} to hit${twiceWords(twice)} (a natural 20 is a critical hit, a natural 2 a critical failure)`}
                  onClick={() => attackRoll(hit, attackLabel(who, w.name, "to hit"))}
                >
                  <Dices size={13} /> <TwiceTag keep={twice} />
                  {hit}
                </button>
                {dmg && (
                  <button
                    class={cx("btn btn-sm", crit && "crit", sneaking && "sneak", twice && "twice")}
                    title={[crit && "Critical hit: the most the weapon's dice can roll, added", sneaking && `Sneak attack: ${w.sneak} added`, `Roll ${dmg} damage${twiceWords(twice)}`].filter(Boolean).join(". ")}
                    onClick={() => {
                      attackRoll(dmg, attackLabel(who, w.name, kind));
                      if (sneaking) setSneakFor(null);
                    }}
                  >
                    <TwiceTag keep={twice} />
                    {crit ? `Crit ${dmg}` : dmg}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!folded && <CardSteps c={c} tokenId={props.tokenId ?? null} />}
      {!folded && <CardSpells c={c} tokenId={props.tokenId ?? null} />}
      {!folded && <CardKi c={c} />}
    </div>
  );
}
