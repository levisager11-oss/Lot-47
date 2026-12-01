// The auction room: the lot on the table, the bidders, the price and the hammer.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { BY_KIND, FACT, ITEM, REACTIONS, effect } from "../shared/data";
import type { ClientMsg, GameView, View } from "../shared/room";
import type { FeedLine, Shown } from "./app";
import { itemName, quoted, t } from "./i18n";
import { Arrows, Coins, FACES, FactLine, Icon, ItemPic, Modal, Paddle, SEAT_COLORS, roomNow, seatName } from "./parts";
import { say, sound } from "./sound";

type Stage = "intro" | "open" | "calm" | "once" | "twice" | "sold" | "passed";

/** Where the hammer is: computed from the room's clock, so everyone sees the same. */
function hammer(g: GameView, paused: boolean, frozen: number): { stage: Stage; left: number; frac: number } {
  const now = paused ? frozen : roomNow();
  const total = Math.max(1, g.deadline - g.stepAt);
  const left = Math.max(0, g.deadline - now);
  const frac = Math.min(1, Math.max(0, 1 - left / total));
  let stage: Stage;
  if (g.step === "intro") stage = "intro";
  else if (g.step === "sold") stage = g.leader < 0 ? "passed" : "sold";
  else if (!g.bidCount) stage = "open";
  else stage = frac < 0.36 ? "calm" : frac < 0.68 ? "once" : "twice";
  return { stage, left, frac };
}

