// 図鑑・実績・会社の格（遊ぶたびに積み上がる記録）。保存は save.ts、ここは計算だけ。
import { CHALLENGES, CONFIG, MASTERY, PRESTIGE } from './config';
import type { ChallengeId, GameState } from './types';
import { FIXED } from './cast';
import { AWAKEN } from './story';

export interface Collection {
  plays: number; // 決算まで遊んだ年度の数
  bestScore: number;
  bestRank: string;
  prestigePts: number;
  fixedMet: string[]; fixedHired: string[];
  awakenings: string[]; masteries: string[];
  achievements: string[];
  challenges: Partial<Record<ChallengeId, { cleared: boolean; best: number; best1?: number }>>; // best1：1年目の決算の最高点（メダルの判定に使う）
  counted: string[]; // 二重に数えないための記録（seed_year）
}
export const emptyCollection = (): Collection => ({ plays: 0, bestScore: 0, bestRank: '', prestigePts: 0, fixedMet: [], fixedHired: [], awakenings: [], masteries: [], achievements: [], challenges: {}, counted: [] });

interface Ach { id: string; name: string; desc: string; secret?: boolean }
export const ACHIEVEMENTS: Ach[] = [
  { id: 'first', name: 'はじめての決算', desc: '1年間の経営をやり遂げる' },
  { id: 'rankA', name: '優良企業', desc: '決算でAランク以上' },
  { id: 'rankS', name: '伝説の経営者', desc: '決算でSランク' },
  { id: 'year3', name: '石の上にも三年', desc: '同じ会社で3年目を迎える' },
  { id: 'year5', name: '5年の歩み', desc: '同じ会社で5年間の経営をやり遂げる' },
  { id: 'staff10', name: 'にぎやかなオフィス', desc: '社員が10人になる' },
  { id: 'contracts', name: '受託の名手', desc: '1年で受託を5件完了する' },
  { id: 'awaken1', name: 'はじめての覚醒', desc: '社員が初めて覚醒する' },
  { id: 'awakenAll', name: '覚醒図鑑コンプリート', desc: '8種類の覚醒をすべて見つける' },
  { id: 'fixedHire', name: 'うわさは本当だった', desc: 'うわさの人材を採用する' },
  { id: 'fixedAll', name: 'オールスター', desc: 'うわさの人材を8人すべて採用する（遊びを通して）' },
  { id: 'legacy', name: 'おかえりなさい', desc: '転生キャラを採用する' },
  { id: 'director', name: '部長誕生', desc: '社員を部長に任命する' },
  { id: 'mastery', name: 'たどり着いた者', desc: '社員が最終形に到達する' },
  { id: 'noQuit', name: '誰も辞めなかった', desc: '1年間、退職者ゼロで決算する' },
  { id: 'cert3', name: '高度資格保持者', desc: '社員が高度資格に合格する' },
  { id: 'challenge', name: '逆境に強い', desc: 'チャレンジシナリオを1つ達成する' },
];

export function prestigeLevel(pts: number) {
  let lv = 0; PRESTIGE.thresholds.forEach((t, i) => { if (pts >= t) lv = i; });
  const next = PRESTIGE.thresholds[lv + 1];
  return { lv, name: PRESTIGE.names[lv], next: next ?? null, pts };
}

const add = (arr: string[], v: string) => { if (!arr.includes(v)) { arr.push(v); return true; } return false; };

