import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { FACT, ITEM, ITEMS, MAX_PLAYERS, MIN_PLAYERS, Reaction, SETS, START_CASH } from "../shared/data";
import type { Ev } from "../shared/game";
import type { ClientMsg, View } from "../shared/room";
import { Auction } from "./auction";
import { Added, addHistory, addLots, bookWorth, doneSets, pieceCount, today } from "./collection";
import { Results, Reveal } from "./ending";
import { Gallery } from "./gallery";
import { factText, lang, t } from "./i18n";
import { Help, Notebook } from "./modals";
import { Conn, Handlers, online, randomCode, solo } from "./net";
import { Coins, Icon, Paddle, clock, seatName } from "./parts";
import { hush, say, sound, warmVoice } from "./sound";
import { Notes, save, saved } from "./store";
import { inToki, inviteCode, toki } from "./toki";

type Mode = "solo" | "online";
export interface FeedLine { id: number; text: string; seat: number }
export interface Shown { faces: Record<number, { r: Reaction; id: number }>; raised: Record<number, number> }
/** A tip on the screen: what to explain, with the names it needs. */
export interface Tip { id: string; vars?: Record<string, string> }
/** What an auction added to the collection book, for the result screen. */
export interface Collected extends Added { before: number; worth: number }
let lineId = 0;
const ITEMS_N = ITEMS.length;

/** One line for the ticker, or "" when the event needs no words. */
function describe(v: View, e: Ev): string {
  const g = v.game!;
  switch (e.t) {
    case "claim": return t("e_claim", { p: seatName(v, e.seat), f: factText(e.fact, ITEM[g.lot?.item ?? ""]?.soft) });
    case "bid": return t(g.lot?.kind === "falling" ? "e_took" : e.jump ? "e_jump" : "e_bid", { p: seatName(v, e.seat), n: e.amount });
    case "sold": return t("e_sold", { p: seatName(v, e.seat), n: e.price, no: g.past[g.past.length - 1]?.no ?? "" });
    case "passed": return t("e_passed", { no: g.past[g.past.length - 1]?.no ?? "" });
    case "seal": return t(e.again ? "e_reseal" : "e_seal", { p: seatName(v, e.seat) });
    case "sealed": return e.bids.length ? t("e_sealed", { list: e.bids.map((b) => `${seatName(v, b.seat)} ${b.amount}`).join(" · ") }) : "";
    case "open": return g.lot?.kind === "sealed" || g.lot?.kind === "falling" ? t(`e_open_${g.lot.kind}`, { no: g.lot.no }) : "";
    default: return "";
  }
}

/** Adds what this auction showed about the computer bidders to the notebook. */
function takeNotes(v: View) {
  const g = v.game!;
  const book = { ...saved.book };
  g.seats.forEach((s, seat) => {
    const bot = v.members[s.m]?.bot;
    if (!bot) return;
    const n: Notes = { games: 0, truths: 0, lies: 0, faces: {}, ...book[bot] };
    n.faces = { ...n.faces };
    n.games++;
    for (const l of g.shown) {
      const clue = l.facts.find((f) => f.who === seat);
      for (const c of l.claims) if (c.seat === seat) { if (c.lie) n.lies++; else n.truths++; }
      if (!clue) continue;
      const good = FACT[clue.id].pct > 0;
      for (const r of l.reacts) {
        if (r.seat !== seat) continue;
        const [a, b] = n.faces[r.r] ?? [0, 0];
        n.faces[r.r] = good ? [a + 1, b] : [a, b + 1];
      }
    }
    book[bot] = n;
  });
  save({ book });
}

