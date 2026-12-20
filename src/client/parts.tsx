// Small pieces every screen uses: paddles, coins, item pictures, facts and faces.
import type { ComponentChildren } from "preact";
import { FACT, ITEM, Reaction, effect } from "../shared/data";
import type { View } from "../shared/room";
import { factText, itemName, signed, t } from "./i18n";
import { saved } from "./store";

/** The difference between the room's clock and this device's. */
export const clock = { skew: 0 };
export const roomNow = () => Date.now() + (Number.isFinite(clock.skew) ? clock.skew : 0);

export const SEAT_COLORS = ["#e0603f", "#2fa697", "#e7b83a", "#a678d2", "#4f9fe6", "#8fbe52"];

export const FACES: Record<Reaction, string> = { smirk: "😏", sweat: "😅", yawn: "🥱", wow: "😲", hmm: "🤔", laugh: "😂" };

/** The name of the player in a seat. */
export function seatName(v: View, seat: number, short = true): string {
  const m = v.members[v.game?.seats[seat]?.m ?? -1];
  if (!m) return "?";
  if (m.bot) return t(`${short ? "b" : "bl"}_${m.bot}`);
  return m.name;
}
export const seatBot = (v: View, seat: number) => v.members[v.game?.seats[seat]?.m ?? -1]?.bot || "";

export function Coins({ n, sign = false, class: cls = "" }: { n: number; sign?: boolean; class?: string }) {
  return (
    <span class={`coins ${cls}`}>
      <i class="coin" aria-hidden="true" />
      {sign ? signed(n) : n}
    </span>
  );
}

/** A bidder's paddle: a computer bidder's portrait, or the seat's number. */
export function Paddle({ v, seat, up = false, class: cls = "" }: { v: View; seat: number; up?: boolean; class?: string }) {
  const bot = seatBot(v, seat);
  return (
    <span class={`paddle ${up ? "up" : ""} ${cls}`} style={{ "--c": SEAT_COLORS[seat % SEAT_COLORS.length] }}>
      <span class="disc">
        {bot ? <img src={`./faces/${bot}.webp`} alt="" draggable={false} /> : <b>{seat + 1}</b>}
      </span>
      <span class="stick" />
    </span>
  );
}

export function ItemPic({ id, class: cls = "" }: { id: string; class?: string }) {
  return <img class={`item-pic ${cls}`} src={`./items/${id}.webp`} alt={itemName(id)} draggable={false} />;
}

/** What a lot is to a collector: how rare, which set (the evening's own?), and whether it is new. */
export function LotBadges({ item, theme, owned = true }: { item: string; theme?: string; owned?: boolean }) {
  const it = ITEM[item];
  if (!it) return null;
  const have = !!saved.coll[item];
  return (
    <p class="badges">
      {it.rarity !== "common" && <span class={`rar rar-${it.rarity}`}>{t(`rar_${it.rarity}`)}</span>}
      <span class={`set-chip ${theme === it.set ? "theme" : ""}`}>{theme === it.set && <Icon name="star" size={11} />}{t(`set_${it.set}`)}</span>
      {owned && (
        <span class={`own ${have ? "have" : "new"}`}>
          {have && "✓ "}<span class="long">{have ? t("owned") : t("newPiece")}</span><span class="short">{have ? t("ownedShort") : t("newShort")}</span>
        </span>
      )}
    </p>
  );
}

/** One or two arrows: how much a fact moves the value. */
export function Arrows({ fact }: { fact: string }) {
  const pct = FACT[fact]?.pct ?? 0;
  const big = Math.abs(pct) >= 30;
  return <span class={`arrows ${pct > 0 ? "good" : "bad"}`} aria-hidden="true">{pct > 0 ? (big ? "▲▲" : "▲") : big ? "▼▼" : "▼"}</span>;
}

