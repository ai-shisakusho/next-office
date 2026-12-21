// バランス確認用シミュレーター： npx tsx sim/sim.ts [回数]
import { newGame } from '../src/core/init';
import { advance } from '../src/core/month';
import { isArriving, acceptOffer, canSes, hire, invest, setAssign, setMentor } from '../src/core/actions';
import { resolveTray } from '../src/core/events';
import { evaluate, relativeRank } from '../src/core/score';
import { nextYear } from '../src/core/careers';
import { contractProjects, teamOf } from '../src/core/util';
import { MAN } from '../src/core/config';
import type { GameState } from '../src/core/types';
import { next } from '../src/core/rng';
import { isValidState } from '../src/core/validate';

type Bot = (s: GameState, r: { rng: number }) => void;

const prefer: Record<string, string[]> = {
  renew: ['continue'], renewEnd: ['ok'], interview: ['rest', 'listen'], bigDeal: ['take'], priceDown: ['negotiate'],
  juniorStall: ['talk'], aiWave: ['trial'], fatigue: ['rest'], security: ['stop'], selfService: ['later'],
  nominate: ['raise'], studyGroup: ['hold'], leaderPromo: ['promote'], referral: ['meet'], promoReady: ['raise'],
  poach: ['retain'], bonus: ['pay'], delay: ['negotiate'],
};
function sensibleTray(s: GameState, override: Record<string, string> = {}) {
  while (s.tray.length) {
    const t = s.tray[0];
    const o = override[t.type]; const has = (c?: string) => !!c && t.choices.some(x => x.id === c);
    const want = has(o) ? o! : prefer[t.type]?.find(c => has(c)) ?? t.choices[0].id;
    resolveTray(s, t.id, want);
  }
}
function fillSes(s: GameState, filter: (e: GameState['employees'][0]) => boolean = () => true) {
  for (const o of [...s.offers]) {
    if (o.kind !== 'ses') continue;
    const e = s.employees.filter(e => e.assign.kind !== 'ses' && e.assign.kind !== 'contract' && filter(e)).sort((a, b) => a.tech - b.tech).find(e => canSes(s, e, o.minTech, o.field).ok);
    if (e) acceptOffer(s, o.id, e.id);
  }
}
function idleTo(s: GameState, f: (e: GameState['employees'][0]) => Parameters<typeof setAssign>[2] | null) {
  for (const e of s.employees) if (e.assign.kind === 'idle' && !isArriving(s, e)) { const a = f(e); if (a) setAssign(s, e.id, a); }
}
function staffContracts(s: GameState, maxPer = 3) {
  for (const p of contractProjects(s)) {
    const team = teamOf(s, p.id);
    for (const e of s.employees.filter(e => (e.assign.kind === 'idle' || e.assign.kind === 'internal') && !isArriving(s, e))) {
      if (team.length >= maxPer) break;
      setAssign(s, e.id, { kind: 'contract', projectId: p.id }); team.push(e);
    }
  }
}
function takeContract(s: GameState, maxActive = 1) {
  const free = s.employees.filter(e => e.assign.kind !== 'ses' && !isArriving(s, e)).length;
  for (const o of [...s.offers]) {
    if (o.kind !== 'contract' || contractProjects(s).length >= maxActive || free < 2) continue;
    const pace = o.required / o.deadline;
    if (pace < free * 45) acceptOffer(s, o.id);
  }
}

