import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Dices, EyeOff, Send, UserPen, X } from "lucide-preact";
import { TO_HIT_DIE, critOf, critWords } from "../../shared/characters";
import { GM_DICE, GM_SETS, diceClass, diceSet, rollingSet, type DiceSetId } from "../../shared/diceSets";
import { loadGmDice, setGmDice } from "../gmDice";
import type { ChatMessage, RollTerm } from "../../shared/types";
import { toGmOf, whisperOf } from "../../shared/chat";
import { cx, useRoom, useRoomState } from "./common";
import { ProfileDialog } from "./RoomPage";
import { VoiceSection } from "./VoicePanel";
import { canAdd, canDouble, canTwice, changeDie, doubled, poolExpr, poolSize, twiceRoll, twiceTitle } from "./dicePool";
import type { Pool } from "./dicePool";
import { dieShape, rollLook, rollWords, totalOutline } from "./diceLook";
import { sweepSheen } from "./sheen";

const DICE = [4, 6, 8, 10, 12, 20, 100];

/**
 * The dice tray's Hidden box (To GM, for players), as it was left in each room, for as long as
 * the page is open. The panel is taken down whenever another opens (or it's closed to see the
 * map): the box used to come back unticked, and the next roll went to everyone.
 */
const traySecret = new Map<string, boolean>();

