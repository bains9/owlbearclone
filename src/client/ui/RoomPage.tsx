import { useEffect, useRef, useState } from "preact/hooks";
import { BookOpen, CalendarDays, Castle, CircleQuestionMark, Clapperboard, CornerUpLeft, Ellipsis, EyeOff, House, Images, Layers, Link, Maximize2, MessageSquare, Minimize2, Monitor, Music, RotateCw, ScrollText, Settings, Swords, TriangleAlert, WifiOff, X } from "lucide-preact";
import { roomUrl } from "../api";
import { linksStayHere } from "../homeAddress";
import { layoutCheck } from "../layoutCheck";
import { listNames } from "../levels";
import { watchPageErrors } from "../pageErrors";
import { ProblemsDialog } from "./ProblemsDialog";
import { CalendarPanel, DateChip, DateOverlay, WeatherFx } from "./CalendarPanel";
import { openDungeon } from "../dungeonLink";
import { PLAYER_COLORS, loadProfile, saveProfile } from "../identity";
import type { ComponentChildren } from "preact";
import type { Profile } from "../identity";
import { Board } from "../room/board";
import { RoomClient } from "../room/client";
import type { PanelId, RoomState } from "../room/client";
import type { WheelPref } from "../room/buildInput";
import { AttachDungeondraft } from "./AttachDungeondraft";
import { ChatPanel, RollView } from "./ChatPanel";
import { InitiativePanel } from "./InitiativePanel";
import { LibraryPanel } from "./LibraryPanel";
import { Logo } from "./Logo";
import { MapLoading } from "./MapLoading";
import { View3dLayer } from "./View3dLayer";
import { dotClasses, presenceCounts } from "./presence";
import { NewSceneDialog, ScenesPanel } from "./ScenesPanel";
import { SpeakingOverlay, VoiceHeldNotice } from "./VoicePanel";
import { DiceThrow } from "./DiceThrow";
import { HandoutsPanel } from "./HandoutsPanel";
import { NotesPanel } from "./NotesPanel";
import { WideEdge, useNotesWide } from "./notesWide";
import { loadDice3d, saveDice3d } from "../dice3d";
import { loadCritSplash, saveCritSplash } from "../critSplash";
import { CritSplash } from "./CritSplash";
import { CrawlDialog, CrawlScreen } from "./Crawl";
import { voiceLink } from "../room/voiceLink";
import { navigate, noteArrival, takeArrival } from "../nav";
import { followPictures } from "../party";
import { SeasonButton } from "./SeasonPicker";
import { FpsMeter } from "./FpsMeter";
import { LevelBar } from "./LevelBar";
import { PartyBar } from "./PartyBar";
import { LightBar } from "./LightBar";
import { CardDock, SelectionBar } from "./SelectionBar";
import { MoveMapDialog } from "./MoveMap";
import { MoveRoomDialog } from "./MoveRoom";
import { SettingsPanel } from "./SettingsPanel";
import { SoundHeldNotice, SoundHost, SoundPanel } from "./SoundPanel";
import { TableDisplayDialog } from "./TableDisplay";
import { BuildHints, BuildSelectionBar, ToolOptions, Toolbar, ZoomControls } from "./Toolbar";
import { Guard, Modal, RoomContext, Swatches, copyText, cx, useClearOfBars, useRoom, useRoomState, useStageHeight, useStageNarrow } from "./common";

export function RoomPage(props: { roomId: string }) {
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  if (!profile.name) {
    return (
      <div class="center-page">
        <ProfileForm
          title="Join the game"
          initial={profile}
          submitLabel="Join"
          onSubmit={(name, color) => {
            const next = { ...profile, name, color };
            saveProfile(next);
            setProfile(next);
          }}
        />
      </div>
    );
  }
  return <RoomView roomId={props.roomId} profile={profile} />;
}

function ProfileForm(props: {
  title: string;
  initial: Profile;
  submitLabel: string;
  onSubmit: (name: string, color: string) => void;
  bare?: boolean;
}) {
  const [name, setName] = useState(props.initial.name);
  const [color, setColor] = useState(props.initial.color);
  const body = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) props.onSubmit(name.trim(), color);
      }}
    >
      <label class="field">
        <span>Your name</span>
        <input
          value={name}
          maxLength={32}
          autoFocus
          placeholder="What should everyone call you?"
          onInput={(e) => setName(e.currentTarget.value)}
        />
      </label>
      <div class="field">
        <span>Your colour</span>
        <Swatches colors={PLAYER_COLORS} value={color} onPick={setColor} />
      </div>
      <div class="dialog-actions">
        <button class="btn btn-primary" disabled={!name.trim()}>
          {props.submitLabel}
        </button>
      </div>
    </form>
  );
  if (props.bare) return body;
  return (
    <div class="card join-card">
      <div class="home-brand">
        <Logo size={36} />
        <h1>{props.title}</h1>
      </div>
      {body}
    </div>
  );
}

/** How each open room is let go of again (its voice chat messages, its connection). */
const closers = new WeakMap<RoomClient, () => void>();

/** Where each room shows the table's voice chat messages (one function per room, so detaching matches it). */
const toasters = new WeakMap<RoomClient, (text: string) => void>();

