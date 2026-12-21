// チームの力：リーダー（統率）・現場サポート（指導）・相性
import type { ContractProject, Employee, GameState, Trait } from './types';
import { isArriving } from './actions';
import { CONFIG, RANK_RULE } from './config';

// 個性どうしの相性の傾向（左右対称）。+ は組みやすい、− はぶつかりやすい
const T: Record<string, number> = {
  'leader|leader': -1, 'leader|stable': 1, 'leader|teacher': 1, 'leader|tech': 0,
  'stable|stable': 1, 'stable|tech': -1, 'stable|teacher': 0,
  'tech|tech': 1, 'teacher|tech': 1, 'teacher|teacher': 0,
};
const key = (a: Trait, b: Trait) => [a, b].sort().join('|');

function hash(a: string, b: string, seed: number) {
  const str = [a, b].sort().join('-');
  let h = seed | 0;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 2654435761);
  return Math.abs(h);
}

/** 相性 −2〜+2。個性の傾向に個人差を足したもの */
export function affinity(s: GameState, a: Employee, b: Employee): number {
  const base = T[key(a.trait, b.trait)] ?? 0;
  const noise = (hash(a.id, b.id, s.seed) % 3) - 1;
  const boost = s.flags[`afx_${[a.id, b.id].sort().join('_')}`] ?? 0; // 一緒に乗り越えた経験
  return Math.max(-2, Math.min(2, base + noise + boost));
}
export const affKey = (a: string, b: string) => `af_${[a, b].sort().join('_')}`;
export const affKnown = (s: GameState, a: string, b: string) => !!s.flags[affKey(a, b)];
export const AFF_LABEL: Record<number, { mark: string; text: string }> = {
  2: { mark: '◎', text: '息ぴったり' }, 1: { mark: '〇', text: '気が合う' }, 0: { mark: '―', text: 'ふつう' },
  [-1]: { mark: '△', text: 'ちょっと合わない' }, [-2]: { mark: '×', text: 'ぶつかりがち' },
};

/** 大型案件のリーダー条件：満たさないと進みが大きく落ちる */
export const LEAD_SHORT = 0.6;
export function leadReqOk(p: { needLead?: number }, team: Employee[]) { const l = teamLeader(team); return !p.needLead || (!!l && l.lead >= p.needLead); }
export const leadReqMult = (p: { needLead?: number }, team: Employee[]) => (leadReqOk(p, team) ? 1 : LEAD_SHORT);

/** 受託チームのリーダー（統率が一番高い人。2人以上のチームのみ） */
export function teamLeader(team: Employee[]): Employee | null {
  if (team.length < 2) return null;
  return [...team].sort((a, b) => b.lead - a.lead)[0];
}

/** チームの相性の平均（−2〜+2） */
export function teamChemistry(s: GameState, team: Employee[]): number {
  let sum = 0, n = 0;
  for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) { sum += affinity(s, team[i], team[j]); n++; }
  return n ? sum / n : 0;
}

/** リーダー補正：生産性・品質・成長 */
export function leaderBonus(l: Employee | null) {
  if (!l) return { prod: 0, quality: 0, growth: 0 };
  const T = CONFIG.team;
  const r = l.rank && l.rank !== 'none' ? RANK_RULE[l.rank] : { prod: 0, quality: 0 };
  const pm = l.mastery === 'pm' ? 2 : 1; // 名プロジェクトマネージャー
  return { prod: (l.lead / T.leadProdDiv + r.prod) * pm, quality: (l.lead / T.leadQualityDiv + r.quality) * pm, growth: l.lead / T.leadGrowthDiv };
}

/** 社内にいる一番の現場サポート役（指導50以上） */
export function officeSupporter(s: GameState): Employee | null {
  const c = s.employees.filter(e => !isArriving(s, e) && (e.assign.kind === 'contract' || e.assign.kind === 'internal') && e.grade !== 'junior' && e.coach >= CONFIG.team.supportMinCoach);
  return c.sort((a, b) => b.coach - a.coach)[0] ?? null;
}

export const aiMult = (s: GameState, e: Employee) => (s.aiTool ? 1 + CONFIG.invest.aiGainMax * (e.ai / 100) : 1);