/** The auction is over: high scores, achievements, notes, the collection. */
function finish(v: View, mode: Mode | null, fresh: boolean): { best: boolean; got: Collected | null } {
  const g = v.game!;
  takeNotes(v);
  const me = g.me;
  const st = g.final?.find((s) => s.seat === me);
  if (me < 0 || !st) return { best: false, got: null };
  const won = g.winners.includes(me);
  const before = saved.best;
  const first = saved.games === 0;
  toki.finished(st.worth, st.best, won);
  toki.event(won ? "won" : "lost");
  const mine = g.shown.filter((l) => l.winner === me);
  if (mine.some((l) => l.value >= 100 && l.value >= 2 * l.price)) toki.achievement("bargain");
  if (mine.some((l) => l.price >= 100 && l.price >= 2 * l.value)) toki.achievement("lemon");
  const last = g.shown[g.shown.length - 1];
  if (last && last.winner === me && last.value > last.price) toki.achievement("lot-47");
  if (st.lots >= 3) toki.achievement("collector");
  if (st.worth >= 1250) toki.achievement("tycoon");
  if (g.shown.some((l) => l.winner >= 0 && l.winner !== me && l.price > l.value && l.claims.some((c) => c.seat === me && c.lie && FACT[c.fact].pct > 0))) toki.achievement("silver-tongue");
  // A lot bought with the very last coin.
  let cash = START_CASH;
  for (const l of mine) { if (l.price === cash) toki.achievement("all-in"); cash -= l.price; }
  if (won) {
    if (st.lies === 0 && st.truths >= 3) toki.achievement("honest");
    if (g.seats.length >= MAX_PLAYERS) toki.achievement("full-table");
    const people = g.seats.filter((s, i) => i !== me && v.members[s.m] && !v.members[s.m].bot).length;
    if (mode === "online" && people > 0) toki.achievement("with-friends");
    if (mode === "solo" && g.seats.length >= MAX_PLAYERS) toki.achievement("shark-tank");
  }
  toki.achievement("first-auction");
  if (first) toki.event("first-auction-done");
  // The new kinds of rounds, rarities and the evening's set.
  for (const l of mine) {
    const kind = l.kind ?? "live", rarity = ITEM[l.item]?.rarity;
    if (kind === "sealed") {
      toki.achievement("sealed-win");
      if (l.bids && l.bids.length > 1 && l.bids[0].amount - l.bids[1].amount <= 10) toki.achievement("sealed-close");
    }
    if (kind === "falling") {
      toki.achievement("falling-win");
      if (l.value >= 100 && l.value >= 2 * l.price) toki.achievement("falling-steal");
    }
    if (kind === "mystery" && l.value > l.price) toki.achievement("mystery-profit");
    if (rarity === "rare" || rarity === "legend") { toki.achievement("rare-find"); toki.event("rare-won"); }
    if (rarity === "legend") toki.achievement("legend");
  }
  if (g.theme && mine.filter((l) => ITEM[l.item]?.set === g.theme).length >= 3) toki.achievement("theme-3");
  // Everything won goes into the collection book.
  const worthBefore = bookWorth(saved.coll);
  const added = addLots(saved.coll, mine, today());
  const worth = bookWorth(added.book);
  save({ coll: added.book, hist: addHistory(saved.hist, today(), worth), title: saved.title || added.sets[0] || "" });
  const pieces = pieceCount(added.book), sets = doneSets(added.book).length;
  if (pieces > 0) toki.achievement("first-piece");
  if (pieces >= 25) toki.achievement("pieces-25");
  if (worth >= 8000) toki.achievement("worth-8000");
  if (sets >= 1) toki.achievement("first-set");
  if (sets >= 4) toki.achievement("sets-4");
  if (sets >= SETS.length) toki.achievement("all-sets");
  if (added.sets.length) toki.event("set-complete");
  if (mine.length) toki.collection(worth, pieces);
  if (fresh) sound(won ? "win" : "lose");
  return { best: st.worth > before && before > 0, got: { ...added, before: worthBefore, worth } };
}

