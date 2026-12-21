import { CONFIG, MAN } from './config';
import type { Assignment, Employee, GameState, PolicyId, SesProject } from './types';
import { absMonth, addCost, clamp, getEmp, getProject, note } from './util';
import { endSes, pruneTray } from './events';
import { uid } from './init';
import { initPersonal } from './story';
import { onHireSpecial } from './cast';

export type Result = { ok: true } | { ok: false; msg: string };
const ok: Result = { ok: true };
const ng = (msg: string): Result => ({ ok: false, msg });
const ended = (s: GameState): Result | null => (s.over ? ng('決算が終わっているため操作できません') : null);

export const effTech = (e: Employee, field: string) => (e.field === field ? e.tech : e.tech * 0.85);
export const isArriving = (s: GameState, e: Employee) => e.joined > absMonth(s);

export function canSes(s: GameState, e: Employee, minTech: number, field: string): Result {
  if (isArriving(s, e)) return ng('来月入社のため配置できません');
  if (e.assign.kind === 'ses') return ng('すでに常駐中です');
  if (effTech(e, field) < minTech) return ng(`技術力が足りません（必要 ${minTech}${e.field !== field ? '・分野違い' : ''}）`);
  return ok;
}

/** 社員の今月の担当を変更（SES への配置は acceptOffer で行う） */
export function setAssign(s: GameState, empId: string, a: Assignment): Result {
  const x = ended(s); if (x) return x;
  const e = getEmp(s, empId); if (!e) return ng('社員が見つかりません');
  if (isArriving(s, e)) return ng('来月入社のため配置できません');
  if (e.assign.kind === 'ses') return ng('常駐中です。先に契約を終了してください');
  if (a.kind === 'ses') return ng('SESは案件タブから配置します');
  if (a.kind === 'contract' && getProject(s, a.projectId)?.kind !== 'contract') return ng('受託案件が見つかりません');
  e.assign = a;
  return ok;
}

export function setMentor(s: GameState, mentorId: string, menteeId: string | null): Result {
  const x = ended(s); if (x) return x;
  const m = getEmp(s, mentorId); if (!m) return ng('社員が見つかりません');
  if (menteeId === null) { m.mentorOf = null; return ok; }
  const t = getEmp(s, menteeId); if (!t) return ng('対象が見つかりません');
  if (m.grade === 'junior') return ng('新人はメンターになれません');
  if (m.assign.kind === 'ses') return ng('常駐中はメンターになれません（帰社後に設定してください）');
  if (isArriving(s, m) || isArriving(s, t)) return ng('入社前の社員とは設定できません');
  if (t.id === m.id) return ng('自分自身は指導できません');
  if (t.tech >= m.tech) return ng('自分より技術力の低い社員を指導します');
  s.employees.forEach(x => { if (x.mentorOf === t.id) x.mentorOf = null; });
  m.mentorOf = t.id;
  return ok;
}

export function acceptOffer(s: GameState, offerId: string, empId?: string): Result {
  const x = ended(s); if (x) return x;
  const o = s.offers.find(x => x.id === offerId); if (!o) return ng('案件が見つかりません');
  if (o.kind === 'ses') {
    const e = getEmp(s, empId); if (!e) return ng('参画する社員を選んでください');
    const r = canSes(s, e, o.minTech, o.field); if (!r.ok) return r;
    const p: SesProject = { id: uid(s, 'p'), kind: 'ses', client: o.client, field: o.field, minTech: o.minTech, rate: o.rate, renewEvery: CONFIG.ses.renewEvery, monthsToRenew: CONFIG.ses.renewEvery, clientSat: 60, assignee: e.id, months: 0 };
    s.projects.push(p);
    s.accepted.push({ projectId: p.id, offer: o, prev: { empId: e.id, assign: e.assign } });
    e.assign = { kind: 'ses', projectId: p.id }; e.sesMonths = 0; e.memo.sesStart = Math.round(e.tech);
    if (e.mentorOf) e.mentorOf = null;
    note(s, '🚀', `${e.name}が${o.client}に参画（月${Math.round(o.rate / MAN)}万）`);
  } else {
    const pid = uid(s, 'p'); s.accepted.push({ projectId: pid, offer: o });
    s.projects.push({ id: pid, kind: 'contract', client: o.client, title: o.title, field: o.field, difficulty: o.difficulty, price: o.price, required: o.required, progress: 0, quality: 70, deadline: o.deadline, overdue: 0, penalty: 0, premium: o.premium, mode: 'normal', ...(o.needLead ? { needLead: o.needLead } : {}) });
    note(s, '📝', `受託「${o.title}」を受注（${Math.round(o.price / MAN)}万）`);
  }
  s.offers = s.offers.filter(x => x.id !== offerId);
  return ok;
}