/** メンターとして今月指導できるか（常駐中・休養中・入社前は不可） */
export const canTeachNow = (s: GameState, m: Employee) => !!m.mentorOf && m.assign.kind !== 'ses' && m.assign.kind !== 'rest' && !isArriving(s, m);

/** 受託の1か月の進み（pt）。月次処理と画面の見込みで同じ式を使う */
/** 疲労の段階 */
export function fatigueTier(e: Pick<Employee, 'fatigue'>): 'fresh' | 'normal' | 'tired' | 'limit' {
  const F = CONFIG.fatigueTier;
  return e.fatigue >= F.limit ? 'limit' : e.fatigue >= F.tired ? 'tired' : e.fatigue <= F.fresh ? 'fresh' : 'normal';
}
export const FATIGUE_LABEL = { fresh: '元気', normal: 'ふつう', tired: '疲れ気味', limit: '限界' } as const;
export function fatigueProd(e: Pick<Employee, 'fatigue'>): number {
  const F = CONFIG.fatigueTier, t = fatigueTier(e);
  return t === 'limit' ? F.limitProd : t === 'tired' ? F.tiredProd : t === 'fresh' ? F.freshProd : 1;
}

/** 受託の品質の1か月の変化（乱数を除いた見込み）。月次処理と画面で共通 */
export function qualityDelta(s: GameState, p: ContractProject, team: Employee[]): number {
  if (!team.length) return 0;
  const avg = team.reduce((a, e) => a + e.tech, 0) / team.length;
  const risk = team.reduce((a, e) => a + (aiMult(s, e) - 1) * 14, 0) / team.length * (1 - CONFIG.invest.standardsRiskCut[s.standards]);
  const up = Math.max(...team.map(e => e.upstream)) / 50;
  const tired = team.filter(e => fatigueTier(e) === 'tired' || fatigueTier(e) === 'limit').length * CONFIG.fatigueTier.tiredQuality;
  const remaining = Math.max(0, p.required - p.progress);
  const crunch = p.deadline > 0 && remaining / p.deadline > contractPoints(s, p, team) * 1.05;
  return ((avg - p.difficulty) / 10) * 1.5 + s.standards * 1.5 + up + leaderBonus(teamLeader(team)).quality + teamChemistry(s, team) * 0.5 - risk - tired - (crunch ? 3 : 0) + CONFIG.mode[p.mode ?? 'normal'].quality;
}

/** 完成したときの入金額と、品質による評価 */
export function completionResult(p: ContractProject) {
  const tier = CONFIG.qualityTier.find(t => p.quality >= t.min)!;
  return { amount: Math.round(p.price * (1 - p.penalty) * tier.pay), tier };
}

export function contractPoints(s: GameState, p: Pick<ContractProject, 'field'> & { mode?: ContractProject['mode']; needLead?: number }, team: Employee[], chemOverride?: number): number {
  const C = CONFIG.contract;
  let pts = 0;
  for (const e of team) {
    let v = e.tech * C.ptsPerTech * (e.field === p.field ? 1 : C.fieldMismatch) * aiMult(s, e);
    if (canTeachNow(s, e)) v *= 1 - (e.trait === 'teacher' ? C.teacherMentorPenalty : C.mentorPenalty);
    v *= fatigueProd(e);
    if (e.vacation) v *= CONFIG.vacation.prod;
    if (e.mastery === 'legend') v *= 1.2; // 伝説のエンジニア
    pts += v;
  }
  const chem = chemOverride ?? teamChemistry(s, team);
  // 名コンビ（同じ2人で2件以上完了）と「信頼の技術者」はチームを少し強くする
  let pairs = 0;
  for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) if ((s.flags[`pc_${[team[i].id, team[j].id].sort().join('_')}`] ?? 0) >= 2) pairs++;
  const bond = Math.min(0.15, pairs * 0.05) + (team.length >= 2 && team.some(e => e.titles?.includes('trusted')) ? 0.05 : 0);
  return pts * (1 + leaderBonus(teamLeader(team)).prod) * (1 + CONFIG.team.chemProd * chem) * (1 + bond) * CONFIG.mode[p.mode ?? 'normal'].prod * leadReqMult(p, team);
}