export function App({ record }: { record?: (h: Handlers) => Conn } = {}) {
  const [view, setView] = useState<View | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [linked, setLinked] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [feed, setFeed] = useState<FeedLine[]>([]);
  const [shown, setShown] = useState<Shown>({ faces: {}, raised: {} });
  const [modal, setModal] = useState<"" | "help" | "book">("");
  const [page, setPage] = useState<"" | "coll">("");
  const [newBest, setNewBest] = useState(false);
  const [got, setGot] = useState<Collected | null>(null);
  const [tips, setTips] = useState<Tip[]>([]);
  const [, redraw] = useState(0);
  const conn = useRef<Conn | null>(null);
  const modeRef = useRef<Mode | null>(null);
  const mem = useRef({ game: "", bold: -1, soldN: 0 });
  const [lastCode, setLastCode] = useState("");
  const toastTimer = useRef(0);
  const roomCode = useRef("");
  /** Sent once per visit: the first bid ever. */
  const sentBid = useRef(false);

  /** Explains something the first time it comes up. */
  const tip = useCallback((id: string, vars?: Record<string, string>) => {
    if (saved.tips.includes(id)) return;
    setTips((q) => (q.some((x) => x.id === id) ? q : [...q, { id, vars }]));
  }, []);
  const tipDone = useCallback(() => {
    setTips((q) => {
      if (q[0] && !saved.tips.includes(q[0].id)) save({ tips: [...saved.tips, q[0].id] });
      return q.slice(1);
    });
  }, []);

  const leave = useCallback((msg = "") => {
    conn.current?.close();
    conn.current = null;
    modeRef.current = null;
    toki.room(null);
    hush();
    setView(null); setMode(null); setFeed([]); setLinked(true); setShown({ faces: {}, raised: {} }); setTips([]);
    setError(msg);
  }, []);

  const flash = useCallback((text: string) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 1800);
  }, []);

  const onView = useCallback((v: View) => {
    // A view is always a little late, so the freshest one tells the time best.
    clock.skew = Math.max(clock.skew, v.now - Date.now());
    const g = v.game;
    const m = mem.current;
    const game = g ? g.id : `lobby:${v.round}`;
    if (m.game !== game) { m.game = game; m.bold = -1; setFeed([]); setNewBest(false); setGot(null); }
    if (g) {
      const lines: FeedLine[] = [];
      // The rules come as they are needed: in a player's first auction, and the first time a new
      // kind of lot comes up.
      const first = saved.games === 0;
      const name = (seat: number) => seatName(v, seat);
      for (const e of v.ev) {
        const text = describe(v, e);
        if (text) lines.push({ id: ++lineId, text, seat: "seat" in e ? e.seat : -1 });
        switch (e.t) {
          case "lot": {
            if (e.i === 0) {
              toki.event("auction-started");
              if (saved.started === 0) toki.event("guide-start");
              save({ started: saved.started + 1 });
              if (saved.started === 2) toki.event("auction-2");
              if (saved.started === 5) toki.event("auction-5");
              const people = g.seats.filter((x) => v.members[x.m] && !v.members[x.m].bot).length;
              if (modeRef.current === "online" && people > 1) toki.event("online-auction");
              if (first) { tip("tip_lot"); if (g.me >= 0) tip("tip_clue"); }
              else if (g.theme) tip("tip_theme", { sale: t(`sale_${g.theme}`), set: t(`set_${g.theme}`) });
            }
            const kind = g.lot?.kind;
            if (kind && kind !== "live") { tip(`tip_${kind}`); toki.event(`round-${kind}`); }
            if (e.i === g.count - 1) { toki.event("lot-47"); if (first) tip("tip_last"); }
            sound("lot");
            say(e.i === 0 ? "welcome" : e.i === g.count - 1 ? "lot47" : "next");
            break;
          }
          case "open":
            if (g.idx === 0 || g.idx === g.count - 1) say("open");
            if (first && (g.lot?.kind ?? "live") === "live") tip("tip_bid");
            break;
          case "seal":
            sound(e.seat === g.me ? "mine" : "seal");
            if (e.seat === g.me) myBid();
            break;
          case "sealed": sound("envelopes"); break;
          case "bid": {
            if (e.seat === g.me) myBid();
            sound(e.seat === g.me ? "mine" : g.lot?.kind === "falling" ? "call" : e.jump ? "jump" : "bid");
            if (e.jump && m.bold !== g.idx) { m.bold = g.idx; say("bold"); }
            else if (g.bidCount === 4) say("more");
            const seat = e.seat, at = Date.now();
            setShown((s) => ({ ...s, raised: { ...s.raised, [seat]: at } }));
            break;
          }
          case "claim":
            sound("claim");
            if (first && e.seat === g.me) toki.event("first-claim");
            if (first && e.seat !== g.me) tip("tip_claim", { name: name(e.seat) });
            break;
          case "react": {
            sound("face");
            const seat = e.seat, id = ++lineId, r = e.r;
            setShown((s) => ({ ...s, faces: { ...s.faces, [seat]: { r, id } } }));
            setTimeout(() => setShown((s) => {
              if (s.faces[seat]?.id !== id) return s;
              const faces = { ...s.faces };
              delete faces[seat];
              return { ...s, faces };
            }), 2600);
            break;
          }
          case "sold":
            sound("gavel");
            say(m.soldN++ % 3 === 2 ? "sold2" : "sold");
            if (first) { tip("tip_sold"); if (e.seat === g.me) toki.event("first-lot-won"); }
            break;
          case "passed": sound("passed"); say("passed"); break;
          case "reveal": if (e.i === 0) { say("reveal"); if (first) tip("tip_reveal"); } break;
          case "over": say("winner"); break;
        }
      }
      // The result counts once per auction: also when the end was missed (the phone slept
      // through it), and not again after a reload.
      if (g.step === "over" && g.id && saved.counted !== g.id) {
        save({ counted: g.id });
        const r = finish(v, modeRef.current, v.ev.some((e) => e.t === "over"));
        setNewBest(r.best);
        setGot(r.got);
      }
      if (lines.length) setFeed((f) => [...f, ...lines].slice(-4));
    }
    setView(v);
  }, [tip]);

  /** The player made a bid (or sealed one): the first one earns something. */
  const myBid = () => {
    if (sentBid.current) return;
    sentBid.current = true;
    toki.achievement("first-bid");
    if (saved.games === 0) toki.event("first-bid");
  };

  const enter = useCallback((m: Mode, start: () => Conn) => {
    conn.current?.close();
    setError(""); setFeed([]); setView(null); setLinked(true);
    clock.skew = -Infinity;
    setMode(m);
    modeRef.current = m;
    warmVoice();
    conn.current = start();
  }, []);

  const handlers = useCallback(() => ({
    view: onView,
    status: setLinked,
    error: (code: string, fatal: boolean) => {
      if (fatal) {
        // After a lost connection the room may still be there: keep its code at hand.
        if (code === "lost" || code === "offline") setLastCode(roomCode.current);
        leave(t(`err_${code}`) === `err_${code}` ? t("err_bad") : t(`err_${code}`));
      }
      else if (code === "outbid") flash(t("err_outbid"));
      else if (code === "need_players") flash(t("err_need_players"));
    },
  }), [onView, leave, flash]);

  // One tap: the first auction starts at once, and the rules come as they are needed.
  const playSolo = () => { sound("lot"); enter("solo", () => solo(saved.bots, handlers(), saved.games === 0)); };
  const closeHelp = () => { save({ seenHelp: true }); setModal(""); };
  const openHelp = () => setModal("help");
  const playOnline = useCallback((code: string, create: boolean) => {
    roomCode.current = code;
    toki.event(create ? "room-opened" : "room-joined");
    enter("online", () => online(code, create, handlers()));
  }, [enter, handlers]);

  // Alone, the auction waits while the rules or a tip are on screen (online, the others play on).
  const holding = modal === "help" || (tips.length > 0 && mode === "solo");
  useEffect(() => { conn.current?.hold?.(holding); }, [holding, view !== null]);
  // Online, a tip goes away by itself after a while.
  useEffect(() => {
    if (!tips.length || mode !== "online") return;
    const id = window.setTimeout(tipDone, 12000);
    return () => clearTimeout(id);
  }, [tips, mode, tipDone]);

  // Recording mode: a scene that plays itself takes the place of a room.
  useEffect(() => { if (record) enter("solo", () => record(handlers())); }, []);

  // Someone new who comes into a room reads the rules while waiting there.
  const inLobby = mode === "online" && view?.phase === "lobby";
  useEffect(() => { if (inLobby && !saved.seenHelp && saved.games === 0) setModal("help"); }, [inLobby]);

  // Tell Toki about the room, so friends can be invited into it.
  const code = mode === "online" && view ? view.code : null;
  useEffect(() => { toki.room(code); }, [code]);

  useEffect(() => {
    toki.onName((name) => { save({ name: name.slice(0, 16) }); redraw((n) => n + 1); });
    toki.onHost(() => { if (!modeRef.current) playOnline(randomCode(), true); });
    // An invite link: go straight into the room (inside Toki, once it has said the player's name).
    const invite = inviteCode();
    const go = invite ? window.setTimeout(() => { if (!modeRef.current) playOnline(invite, false); }, inToki ? 500 : 0) : 0;
    return () => { clearTimeout(go); conn.current?.close(); };
  }, [playOnline]);

  const send = useCallback((msg: ClientMsg) => conn.current?.send(msg), []);
  const setLang = () => { save({ lang: lang() === "de" ? "en" : "de" }); document.documentElement.lang = lang(); redraw((n) => n + 1); };
  const toggleMute = () => { save({ mute: !saved.mute }); if (saved.mute) hush(); redraw((n) => n + 1); };
  const toggleVoice = () => { save({ voice: !saved.voice }); if (!saved.voice) hush(); else warmVoice(); redraw((n) => n + 1); };

  const g = view?.game;
  const tools = (
    <>
      <button class="icon-btn" onClick={toggleMute} aria-label={t("sound")} aria-pressed={!saved.mute}><Icon name={saved.mute ? "mute" : "sound"} /></button>
      <button class="icon-btn" onClick={openHelp} aria-label={t("howTo")}><Icon name="help" /></button>
      <button class="icon-btn" onClick={() => leave()} aria-label={t("leave")}><Icon name="leave" /></button>
    </>
  );

  const openColl = () => { toki.event("collection-opened"); setPage("coll"); };
  let screen;
  if (!mode && page === "coll") {
    screen = <Gallery onBack={() => setPage("")} redraw={() => redraw((n) => n + 1)} />;
  } else if (!mode) {
    screen = (
      <Home
        error={error} code={lastCode} onSolo={playSolo}
        onCreate={() => playOnline(randomCode(), true)} onJoin={(c) => playOnline(c, false)}
        onHelp={openHelp} onBook={() => setModal("book")} onColl={openColl}
        onLang={setLang} onMute={toggleMute} onVoice={toggleVoice} redraw={() => redraw((n) => n + 1)}
      />
    );
  } else if (!view) {
    screen = <div class="center-note"><div class="spinner" />{t("connecting")}<button class="btn ghost" onClick={() => leave()}>{t("leave")}</button></div>;
  } else if (view.phase === "lobby" || !g) {
    screen = <Lobby v={view} send={send} tools={tools} />;
  } else if (g.step === "reveal") {
    screen = <Reveal v={view} send={send} tools={tools} solo={mode === "solo"} />;
  } else if (g.step === "over") {
    screen = <Results v={view} send={send} solo={mode === "solo"} onLeave={() => leave()} newBest={newBest} got={got} tools={tools} />;
  } else {
    screen = <Auction v={view} send={send} feed={feed} shown={shown} tools={tools} />;
  }

  return (
    <div class="app">
      {screen}
      {mode && view && !linked && <div class="banner">{t("reconnecting")}</div>}
      {toast && <div class="toast">{toast}</div>}
      {mode && view && tips[0] && !modal && mode === "solo" && <div class="coach-veil" />}
      {mode && view && tips[0] && !modal && (
        <div class="coach" role="status" key={tips[0].id}>
          <p>{t(tips[0].id, tips[0].vars)}</p>
          <button class="btn primary" onClick={tipDone}>{t("tip_next")}</button>
        </div>
      )}
      {modal === "help" && <Help onClose={closeHelp} />}
      {modal === "book" && <Notebook onClose={() => setModal("")} />}
    </div>
  );
}

