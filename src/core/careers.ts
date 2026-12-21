// 長く遊ぶための仕組み：年度の継続・役職・最終形
import { CONFIG, MASTERY, MAN, RANK_LABEL, RANK_RULE, REAL, YEARLY } from './config';
import type { Employee, GameState, Highlight, Mastery, Rank } from './types';
import { clamp, note } from './util';
import { isArriving } from './actions';
import { addStory } from './story';
import { genMonthly } from './init';
import { evaluate, relativeRank } from './score';

// ---------- 役職 ----------
const NEXT: Record<Rank, Exclude<Rank, 'none'> | null> = { none: 'chief', chief: 'manager', manager: 'director', director: null };

/** 次の役職に上がれる社員（1人）。部長は会社に1人まで */
export function rankCandidate(s: GameState): { e: Employee; to: Exclude<Rank, 'none'> } | null {
  for (const e of s.employees) {
    if (isArriving(s, e)) continue;
    const to = NEXT[e.rank]; if (!to) continue;
    const r = RANK_RULE[to];
    if (e.tech < r.tech || e.lead < r.lead || e.upstream < r.up || s.year < r.year) continue;
    if (to === 'director' && s.employees.some(x => x.rank === 'director')) continue;
    if ((s.flags[`rkh_${e.id}`] ?? -99) > s.month + (s.year - 1) * 12 - 3) continue; // 見送ったら3か月は聞かない
    return { e, to };
  }
  return null;
}

export function promote(s: GameState, e: Employee, to: Exclude<Rank, 'none'>, hl?: Highlight[]) {
  e.rank = to; e.salary += RANK_RULE[to].raise * MAN; e.sat = clamp(e.sat + 10);
  s.flags.yr_lead = (s.flags.yr_lead ?? 0) + 1; // 次世代のリーダーの誕生
  addStory(s, e, `${RANK_LABEL[to]}に任命された`);
  note(s, '🎖️', `${e.name}を${RANK_LABEL[to]}に任命（月給 +${RANK_RULE[to].raise}万）`);
  hl?.push({ kind: 'grow', id: e.id, title: `${RANK_LABEL[to]}に任命`, text: `${e.name}が${RANK_LABEL[to]}になった`, quote: to === 'director' ? 'この会社を、もっと良くしていきます' : '期待に応えられるよう、がんばります！' });
}
export const holdRank = (s: GameState, e: Employee) => { s.flags[`rkh_${e.id}`] = s.month + (s.year - 1) * 12; e.sat = clamp(e.sat - 5); };

// ---------- 最終形（個性ごとの専用の覚醒） ----------
export function checkMastery(s: GameState, hl: Highlight[]) {
  for (const e of s.employees) {
    if (e.mastery || isArriving(s, e)) continue;
    let m: Mastery | null = null;
    if (e.trait === 'tech' && e.tech >= 93 && (e.memo.contracts ?? 0) >= 5) m = 'legend';
    if (e.trait === 'leader' && e.lead >= 88 && (e.memo.ledDone ?? 0) >= 5) m = 'pm';
    if (e.trait === 'teacher' && e.coach >= 92 && (e.memo.nurtured ?? 0) >= 3) m = 'sensei';
    if (e.trait === 'stable' && (e.memo.sesTotal ?? 0) >= 30 && e.assign.kind === 'ses') {
      const p = s.projects.find(x => x.id === (e.assign as { projectId: string }).projectId);
      if (p && p.kind === 'ses' && p.clientSat >= 90) m = 'guardian';
    }
    if (!m) continue;
    const d = MASTERY[m];
    e.mastery = m; e.sat = clamp(e.sat + 10); e.say = d.quote;
    addStory(s, e, `最終形「${d.title}」に到達`);
    note(s, '👑', `${e.name}が最終形「${d.title}」に到達！（${d.desc}）`);
    hl.push({ kind: 'awaken', id: e.id, title: `最終形「${d.title}」`, text: `${e.name}が、たどり着いた（${d.desc}）`, quote: d.quote });
  }
}

/** 毎月の会社全体への効果（部長・会社の守り神） */
export function companyAura(s: GameState) {
  if (s.employees.some(e => e.rank === 'director' && !isArriving(s, e))) { s.employees.forEach(e => (e.sat = clamp(e.sat + 1))); s.trust = clamp(s.trust + 0.5); }
  if (s.employees.some(e => e.mastery === 'guardian')) s.trust = clamp(s.trust + 0.5);
}

// ---------- 年度の継続 ----------
export const maxYearsOf = (s: GameState) => (s.realGrowth ? REAL.maxYears : CONFIG.maxYears);
export const canNextYear = (s: GameState) => s.over?.reason === 'end' && s.year < maxYearsOf(s);

/** 決算後、同じ会社・社員で次の年度へ進む */
export function nextYear(s: GameState): boolean {
  if (!canNextYear(s)) return false;
  const sc = evaluate(s), rr = relativeRank(sc.total, s.year);
  const profit = s.history.reduce((a, h) => a + h.profit, 0);
  s.yearLog.push({ year: s.year, total: sc.total, rank: rr.rank, top: rr.top, cash: s.cash, profit, heads: s.employees.length });
  s.year++; s.month = 0; s.over = null;
  s.yearStartCash = s.cash;
  s.history = []; s.policyHistory = [{ month: 0, policy: s.policy }];
  s.clientRevenue = {}; s.completed = 0; s.completedValue = 0; s.departed = []; s.incidents = 0;
  for (const k of ['bonus', 'legacyRecord']) delete s.flags[k];
  for (const k of Object.keys(s.flags)) if (k.startsWith('seenJobs') || k.startsWith('rkh_') || k.startsWith('cd_') || k.startsWith('yr_')) delete s.flags[k];
  for (const e of s.employees) { e.startTech = e.tech; e.salary = Math.round(e.salary * (1 + YEARLY.raise * (s.realGrowth ? 0.5 : 1)) / 1000) * 1000; addStory(s, e, `${s.year}年目の春を迎えた`); }
  s.notes = []; s.pendingCosts = []; s.hired = []; s.accepted = [];
  for (const p of s.pipeline) p.arrives = Math.max(0, p.arrives - 12); // 予告は新しい年度の月に読み替える
  note(s, '🌸', `${s.year}年目がはじまった。社員たちと、また1年。（定期昇給 +${(YEARLY.raise * (s.realGrowth ? 0.5 : 1) * 100).toFixed(1)}%・市場はさらに厳しく）`);
  genMonthly(s);
  return true;
}