/** 遊んでいる途中の状態から図鑑・実績を更新。新しく解除した実績の名前を返す */
export function updateFromState(c: Collection, s: GameState): string[] {
  const got: string[] = [];
  const unlock = (id: string) => { if (add(c.achievements, id)) got.push(ACHIEVEMENTS.find(a => a.id === id)!.name); };
  for (const x of [...s.candidates, ...s.employees]) if (x.special?.kind === 'fixed') add(c.fixedMet, x.special.key);
  for (const e of s.employees) {
    if (e.special?.kind === 'fixed' && add(c.fixedHired, e.special.key)) unlock('fixedHire');
    if (e.special?.kind === 'legacy') unlock('legacy');
    for (const t of e.titles) add(c.awakenings, t);
    if (e.mastery) { add(c.masteries, e.mastery); unlock('mastery'); }
    if (e.rank === 'director') unlock('director');
    if (e.cert >= 3) unlock('cert3');
  }
  if (c.awakenings.length) unlock('awaken1');
  if (Object.keys(AWAKEN).every(k => c.awakenings.includes(k))) unlock('awakenAll');
  if (FIXED.every(f => c.fixedHired.includes(f.key))) unlock('fixedAll');
  if (s.employees.length >= 10) unlock('staff10');
  if (s.year >= 3) unlock('year3');
  return got;
}

/** 決算時：成績・会社の格・チャレンジを記録（同じ年度は1回だけ数える） */
export function recordYearEnd(c: Collection, s: GameState, total: number, rank: string): string[] {
  const key = `${s.seed}_${s.year}`;
  const got = updateFromState(c, s);
  if (c.counted.includes(key) || s.over?.reason !== 'end') return got;
  c.counted.push(key); if (c.counted.length > 200) c.counted.splice(0, c.counted.length - 200);
  const unlock = (id: string) => { if (add(c.achievements, id)) got.push(ACHIEVEMENTS.find(a => a.id === id)!.name); };
  c.plays++;
  c.bestScore = Math.max(c.bestScore, total);
  const order = ['D', 'C', 'B', 'A', 'S'];
  if (order.indexOf(rank) > order.indexOf(c.bestRank || 'D') || !c.bestRank) c.bestRank = rank;
  c.prestigePts += Math.round(total / 10);
  unlock('first');
  if (rank === 'A' || rank === 'S') unlock('rankA');
  if (rank === 'S') unlock('rankS');
  if (s.completed >= 5) unlock('contracts');
  if (s.departed.length === 0) unlock('noQuit');
  if (s.year >= 5) unlock('year5');
  if (s.challenge !== 'normal') {
    const r = c.challenges[s.challenge] ?? { cleared: false, best: 0 };
    r.cleared = true; r.best = Math.max(r.best, total); if (s.year === 1) r.best1 = Math.max(r.best1 ?? 0, total); c.challenges[s.challenge] = r;
    unlock('challenge');
  } else { const r = c.challenges.normal ?? { cleared: true, best: 0 }; r.best = Math.max(r.best, total); if (s.year === 1) r.best1 = Math.max(r.best1 ?? 0, total); c.challenges.normal = r; }
  return got;
}

/** 保存データ（図鑑）の検査 */
export function isOkCollection(x: unknown): x is Collection {
  if (!x || typeof x !== 'object') return false;
  const c = x as Record<string, unknown>;
  const strs = (v: unknown, max: number, allowed?: string[]) => Array.isArray(v) && v.length <= max && v.every(s => typeof s === 'string' && s.length <= 30 && (!allowed || allowed.includes(s)));
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e7;
  if (!num(c.plays) || !num(c.bestScore) || !num(c.prestigePts) || typeof c.bestRank !== 'string' || (c.bestRank as string).length > 2) return false;
  if (!strs(c.fixedMet, 20, FIXED.map(f => f.key)) || !strs(c.fixedHired, 20, FIXED.map(f => f.key)) || !strs(c.awakenings, 20, Object.keys(AWAKEN)) || !strs(c.masteries, 10, Object.keys(MASTERY)) || !strs(c.achievements, 50, ACHIEVEMENTS.map(a => a.id)) || !strs(c.counted, 200)) return false;
  if (!c.challenges || typeof c.challenges !== 'object') return false;
  for (const [k, v] of Object.entries(c.challenges as Record<string, unknown>)) {
    if (!(k in CHALLENGES) || !v || typeof v !== 'object' || typeof (v as Record<string, unknown>).cleared !== 'boolean' || !num((v as Record<string, unknown>).best) || !((v as Record<string, unknown>).best1 === undefined || num((v as Record<string, unknown>).best1))) return false;
  }
  return true;
}
