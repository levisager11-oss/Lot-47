// After the last hammer: every lot is laid open one by one, then the fortunes are counted.
import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import { FACT, ITEM, SET_ITEMS, SetId, effect } from "../shared/data";
import { PUBLIC, SECRET } from "../shared/game";
import type { ClientMsg, OpenLot, View } from "../shared/room";
import type { Collected } from "./app";
import { factText, itemName, signed, t } from "./i18n";
import { Coins, FactLine, ItemPic, LotBadges, Paddle, SEAT_COLORS, seatName } from "./parts";
import { say, sound } from "./sound";

function Who({ v, who }: { v: View; who: number }) {
  if (who === PUBLIC) return <span class="who pub">{t("knewAll")}</span>;
  if (who === SECRET) return <span class="who secret">{t("knewNone")}</span>;
  return <span class="who" style={{ "--c": SEAT_COLORS[who] }}>{t("knew", { name: seatName(v, who) })}</span>;
}

/** Everybody's fortune counting only the lots laid open so far. */
function soFar(v: View) {
  const g = v.game!;
  return g.seats
    .map((s, seat) => ({ seat, worth: s.cash + g.shown.filter((l) => l.winner === seat).reduce((n, l) => n + l.value, 0) }))
    .sort((a, b) => b.worth - a.worth || a.seat - b.seat);
}

export function Reveal({ v, send, tools, solo }: { v: View; send: (m: ClientMsg) => void; tools: ComponentChildren; solo: boolean }) {
  const g = v.game!;
  const l = g.shown[g.shown.length - 1];
  const host = v.you === v.host;
  const gain = l.winner >= 0 ? l.value - l.price : 0;

  // Paper flips for each fact, then coins or a groan for the buyer.
  useEffect(() => {
    const timers = l.facts.map((_, i) => window.setTimeout(() => sound("flip"), 500 + i * 420));
    timers.push(window.setTimeout(() => {
      if (l.winner < 0) return;
      sound(gain >= 0 ? "coins" : "oops");
      if (gain >= l.value * 0.4 && gain >= 60) say("bargain");
      else if (-gain >= l.price * 0.4 && -gain >= 60) say("ohdear");
    }, 3900));
    return () => timers.forEach(clearTimeout);
  }, [g.idx]);

  const rank = soFar(v);
  const top = Math.max(...rank.map((r) => r.worth), 1);
  return (
    <div class="reveal">
      <header class="bar">
        <span class="bar-title">{t("revealTitle")}</span>
        <ol class="dots">
          {Array.from({ length: g.count }, (_, i) => <li key={i} class={i < g.idx ? "done" : i === g.idx ? "now" : ""} />)}
        </ol>
        <span class="grow" />
        {tools}
      </header>
      <section class="open-lot" key={g.idx}>
        <div class="open-head">
          <div class="lot-pic">
            <ItemPic id={l.item} />
            <span class="lot-tag">{t("lot", { n: l.no })}</span>
            {l.kind && l.kind !== "live" && <span class={`rk-tag rk-${l.kind}`}>{t(`rk_${l.kind}`)}</span>}
          </div>
          <div>
            <h2>{itemName(l.item)}</h2>
            <p class="est"><span>{t("estimate")}</span> <Coins n={l.est} /></p>
            <LotBadges item={l.item} theme={g.theme} owned={false} />
            <p class={`worth-line`}><span>{t("realValue")}</span> <Coins n={l.value} class="big" /></p>
            {l.winner >= 0 ? (
              <p class="sale">
                <Paddle v={v} seat={l.winner} />
                <span>{t("paid", { name: seatName(v, l.winner), n: l.price })}</span>
                <b class={`stamp-inline ${gain >= 0 ? "good" : "bad"}`}>{t(gain >= 0 ? "profit" : "loss", { n: Math.abs(gain) })}</b>
              </p>
            ) : <p class="sale"><span class="muted">{t("unsold")}</span></p>}
          </div>
        </div>
        <ul class="open-facts">
          {l.facts.map((f, i) => (
            <li key={f.id} style={{ "--i": i }} class={f.who === SECRET ? "secret" : ""}>
              <small>{t(`kind_${FACT[f.id]?.kind ?? ""}`)}</small>
              <span class="fact-text">{factText(f.id, ITEM[l.item]?.soft)}</span>
              <Who v={v} who={f.who} />
              <b class={`fact-n ${effect(l.est, f.id) >= 0 ? "good" : "bad"}`}>{signed(effect(l.est, f.id))}</b>
            </li>
          ))}
        </ul>
        {l.bids && l.bids.length > 0 && (
          <p class="open-bids">
            <small>{t("sealedBids")}</small>
            {l.bids.map((b) => <span key={b.seat} style={{ "--c": SEAT_COLORS[b.seat] }}><i class="dot" />{seatName(v, b.seat)} {b.amount}</span>)}
          </p>
        )}
        {l.claims.length > 0 && (
          <ul class="open-claims">
            {l.claims.map((c) => (
              <li key={c.seat} style={{ "--c": SEAT_COLORS[c.seat] }}>
                <b>{seatName(v, c.seat)}</b>
                <FactLine fact={c.fact} item={l.item} est={l.est} coins={false} />
                <em class={`verdict ${c.lie ? "bad" : "good"}`}>{t(c.lie ? "lie" : "true")}</em>
              </li>
            ))}
          </ul>
        )}
      </section>
      <aside class="so-far">
        <h3>{t("standings")}</h3>
        <ul>
          {rank.map((r) => (
            <li key={r.seat} class={r.seat === g.me ? "me" : ""} style={{ "--c": SEAT_COLORS[r.seat], "--w": `${Math.round((r.worth / top) * 100)}%` }}>
              <Paddle v={v} seat={r.seat} />
              <span class="grow">{seatName(v, r.seat)}</span>
              <Coins n={r.worth} />
            </li>
          ))}
        </ul>
        {(host || solo) && <button class="btn primary" onClick={() => send({ t: "next" })}>{t("next")}</button>}
      </aside>
    </div>
  );
}