export function ChatPanel() {
  const room = useRoom();
  const messages = useRoomState((s) => s.messages);
  const players = useRoomState((s) => s.players);
  const me = useRoomState((s) => s.me);
  const gm = me?.role === "gm";
  // The dice this page rolls in from the tray: the villains' set the GM picked, or those of the character it plays.
  const played = useRoomState((s) => s.party?.characters.find((c) => c.players?.some((p) => p.userId === s.me?.userId)));
  const gmDice = useRoomState((s) => s.gmDice);
  useEffect(() => {
    if (gm && room.state.gmDice === null) void loadGmDice(room).catch(() => undefined);
  }, [gm, room]);
  const myDice = gm ? (gmDice ?? GM_DICE) : rollingSet("player", false, played?.dice);
  const [text, setText] = useState("");
  const [secret, tickSecret] = useState(() => traySecret.get(room.roomId) ?? false);
  const setSecret = (on: boolean) => {
    traySecret.set(room.roomId, on);
    tickSecret(on);
  };
  const [modifier, setModifier] = useState("");
  /** The dice picked to roll together. */
  const [pool, setPool] = useState<Pool>({});
  const firstDie = useRef<HTMLButtonElement>(null);
  /** The tray, whose sheen is swept now and then while it shows a painted set (sheen.ts). */
  const trayRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tray = trayRef.current;
    if (!tray || !diceClass(myDice)) return;
    return sweepSheen(tray);
  }, [myDice]);
  /** Empties the pool; the focus, on a button that goes with it, moves to the first die. */
  const putBack = () => {
    setPool({});
    firstDie.current?.focus();
  };
  const [editProfile, setEditProfile] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** Starts a whisper to someone: `/w Name ` in the message box, ready for the message. */
  const whisperTo = (name: string) => {
    setText(`/w ${name} `);
    inputRef.current?.focus();
  };
  const stick = useRef(true);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  const mod = /^[+-]?\d{1,4}$/.test(modifier.trim())
    ? (modifier.trim().startsWith("-") || modifier.trim().startsWith("+") ? modifier.trim() : `+${modifier.trim()}`)
    : "";
  const roll = (expr: string) => room.roll(expr + (mod === "+0" ? "" : mod), { private: secret });
  const bonus = mod === "+0" ? "" : mod;

  const send = (e: Event) => {
    e.preventDefault();
    if (!text.trim()) return;
    // A whisper to someone in the room, or a message to the GM: seen only by them (shared/chat.ts).
    const w = whisperOf(text, players, me?.userId ?? "");
    if (w && "error" in w) return room.toast(w.error);
    if (w) {
      room.sendChat(w.text, { to: w.to });
      setText("");
      return;
    }
    const gmText = toGmOf(text);
    if (gmText === "") return room.toast("Type your message after /gm.");
    if (gmText !== null) {
      room.sendChat(gmText, { toGm: true });
      setText("");
      return;
    }
    const m = /^\/(?:r|roll)\s+(.+)$/i.exec(text.trim());
    if (m) room.roll(m[1], { private: secret });
    else room.sendChat(text);
    setText("");
  };

  return (
    <div class="chat">
      <div class="chat-players">
        {players.map((p) =>
          // Someone else in the room: a click starts a whisper to them.
          p.userId !== me?.userId && !p.display ? (
            <button key={p.connId} type="button" class="chip chip-btn" title={`Whisper to ${p.name}: only they see it`} onClick={() => whisperTo(p.name)}>
              <span class="dot" style={{ background: p.color }} />
              {p.name}
              {p.role === "gm" && <span class="gm-tag">GM</span>}
            </button>
          ) : (
            <span key={p.connId} class="chip">
              <span class="dot" style={{ background: p.color }} />
              {p.name}
              {p.role === "gm" && <span class="gm-tag">GM</span>}
            </span>
          ),
        )}
        <button class="icon-btn" title="Change your name or colour" aria-label="Change your name or colour" onClick={() => setEditProfile(true)}>
          <UserPen size={16} />
        </button>
      </div>

      <VoiceSection />

      <div
        class="chat-log"
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {messages.length === 0 && <p class="muted small center">No messages yet. Say hi, or roll some dice.</p>}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          // One after another from the same person, said the same way (aloud, to the GM, or whispered to the same one).
          const grouped =
            prev &&
            prev.userId === m.userId &&
            m.kind === "chat" &&
            prev.kind === "chat" &&
            m.ts - prev.ts < 120_000 &&
            !!prev.private === !!m.private &&
            prev.to?.userId === m.to?.userId;
          return <MessageView key={m.id} message={m} grouped={Boolean(grouped)} me={me?.userId ?? ""} onReply={whisperTo} />;
        })}
      </div>

      <div class="dice-tray">
        {/* Above the dice, so picking one never moves the button under the pointer. */}
        {poolSize(pool) === 0 ? (
          <p class="dice-hint">Click dice to pick them, then roll them together.</p>
        ) : (
          <div class="dice-row dice-pool" role="group" aria-label="Dice to roll">
            {DICE.filter((d) => pool[d]).map((d) => (
              <span key={d} class="pool-die">
                <button class="pool-step" title={`One d${d} fewer`} aria-label={`One d${d} fewer`} onClick={() => setPool((p) => changeDie(p, d, -1))}>
                  −
                </button>
                <span class="pool-count">
                  {pool[d]}d{d}
                </span>
                <button
                  class="pool-step"
                  title={`One more d${d}`}
                  aria-label={`One more d${d}`}
                  disabled={!canAdd(pool, d)}
                  onClick={() => setPool((p) => changeDie(p, d, 1))}
                >
                  +
                </button>
              </span>
            ))}
            {bonus && <span class="pool-bonus">{bonus}</span>}
            <span class="pool-actions">
              <button
                class="die-btn pool-double"
                disabled={!canDouble(pool)}
                title="Twice as many of every die (a critical hit)"
                onClick={() => setPool((p) => doubled(p))}
              >
                ×2
              </button>
              <button
                class="die-btn pool-roll"
                title={`Roll ${poolExpr(pool)}${bonus}`}
                onClick={() => {
                  roll(poolExpr(pool));
                  putBack();
                }}
              >
                Roll
              </button>
              <button class="icon-btn pool-clear" title="Put the picked dice back" aria-label="Put the picked dice back" onClick={putBack}>
                <X size={16} />
              </button>
            </span>
          </div>
        )}
        <div ref={trayRef} class={cx("dice-row", diceClass(myDice))}>
          {DICE.map((d, i) => (
            <button
              key={d}
              ref={i === 0 ? firstDie : undefined}
              class={cx("die-btn", "die-pick", Boolean(pool[d]) && "picked")}
              disabled={!canAdd(pool, d)}
              onClick={() => setPool((p) => changeDie(p, d, 1))}
              title={`Pick a d${d} to roll`}
              aria-label={pool[d] ? `d${d}, ${pool[d]} picked` : undefined}
            >
              {/* The sheen that crosses a painted die now and then: a strip that slides (styles.css .die-sheen). */}
              <span class="die-sheen" aria-hidden="true">
                <i />
              </span>
              d{d}
              {pool[d] ? <span class="die-count">{pool[d]}</span> : null}
            </button>
          ))}
        </div>
        {/* The handbook's dice, on a row of their own: 2d10 for combat and saves; advantage the better total of two goes (disadvantage the worse), lit while they'd roll the picked dice. */}
        <div class="dice-row dice-rolls">
          <button class="die-btn" onClick={() => roll(TO_HIT_DIE)} title={`Roll ${TO_HIT_DIE}${bonus} (the handbook's roll for combat and saves)`}>
            {TO_HIT_DIE}
          </button>
          {(["higher", "lower"] as const).map((keep) => (
            <button
              key={keep}
              class={cx("die-btn", "wide", poolSize(pool) > 0 && "picked")}
              disabled={!canTwice(pool)}
              title={twiceTitle(pool, keep, bonus)}
              onClick={() => {
                room.roll(twiceRoll(pool, keep, bonus), { private: secret });
                if (poolSize(pool)) putBack();
              }}
            >
              {keep === "higher" ? "Advantage" : "Disadvantage"}
            </button>
          ))}
        </div>
        <div class="dice-row">
          <input
            class="mod-input"
            value={modifier}
            placeholder="+0"
            maxLength={5}
            inputMode="numeric"
            title="Bonus added to Roll and 2d10, and to each go of Advantage and Disadvantage"
            aria-label="Modifier"
            onInput={(e) => setModifier(e.currentTarget.value)}
          />
          <label class={cx("check", "secret-toggle", secret && "on")} title={gm ? "Only you see the result" : "Only you and the GM see the result"}>
            <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.currentTarget.checked)} />
            <EyeOff size={14} /> {gm ? "Hidden" : "To GM"}
          </label>
          {gm && (
            // The GM's dice: a die in them, with a native list over it (as a character's in the Party list).
            <span class="icon-btn party-figure gm-dice-pick" title={`Your dice: ${diceSet(myDice).name}, ${diceSet(myDice).look} (every room)`}>
              <span class={cx("party-die", diceClass(myDice))} aria-hidden="true">
                <span class="die">20</span>
              </span>
              <select aria-label="Your dice (the villains')" value={myDice} onChange={(e) => void setGmDice(room, e.currentTarget.value as DiceSetId)}>
                {GM_SETS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}: {s.look}
                  </option>
                ))}
              </select>
            </span>
          )}
        </div>
      </div>

      <form class="chat-input" onSubmit={send}>
        <input
          value={text}
          maxLength={1000}
          ref={inputRef}
          placeholder="Message, /w Name to whisper, /r 2d6+3"
          onInput={(e) => setText(e.currentTarget.value)}
          aria-label="Message"
        />
        <button
          type="button"
          class="icon-btn"
          title="Roll what's typed as dice (e.g. 3d8+2)"
          aria-label="Roll typed dice"
          disabled={!text.trim()}
          onClick={() => {
            const expr = text.trim().replace(/^\/(?:r|roll)\s+/i, "");
            if (!expr) return;
            room.roll(expr, { private: secret });
            setText("");
          }}
        >
          <Dices size={18} />
        </button>
        <button class="icon-btn" title="Send" aria-label="Send" disabled={!text.trim()}>
          <Send size={18} />
        </button>
      </form>
      {editProfile && <ProfileDialog onClose={() => setEditProfile(false)} />}
    </div>
  );
}