/** The table's voice chat, pointed at this room: its messages show here, and it's let in with this room. */
function attachVoice(room: RoomClient): () => void {
  let toast = toasters.get(room);
  if (!toast) {
    toast = (text: string) => room.toast(text);
    toasters.set(room, toast);
  }
  return voiceLink.attach(room.roomId, loadProfile(), toast);
}

/** Connects to a room, with the table's voice chat showing its messages there. */
function openRoom(roomId: string, profile: Profile): RoomClient {
  const room = new RoomClient(roomId, profile);
  room.connect();
  // The table's voice chat stays connected from room to room; its messages show here.
  const detach = attachVoice(room);
  // Errors on the page go to the GM, as a bar that fails does.
  const unwatchErrors = watchPageErrors(room);
  room.onGoto = (to) => {
    // Already there (or on the way): nothing to do.
    if (to.id === room.roomId || location.pathname === `/r/${to.id}`) return;
    noteArrival(`The GM moved the game to “${to.name}”.`);
    navigate(`/r/${to.id}`);
  };
  // A room that's gone takes this page off voice chat, as it takes it out of the room.
  const unwatch = room.store.subscribe(() => {
    const st = room.state.status;
    if (st === "deleted" || st === "notfound") voiceLink.stop(roomId);
  });
  // Development builds only: lets you inspect the room from the browser console, check that the
  // bars round the map keep clear of each other (__layoutCheck()), and test voice chat in two
  // tabs without a microphone (?fakemic).
  if (import.meta.env.DEV) {
    (window as unknown as { __room: RoomClient }).__room = room;
    (window as unknown as { __layoutCheck: typeof layoutCheck }).__layoutCheck = layoutCheck;
    voiceLink.voice.allowFakeMic = true;
    (window as unknown as { __voice: typeof voiceLink }).__voice = voiceLink;
  }
  closers.set(room, () => {
    unwatch();
    detach();
    unwatchErrors();
    room.dispose();
  });
  return room;
}

/** A room now on screen: the "moved the game" message, if the GM's move brought it. */
function arrived(room: RoomClient): void {
  const note = takeArrival();
  if (!note) return;
  // GM: tokens just moved here from another room, on the map they went to.
  if (note.sceneId && room.isGm && room.state.scenes[note.sceneId]) room.viewSceneLocally(note.sceneId);
  room.toast(note.text);
}

function closeRoom(room: RoomClient): void {
  closers.get(room)?.();
  closers.delete(room);
}

function RoomView(props: { roomId: string; profile: Profile }) {
  // The room on screen. When the GM moves the game to another room, that one connects behind
  // it and takes over once it's ready, so the map on screen stays until then: no loading page.
  const [shown, setShown] = useState<RoomClient>(() => openRoom(props.roomId, props.profile));
  useEffect(() => {
    if (shown.roomId === props.roomId) {
      // Back to the room on screen before the next was ready: voice chat points here again.
      attachVoice(shown);
      return;
    }
    // The profile as saved now: a name changed in the last room carries over.
    const next = openRoom(props.roomId, loadProfile());
    let ready = false;
    const check = () => {
      const st = next.state.status;
      if (ready || (st !== "open" && st !== "notfound" && st !== "deleted")) return;
      ready = true;
      unsubscribe();
      setShown(next);
      arrived(next);
    };
    const unsubscribe = next.store.subscribe(check);
    check();
    return () => {
      unsubscribe();
      // Moved on again before it was ready.
      if (!ready) closeRoom(next);
    };
  }, [props.roomId]);
  // The room that was on screen goes once another takes its place (or the page closes).
  useEffect(() => () => closeRoom(shown), [shown]);
  return (
    <RoomContext.Provider value={shown}>
      <RoomShell key={shown.roomId} />
    </RoomContext.Provider>
  );
}