function Home(p: {
  error: string; code: string; onSolo: () => void; onCreate: () => void; onJoin: (code: string) => void;
  onHelp: () => void; onBook: () => void; onColl: () => void; onLang: () => void; onMute: () => void; onVoice: () => void; redraw: () => void;
}) {
  const pieces = pieceCount(saved.coll);
  const [code, setCode] = useState(p.code);
  const tokiName = inToki && !!(window as unknown as { toki?: { name?: string | null } }).toki?.name;
  const okCode = /^[A-Z0-9]{4,8}$/.test(code);
  const bots = (d: number) => { save({ bots: Math.min(5, Math.max(2, saved.bots + d)) }); p.redraw(); };
  return (
    <div class="home">
      <div class="home-art" aria-hidden="true" />
      <div class="home-card">
        {/* Playing alone, and the rest: one column on most screens (style.css keeps the order they
            always had there), side by side in Toki's small window. */}
        <div class="home-main">
          <h1 class="logo"><span>Lot</span><b>47</b></h1>
          <p class="tagline">{t("tagline")}</p>
          {!tokiName && (
            <label class="field">
              <span>{t("yourName")}</span>
              <input value={saved.name} maxLength={16} autocomplete="nickname" onInput={(e) => { save({ name: (e.target as HTMLInputElement).value }); p.redraw(); }} />
            </label>
          )}
          <div class="home-row">
            <button class="btn primary grow" onClick={p.onSolo}>{t("playSolo")}</button>
            <div class="stepper" role="group" aria-label={t("rivals")}>
              <button onClick={() => bots(-1)} disabled={saved.bots <= 2} aria-label="−"><Icon name="minus" size={16} /></button>
              <span><b>{saved.bots}</b> {t("rivals")}</span>
              <button onClick={() => bots(1)} disabled={saved.bots >= 5} aria-label="+"><Icon name="plus" size={16} /></button>
            </div>
          </div>
          {saved.games === 0 && <p class="first-hint">{t("firstGame")}</p>}
        </div>
        <div class="home-more">
          {p.error && <p class="error" role="alert">{p.error}</p>}
          <div class="divider"><span>{t("withFriends")}</span></div>
          <div class="home-row">
            <button class="btn grow" onClick={p.onCreate}>{t("createRoom")}</button>
            <form class="join" onSubmit={(e) => { e.preventDefault(); if (okCode) p.onJoin(code); }}>
              <input
                value={code} placeholder={t("roomCode")} maxLength={8} autocapitalize="characters" autocomplete="off" spellcheck={false}
                aria-label={t("roomCode")} onInput={(e) => setCode((e.target as HTMLInputElement).value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
              />
              <button class="btn" disabled={!okCode}>{t("joinRoom")}</button>
            </form>
          </div>
          <div class="home-links">
            <button class="link" onClick={p.onColl}>
              <Icon name="shelf" size={16} />{t("collBtn")}
              {pieces > 0 && <small class="link-n">{pieces}/{ITEMS_N}</small>}
            </button>
            <button class="link" onClick={p.onHelp}><Icon name="help" size={16} />{t("howTo")}</button>
            <button class="link" onClick={p.onBook}><Icon name="book" size={16} />{t("notebook")}</button>
          </div>
          {saved.title && <p class="home-title">{t("collYourTitle")}: <b>{t(`title_${saved.title}`)}</b></p>}
          <div class="home-foot">
            <button class="chip" onClick={p.onMute} aria-pressed={!saved.mute}><Icon name={saved.mute ? "mute" : "sound"} size={16} />{t("sound")}</button>
            <button class="chip" onClick={p.onVoice} aria-pressed={saved.voice && !saved.mute} disabled={saved.mute}><Icon name="gavel" size={16} />{t("voice")}</button>
            <button class="chip" onClick={p.onLang}>{lang() === "de" ? "Deutsch" : "English"}</button>
            {saved.games > 0 && <span class="stats">{t("stats", { wins: saved.wins, best: saved.best })}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Lobby({ v, send, tools }: { v: View; send: (m: ClientMsg) => void; tools: preact.ComponentChildren }) {
  const [copied, setCopied] = useState(false);
  const host = v.you === v.host;
  const link = () => {
    const url = `${location.origin}${location.pathname}?room=${v.code}`;
    void navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  };
  // A view to draw paddles with: in the lobby, seats are the members in order.
  const fake: View = { ...v, game: { seats: v.members.map((_, m) => ({ m, cash: 0, lots: 0 })) } as View["game"] };
  return (
    <div class="lobby">
      <div class="home-art" aria-hidden="true" />
      <header class="bar">
        <span class="bar-title">{t("room")} <b class="code">{v.code}</b></span>
        <span class="grow" />
        {tools}
      </header>
      <div class="lobby-body">
        <ul class="members">
          {v.members.map((m, i) => (
            <li key={i} class={m.on ? "" : "off"}>
              <Paddle v={fake} seat={i} />
              <span class="grow">
                <b>{m.bot ? t(`bl_${m.bot}`) : m.name}</b>
                <small>
                  {[i === v.you ? t("you") : m.bot ? t("bot") : !m.on ? t("away") : "", i === v.host ? t("host") : "", m.wins > 0 ? `${m.wins} 🏆` : ""].filter(Boolean).join(" · ")}
                </small>
              </span>
              {host && i !== v.you && <button class="icon-btn" onClick={() => send({ t: "kick", i })} aria-label={t("remove")}><Icon name="x" size={18} /></button>}
            </li>
          ))}
          {Array.from({ length: MAX_PLAYERS - v.members.length }, (_, i) => <li key={`e${i}`} class="empty" />)}
        </ul>
        <div class="lobby-side">
          <button class="btn" onClick={link}><Icon name="copy" size={18} />{copied ? t("copied") : t("copyLink")}</button>
          {host ? (
            <>
              <button class="btn" onClick={() => send({ t: "bot" })} disabled={v.members.length >= MAX_PLAYERS}><Icon name="plus" size={18} />{t("addBot")}</button>
              <button class="btn primary big" onClick={() => send({ t: "start" })} disabled={v.members.length < MIN_PLAYERS}>{t("start")}</button>
              {v.members.length < MIN_PLAYERS && <p class="hint">{t("needPlayers")}</p>}
            </>
          ) : (
            <p class="hint">{t("waitHost", { name: v.members[v.host]?.name ?? "" })}</p>
          )}
          <p class="hint coins-hint"><Coins n={800} /> · {t("h_last")}</p>
        </div>
      </div>
    </div>
  );
}
