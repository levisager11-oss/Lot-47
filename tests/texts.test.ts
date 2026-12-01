import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { BOT_IDS } from "../src/shared/bot";
import { FACTS, ITEMS, KINDS, REACTIONS } from "../src/shared/data";

vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
vi.stubGlobal("navigator", { language: "en" });
const { TEXTS, TEXT_KEYS } = await import("../src/client/i18n");

describe("texts", () => {
  it("are all there in English and German", () => {
    for (const k of TEXT_KEYS) {
      expect(TEXTS.de[k as keyof typeof TEXTS.de], k).toBeTruthy();
      // The same placeholders in both languages.
      const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
      expect(vars(TEXTS.de[k as keyof typeof TEXTS.de]), k).toBe(vars(TEXTS.en[k as keyof typeof TEXTS.en]));
    }
  });
  it("cover every item, fact, kind, bidder and face", () => {
    const has = (k: string) => expect(TEXT_KEYS, k).toContain(k);
    for (const i of ITEMS) has(`i_${i.id.replace(/-/g, "_")}`);
    for (const f of FACTS) has(`f_${f.id.replace(/-/g, "_")}`);
    for (const k of KINDS) has(`kind_${k}`);
    for (const b of BOT_IDS) { has(`b_${b}`); has(`bl_${b}`); has(`bh_${b}`); }
    for (const r of REACTIONS) has(`r_${r}`);
  });
  it("use German quotes and no sharp s in German", () => {
    for (const [k, s] of Object.entries(TEXTS.de)) {
      expect(s.includes("ß"), k).toBe(false);
      expect(/[“"]/.test(s.replace(/„[^“]*“/g, "")), k).toBe(false);
    }
  });
});

describe("files", () => {
  const exists = (p: string) => { try { readFileSync(p); return true; } catch { return false; } };
  it("has a picture for every item and bidder, and every spoken line in both languages", async () => {
    for (const i of ITEMS) expect(exists(`public/items/${i.id}.webp`), i.id).toBe(true);
    for (const b of BOT_IDS) expect(exists(`public/faces/${b}.webp`), b).toBe(true);
    const lines = ["welcome", "next", "lot47", "open", "once", "twice", "sold", "sold2", "passed", "more", "bold", "reveal", "winner", "bargain", "ohdear"];
    for (const lang of ["en", "de"]) for (const l of lines) expect(exists(`public/voice/${lang}/${l}.mp3`), `${lang}/${l}`).toBe(true);
  });
  it("only asks Toki for achievements and lists that toki.json has", () => {
    const toki = JSON.parse(readFileSync("toki.json", "utf8"));
    const ids = new Set(toki.achievements.map((a: { id: string }) => a.id));
    const boards = new Set(toki.boards.map((b: { id: string }) => b.id));
    const code = ["app.tsx", "toki.ts"].map((f) => readFileSync(`src/client/${f}`, "utf8")).join("\n");
    const used = [...code.matchAll(/achievement\("([\w-]+)"\)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThanOrEqual(13);
    for (const id of used) expect(ids, id).toContain(id);
    for (const id of ids) expect(used, String(id)).toContain(id);
    for (const m of code.matchAll(/score\?\.\(\w[\w.]*, "([\w-]+)"\)/g)) expect(boards, m[1]).toContain(m[1]);
    for (const p of [toki.cover_image]) expect(exists(`public/${p}`), p).toBe(true);
  });
});