function RoomShell() {
  const status = useRoomState((s) => s.status);
  const hasHello = useRoomState((s) => s.me !== null);
  const panel = useRoomState((s) => s.panel);

  if (status === "notfound" || status === "deleted") {
    return (
      <div class="center-page">
        <div class="card">
          <h1>{status === "deleted" ? "This room was deleted" : "Room not found"}</h1>
          <p class="muted">
            {status === "deleted"
              ? "The GM deleted this room, along with everything in it."
              : "Check the link with your GM. The room may have been deleted."}
          </p>
          <a class="btn btn-primary" href="/">
            Go to the start page
          </a>
        </div>
      </div>
    );
  }
  if (!hasHello) {
    return (
      <div class="center-page muted">
        <div class="joining">
          <Logo size={40} />
          <span>{status === "connecting" ? "Joining the room…" : "Reconnecting…"}</span>
        </div>
      </div>
    );
  }
  return (
    <div class="room">
      {/* Each bar and panel on its own: one that fails to draw leaves the rest (see Guard). */}
      <Guard name="the top bar" retry={(s) => s.viewSceneId}>
        <TopBar />
      </Guard>
      <Guard name="the party's pictures">
        <FollowPictures />
      </Guard>
      <div class="main">
        <div class="stage-area">
          <BoardView />
          <Guard name="the weather" retry={(s) => s.calendarVersion}>
            <WeatherFx />
          </Guard>
          <Guard name="the dice thrown on the map">
            <DiceThrow />
          </Guard>
          <Guard name="the toolbar" retry={(s) => s.tool}>
            <Toolbar />
          </Guard>
          <Guard name="the tool's bar" retry={(s) => s.tool}>
            <ToolOptions />
          </Guard>
          <Guard name="the grid banner" retry={(s) => s.gridAlign}>
            <GridAlignBanner />
          </Guard>
          <Guard name="the light banner" retry={(s) => s.lightAdd}>
            <LightAddBanner />
          </Guard>
          {/* Each edge of the map stacks what's there, so nothing lands on anything else. */}
          <BottomBars>
            {/* A phone's "Only you can see this scene" (a bigger screen has it in the top bar). */}
            <Guard name="the preview banner" retry={(s) => s.viewSceneId}>
              <PreviewBanner />
            </Guard>
            <Guard name="the selection bar" retry={(s) => s.selection}>
              <SelectionBar />
            </Guard>
            <Guard name="the Light bar" retry={(s) => s.lightPick}>
              <LightBar />
            </Guard>
            <Guard name="the Build tool's selection bar" retry={(s) => s.buildSel}>
              <BuildSelectionBar />
            </Guard>
          </BottomBars>
          <div class="corner-bl">
            <Guard name="the messages" retry={(s) => s.toasts}>
              <Toasts />
            </Guard>
            <Guard name="the Build tool's hints" retry={(s) => s.tool}>
              <BuildHints />
            </Guard>
          </div>
          <TopRight>
            <FpsMeter />
            <Guard name="the date" retry={(s) => s.calendarVersion}>
              <DateOverlay />
            </Guard>
            <Guard name="the level bar" retry={(s) => s.viewSceneId}>
              <LevelBar />
            </Guard>
            <Guard name="the party bar" retry={(s) => s.viewSceneId}>
              <PartyBar />
            </Guard>
            <Guard name="who's speaking" retry={(s) => s.viewSceneId}>
              <SpeakingOverlay />
            </Guard>
          </TopRight>
          <Guard name="the character card" retry={(s) => s.selection}>
            <CardDock />
          </Guard>
          <Guard name="the zoom buttons" retry={(s) => s.viewSceneId}>
            <ZoomControls />
          </Guard>
          <Guard name="the voice notice" retry={(s) => s.viewSceneId}>
            <VoiceHeldNotice />
          </Guard>
          <Guard name="the background sound" retry={(s) => s.viewSceneId}>
            <SoundHost />
            <SoundHeldNotice />
          </Guard>
          <Guard name="a dialog" retry={(s) => `${!!s.textPrompt} ${!!s.mapImport} ${!!s.attachDD} ${!!s.moveRoom} ${!!s.moveMap} ${!!s.crawlEdit}`}>
            <NoteDialog />
            <MapImportDialog />
            <AttachDDDialog />
            <MoveRoomDialog />
            <MoveMapDialog />
            <CrawlDialog />
          </Guard>
          {status === "reconnecting" && (
            <div class="reconnecting">
              <WifiOff size={16} /> Connection lost. Reconnecting…
            </div>
          )}
        </div>
        {panel && (
          <Guard name="the side panel" retry={(s) => s.panel}>
            <SidePanel panel={panel} />
          </Guard>
        )}
      </div>
      {/* The GM's opening crawl, over the map and every panel (crawl.ts). */}
      <Guard name="the opening crawl">
        <CrawlScreen />
      </Guard>
      {/* A natural 20 or 2, across the whole screen, panels and all (critSplash.ts). */}
      <Guard name="the crit splash">
        <CritSplash />
      </Guard>
    </div>
  );
}

export function BoardView() {
  const room = useRoom();
  const ref = useRef<HTMLDivElement>(null);
  const [board, setBoard] = useState<Board | null>(null);
  useEffect(() => {
    const b = new Board(ref.current!, room);
    setBoard(b);
    return () => {
      setBoard(null);
      b.destroy();
    };
  }, [room]);
  return (
    <>
      <div class="board" ref={ref} />
      {board && (
        <Guard name="the 3D view" retry={(s) => s.view3d}>
          <View3dLayer board={board} boardEl={ref.current} />
        </Guard>
      )}
      <MapLoading />
    </>
  );
}

/** handouts: for players, only once the GM has shown them something. */
const PANELS: { id: PanelId; label: string; icon: typeof MessageSquare; gm?: boolean; handouts?: boolean }[] = [
  { id: "chat", label: "Chat & dice", icon: MessageSquare },
  { id: "library", label: "Tokens & images", icon: Images },
  { id: "initiative", label: "Initiative", icon: Swords },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "sound", label: "Sound", icon: Music },
  { id: "notes", label: "Campaign notes", icon: BookOpen, gm: true },
  { id: "handouts", label: "Handouts", icon: ScrollText, handouts: true },
  { id: "scenes", label: "Scenes", icon: Layers, gm: true },
  { id: "settings", label: "Room settings", icon: Settings, gm: true },
];

/** GM: the party's tokens here take their character's picture as it is now (party.ts followPictures). */
function FollowPictures() {
  const room = useRoom();
  const gm = useRoomState((s) => s.me?.role === "gm");
  const party = useRoomState((s) => s.party);
  const items = useRoomState((s) => s.items);
  const assets = useRoomState((s) => s.assets);
  useEffect(() => {
    if (gm) followPictures(room);
  }, [room, gm, party, items, assets]);
  return null;
}

