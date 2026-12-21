import type { GameState } from './types';
import { SAVE_VERSION } from './init';
import { isValidState } from './validate';
import { migratePersonal } from './story';
import { CONFIG } from './config';

const KEY = 'nextoffice.save';

export type LoadResult = { ok: true; state: GameState } | { ok: false; reason: 'none' | 'broken' | 'version' };

export function save(s: GameState): boolean {
  try { localStorage.setItem(KEY, JSON.stringify({ v: SAVE_VERSION, at: Date.now(), state: s })); return true; } catch { return false; }
}

export function load(): LoadResult {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { return { ok: false, reason: 'none' }; }
  if (!raw) return { ok: false, reason: 'none' };
  try {
    const d = JSON.parse(raw);
    if (d?.v !== SAVE_VERSION) return { ok: false, reason: 'version' };
    const s = d.state as GameState;
    // v0.2.4 以前のデータの補完
    if (s && typeof s === 'object') {
      const g = s as unknown as Record<string, unknown>;
      if (g.bonusRevenue === undefined) g.bonusRevenue = 0;
      if (g.hired === undefined) g.hired = [];
      if (g.accepted === undefined) g.accepted = [];
      if (g.year === undefined) g.year = 1;
      if (g.realGrowth === undefined) g.realGrowth = false;
      if (g.lessons === undefined) g.lessons = false;
      if (g.challenge === undefined) g.challenge = 'normal';
      if (g.yearStartCash === undefined) g.yearStartCash = CONFIG.startCash;
      if (g.yearLog === undefined) g.yearLog = [];
      for (const e of (Array.isArray(g.employees) ? g.employees : []) as Record<string, unknown>[]) { if (e && e.rank === undefined) e.rank = 'none'; if (e && e.mastery === undefined) e.mastery = null; }
      if (g.legacyPool === undefined) g.legacyPool = [];
      if (g.pipeline === undefined) g.pipeline = [];
      for (const p of (Array.isArray(g.projects) ? g.projects : []) as Record<string, unknown>[]) if (p && p.kind === 'contract' && p.mode === undefined) p.mode = 'normal';
      for (const e of (Array.isArray(g.employees) ? g.employees : []) as Record<string, unknown>[]) { if (e && e.cert === undefined) e.cert = 0; if (e && e.vacation === undefined) e.vacation = false; }
      if (g.incidents === undefined) g.incidents = 0;
      if (g.completedValue === undefined) { g.completedValue = 0; if (typeof g.completed === 'number' && g.completed > 0 && g.flags && typeof g.flags === 'object') (g.flags as Record<string, number>).legacyRecord = 1; }
      if (g.clientRevenue === undefined) g.clientRevenue = {};
      if (Array.isArray(g.policyHistory) && g.policyHistory.length > 13) g.policyHistory = g.policyHistory.slice(-13);
      if (typeof g.cash === 'number') g.cash = Math.round(g.cash);
    }
    // v0.2.5 以前の社員には目標・物語がないので補う
    for (const x of (s?.employees ?? []) as unknown as Record<string, unknown>[]) if (x && typeof x === 'object') migratePersonal(s as unknown as { rng: number }, x);
    // v0.2.6 以前：社員の称号から「会社で覚醒済み」を補う
    if (s?.flags && Array.isArray(s.employees)) for (const e of s.employees) for (const t of (e.titles ?? [])) s.flags[`aw_${t}`] = 1;
    // 「次の目標」より前のデータ：かなえた目標を記録しておき、同じ目標が二度出ないようにする
    if (s && Array.isArray(s.employees)) for (const e of s.employees) {
      if (!e?.memo || typeof e.memo !== 'object') continue;
      if (e.wishDone && typeof e.wish === 'string' && /^[a-z]+$/.test(e.wish)) { e.memo[`w_${e.wish}`] = 1; if (e.memo.wishAt === undefined) e.memo.wishAt = Math.max(0, ((s.year ?? 1) - 1) * 12 + (s.month ?? 0)); }
    }
    // v0.2.3 以前のデータには統率・指導がないので補う
    for (const x of [...(s?.employees ?? []), ...(s?.candidates ?? [])] as unknown as Record<string, unknown>[]) {
      if (x && typeof x === 'object') {
        if (x.lead === undefined) x.lead = x.grade === 'senior' ? 50 : x.grade === 'mid' ? 35 : 10;
        if (x.coach === undefined) x.coach = x.grade === 'senior' ? 55 : x.grade === 'mid' ? 35 : 15;
      }
    }
    if (!isValidState(s)) return { ok: false, reason: 'broken' };
    return { ok: true, state: s };
  } catch { return { ok: false, reason: 'broken' }; }
}

export function clear() { try { localStorage.removeItem(KEY); } catch { /* 何もしない */ } }

// ---------- 殿堂（次のプレイへ受け継ぐ社員） ----------
import type { LegacyChar } from './types';
import { isOkLegacy } from './validate';
const LKEY = 'nextoffice.legacy';
export function loadLegacy(): LegacyChar[] {
  try { const d = JSON.parse(localStorage.getItem(LKEY) ?? '[]'); return Array.isArray(d) ? d.filter(isOkLegacy).slice(0, 12) : []; } catch { return []; }
}
export function addLegacy(list: LegacyChar[]): LegacyChar[] {
  const cur = loadLegacy();
  for (const l of list) if (!cur.some(c => c.name === l.name && c.company === l.company)) cur.unshift(l);
  const next = cur.slice(0, 12);
  try { localStorage.setItem(LKEY, JSON.stringify(next)); } catch { /* 保存できなくても続行 */ }
  return next;
}

// ---------- 図鑑・実績・会社の格 ----------
import { emptyCollection, isOkCollection, type Collection } from './collection';
const CKEY = 'nextoffice.collection';
export function loadCollection(): Collection {
  try { const d = JSON.parse(localStorage.getItem(CKEY) ?? 'null'); return isOkCollection(d) ? d : emptyCollection(); } catch { return emptyCollection(); }
}
export function saveCollection(c: Collection) { try { localStorage.setItem(CKEY, JSON.stringify(c)); } catch { /* 保存できなくても続行 */ } }