export function Auction({ v, send, feed, shown, tools }: {
  v: View; send: (m: ClientMsg) => void; feed: FeedLine[]; shown: Shown; tools: ComponentChildren;
}) {
  const g = v.game!;
  const lot = g.lot!;
  const me = g.me;
  const [, tick] = useState(0);
  const [saying, setSaying] = useState(false);
  const [pending, setPending] = useState(false);
  const frozen = useRef(roomNow());
  if (!v.paused) frozen.current = roomNow();

  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(id);
  }, []);

  const h = hammer(g, v.paused, frozen.current);

  // The auctioneer counts down, once for every stretch of silence.
  const said = useRef("");
  useEffect(() => {
    const key = `${v.round}:${g.idx}:${g.bidCount}:${h.stage}`;
    if (said.current === key) return;
    said.current = key;
    if (h.stage === "once") { say("once"); sound("tock"); }
    if (h.stage === "twice") { say("twice"); sound("tick"); }
  });

  useEffect(() => { setPending(false); }, [g.bidCount, g.idx, g.step]);
  useEffect(() => { setSaying(false); }, [g.idx]);

  const cash = me >= 0 ? g.seats[me].cash : 0;
  const leading = me >= 0 && g.leader === me;
  const canBid = me >= 0 && g.step === "bid" && !leading && !v.paused && !pending;
  const raises = [g.min, g.min + 2 * lot.raise, g.min + 5 * lot.raise].filter((n) => n <= cash);
  const allIn = cash >= g.min && cash < g.min + 5 * lot.raise && !raises.includes(cash) ? cash : 0;
  const bid = (amount: number) => { setPending(true); send({ t: "bid", lot: g.idx, amount }); setTimeout(() => setPending(false), 700); };

  // On a keyboard, 1, 2 and 3 are the bid buttons.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || saying || !canBid) return;
    if (document.querySelector(".veil") || (e.target as HTMLElement | null)?.closest?.("input")) return;
    const n = raises[["1", "2", "3"].indexOf(e.key)];
    if (n) bid(n);
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const myClaim = lot.claims.find((c) => c.seat === me);
  const canSay = me >= 0 && !!lot.clue && !myClaim && (g.step === "intro" || g.step === "bid") && !v.paused;
  const known = lot.est + lot.pub.reduce((n, f) => n + effect(lot.est, f), 0) + (lot.clue ? effect(lot.est, lot.clue) : 0);
  const soft = ITEM[lot.item]?.soft;
  const mine = g.past.filter((l) => l.winner === me);
  const last = g.idx === g.count - 1;

  return (
    <div class={`auction ${last ? "finale" : ""}`}>
      <header class="bar">
        <ol class="dots" aria-label={t("lotOf", { i: g.idx + 1, n: g.count })}>
          {Array.from({ length: g.count }, (_, i) => {
            const p = g.past[i];
            const style = p && p.winner >= 0 ? { "--c": SEAT_COLORS[p.winner] } : undefined;
            return <li key={i} class={p ? (p.winner >= 0 ? "done" : "none") : i === g.idx ? "now" : ""} style={style} />;
          })}
        </ol>
        <span class="bar-title">{t("lotOf", { i: g.idx + 1, n: g.count })}</span>
        <span class="grow" />
        {me >= 0 && <Coins n={cash} class="my-cash" />}
        {tools}
      </header>

      <section class="seats" aria-label={t("lots")}>
        {g.seats.map((s, seat) => {
          const m = v.members[s.m];
          const face = shown.faces[seat];
          const claim = lot.claims.find((c) => c.seat === seat);
          const up = g.leader === seat && g.step !== "intro";
          const waved = Date.now() - (shown.raised[seat] ?? 0) < 600;
          return (
            <div key={seat} class={`seat ${up ? "lead" : ""} ${seat === me ? "me" : ""} ${m && !m.on ? "off" : ""}`} style={{ "--c": SEAT_COLORS[seat] }}>
              <Paddle v={v} seat={seat} up={up} class={waved ? "wave" : ""} />
              <div class="seat-info">
                <b class="seat-name">{seatName(v, seat)}{seat === me ? <small> · {t("you")}</small> : null}</b>
                <span class="seat-line">
                  <Coins n={s.cash} />
                  {s.lots > 0 && <span class="seat-lots" title={t("lots")}>{"◆".repeat(s.lots)}</span>}
                  {claim && <Icon name="speech" size={13} />}
                </span>
                {claim && (
                  <span class="said">
                    {quoted(claim.fact, soft)} <Arrows fact={claim.fact} />
                  </span>
                )}
              </div>
              {face && <span key={face.id} class="face-pop" aria-label={t(`r_${face.r}`)}>{FACES[face.r]}</span>}
            </div>
          );
        })}
      </section>

      <section class="lotcard">
        <div class="lot-pic">
          <ItemPic id={lot.item} key={lot.item} />
          <span class="lot-tag">{t("lot", { n: lot.no })}</span>
        </div>
        <div class="lot-head">
          <h2>{itemName(lot.item)}</h2>
          <p class="est"><span>{t("estimate")}</span> <Coins n={lot.est} /></p>
        </div>
        <div class="lot-body">
          {lot.pub.length > 0 && (
            <div class="notes">
              <h3>{t("catalogue")}</h3>
              <ul>{lot.pub.map((f) => <li key={f}><FactLine fact={f} item={lot.item} est={lot.est} /></li>)}</ul>
            </div>
          )}
          {me >= 0 && (
            <div class="clue">
              <h3><Icon name="lock" size={13} /> {t("yourClue")}</h3>
              {lot.clue ? <FactLine fact={lot.clue} item={lot.item} est={lot.est} /> : <span>{t("noClue")}</span>}
              {lot.clue && <p class="adds">{t("adds")} <Coins n={known} /></p>}
              {myClaim ? (
                <p class="you-said">
                  {t("youSaid")}: {quoted(myClaim.fact, soft)}
                  {myClaim.fact !== lot.clue ? <em class="bad"> {t("aLie")}</em> : <em class="good"> {t("truth")}</em>}
                </p>
              ) : lot.clue ? (
                <button class="btn say" disabled={!canSay} onClick={() => setSaying(true)}><Icon name="speech" size={16} />{t("say")}</button>
              ) : null}
            </div>
          )}
          {lot.claims.some((c) => c.seat !== me) && (
            <ul class="talk">
              {lot.claims.filter((c) => c.seat !== me).map((c) => (
                <li key={c.seat} style={{ "--c": SEAT_COLORS[c.seat] }}>
                  <b>{seatName(v, c.seat)}</b> {quoted(c.fact, soft)} <Arrows fact={c.fact} />
                </li>
              ))}
            </ul>
          )}
        </div>
        {h.stage === "sold" && <span class="stamp sold" key={`s${g.idx}`}>{t("sold")}</span>}
        {h.stage === "passed" && <span class="stamp none" key={`p${g.idx}`}>{t("unsold")}</span>}
      </section>

      <section class={`stage st-${h.stage}`}>
        <div class="price-box">
          <div class="holder">
            {g.leader >= 0 && g.step !== "intro"
              ? <Paddle v={v} seat={g.leader} up key={`${g.leader}:${g.bidCount}`} class="wave" />
              : <span class="gavel"><Icon name="gavel" size={34} /></span>}
          </div>
          <span class="price-label">
            {h.stage === "intro" ? t("opensIn", { n: Math.max(1, Math.ceil(h.left / 1000)) })
              : h.stage === "open" ? t("opening", { n: lot.open })
              : h.stage === "passed" ? t("passed")
              : h.stage === "sold" ? (leading ? t("soldYou", { n: g.price }) : t("soldTo", { name: seatName(v, g.leader), n: g.price }))
              : t("highest")}
          </span>
          <div class="price" key={g.price}><Coins n={g.bidCount ? g.price : lot.open} /></div>
          <div class="leader">
            {g.leader >= 0 && (h.stage === "calm" || h.stage === "once" || h.stage === "twice") && (
              leading ? <b class="good">{t("youLead")}</b> : <span><i class="dot" style={{ background: SEAT_COLORS[g.leader] }} />{t("leads", { name: seatName(v, g.leader) })}</span>
            )}
          </div>
        </div>
        <div class="hammer" aria-live="polite">
          <span class="hammer-label">
            {v.paused ? t("paused") : h.stage === "once" ? t("once") : h.stage === "twice" ? t("twice") : h.stage === "sold" ? t("sold") : ""}
          </span>
          <div class="hammer-bar"><i style={{ transform: `scaleX(${g.step === "sold" ? 0 : 1 - h.frac})` }} /></div>
        </div>
        <ul class="feed" aria-live="polite">
          {feed.map((l) => <li key={l.id} style={l.seat >= 0 ? { "--c": SEAT_COLORS[l.seat] } : undefined}>{l.text}</li>)}
        </ul>
      </section>

      <section class="acts">
        {me < 0 ? (
          <p class="hint">{t("watching")}</p>
        ) : (
          <>
            <div class="bids">
              {g.step === "sold" ? (
                <p class={`lead-note ${leading ? "" : "muted"}`}>
                  {g.leader < 0 ? t("passed") : leading ? t("soldYou", { n: g.price }) : t("soldTo", { name: seatName(v, g.leader), n: g.price })}
                </p>
              ) : leading && g.step === "bid" ? (
                <p class="lead-note">{t("youLead")}</p>
              ) : cash < g.min ? (
                <p class="lead-note muted">{t("tooPoor")}</p>
              ) : (
                <>
                  {raises.map((n, i) => (
                    <button key={i} class={`btn bid ${i === 0 ? "primary" : ""}`} disabled={!canBid} onClick={() => bid(n)}>
                      <small>{g.bidCount ? `+${n - g.price}` : ""}</small>
                      {t("bid", { n })}
                    </button>
                  ))}
                  {allIn > 0 && <button class="btn bid" disabled={!canBid} onClick={() => bid(allIn)}>{t("allIn", { n: allIn })}</button>}
                </>
              )}
            </div>
            <div class="social">
              <div class="faces" role="group">
                {REACTIONS.map((r) => (
                  <button key={r} class="face" onClick={() => send({ t: "react", r })} aria-label={t(`r_${r}`)} title={t(`r_${r}`)}>{FACES[r]}</button>
                ))}
              </div>
            </div>
            {mine.length > 0 && (
              <div class="mine">
                <span>{t("yourLots")}</span>
                {mine.map((l) => <span key={l.no} class="mine-lot" title={itemName(l.item)}><ItemPic id={l.item} /><Coins n={l.price} /></span>)}
              </div>
            )}
          </>
        )}
      </section>

      {saying && lot.clue && (
        <Modal title={t("say")} onClose={() => setSaying(false)}>
          <p class="hint">{t("saySub")}</p>
          <div class="say-list">
            {BY_KIND[FACT[lot.clue].kind].map((f) => (
              <button key={f.id} class={`btn say-opt ${f.id === lot.clue ? "true" : ""}`} onClick={() => { send({ t: "claim", lot: g.idx, fact: f.id }); setSaying(false); }}>
                <span>{quoted(f.id, soft)}</span>
                {f.id === lot.clue && <em>{t("truth")}</em>}
                <Arrows fact={f.id} />
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