function TopBar() {
  const room = useRoom();
  const name = useRoomState((s) => s.room?.name ?? "");
  const gm = useRoomState((s) => s.me?.role === "gm");
  const hasHandouts = useRoomState((s) => s.handouts.length > 0);
  const sceneName = useRoomState((s) => (s.viewSceneId ? (s.scenes[s.viewSceneId]?.name ?? "") : ""));
  const panel = useRoomState((s) => s.panel);
  const unread = useRoomState((s) => s.unread);
  // Table displays aren't people: they're counted on the display button instead.
  const allPlayers = useRoomState((s) => s.players);
  const players = allPlayers.filter((p) => !p.display);
  const displays = allPlayers.length - players.length;
  const outdated = useRoomState((s) => s.outdated);
  const [help, setHelp] = useState(false);
  const [display, setDisplay] = useState(false);
  const problems = useRoomState((s) => s.problems.length);
  const [problemsOpen, setProblemsOpen] = useState(false);
  // Marks the top bar while "Only you can see this scene" is in it, for the room it makes (CSS).
  const previewing = usePreview().view !== null;

  return (
    <header class={cx("topbar", previewing && "previewing")}>
      {gm ? (
        <a class="icon-btn" href="/" title="All rooms" aria-label="All rooms">
          <House size={18} />
        </a>
      ) : (
        <span class="topbar-logo">
          <Logo size={24} />
        </span>
      )}
      <div class="topbar-title">
        <span class="room-name">{name}</span>
        {sceneName && <span class="scene-name">{sceneName}</span>}
      </div>
      <PreviewChip />
      <DateChip />
      <div class="spacer" />
      {outdated && (
        <button
          class="btn btn-primary btn-sm update-btn"
          title="Tabletop has been updated. Reload this page to get the new version."
          aria-label="Update: Reload"
          onClick={() => location.reload()}
        >
          <RotateCw size={14} aria-hidden="true" /> <span class="hide-narrow">Update:</span> <span class="update-word">Reload</span>
        </button>
      )}
      <div class="player-dots" title={players.map((p) => p.name + (p.role === "gm" ? " (GM)" : "")).join(", ")}>
        {players.slice(0, 6).map((p, i) => (
          <span
            key={p.connId}
            class={cx("player-dot", p.role === "gm" && "gm", ...dotClasses(i, players.length))}
            style={{ background: p.color }}
          >
            {Array.from(p.name)[0]?.toUpperCase()}
          </span>
        ))}
        {presenceCounts(players.length).map((c) => (
          <span key={c.cls} class={`player-dot more ${c.cls}`}>
            {c.text}
          </span>
        ))}
      </div>
      {gm && <SeasonButton />}
      <MoreMenu
        gm={gm}
        displays={displays}
        problems={gm ? problems : 0}
        onProblems={() => setProblemsOpen(true)}
        onCopy={async () => {
          if (await copyText(roomUrl(room.roomId))) room.toast(linksStayHere() ? "Invite link copied. It opens on this computer only." : "Invite link copied.");
          else room.toast(`Invite link: ${roomUrl(room.roomId)}`);
        }}
        onDisplay={() => setDisplay(true)}
        onCrawl={() => room.store.set({ crawlEdit: {} })}
        onHelp={() => setHelp(true)}
        onSound={() => room.setPanel("sound")}
      />
      <div class="topbar-sep" />
      {PANELS.filter((p) => (!p.gm || gm) && (!p.handouts || gm || hasHandouts)).map((p) => (
        <button
          key={p.id}
          class={cx("icon-btn", panel === p.id && "active", p.id === "sound" && "hide-phone")}
          title={p.label}
          aria-label={p.label}
          aria-pressed={panel === p.id}
          onClick={() => room.setPanel(panel === p.id ? null : p.id)}
        >
          <p.icon size={18} />
          {p.id === "chat" && unread > 0 && <span class="badge">{unread > 99 ? "99+" : unread}</span>}
        </button>
      ))}
      {help && <HelpDialog onClose={() => setHelp(false)} />}
      {display && <TableDisplayDialog onClose={() => setDisplay(false)} />}
      {problemsOpen && <ProblemsDialog onClose={() => setProblemsOpen(false)} />}
    </header>
  );
}

/**
 * The top bar's More (the three dots): what's used now and then, kept out of the bar so it stays
 * short. Copy invite link and Help & shortcuts for everyone; Table display, Opening crawl and Dungeon for the GM,
 * and Problems on devices when something has failed on someone's (an amber dot on the button).
 * On a phone, where the bar has room for little, it's how to reach them at all, and Sound too, the
 * one panel that's in here rather than in the bar there.
 */