/** A fact in words, with what it does to this item. */
export function FactLine({ fact, item, est, coins = true, children }: { fact: string; item: string; est: number; coins?: boolean; children?: ComponentChildren }) {
  const n = effect(est, fact);
  return (
    <span class="fact">
      <span class="fact-text">{factText(fact, ITEM[item]?.soft)}</span>
      {children}
      {coins ? <b class={`fact-n ${n >= 0 ? "good" : "bad"}`}>{signed(n)}</b> : <Arrows fact={fact} />}
    </span>
  );
}

type IconName = "sound" | "mute" | "help" | "leave" | "book" | "gavel" | "speech" | "copy" | "plus" | "minus" | "x" | "lock" | "shelf" | "mail" | "fall" | "back" | "star";
const PATHS: Record<IconName, string> = {
  sound: "M4 9v6h4l5 4V5L8 9H4zm12.5 3a4 4 0 0 0-2-3.5v7a4 4 0 0 0 2-3.5zM14.5 3.5v2a7 7 0 0 1 0 13v2a9 9 0 0 0 0-17z",
  mute: "M4 9v6h4l5 4V5L8 9H4zm12.6 3 2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4 2.7 2.7-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4-2.7-2.7z",
  help: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 17h-2v-2h2v2zm2.1-7.7-.9.9c-.7.7-1.2 1.300-1.2 2.800h-2v-.5c0-1.100.4-2.100 1.200-2.800l1.200-1.300c.4-.3.600-.8.600-1.400a2 2 0 0 0-4 0H8a4 4 0 0 1 8 0c0 .9-.4 1.700-.9 2.300z",
  leave: "M10 4H5v16h5v-2H7V6h3V4zm7.6 8-3.300-3.300-1.400 1.400 .9.9H9v2h4.800l-.9.9 1.400 1.400L17.600 12z",
  book: "M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm1 3v2h9V6H7zm0 4v2h9v-2H7zm0 4v2h6v-2H7z",
  gavel: "M13.800 2.600 21.400 10.200 19.300 12.300 18.200 11.200 14.700 14.700 15.800 15.800 13.700 17.900 6.100 10.300 8.200 8.200 9.300 9.300 12.800 5.800 11.700 4.700 13.800 2.600zM8.600 14.200 9.800 15.400 4.400 20.800 3.200 19.600 8.600 14.200z",
  speech: "M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7l-5 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z",
  copy: "M8 3h11a1 1 0 0 1 1 1v13h-2V5H8V3zM5 7h10a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z",
  plus: "M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5z",
  minus: "M5 11h14v2H5z",
  x: "M6.400 5 12 10.600 17.600 5 19 6.400 13.400 12 19 17.600 17.600 19 12 13.400 6.400 19 5 17.600 10.600 12 5 6.400z",
  shelf: "M3 19h18v2H3v-2zm1-2V9h4v8H4zm5 0V5h4v12H9zm5 0v-7l4-1 2 8h-6z",
  mail: "M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 2.400V17h16V7.400l-8 5.300-8-5.300zM5.600 7 12 11.200 18.400 7H5.600z",
  fall: "M11 4h2v11.200l4.300-4.300 1.400 1.400L12 19l-6.700-6.700 1.400-1.400 4.300 4.300V4z",
  back: "M15.400 5.400 9.800 11l5.600 5.600-1.400 1.400-7-7 7-7 1.400 1.400z",
  star: "M12 2.800 14.800 8.700 21.200 9.400 16.400 13.800 17.700 20.200 12 17 6.300 20.200 7.600 13.800 2.800 9.400 9.200 8.700 12 2.800z",
  lock: "M12 2a5 5 0 0 0-5 5v3H6a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V11a1 1 0 0 0-1-1h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3H9z",
};

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg class="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} fill="currentColor" />
    </svg>
  );
}

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean }) {
  return (
    <div class="veil" onClick={onClose}>
      <div class={`sheet ${wide ? "wide" : ""}`} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>{title}</h2>
          <button class="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </header>
        <div class="sheet-body">{children}</div>
      </div>
    </div>
  );
}