const bots: Record<string, Bot> = {
  なにもしない: s => { while (s.tray.length) resolveTray(s, s.tray[0].id, s.tray[0].choices[0].id); },
  無計画: (s, r) => {
    while (s.tray.length) { const t = s.tray[0]; resolveTray(s, t.id, t.choices[Math.floor(next(r) * t.choices.length)].id); }
    for (const o of [...s.offers]) if (o.kind === 'contract' && next(r) < 0.7) acceptOffer(s, o.id);
    if (next(r) < 0.3 && s.candidates[0]) hire(s, s.candidates[Math.floor(next(r) * s.candidates.length)].id);
    const cs = contractProjects(s);
    for (const e of s.employees) if (e.assign.kind !== 'ses' && cs.length) setAssign(s, e.id, { kind: 'contract', projectId: cs[Math.floor(next(r) * cs.length)].id });
    fillSes(s);
  },
  初心者: (s, r) => {
    while (s.tray.length) { const t = s.tray[0]; resolveTray(s, t.id, t.choices[Math.floor(next(r) * t.choices.length)].id); }
    const o = s.offers.find(o => o.kind === 'contract');
    if (o && contractProjects(s).length < 2) acceptOffer(s, o.id);
    const cs = contractProjects(s);
    for (const e of s.employees) if (e.assign.kind === 'idle' && cs.length) setAssign(s, e.id, { kind: 'contract', projectId: cs[0].id });
    if (s.month === 3 && s.candidates[0]) hire(s, s.candidates[0].id);
  },
  安定経営: s => {
    sensibleTray(s, { renew: 'raise' });
    fillSes(s);
    idleTo(s, e => (e.tech < 36 ? { kind: 'training', course: 'tech' } : { kind: 'internal' }));
    for (const e of s.employees) if (e.assign.kind === 'training' && e.tech >= 38) setAssign(s, e.id, { kind: 'idle' });
    fillSes(s);
    if (s.month >= 2 && s.month <= 8 && s.cash > 900 * MAN && s.employees.length < s.seats) { const c = s.candidates.find(c => c.grade !== 'junior') ?? s.candidates[0]; if (c) hire(s, c.id); }
  },
  人材育成: s => {
    sensibleTray(s, s.month < 6 ? { renew: s.tray.find(t => t.type === 'renew' && s.employees.find(e => e.trait === 'teacher' && e.assign.kind === 'ses' && 'projectId' in e.assign && t.target === e.assign.projectId)) ? 'end' : 'continue' } : {});
    const teacher = s.employees.find(e => e.grade !== 'junior' && e.assign.kind !== 'ses');
    const jr = s.employees.filter(e => e.grade === 'junior' && !isArriving(s, e));
    if (teacher && jr[0]) setMentor(s, teacher.id, jr[0].id);
    takeContract(s, 1);
    idleTo(s, e => (e.grade === 'junior' && e.tech < 40 ? { kind: 'training', course: 'tech' } : null));
    for (const e of s.employees) if (e.assign.kind === 'training' && e.tech >= 45) setAssign(s, e.id, { kind: 'idle' });
    staffContracts(s, 4);
    fillSes(s, e => e.grade !== 'junior' || e.tech >= 45);
    idleTo(s, () => ({ kind: 'internal' }));
    if (s.month >= 1 && s.month <= 7 && s.cash > 800 * MAN && s.employees.length < s.seats) { const c = s.candidates.find(c => c.grade === 'junior'); if (c) hire(s, c.id); }
    if (s.month === 4 && s.cash > 900 * MAN && s.officeLevel === 0) invest(s, 'office');
  },
  AI活用: s => {
    const lead = s.employees.find(e => e.trait === 'leader' && e.assign.kind === 'ses');
    const leadRenew = lead && 'projectId' in lead.assign ? s.tray.find(t => t.type === 'renew' && t.target === (lead.assign as { projectId: string }).projectId) : undefined;
    if (leadRenew) resolveTray(s, leadRenew.id, 'end');
    sensibleTray(s, { aiWave: 'invest' });
    if (s.month === 0) { invest(s, 'aiTool'); invest(s, 'standards'); }
    if (s.month === 3) invest(s, 'security');
    for (const e of s.employees) if (e.assign.kind === 'training') setAssign(s, e.id, { kind: 'idle' });
    takeContract(s, 2);
    staffContracts(s, 3);
    idleTo(s, e => (e.ai < 60 ? { kind: 'training', course: 'ai' } : null));
    fillSes(s);
    idleTo(s, () => ({ kind: 'internal' }));
  },
};

const N = Number(process.argv[2] ?? 300);
const MODE = process.argv[3] ?? '';
const ALL_TOTALS: number[] = [];
console.log(`各戦略 ${N} 回（12か月）\n`);
console.log('戦略'.padEnd(8), '覚醒/回', '方針達成', '継続率', '期末資金(中央)', '総合(平均)', '総合(最小〜最大)', '成長量', '社員数', '受託完了');
for (const [name, bot] of (MODE ? [] : Object.entries(bots))) {
  const res: { aw: number; pol: number; alive: boolean; cash: number; total: number; growth: number; heads: number; done: number }[] = [];
  for (let i = 0; i < N; i++) {
    const pol = ({ 安定経営: 'stable', 人材育成: 'growth', AI活用: 'ai' } as Record<string, 'stable' | 'growth' | 'ai'>)[name] ?? 'stable';
    const s = newGame('SIM', 1000 + i * 7919, pol);
    const r = { rng: 99 + i };
    while (!s.over) { bot(s, r); if (!isValidState(JSON.parse(JSON.stringify(s)))) throw new Error(`invalid state: ${name} seed ${i} month ${s.month}`); sensibleTray(s); advance(s); }
    if (!isValidState(JSON.parse(JSON.stringify(s)))) throw new Error(`invalid end state ${name}`);
    const sc = evaluate(s);
    res.push({ aw: s.employees.reduce((a, e) => a + e.titles.length, 0) + 0, pol: sc.policyBonus, alive: s.over.reason === 'end', cash: s.cash, total: sc.total, growth: s.employees.reduce((a, e) => a + e.tech - e.startTech, 0), heads: s.employees.length, done: s.completed });
  }
  const med = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const tot = res.map(r => r.total);
  if (['初心者', '安定経営', '人材育成', 'AI活用', 'なにもしない'].includes(name)) ALL_TOTALS.push(...tot);
  console.log(name.padEnd(8), avg(res.map(r => r.aw)).toFixed(2).padStart(6), avg(res.map(r => r.pol)).toFixed(1).padStart(6), `${Math.round(res.filter(r => r.alive).length / N * 100)}%`.padStart(5), `${Math.round(med(res.map(r => r.cash)) / MAN)}万`.padStart(12), avg(tot).toFixed(1).padStart(10), `${Math.min(...tot)}〜${Math.max(...tot)}`.padStart(14), avg(res.map(r => r.growth)).toFixed(0).padStart(8), avg(res.map(r => r.heads)).toFixed(1).padStart(6), avg(res.map(r => r.done)).toFixed(1).padStart(6));
}