/** 今月受注した案件を取り消す（翌月に進むまでなら、何も起きなかったことにできる） */
export function cancelAccept(s: GameState, projectId: string): Result {
  const x = ended(s); if (x) return x;
  const a = s.accepted.find(r => r.projectId === projectId); if (!a) return ng('今月受注した案件ではないため取り消せません');
  const p = getProject(s, projectId); if (!p) return ng('案件が見つかりません');
  for (const e of s.employees) if ((e.assign.kind === 'contract' || e.assign.kind === 'ses') && e.assign.projectId === p.id) {
    e.assign = a.prev && a.prev.empId === e.id && (a.prev.assign.kind !== 'contract' || getProject(s, a.prev.assign.projectId)) ? a.prev.assign : { kind: 'idle' };
    if (p.kind === 'ses') e.sesMonths = 0;
  }
  s.projects = s.projects.filter(q => q.id !== p.id);
  s.accepted = s.accepted.filter(r => r !== a);
  s.offers.push(a.offer);
  const name = a.offer.kind === 'ses' ? a.offer.client : a.offer.title;
  s.notes = s.notes.filter(n => !n.text.includes(a.offer.kind === 'ses' ? `に参画（月` : `受託「${name}」を受注`) || !n.text.includes(name));
  pruneTray(s);
  return ok;
}

export function endSesEarly(s: GameState, projectId: string): Result {
  const x = ended(s); if (x) return x;
  const p = getProject(s, projectId); if (!p || p.kind !== 'ses') return ng('契約が見つかりません');
  const n = getEmp(s, p.assignee)?.name;
  endSes(s, p); s.trust = clamp(s.trust - 4); pruneTray(s);
  note(s, '⚠️', `${p.client}との契約を途中終了（顧客信頼 −4）。${n ?? ''}が帰社`);
  return ok;
}

export function hire(s: GameState, candId: string): Result {
  const x = ended(s); if (x) return x;
  const c = s.candidates.find(x => x.id === candId); if (!c) return ng('候補者が見つかりません');
  if (s.month >= CONFIG.months - 1) return ng('決算月のため、採用は来期からになります');
  if (s.employees.length >= s.seats) return ng('座席が足りません（オフィス拡張が必要）');
  s.candidates = s.candidates.filter(x => x.id !== candId); pruneTray(s);
  s.employees.push({
    id: uid(s, 'e'), name: c.name, grade: c.grade, field: c.field, trait: c.trait, salary: c.salary,
    tech: c.tech, upstream: c.upstream, ai: c.ai, lead: c.lead, coach: c.coach, sat: 70, fatigue: 10, growth: c.growth,
    assign: { kind: 'idle' }, mentorOf: null, warned: false, joined: absMonth(s) + 1, sesMonths: 0,
    looks: c.looks, milestones: [], quote: 'よろしくお願いします！', startTech: c.tech,
    wish: 'grow', wishDone: false, style: 'practice', styleKnown: false, story: [], titles: [], memo: {}, say: null, cert: 0, vacation: false, rank: 'none', mastery: null,
  });
  const ne = s.employees[s.employees.length - 1];
  initPersonal(s, ne); ne.memo.joinTech = Math.round(c.tech); ne.story = [{ m: s.month + 1, t: `${c.grade === 'junior' ? '新卒' : '経験者'}として入社` }];
  if (c.special) { ne.special = { ...c.special }; onHireSpecial(s, ne); }
  s.hired.push({ empId: ne.id, cand: c });
  addCost(s, `採用費（${c.name}）`, c.hireCost);
  note(s, '🎉', `${c.name}の採用が決定（来月入社）`);
  return ok;
}