function Award({ label, v, seat, children }: { label: string; v: View; seat: number; children: ComponentChildren }) {
  return (
    <li style={{ "--c": SEAT_COLORS[seat] }}>
      <small>{label}</small>
      <b>{seatName(v, seat)}</b>
      <span>{children}</span>
    </li>
  );
}

/** What the auction brought the player's collection: new pieces, better copies, finished sets. */
function ForBook({ got }: { got: Collected }) {
  const items = [...got.fresh, ...got.better];
  if (!items.length) return null;
  const sets = [...new Set(items.map((id) => ITEM[id].set))] as SetId[];
  return (
    <section class="for-book">
      <h3>{t("addedTitle")}</h3>
      <ul class="for-book-items">
        {items.map((id) => (
          <li key={id}>
            <ItemPic id={id} />
            <span><b>{itemName(id)}</b><small class={got.fresh.includes(id) ? "good" : ""}>{got.fresh.includes(id) ? t("addedNew") : t("addedBetter")}</small></span>
          </li>
        ))}
      </ul>
      {got.sets.map((st) => <p key={st} class="set-done"><b>{t("addedSet", { set: t(`set_${st}`), title: t(`title_${st}`) })}</b></p>)}
      <p class="set-line">
        {sets.filter((st) => !got.sets.includes(st)).map((st) => (
          <span key={st}>{t("setProgress", { set: t(`set_${st}`), n: SET_ITEMS[st].filter((id) => got.book[id]).length, m: SET_ITEMS[st].length })}</span>
        ))}
      </p>
      {got.worth > got.before && <p class="worth-up">{t("worthUp", { n: got.worth })} <b class="good">{signed(got.worth - got.before)}</b></p>}
    </section>
  );
}