function MessageView(props: { message: ChatMessage; grouped: boolean; me: string; onReply: (name: string) => void }) {
  const m = props.message;
  const time = new Date(m.ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const mine = m.userId === props.me;
  // A whisper, or a message to the GM: who to answer (the other one of the two), when there's someone.
  const replyTo = m.kind !== "chat" ? null : m.to ? (mine ? m.to.name : m.name) : m.private && !mine ? m.name : null;
  return (
    <div class={cx("msg", props.grouped && "grouped", (m.private || m.to) && "private")}>
      {!props.grouped && (
        <div class="msg-head">
          <span class="msg-name" style={{ color: m.color }}>
            {m.name}
          </span>
          {m.role === "gm" && <span class="gm-tag">GM</span>}
          {m.to && (
            <>
              <span class="msg-arrow" aria-label="to">
                →
              </span>
              <span class="msg-name" style={{ color: m.to.color }}>
                {m.to.userId === props.me ? "you" : m.to.name}
              </span>
              <span class="private-tag" title={`Only ${mine ? "you" : m.name} and ${m.to.userId === props.me ? "you" : m.to.name} see this`}>
                <EyeOff size={12} /> whisper
              </span>
            </>
          )}
          {m.private && (
            <span class="private-tag" title={m.kind === "chat" ? (m.role === "gm" ? "Only the GM sees this" : "Only the sender and the GM see this") : "Only the roller and the GM see this"}>
              <EyeOff size={12} /> {m.kind === "chat" && m.role !== "gm" ? "to GM" : "private"}
            </span>
          )}
          {replyTo && (
            <button type="button" class="link-btn msg-reply" title={`Whisper back to ${replyTo}`} onClick={() => props.onReply(replyTo)}>
              Reply
            </button>
          )}
          <span class="msg-time">{time}</span>
        </div>
      )}
      {m.kind === "roll" ? <RollView message={m} /> : <div class="msg-text">{m.text}</div>}
    </div>
  );
}

function dieClass(t: Extract<RollTerm, { kind: "dice" }>, v: number, dropped: boolean): string {
  if (dropped) return "die dropped";
  if (t.sides === "F") return v > 0 ? "die max" : v < 0 ? "die min" : "die";
  if (t.sides > 1 && v === t.sides) return "die max";
  if (t.sides > 1 && v === 1) return "die min";
  return "die";
}

/**
 * One die of a roll, shaped as it is (diceLook.ts dieShape): its paint clipped to the outline, the
 * outline drawn over it (green or red for the highest face and a 1), the number where it sits. A die
 * with no shape of its own (a d7, say) is a rounded chip.
 */
function DieView(props: { sides: number | "F"; cls: string; title: string; delay?: string; children: ComponentChildren }) {
  const shape = dieShape(props.sides);
  if (!shape) {
    return (
      <span class={props.cls} title={props.title} style={props.delay ? { animationDelay: props.delay } : undefined}>
        {props.children}
      </span>
    );
  }
  const style: Record<string, string> = { "--die-clip": shape.clip, "--num-y": `${shape.numY}%` };
  if (props.delay) style.animationDelay = props.delay;
  return (
    <span class={cx(props.cls, "die-shaped", `die-${shape.key}`, shape.wide && "wide")} title={props.title} style={style}>
      <span class="die-body" />
      <svg class="die-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {shape.points ? <polygon class="die-edge" points={shape.points} /> : <circle class="die-edge" cx="50" cy="50" r="46" />}
        {shape.facets && <polyline class="die-facet" points={shape.facets} />}
      </svg>
      <span class="die-num">{props.children}</span>
    </span>
  );
}

const OUTLINE_WORDS = {
  hit: "A die rolled its highest face",
  fail: "A die rolled a 1",
  both: "A die rolled its highest face, and one a 1",
} as const;

export function RollView(props: { message: ChatMessage; compact?: boolean }) {
  const m = props.message;
  const r = m.roll;
  if (!r) return null;
  // A card's roll to hit, or the chat's own 2d10: a natural 20 or 2 on the two d10, by the group's handbook.
  const crit = critOf(m);
  // In the set it was rolled in, painted dice tumbling in while it's new; Classic in the roller's colour (diceLook.ts).
  const look = rollLook(m);
  // The total outlined as Roll20 outlines a roll: green, red, or blue for both.
  const outline = totalOutline(r, crit);
  const twice = r.twice;
  let n = 0;
  // A roll's dice and numbers, each die tumbling in after the last while the roll is new.
  const terms = (list: RollTerm[]) =>
    list.map((t, i) => (
      <span key={i} class="term">
        {i > 0 && <span class="op">{t.sign < 0 ? "−" : "+"}</span>}
        {i === 0 && t.sign < 0 && <span class="op">−</span>}
        {t.kind === "num" ? (
          <span class="num">{t.value}</span>
        ) : (
          t.rolls.map((d, j) => (
            <DieView key={j} sides={t.sides} cls={dieClass(t, d.v, d.dropped)} title={t.notation} delay={look.fresh ? `${n++ * 70}ms` : undefined}>
              {t.sides === "F" ? (d.v > 0 ? "+" : d.v < 0 ? "−" : "0") : d.v}
            </DieView>
          ))
        )}
      </span>
    ));
  return (
    <div class={cx("roll", props.compact && "compact", look.box)} style={{ "--die-color": m.color } as Record<string, string>}>
      {props.compact && (
        <span class="msg-name" style={{ color: m.color }}>
          {m.name}
          {m.private ? " (private)" : ""}
        </span>
      )}
      <div class="roll-main">
        <span class={cx("roll-total", outline && `outlined ${outline}`)} title={outline ? OUTLINE_WORDS[outline] : undefined}>
          {r.total}
        </span>
        <span class="roll-expr">
          {m.text ? `${m.text} · ` : ""}
          {rollWords(r)}
        </span>
        {crit && <span class={cx("roll-crit", crit === "fail" && "fail")}>{critWords(m, crit)}</span>}
      </div>
      {!props.compact && !twice && <div class={cx("roll-dice", look.dice)}>{terms(r.terms)}</div>}
      {!props.compact &&
        twice &&
        // Made twice: both goes, in the order rolled, each with its total; the one not kept struck through.
        twice.rolls.map((go, k) => (
          <div
            key={k}
            class={cx("roll-dice", "roll-go", look.dice, k !== twice.kept && "not-kept")}
            title={k === twice.kept ? "Kept" : `Not kept: ${twice.keep === "higher" ? "advantage keeps the higher total" : "disadvantage keeps the lower total"}`}
          >
            <span class="roll-go-dice">
              <span class="roll-go-total">{go.total}</span>
              <span class="op">=</span>
              {terms(go.terms)}
            </span>
            {k !== twice.kept && <span class="roll-go-note">not kept</span>}
          </div>
        ))}
    </div>
  );
}

