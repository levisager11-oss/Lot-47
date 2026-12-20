// The collection book: a gallery of every lot the player has won, shelf by shelf (one shelf per
// set), with the story of each piece, the titles of finished sets and the worth over time.
import { useState } from "preact/hooks";
import { FACT, ITEM, ITEMS, SETS, SET_ITEMS, SetId } from "../shared/data";
import { effect } from "../shared/data";
import { bookWorth, doneSets, pieceCount, setDone, setWorth } from "./collection";
import { factText, itemName, lang, signed, t } from "./i18n";
import { Coins, Icon, ItemPic, LotBadges, Modal } from "./parts";
import { sound } from "./sound";
import { save, saved } from "./store";

const dayText = (d: number) => new Date(d * 86400000).toLocaleDateString(lang() === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The worth of the collection over time: a small line drawing. */
function Chart({ hist }: { hist: [number, number][] }) {
  if (hist.length < 2) return null;
  const W = 300, H = 80, pad = 4;
  const x0 = hist[0][0], x1 = hist[hist.length - 1][0];
  const top = Math.max(...hist.map((h) => h[1]), 1);
  const pts = hist.map(([d, w]) => [pad + ((d - x0) / Math.max(1, x1 - x0)) * (W - 2 * pad), H - pad - (w / top) * (H - 2 * pad)]);
  const line = pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ");
  return (
    <figure class="chart">
      <figcaption>{t("collChart")}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={t("collChart")}>
        <polygon points={`${pad},${H - pad} ${line} ${W - pad},${H - pad}`} class="area" />
        <polyline points={line} class="line" />
      </svg>
      <p class="chart-axis"><span>{dayText(x0)}</span><span>{dayText(x1)}</span></p>
    </figure>
  );
}

function Story({ id, onClose }: { id: string; onClose: () => void }) {
  const p = saved.coll[id];
  const it = ITEM[id];
  const est = p?.e ?? it.est;
  return (
    <Modal title={itemName(id)} onClose={onClose}>
      <div class={`story-pic ${p ? "" : "missing"}`}><ItemPic id={id} /></div>
      <LotBadges item={id} owned={false} />
      {!p ? <p class="hint">{t("storyMissing")}</p> : (
        <>
          <p class="story-line">
            <b>{p.n === 1 ? t("storyWon1") : t("storyWon", { n: p.n })}</b>{" "}
            {t("storyBought", { p: p.p, no: p.no, d: dayText(p.d) })}{" "}
            {p.k && t("storyHow", { kind: t(`rk_${p.k}`) })}
          </p>
          <p class="story-line">
            {t("storyValue", { v: p.v })}{" "}
            <b class={p.v >= p.p ? "good" : "bad"}>{p.v >= p.p ? t("storyGain", { n: p.v - p.p }) : t("storyLoss", { n: p.p - p.v })}</b>
          </p>
          {p.f.length > 0 && (
            <>
              <h3>{t("storySecrets")}</h3>
              <ul class="story-facts">
                {p.f.filter((f) => FACT[f]).map((f) => (
                  <li key={f}>
                    <small>{t(`kind_${FACT[f].kind}`)}</small>
                    <span>{factText(f, it.soft)}</span>
                    <b class={effect(est, f) >= 0 ? "good" : "bad"}>{signed(effect(est, f))}</b>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Modal>
  );
}

export function Gallery({ onBack, redraw }: { onBack: () => void; redraw: () => void }) {
  const [open, setOpen] = useState("");
  const book = saved.coll;
  const worth = bookWorth(book);
  const done = doneSets(book);
  const look = (id: string) => { sound("page"); setOpen(id); };
  const wear = (set: SetId) => { save({ title: set }); redraw(); };
  return (
    <div class="gallery">
      <div class="home-art" aria-hidden="true" />
      <header class="bar">
        <button class="icon-btn" onClick={onBack} aria-label={t("leave")}><Icon name="back" /></button>
        <span class="bar-title">{t("collTitle")}</span>
        <span class="grow" />
        <Coins n={worth} class="my-cash" />
      </header>
      <div class="gallery-body">
        <section class="coll-top">
          <div class="coll-stats">
            <p class="coll-worth"><small>{t("collWorth")}</small><Coins n={worth} class="big" /></p>
            <p>{t("collPieces", { n: pieceCount(book), m: ITEMS.length })}</p>
            <p>{t("collSets", { n: done.length, m: SETS.length })}</p>
            <p class="coll-title">{saved.title ? <>{t("collYourTitle")}: <b>{t(`title_${saved.title}`)}</b></> : <span class="muted">{t("collNoTitle")}</span>}</p>
          </div>
          <Chart hist={saved.hist} />
        </section>
        <p class="hint coll-intro">{pieceCount(book) ? t("collIntro") : t("collEmpty")}</p>
        {SETS.map((set) => {
          const ids = SET_ITEMS[set];
          const have = ids.filter((id) => book[id]).length;
          const w = setWorth(book, set);
          const full = setDone(book, set);
          return (
            <section key={set} class={`shelf ${full ? "full" : ""}`}>
              <header>
                <h3>{t(`set_${set}`)}</h3>
                <span class="shelf-n">{have}/{ids.length}</span>
                {full && <span class="shelf-done">{t("collDone")} · {t(`title_${set}`)}</span>}
                <span class="grow" />
                {w.bonus > 0 && <small class="good">{t("collBonus", { n: w.bonus })}</small>}
                {full && saved.title !== set && <button class="chip" onClick={() => wear(set)}>{t("collPick")}</button>}
              </header>
              <ul class="plinths">
                {ids.map((id) => {
                  const p = book[id];
                  return (
                    <li key={id}>
                      <button class={`plinth ${p ? "have" : "missing"} rar-${ITEM[id].rarity}`} onClick={() => look(id)} aria-label={itemName(id)}>
                        <span class="plinth-pic"><ItemPic id={id} /></span>
                        <small class="plinth-name">{p ? itemName(id) : "?"}</small>
                        {p && <Coins n={p.v} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      {open && <Story id={open} onClose={() => setOpen("")} />}
    </div>
  );
}
