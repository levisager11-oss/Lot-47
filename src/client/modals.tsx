// The two little books: how to play, and what the player has noted about the computer bidders.
import { ALL_KINDS, BY_KIND, REACTIONS } from "../shared/data";
import { BOT_IDS } from "../shared/bot";
import { factText, t } from "./i18n";
import { FACES, Modal } from "./parts";
import { saved } from "./store";

const pct = (n: number) => (n > 0 ? `+${n}%` : `−${-n}%`);

export function Help({ onClose }: { onClose: () => void }) {
  return (
    <Modal title={t("howTo")} onClose={onClose} wide>
      <ol class="rules">
        {["goal", "lots", "clue", "bid", "say", "end", "last", "rounds", "book"].map((k) => <li key={k}>{t(`h_${k}`)}</li>)}
      </ol>
      <button class="btn primary" onClick={onClose}>{t("gotIt")}</button>
      <h3>{t("h_facts")}</h3>
      <p class="hint">{t("h_factsSub")}</p>
      <div class="fact-table">
        {ALL_KINDS.map((k) => (
          <div key={k}>
            <h4>{t(`kind_${k}`)}</h4>
            <ul>
              {BY_KIND[k].map((f) => (
                <li key={f.id}><span>{factText(f.id)}</span><b class={f.pct > 0 ? "good" : "bad"}>{pct(f.pct)}</b></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function Notebook({ onClose }: { onClose: () => void }) {
  return (
    <Modal title={t("bookTitle")} onClose={onClose} wide>
      <p class="hint">{t("bookIntro")}</p>
      <ul class="book">
        {BOT_IDS.map((id) => {
          const n = saved.book[id];
          const faces = REACTIONS.filter((r) => n?.faces?.[r]);
          return (
            <li key={id}>
              <img src={`./faces/${id}.webp`} alt="" />
              <div>
                <h3>{t(`bl_${id}`)}</h3>
                <p class="book-hint">{t(`bh_${id}`)}</p>
                {!n ? <p class="muted">{t("bookNone")}</p> : (
                  <>
                    <p class="muted">{n.games === 1 ? t("bookGames1") : t("bookGames", { n: n.games })}</p>
                    {(n.truths > 0 || n.lies > 0) && <p><b>{t("bookSaid")}:</b> {t("bookSaidLine", { t: n.truths, l: n.lies })}</p>}
                    {faces.length > 0 ? (
                      <ul class="book-faces">
                        {faces.map((r) => {
                          const [g, b] = n.faces[r]!;
                          return <li key={r}><span class="emoji">{FACES[r]}</span> {t("bookFaceLine", { n: g + b, g, b })}</li>;
                        })}
                      </ul>
                    ) : <p class="muted">{t("bookNoFaces")}</p>}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