export type InvestKind = 'aiTool' | 'standards' | 'security' | 'office';
export function investCost(s: GameState, k: InvestKind): number | null {
  const I = CONFIG.invest;
  if (k === 'aiTool') return s.aiTool ? null : I.aiToolSetup;
  if (k === 'standards') return s.standards >= 2 ? null : I.standards[s.standards];
  if (k === 'security') return s.security >= 2 ? null : I.security[s.security];
  if (s.officeLevel >= 2 || (s.officeLevel === 1 && s.year < 2)) return null; // 2段階目は2年目から
  return CONFIG.officeExpandCost[s.officeLevel];
}
export function invest(s: GameState, k: InvestKind): Result {
  const x = ended(s); if (x) return x;
  const cost = investCost(s, k); if (cost === null) return ng('これ以上強化できません');
  if (k === 'aiTool') { s.aiTool = true; note(s, '🤖', 'AIツールを導入'); }
  if (k === 'standards') { s.standards++; note(s, '📐', `開発標準・レビュー体制を Lv${s.standards} に整備`); }
  if (k === 'security') { s.security++; note(s, '🛡️', `セキュリティ対策を Lv${s.security} に強化`); }
  if (k === 'office') { const c0 = CONFIG.officeExpandCost[s.officeLevel]; s.officeLevel++; s.seats = CONFIG.seats[s.officeLevel]; note(s, '🏢', `オフィスを拡張（座席 ${s.seats} 席）`); addCost(s, investLabel[k], c0); return ok; }
  addCost(s, investLabel[k], cost);
  return ok;
}
export const investLabel: Record<InvestKind, string> = { aiTool: 'AIツール導入', standards: '開発標準の整備', security: 'セキュリティ対策', office: 'オフィス拡張' };

export function setPolicy(s: GameState, p: PolicyId) {
  if (s.over || s.policy === p) return;
  s.policy = p;
  const last = s.policyHistory[s.policyHistory.length - 1];
  if (last && last.month === s.month) last.policy = p; // 同じ月の変更は上書き
  else s.policyHistory.push({ month: s.month, policy: p });
}

/** 今月の売上見込み（SES）と費用見込み、月末の資金見込み。画面の表示と投資・採用の警告で共通に使う */
export function forecastMonth(s: GameState) {
  const working = s.employees.filter(e => !isArriving(s, e));
  const ses = s.projects.reduce((a, p) => a + (p.kind === 'ses' && p.assignee ? p.rate + (s.employees.find(e => e.id === p.assignee)?.cert ?? 0) * CONFIG.cert.sesBonus : 0), 0);
  const trainees = working.filter(e => e.assign.kind === 'training' && e.assign.course !== 'cert').length;
  const certs = working.filter(e => e.assign.kind === 'training' && e.assign.course === 'cert').length;
  const fixed = Math.round(working.reduce((a, e) => a + e.salary, 0) * CONFIG.laborFactor) + CONFIG.officeFixed[s.officeLevel];
  const variable = trainees * CONFIG.training.cost + certs * CONFIG.cert.cost + (s.aiTool ? s.employees.length * CONFIG.invest.aiToolPerHead : 0);
  const decided = s.pendingCosts.reduce((a, c) => a + c.amount, 0);
  const cost = fixed + variable + decided;
  return { revenue: ses + s.bonusRevenue, cost, decided, profit: ses + s.bonusRevenue - cost, cashEnd: s.cash + ses + s.bonusRevenue - cost };
}
export const forecastCash = (s: GameState) => forecastMonth(s).cashEnd;

/** 投資した場合の月末資金見込み（導入費だけでなく、AIツールの月額やオフィスの固定費の増加も含める） */
export function forecastAfterInvest(s: GameState, k: InvestKind): number {
  const t: GameState = JSON.parse(JSON.stringify(s));
  t.notes = [];
  invest(t, k);
  return forecastCash(t);
}