export function Results({ v, send, solo, onLeave, newBest, got, tools }: {
  v: View; send: (m: ClientMsg) => void; solo: boolean; onLeave: () => void; newBest: boolean; got: Collected | null; tools: ComponentChildren;
}) {
  const g = v.game!;
  const final = g.final ?? [];
  const host = v.you === v.host;
  const won = g.winners.includes(g.me);
  const sold = g.shown.filter((l) => l.winner >= 0);
  const by = (f: (l: OpenLot) => number) => sold.slice().sort((a, b) => f(b) - f(a))[0];
  const bargain = by((l) => l.value - l.price);
  const lemon = by((l) => l.price - l.value);
  const liar = final.slice().sort((a, b) => b.lies - a.lies)[0];
  const honest = final.filter((s) => s.lies === 0 && s.truths > 0).sort((a, b) => b.truths - a.truths)[0];
  const title = g.winners.length > 1 ? t("draw") : won ? t("youWin") : t("winner", { name: seatName(v, g.winners[0] ?? 0, false) });
  return (
    <div class="results">
      <header class="bar">
        <span class="bar-title">{t("results")}</span>
        <span class="grow" />
        {tools}
      </header>
      <div class="results-body">
        <section class="podium">
          <h2 class={won ? "good" : ""}>{title}</h2>
          {newBest && <p class="new-best">{t("newBest")}</p>}
          <ol class="ranking">
            {final.map((s, i) => (
              <li key={s.seat} class={`${s.seat === g.me ? "me" : ""} ${g.winners.includes(s.seat) ? "first" : ""}`} style={{ "--c": SEAT_COLORS[s.seat], "--i": i }}>
                <span class="place">{i + 1}</span>
                <Paddle v={v} seat={s.seat} />
                <span class="grow">
                  <b>{seatName(v, s.seat, false)}{s.seat === g.me ? <small> · {t("you")}</small> : null}</b>
                  <small>{s.cash} {t("coinsLeft")} + {s.value} {t("collection")}</small>
                </span>
                <Coins n={s.worth} class="big" />
              </li>
            ))}
          </ol>
          <ul class="awards">
            {bargain && bargain.value > bargain.price && (
              <Award label={t("awardBargain")} v={v} seat={bargain.winner}>{itemName(bargain.item)} <b class="good">{signed(bargain.value - bargain.price)}</b></Award>
            )}
            {lemon && lemon.price > lemon.value && (
              <Award label={t("awardLemon")} v={v} seat={lemon.winner}>{itemName(lemon.item)} <b class="bad">{signed(lemon.value - lemon.price)}</b></Award>
            )}
            {liar && liar.lies > 0 && <Award label={t("awardLiar")} v={v} seat={liar.seat}>{liar.lies === 1 ? t("lies1") : t("lies", { n: liar.lies })}</Award>}
            {honest && <Award label={t("awardHonest")} v={v} seat={honest.seat}>{t("truths", { n: honest.truths })}</Award>}
          </ul>
          {got && <ForBook got={got} />}
          <div class="results-acts">
            {solo || host ? (
              <button class="btn primary big" onClick={() => send({ t: "start" })}>{t("again")}</button>
            ) : (
              <p class="hint">{t("waitHost", { name: v.members[v.host]?.name ?? "" })}</p>
            )}
            {!solo && host && <button class="btn" onClick={() => send({ t: "lobby" })}>{t("toLobby")}</button>}
            <button class="btn ghost" onClick={onLeave}>{t("leave")}</button>
          </div>
        </section>
        <section class="ledger">
          <ul>
            {g.shown.map((l) => {
              const gain = l.value - l.price;
              return (
                <li key={l.no} class={g.me >= 0 && l.winner === g.me ? "me" : ""} style={l.winner >= 0 ? { "--c": SEAT_COLORS[l.winner] } : undefined}>
                  <ItemPic id={l.item} />
                  <span class="grow">
                    <b>{itemName(l.item)}</b>
                    <small>
                      {t("lot", { n: l.no })} · {l.winner >= 0 ? t("paid", { name: seatName(v, l.winner), n: l.price }) : t("unsold")}
                    </small>
                    <small class="ledger-facts">
                      {l.facts.map((f) => <i key={f.id} class={effect(l.est, f.id) >= 0 ? "good" : "bad"}>{signed(effect(l.est, f.id))}</i>)}
                    </small>
                  </span>
                  <span class="ledger-n">
                    <Coins n={l.value} />
                    {l.winner >= 0 && <b class={gain >= 0 ? "good" : "bad"}>{signed(gain)}</b>}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
