import { CONFIG, MAN, POLICIES, YEARLY } from './config';
import type { GameState, PolicyId } from './types';
import { clamp, contractProjects, sesProjects } from './util';
import { isArriving } from './actions';

export interface Score {
  total: number;
  cats: { key: string; label: string; value: number; weight: number; detail: string }[];
  policyBonus: number; // 年度方針の達成度（0〜10）。総合評価には足さず、別枠で表示する
  unfinished: { title: string; pct: number }[];
  awards: string[];
}

export function evaluate(s: GameState): Score {
  const H = s.history;
  const cumProfit = H.reduce((a, h) => a + h.profit, 0);
  const emps = s.employees.filter(e => !isArriving(s, e)); // 来期入社予定者は今期の評価に含めない
  const growthSum = emps.reduce((a, e) => a + Math.max(0, e.tech - e.startTech), 0);
  const avgSat = emps.length ? emps.reduce((a, e) => a + e.sat, 0) / emps.length : 0;
  const avgTech = emps.length ? emps.reduce((a, e) => a + e.tech, 0) / emps.length : 0;
  const avgAi = emps.length ? emps.reduce((a, e) => a + e.ai, 0) / emps.length : 0;
  const ses = sesProjects(s);
  const rev = Object.values(s.clientRevenue);
  const totalRev = rev.reduce((a, v) => a + v, 0);
  const maxShare = totalRev > 0 ? Math.max(...rev) / totalRev : 1; // 1年間の売上のうち、最大の顧客が占める割合
  const lossMonths = H.filter(h => h.profit < 0).length;

  const fin = clamp(45 + (s.cash - s.yearStartCash) / (20 * MAN) - lossMonths * 1.5);
  // 2年目からは、伸びきったベテランの活躍・定着や、育成の実り（後輩の成長・目標達成・リーダー誕生）も人材の評価に入れる
  const now = (s.year - 1) * 12 + s.month;
  const vet = s.year >= 2 ? Math.min(CONFIG.score.vetCap, emps.reduce((a, e) => a + (now - e.joined >= 24 ? (e.tech >= 70 ? 4 : 2) : 0), 0)) : 0;
  const f = (k: string) => s.flags[k] ?? 0;
  const legacyPts = s.year >= 2 ? Math.min(CONFIG.score.legacyCap, f('yr_wish') * 8 + f('yr_lead') * 8 + f('yr_mentee') * 8 + f('yr_vet') * 4) : 0;
  const ppl = clamp(growthSum * 0.9 + (avgSat - 50) * 0.6 + emps.length * 3 - s.departed.length * 8 + vet + legacyPts);
  const cust = clamp(s.trust * 0.8 + Math.min(CONFIG.score.contractCap, s.completedValue / (CONFIG.score.contractValuePer * MAN)) + ses.reduce((a, p) => a + (p.months >= 6 ? 2 : 0), 0));
  const avgLead = emps.length ? emps.reduce((a, e) => a + Math.max(e.lead, e.coach), 0) / emps.length : 0;
  const org = clamp(avgAi * 0.35 + s.standards * 11 + s.security * 9 + (s.aiTool ? 6 : 0) + avgTech * 0.15 + avgLead * 0.2);
  const cont = clamp(100 - maxShare * 80 - Math.max(0, 6 - emps.length) * 8 + (s.cash > 0 ? 10 : -40) + Math.min(20, s.cash / (100 * MAN)));

  const cats = [
    { key: 'fin', label: '財務', value: fin, weight: 30, detail: `期末資金 ${Math.round(s.cash / MAN)}万・累計利益 ${Math.round(cumProfit / MAN)}万` },
    { key: 'ppl', label: '人材', value: ppl, weight: 25, detail: `成長量 合計+${Math.round(growthSum)}・平均満足 ${Math.round(avgSat)}・退職 ${s.departed.length}名${s.year >= 2 ? `・ベテランの活躍と定着 +${vet}・育成の実り +${legacyPts}` : ''}` },
    { key: 'cust', label: '顧客', value: cust, weight: 20, detail: `顧客信頼 ${Math.round(s.trust)}・受託完了 ${s.completed}件（${Math.round(s.completedValue / MAN)}万）` },
    { key: 'org', label: '組織', value: org, weight: 15, detail: `平均AI活用力 ${Math.round(avgAi)}・統率/指導 ${Math.round(avgLead)}・開発標準 Lv${s.standards}・セキュリティ Lv${s.security}` },
    { key: 'cont', label: '継続性', value: cont, weight: 10, detail: `売上が最も多い顧客の割合 ${Math.round(maxShare * 100)}%・社員 ${emps.length}名` },
  ];
  const base = cats.reduce((a, c) => a + c.value * c.weight, 0) / 100;
  const policyBonus = policyScore(s, s.policy, { growthSum, avgAi });
  const awards: string[] = [];
  if (fin >= 75) awards.push('高収益賞');
  if (lossMonths <= 2 && s.cash > s.yearStartCash) awards.push('安定経営賞');
  if (avgTech >= 60 || growthSum >= 80) awards.push('技術成長賞');
  if (ppl >= 70) awards.push('人材育成賞');
  if (s.flags.venture) awards.push('挑戦賞');
  if (policyBonus >= 8) awards.push(`${POLICIES[s.policy].name}達成`);
  const unfinished = contractProjects(s).map(p => ({ title: p.title, pct: Math.round((p.progress / p.required) * 100) }));
  return { total: Math.round(base), cats: cats.map(c => ({ ...c, value: Math.round(c.value) })), policyBonus, awards, unfinished };
}

function policyScore(s: GameState, p: PolicyId, x: { growthSum: number; avgAi: number }) {
  const emps = s.employees.filter(e => !isArriving(s, e)).length || 1;
  const lastRev = s.history.length ? s.history[s.history.length - 1].revenue : 0;
  switch (p) {
    case 'stable': return clamp((s.cash - s.yearStartCash) / (40 * MAN) + sesProjects(s).length * 1.5, 0, 10);
    case 'elite': return clamp((lastRev / emps / MAN - 50) / 5, 0, 10);
    case 'growth': return clamp(x.growthSum / 12, 0, 10);
    case 'ai': return clamp((x.avgAi - 35) / 4 + s.completed, 0, 10);
    case 'venture': return s.flags.venture ? 10 : 0;
  }
}

export const policyGoalText = (p: PolicyId) => POLICIES[p].goal;

/** 相対評価：点数が、いろいろな遊び方の中で上位何%くらいか */
export function relativeRank(total: number, year = 1) {
  // 2年目以降は、育った会社が当たり前になるぶん基準を上げる
  const P = CONFIG.percentiles.map(([a, b]) => [a + Math.min(4, year - 1) * YEARLY.rankShift, b] as [number, number]);
  let top = 99;
  if (total >= P[P.length - 1][0]) top = 1;
  else for (let i = 0; i < P.length - 1; i++) {
    const [a, pa] = P[i], [b, pb] = P[i + 1];
    if (total >= a && total < b) { top = Math.round(pa + (pb - pa) * (total - a) / (b - a)); break; }
  }
  const rank = top <= 5 ? 'S' : top <= 20 ? 'A' : top <= 45 ? 'B' : top <= 70 ? 'C' : 'D';
  const comment = { S: '伝説の経営者。社員もきっと誇らしい', A: 'とても上手な経営。安心して任せられる会社です', B: '堅実でバランスの良い経営', C: '平均的な経営。次は組み合わせを工夫してみよう', D: 'これから伸びる会社。研修や受託に挑戦してみよう' }[rank];
  return { top, rank, comment };
}