/** 採用した場合の月末資金見込み（AIツールの月額など、人数で増える費用も含める） */
export function forecastAfterHire(s: GameState, candId: string): number {
  const t: GameState = JSON.parse(JSON.stringify(s));
  t.notes = [];
  hire(t, candId);
  return forecastCash(t);
}

/** 画面の一時的な記録（ガイドを閉じた・案件タブを見た） */
export function dismissTutorial(s: GameState) { s.flags.tutorialDone = 1; }
export function markSeenJobs(s: GameState) { s.flags[`seenJobs${s.month}`] = 1; }

export const canAdvance = (s: GameState) => !s.over && s.tray.length === 0;

/** 待機中の社員に、無難な担当を自動で割り当てる。変更した内容を返す */
export function autoAssign(s: GameState): string[] {
  const out: string[] = [];
  if (s.over) return out;
  const idle = s.employees.filter(e => e.assign.kind === 'idle' && !isArriving(s, e));
  for (const e of idle) {
    if (e.fatigue >= CONFIG.fatigueTier.tired) e.vacation = true; // 疲れている人には有給も
    const con = s.projects.filter(p => p.kind === 'contract').map(p => ({ p, n: s.employees.filter(x => x.assign.kind === 'contract' && x.assign.projectId === p.id).length })).sort((a, b) => a.n - b.n)[0];
    if (con && con.n < 3 && e.tech >= 25) { e.assign = { kind: 'contract', projectId: con.p.id }; out.push(`${e.name.split(' ')[1]}→受託`); }
    else if (e.fatigue >= CONFIG.fatigueTier.limit) { e.assign = { kind: 'rest' }; out.push(`${e.name.split(' ')[1]}→休職`); }
    else if (e.tech < 40 && s.cash > 300 * MAN && absMonth(s) - (e.memo.lastTrain ?? -99) >= 3) { e.assign = { kind: 'training', course: 'tech' }; out.push(`${e.name.split(' ')[1]}→技術研修`); } // 研修は3か月に1回まで
    else { e.assign = { kind: 'internal' }; out.push(`${e.name.split(' ')[1]}→社内業務`); }
  }
  return out;
}

/** 今月決めた採用を取り消す（採用費は戻る） */
export function cancelHire(s: GameState, empId: string): Result {
  const x = ended(s); if (x) return x;
  const h = s.hired.find(r => r.empId === empId); if (!h) return ng('今月決めた採用ではないため取り消せません');
  s.employees.forEach(m => { if (m.mentorOf === empId) m.mentorOf = null; });
  s.employees = s.employees.filter(e => e.id !== empId);
  s.hired = s.hired.filter(r => r.empId !== empId);
  const i = s.pendingCosts.findIndex(c => c.label === `採用費（${h.cand.name}）`); if (i >= 0) s.pendingCosts.splice(i, 1);
  s.candidates.push(h.cand);
  s.notes = s.notes.filter(n => !n.text.includes(`${h.cand.name}の採用が決定`));
  return ok;
}

/** SES以外の全員を待機に戻す（まとめて配置し直すため） */
export function resetNonSes(s: GameState): number {
  if (s.over) return 0;
  let n = 0;
  for (const e of s.employees) if (!isArriving(s, e) && e.assign.kind !== 'ses' && e.assign.kind !== 'idle') { e.assign = { kind: 'idle' }; n++; }
  return n;
}

/** 受託の進め方を変える */
export function setMode(s: GameState, projectId: string, mode: 'speed' | 'normal' | 'quality'): Result {
  const x = ended(s); if (x) return x;
  const p = getProject(s, projectId); if (!p || p.kind !== 'contract') return ng('受託案件が見つかりません');
  p.mode = mode; return ok;
}

/** 今月、有給を取らせる（担当はそのまま） */
export function setVacation(s: GameState, empId: string, on: boolean): Result {
  const x = ended(s); if (x) return x;
  const e = getEmp(s, empId); if (!e) return ng('社員が見つかりません');
  if (isArriving(s, e)) return ng('入社前です');
  e.vacation = on; return ok;
}

/** 研修向けの解説の表示を切り替える */
export function setLessons(s: GameState, on: boolean) { s.lessons = on; }