function MoreMenu(props: {
  gm: boolean;
  displays: number;
  problems: number;
  onCopy: () => void;
  onDisplay: () => void;
  onCrawl: () => void;
  onProblems: () => void;
  onHelp: () => void;
  onSound: () => void;
}) {
  const [open, setOpen] = useState(false);
  // Where this table's Dungeon is (the room says, to the GM); null on a table without one.
  const dungeon = useRoomState((s) => s.table.dungeon);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  // As the season's pop-up does: a click elsewhere or Escape closes it, and a click on the map
  // that only closes it does nothing else.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current || wrap.current.contains(e.target as Node)) return;
      setOpen(false);
      if ((e.target as Element | null)?.closest?.(".board")) {
        e.stopPropagation();
        e.preventDefault();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector(".modal-backdrop")) return;
      e.stopPropagation();
      setOpen(false);
      btn.current?.focus();
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  const pick = (then: () => void) => () => {
    setOpen(false);
    then();
  };
  return (
    <div class="more-wrap" ref={wrap}>
      <button
        ref={btn}
        class={cx("icon-btn", open && "active")}
        title={props.displays ? `More (${props.displays} table display${props.displays === 1 ? "" : "s"} connected)` : "More"}
        aria-label="More"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Ellipsis size={18} />
        {props.displays > 0 && <span class="live-dot" />}
        {props.problems > 0 && <span class="problem-dot" />}
      </button>
      {open && (
        <div class="more-pop" role="menu" aria-label="More">
          <button class="more-item" role="menuitem" onClick={pick(props.onCopy)}>
            <Link size={16} /> Copy invite link
          </button>
          <button class="more-item show-phone" role="menuitem" onClick={pick(props.onSound)}>
            <Music size={16} /> Sound
          </button>
          {props.gm && (
            <button class="more-item" role="menuitem" onClick={pick(props.onDisplay)}>
              <Monitor size={16} /> Table display
              {props.displays > 0 && <span class="small muted">{props.displays} connected</span>}
            </button>
          )}
          {props.gm && (
            <button class="more-item" role="menuitem" onClick={pick(props.onCrawl)}>
              <Clapperboard size={16} /> Opening crawl
            </button>
          )}
          {props.gm && dungeon && (
            <a
              class="more-item"
              role="menuitem"
              href={dungeon}
              target="dungeon"
              title="Dungeon, the map maker (opens in its own tab)"
              aria-label="Dungeon"
              onClick={(e) => {
                setOpen(false);
                if (openDungeon()) e.preventDefault();
              }}
            >
              <Castle size={16} /> Dungeon, the map maker
            </a>
          )}
          {props.problems > 0 && (
            <button class="more-item" role="menuitem" onClick={pick(props.onProblems)}>
              <TriangleAlert size={16} /> Problems on devices
              <span class="small muted">{props.problems}</span>
            </button>
          )}
          <button class="more-item" role="menuitem" onClick={pick(props.onHelp)}>
            <CircleQuestionMark size={16} /> Help & shortcuts
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * The bars along the bottom in the middle (the selection's, a light's, Build › Select's), one
 * under the other when there's more than one. Measured (--bottom-h), so the corners keep above.
 */
function BottomBars(props: { children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useStageHeight(ref, "--bottom-h");
  useStageNarrow(ref);
  return (
    <div class="bottom-bars" ref={ref}>
      {props.children}
    </div>
  );
}

/**
 * The top right: the level bar and who's speaking, one under the other, the pair moved down below
 * a tool's bar (or the season note) when they'd meet it.
 */
function TopRight(props: { children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useClearOfBars(ref, true, ".tool-options, .board-season-note.shown");
  return (
    <div class="corner-tr" ref={ref}>
      {props.children}
    </div>
  );
}

function SidePanel(props: { panel: PanelId }) {
  const room = useRoom();
  const gm = useRoomState((s) => s.me?.role === "gm");
  const title = PANELS.find((p) => p.id === props.panel)?.label ?? "";
  // Campaign notes, read wide (notesWide.tsx): across most of the screen, the map beside them.
  const notes = useNotesWide();
  const isNotes = props.panel === "notes" && gm;
  const wide = isNotes && notes.wide;
  let body = null;
  if (props.panel === "chat") body = <ChatPanel />;
  else if (props.panel === "library") body = <LibraryPanel />;
  else if (props.panel === "initiative") body = <InitiativePanel />;
  else if (props.panel === "calendar") body = <CalendarPanel />;
  else if (props.panel === "sound") body = <SoundPanel />;
  else if (props.panel === "scenes" && gm) body = <ScenesPanel />;
  else if (props.panel === "settings" && gm) body = <SettingsPanel />;
  else if (isNotes) body = <NotesPanel wide={wide} />;
  else if (props.panel === "handouts") body = <HandoutsPanel />;
  return (
    <aside class={cx("panel", wide && "panel-wide")} style={wide ? { width: `${notes.width}px` } : undefined} aria-label={title}>
      {wide && <WideEdge notes={notes} />}
      <div class="panel-head">
        <h2>{title}</h2>
        <div class="panel-head-tools">
          {isNotes && notes.can && (
            <button
              class="btn btn-sm"
              aria-pressed={wide}
              title={wide ? "Back to the side panel" : "Read wide: your notes across most of the screen, as in Obsidian, the map beside them"}
              onClick={() => notes.setWide(!wide)}
            >
              {wide ? <Minimize2 size={14} /> : <Maximize2 size={14} />} {wide ? "Side panel" : "Read wide"}
            </button>
          )}
          <button class="icon-btn" onClick={() => room.setPanel(null)} aria-label="Close panel" title="Close">
            <X size={18} />
          </button>
        </div>
      </div>
      {body}
    </aside>
  );
}

/** GM, after Add a light: where to click, and Cancel. */
function LightAddBanner() {
  const room = useRoom();
  const adding = useRoomState((s) => !!s.lightAdd && s.lightAdd.sceneId === s.viewSceneId);
  if (!adding) return null;
  return (
    <div class="preview-banner align-banner">
      <span>Click the map where the light goes.</span>
      <button class="btn btn-sm" onClick={() => room.store.set({ lightAdd: null })}>
        Cancel
      </button>
    </div>
  );
}

function GridAlignBanner() {
  const room = useRoom();
  const align = useRoomState((s) => s.gridAlign);
  if (!align) return null;
  return (
    <div class="preview-banner align-banner">
      <span>
        Zoom in and drag a box exactly over {align.cells}×{align.cells} of the map's squares, corner to corner.
      </span>
      <button class="btn btn-sm" onClick={() => room.store.set({ gridAlign: null })}>
        Cancel
      </button>
    </div>
  );
}

/** The GM's "Only you can see this scene": while the GM looks at a scene players aren't on. */
function usePreview() {
  const room = useRoom();
  const gm = useRoomState((s) => s.me?.role === "gm");
  const view = useRoomState((s) => s.viewSceneId);
  const active = useRoomState((s) => s.activeSceneId);
  const activeName = useRoomState((s) => (s.activeSceneId ? (s.scenes[s.activeSceneId]?.name ?? "") : ""));
  // The party split: people the GM sent to this scene see it too.
  const placed = useRoomState((s) => s.placed);
  useRoomState((s) => s.players);
  const here = view ? room.namesOf(Object.keys(placed).filter((u) => placed[u] === view)) : [];
  return {
    view: gm && view && view !== active ? view : null,
    active,
    who: here.length ? `Only you and ${listNames(here)} can see this scene.` : "Only you can see this scene.",
    players: activeName ? `${here.length ? "The party is" : "Players are"} on “${activeName}”.` : "Players have no scene.",
  };
}

/**
 * GM: "Only you can see this scene" in the top bar, with Show to players and Back to live scene.
 * Up here it never covers the map or a tool's options (the Build tool's objects, say), whatever
 * their size. On a phone the top bar has no room for it: PreviewBanner says it there instead.
 */
function PreviewChip() {
  const room = useRoom();
  const { view, active, who, players } = usePreview();
  if (!view) return null;
  return (
    <div class="preview-chip" title={`${who} ${players}`}>
      {/* A touch screen has no tooltip: a tap on the eye says it all. */}
      <button
        class="preview-chip-eye"
        aria-label="Read the whole notice"
        onClick={() => room.toast(`${who} ${players}${active ? " The arrow takes you back to them." : ""}`)}
      >
        <EyeOff size={15} aria-hidden="true" />
      </button>
      <span class="preview-chip-text">{who}</span>
      <span class="preview-chip-players">{players}</span>
      <button class="btn btn-primary btn-sm" onClick={() => room.activateScene(view, true)}>
        Show to players
      </button>
      {active && (
        <button
          class="btn btn-sm preview-chip-back"
          title="Back to live scene"
          aria-label="Back to live scene"
          onClick={() => room.viewSceneLocally(active)}
        >
          <CornerUpLeft size={14} aria-hidden="true" />
          <span class="preview-chip-back-text">Back to live scene</span>
        </button>
      )}
    </div>
  );
}

/** The same, on a phone: a banner near the bottom of the map, clear of the tools' bars at the top. */
function PreviewBanner() {
  const room = useRoom();
  const { view, active, who, players } = usePreview();
  if (!view) return null;
  return (
    <div class="preview-banner preview-phone">
      <span>
        {who} {players}
      </span>
      <button class="btn btn-primary btn-sm" onClick={() => room.activateScene(view, true)}>
        Show to players
      </button>
      {active && (
        <button class="btn btn-sm" onClick={() => room.viewSceneLocally(active)}>
          Back to live scene
        </button>
      )}
    </div>
  );
}

function Toasts() {
  const room = useRoom();
  const toasts = useRoomState((s) => s.toasts);
  if (!toasts.length) return null;
  return (
    <div class="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} class={cx("toast", `toast-${t.kind}`)} onClick={() => room.dismissToast(t.id)}>
          {t.kind === "roll" && t.message ? (
            <RollView message={t.message} compact />
          ) : (
            <span>{t.text}</span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Maps dropped or pasted onto the board go through the new-scene dialog. */
function MapImportDialog() {
  const room = useRoom();
  const files = useRoomState((s) => s.mapImport);
  if (!files) return null;
  const close = () => room.store.set({ mapImport: null });
  return (
    <NewSceneDialog
      files={files}
      onClose={close}
      onCreated={() => {
        close();
        room.setPanel("scenes");
      }}
    />
  );
}

/** The Dungeondraft data dialog for a scene (store.attachDD): from a drop, the scene editor, the Season notes or the import report. */
function AttachDDDialog() {
  const room = useRoom();
  const req = useRoomState((s) => s.attachDD);
  const scene = useRoomState((s) => (s.attachDD ? s.scenes[s.attachDD.sceneId] : undefined));
  const close = () => room.store.set({ attachDD: null });
  // The scene went, or lost its picture, while the request was open: nothing to attach to.
  const gone = !!req && (!scene || !scene.mapAssetId);
  useEffect(() => {
    if (gone) close();
  }, [gone]);
  if (!req || !scene || !scene.mapAssetId) return null;
  // Keyed so each request starts afresh.
  return <AttachDungeondraft key={req.sceneId} scene={scene} files={req.files} vtt={req.vtt} mode={req.mode} onClose={close} />;
}

function NoteDialog() {
  const at = useRoomState((s) => s.textPrompt);
  if (!at) return null;
  // Keyed so each opening starts from its own text.
  return <NoteForm key={at.editId ?? `${at.x},${at.y}`} at={at} />;
}

function NoteForm(props: { at: NonNullable<RoomState["textPrompt"]> }) {
  const room = useRoom();
  const { at } = props;
  const [text, setText] = useState(at.text ?? "");
  const [secret, setSecret] = useState(false);
  const gm = useRoomState((s) => s.me?.role === "gm");
  const close = () => room.store.set({ textPrompt: null });
  return (
    <Modal title={at.editId ? "Edit note" : "Add a note to the map"} onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (at.editId) {
            if (text.trim()) room.change({ patch: [{ id: at.editId, set: { text: text.trim() } }] });
          } else {
            room.addNote(text, at, secret);
          }
          close();
        }}
      >
        <label class="field">
          <span>Text</span>
          <textarea
            rows={3}
            maxLength={500}
            value={text}
            autoFocus
            placeholder="e.g. Trapdoor, Room 4, Secret door"
            onInput={(e) => setText(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                (e.currentTarget.form as HTMLFormElement | null)?.requestSubmit();
              }
            }}
          />
        </label>
        {gm && !at.editId && (
          <label class="check" title="Players never receive it. You can change this later with the eye button or H.">
            <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.currentTarget.checked)} /> Only I can see this
            note
          </label>
        )}
        <p class="small muted">Enter adds it; Shift+Enter starts a new line. It uses the colour and size from the draw tool.</p>
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={close}>
            Cancel
          </button>
          <button class="btn btn-primary" disabled={!text.trim()}>
            {at.editId ? "Save" : "Add note"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ProfileDialog(props: { onClose: () => void }) {
  const room = useRoom();
  const [dice3d, setDice3d] = useState(loadDice3d);
  const [critSplash, setCritSplash] = useState(loadCritSplash);
  const map3d = useRoomState((s) => s.map3d);
  const models3d = useRoomState((s) => s.models3d);
  const seasonsOff = useRoomState((s) => s.seasonsOff);
  const sharpMaps = useRoomState((s) => s.sharpMaps);
  const gm = useRoomState((s) => s.me?.role === "gm");
  const wheelTurns = useRoomState((s) => s.wheelTurns);
  return (
    <Modal title="Your name and colour" onClose={props.onClose}>
      <ProfileForm
        bare
        title=""
        initial={room.profileInfo}
        submitLabel="Save"
        onSubmit={(name, color) => {
          room.setProfile(name, color);
          props.onClose();
        }}
      />
      <div class="device-settings">
        <h3>This device</h3>
        <label class="check">
          <input type="checkbox" checked={!seasonsOff} onChange={(e) => room.setSeasonsOff(!e.currentTarget.checked)} />
          Show seasons (snow, autumn leaves) on maps
        </label>
        <p class="small muted">
          Untick it if maps are slow to appear on this device: you'll see them as drawn. Everyone else still sees the season.
        </p>
        <label class="field">
          <span>Sharp maps on this device</span>
          <select value={sharpMaps} onChange={(e) => room.setSharpMaps(e.currentTarget.value as "auto" | "on" | "off")}>
            <option value="auto">Automatic</option>
            <option value="on">Always, when zoomed in</option>
            <option value="off">Never</option>
          </select>
        </label>
        <p class="small muted">
          A very big map is shown from a smaller copy until you zoom in. Automatic leaves the whole map alone on a device with little memory: zoomed right
          in, it's softer there, and the device keeps running.
        </p>
        <label class="check">
          <input
            type="checkbox"
            checked={dice3d}
            onChange={(e) => {
              saveDice3d(e.currentTarget.checked);
              setDice3d(e.currentTarget.checked);
            }}
          />
          Throw the dice on the map (3D)
        </label>
        <p class="small muted">Untick it if rolls make this device slow: they still show in the chat. Everyone else still sees them thrown.</p>
        <label class="check">
          <input
            type="checkbox"
            checked={critSplash}
            onChange={(e) => {
              saveCritSplash(e.currentTarget.checked);
              setCritSplash(e.currentTarget.checked);
            }}
          />
          Crit and fumble splashes
        </label>
        <p class="small muted">
          A natural 20 on 2d10 fills the screen with <b>CRIT!</b> and a deep sound, a natural 2 with <b>FUMBLE!</b>. The sound plays at full
          volume, whatever the sound volume or mute: untick this to turn off both, on this device only.
        </p>
        <label class="check">
          <input type="checkbox" checked={map3d} onChange={(e) => room.setMap3d(e.currentTarget.checked)} />
          Offer a 3D view of the map
        </label>
        <p class="small muted">
          The <b>3D</b> button by the zoom buttons: the map tilted like a table, walls standing up and tokens as figures. It shows only what
          you'd see on the flat map. Untick it to take the button away on this device.
        </p>
        {map3d && (
          <>
            <label class="check">
              <input type="checkbox" checked={models3d} onChange={(e) => room.setModels3d(e.currentTarget.checked)} />
              Characters as 3D models
            </label>
            <p class="small muted">
              In 3D, a character whose pose has a 3D model stands as that model instead of their picture. Untick it if the 3D view gets slow
              on this device: they stand as their pictures here, and everyone else still sees the models.
            </p>
          </>
        )}
        {gm && (
          <>
            <label class="field">
              <span>Mouse wheel over objects (Build tool)</span>
              <select value={wheelTurns} onChange={(e) => room.setWheelTurns(e.currentTarget.value as WheelPref)}>
                <option value="auto">Turns them, like Dungeondraft</option>
                <option value="always">Always turns them (smooth-scrolling mice, Mac mice)</option>
                <option value="never">Zooms, as elsewhere</option>
              </select>
            </label>
            <p class="small muted">A trackpad still moves the map unless you pick Always.</p>
          </>
        )}
      </div>
    </Modal>
  );
}

const SHORTCUTS: [string, string][] = [
  ["V / D / E / M / P", "Move, Draw, Erase, Measure, Pointer"],
  ["Pointer: click without dragging", "Ping: rings pulse there for a few seconds, for everyone and on the table display"],
  ["F", "Fog tool (GM)"],
  ["B", "Build tool (GM): Building, Walls, Doors, Terrain, Objects and Select, named as in Dungeondraft"],
  ["Drag empty space, right-drag, or Space + drag", "Pan (in Build › Select a drag on empty space draws a selection box)"],
  [
    "Mouse wheel, Ctrl+wheel, pinch",
    "Zoom (in Build › Objects, and in Select with objects selected, the wheel turns them: zoom with Ctrl+wheel or pinch)",
  ],
  ["+ / − / 0", "Zoom in, out, fit the scene"],
  ["Shift+click, Shift+drag", "Add to the selection, select with a box (Build › Select too)"],
  ["Drag something selected", "Move the whole selection: tokens, drawings and notes"],
  ["Alt while dropping a token", "Don't snap to the grid"],
  ["Arrow keys", "Move the selected tokens one square (or hex)"],
  ["[ and ]", "Rotate the selected token 45° (Shift: 15°)"],
  ["Compass selected: wheel, Z+wheel, Alt+wheel", "Turn it 15°, turn it 5°, change its size (GM; with the pointer over it; Ctrl+wheel zooms)"],
  ["Fog brush: [ and ]", "Smaller or bigger brush (Shift: bigger steps)"],
  ["Build tool: [ and ]", "Brush size, or turn objects 15° (Shift: 5°): the next one, or the selected ones"],
  ["Build tool: Alt", "Take away instead: cut out a room, erase terrain, remove walls, doors or objects"],
  ["Build tool: right-click", "Turn the next object, or the selected ones, 90°; finish walls placed corner by corner"],
  ["Build tool, Walls: click corners", "Walls between them; double-click, right-click or Enter finishes, Backspace takes a corner back"],
  ["X", "Build tool (GM): Select, and X again to go back, as in Dungeondraft"],
  ["Build tool: wheel, Z+wheel, Alt+wheel", "Turn objects 15°, turn them 5°, change their size (Objects: the next one; Select: the selected ones)"],
  ["Build › Select: click, Shift+click, drag", "Select objects (doors by clicking); Shift adds; click again for the one underneath"],
  ["Build › Select: drag, arrow keys", "Move the selected objects (Shift+arrows: five squares)"],
  ["Build › Select: Delete, Ctrl+D, Ctrl+C, Ctrl+V, Esc", "Delete, duplicate, copy, paste (other scenes and rooms too), deselect"],
  ["H / L", "Hide or lock the selected token (GM)"],
  ["Delete", "Delete the selection"],
  ["Ctrl+D", "Duplicate (copies are numbered: Goblin 2, Goblin 3)"],
  ["Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z)", "Undo / redo your own changes on this scene"],
  ["Fog polygon: click points", "Enter or click the first point to close, Backspace removes a point"],
  ["Measure tool", "Ruler or spell areas: circle, cone, cube, line (tick Pin to map to keep one)"],
  ["Draw tool, then the T button", "Text note: click where it goes"],
  ["Chat: /r 2d6+3", "Roll dice (also adv 2d10+3 for advantage, dis for disadvantage, 4d6dl1, d%, 4dF)"],
  ["Ctrl+V", "Paste an image: a big one starts a new scene (GM), a small one becomes a token; in Build › Select, objects you copied"],
];

function HelpDialog(props: { onClose: () => void }) {
  return (
    <Modal title="Help & shortcuts" onClose={props.onClose} width={560}>
      <table class="shortcuts">
        <tbody>
          {SHORTCUTS.map(([k, v]) => (
            <tr key={k}>
              <td>
                <kbd>{k}</kbd>
              </td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="muted small">
        Drag token images from the Tokens panel onto the map, or drop image files from your computer straight onto it.
        As the GM, dropping a map (a big image, or a Dungeondraft or other Universal VTT file) starts a new scene with it. Drop the map's .dungeondraft_map file with it for exact seasons.
        The monitor button (GM) opens a table display: the map alone, as players see it, for a second screen or a TV.
      </p>
      <p class="small">
        <a href="/guide" target="_blank" rel="noopener">
          Read the full guide
        </a>{" "}
        (opens in a new tab)
      </p>
    </Modal>
  );
}
