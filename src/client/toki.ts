// Everything Lot 47 does with Toki (https://playtoki.app): high scores, achievements, inviting
// friends into a room and the player's name. Outside Toki these calls do nothing.
import { saved, save } from "./store";

interface TokiApi {
  score?(n: number, board?: string): void;
  achievement?(id: string): void;
  event?(name: string): void;
  room?(code: string | null): void;
  onHost?(fn: () => void): void;
  onName?(fn: (name: string) => void): void;
  name?: string | null;
}
const api = (): TokiApi | undefined => (window as unknown as { toki?: TokiApi }).toki;

export const inToki = window.parent !== window;

export const toki = {
  achievement(id: string) { api()?.achievement?.(id); },
  event(name: string) { api()?.event?.(name); },
  room(code: string | null) { api()?.room?.(code); },
  onHost(fn: () => void) { api()?.onHost?.(fn); },
  onName(fn: (name: string) => void) { api()?.onName?.(fn); },
  /** An auction is over: the fortune goes to the main list, the best bargain and the wins to their own. */
  finished(fortune: number, bargain: number, won: boolean) {
    save({
      games: saved.games + 1, wins: saved.wins + (won ? 1 : 0),
      best: Math.max(saved.best, fortune), bargain: Math.max(saved.bargain, bargain),
    });
    api()?.score?.(fortune);
    if (bargain > 0) api()?.score?.(bargain, "bargain");
    if (won) {
      api()?.score?.(saved.wins, "wins");
      toki.achievement("first-win");
      if (saved.wins >= 10) toki.achievement("wins-10");
    }
  },
};

/** The collection changed: its worth and its number of pieces go to their own lists. */
export function sendCollection(worth: number, pieces: number) {
  if (worth > 0) api()?.score?.(worth, "collection");
  if (pieces > 0) api()?.score?.(pieces, "pieces");
}

/** The room code of an invite link (?room=CODE). */
export function inviteCode(): string {
  const c = (new URLSearchParams(location.search).get("room") || "").toUpperCase();
  return /^[A-Z0-9]{4,8}$/.test(c) ? c : "";
}