const sorted = ALL_TOTALS.sort((a, b) => a - b);
console.log('\n分布（なにもしない・初心者・安定・AI・人材育成の全試行）', [10, 25, 50, 75, 90, 97].map(q => `上位${100 - q}%=${sorted[Math.floor(sorted.length * q / 100)]}`).join(' '));

// ===== やりこみ：チャレンジと5年経営 =====
if (MODE === 'long') {
  console.log('\nチャレンジ（1年・各戦略）');
  for (const ch of ['normal', 'cliff', 'noSes', 'rookies', 'elite'] as const) {
    const row: string[] = [];
    for (const name of ['初心者', '人材育成', 'AI活用']) {
      let alive = 0, tot = 0;
      for (let i = 0; i < N; i++) {
        const s = newGame('SIM', 5000 + i * 31, 'growth', [], { challenge: ch });
        const r = { rng: 7 + i };
        while (!s.over) { bots[name](s, r); sensibleTray(s); advance(s); }
        if (s.over.reason === 'end') alive++; tot += evaluate(s).total;
      }
      row.push(`${name} 継続${Math.round(alive / N * 100)}% 平均${(tot / N).toFixed(0)}点`);
    }
    console.log(ch.padEnd(8), row.join(' ／ '));
  }
  console.log('\n5年経営（人材育成・AI活用）');
  for (const name of ['人材育成', 'AI活用', '初心者']) {
    let years = 0, masteries = 0, directors = 0, aw = 0; const ranks: Record<string, number> = {};
    for (let i = 0; i < N; i++) {
      const s = newGame('SIM', 9000 + i * 17, 'growth');
      const r = { rng: 11 + i };
      for (;;) {
        while (!s.over) { bots[name](s, r); sensibleTray(s); if (!isValidState(JSON.parse(JSON.stringify(s)))) { for (const e of s.employees) console.log(e.name, 'story', e.story.length, 'ms', e.milestones.length, 'memo', Object.keys(e.memo).length, JSON.stringify(e.story.map(x=>x.t.length).filter(l=>l>60)), 'quote', e.quote.length); console.log('flags', Object.keys(s.flags).length, 'hist', s.history.length, 'yl', s.yearLog.length, JSON.stringify(s.yearLog), 'pc', JSON.stringify(s.pendingCosts), 'cand', s.candidates.length, 'emp', s.employees.length, s.seats); require("fs").writeFileSync("/tmp/bad.json", JSON.stringify(s)); throw new Error(`invalid ${name} y${s.year} m${s.month}`); } advance(s); }
        if (s.over.reason !== 'end') break;
        const rr = relativeRank(evaluate(s).total, s.year); ranks[`${s.year}年目:${rr.rank}`] = (ranks[`${s.year}年目:${rr.rank}`] ?? 0) + 1;
        if (!nextYear(s)) break;
      }
      years += s.yearLog.length + (s.over?.reason === 'end' ? 1 : 0);
      masteries += s.employees.filter(e => e.mastery).length; directors += s.employees.filter(e => e.rank === 'director').length; aw += s.employees.reduce((a, e) => a + e.titles.length, 0);
    }
    console.log(name.padEnd(8), `平均${(years / N).toFixed(1)}年`, `最終形 ${(masteries / N).toFixed(2)}人`, `部長 ${(directors / N).toFixed(2)}人`, `覚醒 ${(aw / N).toFixed(1)}`);
    console.log('   ランク分布', Object.entries(ranks).sort().map(([k, v]) => `${k}=${v}`).join(' '));
  }
}
