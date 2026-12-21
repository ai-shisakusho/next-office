// 保存データの検査。改ざん・破損したデータを画面に流し込まないため、形・型・値の範囲を確認する。
import type { GameState } from './types';

const ID = /^[a-z]\d{1,6}$/;
const isNum = (v: unknown, lo = -1e12, hi = 1e12) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isStr = (v: unknown, max = 40) => typeof v === 'string' && v.length <= max && !/[<>]/.test(v);
const isId = (v: unknown) => typeof v === 'string' && ID.test(v);
const isInt = (v: unknown, lo: number, hi: number) => isNum(v, lo, hi) && Number.isInteger(v);
const oneOf = (v: unknown, xs: readonly string[]) => typeof v === 'string' && xs.includes(v);
const arr = (v: unknown, max = 200) => Array.isArray(v) && v.length <= max;

const WISHES = ['service', 'team', 'nurture', 'settle', 'grow', 'relied', 'expert', 'legacy'], STYLES = ['study', 'practice', 'pair', 'duty'];
const TITLES = ['trusted', 'challenger', 'master', 'late', 'ai', 'phoenix', 'rightHand', 'explorer'], HL = ['awaken', 'wish', 'bond', 'grow', 'done'];
const okMemo = (m: unknown) => !!m && typeof m === 'object' && !Array.isArray(m) && Object.keys(m).length <= 80 && Object.entries(m).every(([k, v]) => /^[A-Za-z_]\w{0,30}$/.test(k) && isNum(v, 0, 1e4));
const okHl = (h: Record<string, unknown>) => oneOf(h.kind, HL) && isId(h.id) && isStr(h.title, 40) && isStr(h.text, 120) && (h.quote === undefined || isStr(h.quote, 100));
const GRADES = ['junior', 'mid', 'senior'], FIELDS = ['biz', 'web'], TRAITS = ['tech', 'stable', 'leader', 'teacher'];
const POLICIES = ['stable', 'elite', 'growth', 'ai', 'venture'], COURSES = ['tech', 'upstream', 'ai', 'cert'];

function okAssign(a: unknown): boolean {
  if (!a || typeof a !== 'object') return false;
  const x = a as Record<string, unknown>;
  if (x.kind === 'ses' || x.kind === 'contract') return isId(x.projectId);
  if (x.kind === 'training') return oneOf(x.course, COURSES);
  return oneOf(x.kind, ['internal', 'rest', 'idle']);
}
const okLooks = (l: unknown) => !!l && typeof l === 'object' && ['skin', 'hair', 'hairStyle', 'shirt'].every(k => isNum((l as Record<string, unknown>)[k], 0, 20));

const okSpecial = (x: unknown) => x === undefined || (!!x && typeof x === 'object' && oneOf((x as Record<string, unknown>).kind, ['fixed', 'legacy', 'referral']) && isStr((x as Record<string, unknown>).key, 30) && isStr((x as Record<string, unknown>).note, 120) && ((x as Record<string, unknown>).ref === undefined || isId((x as Record<string, unknown>).ref)));
export function isOkLegacy(l: Record<string, unknown>): boolean {
  return isStr(l.name, 20) && okLooks(l.looks) && oneOf(l.trait, TRAITS) && oneOf(l.style, STYLES) && arr(l.titles, 3) && (l.titles as unknown[]).every(t => oneOf(t, TITLES)) && isStr(l.company, 16) && isNum(l.tech, 0, 100) && oneOf(l.wish, WISHES);
}
function isOkCand(c: Record<string, unknown>): boolean {
  if (!okSpecial(c.special) || !(c.stay === undefined || isInt(c.stay, 0, 3))) return false;
  if (!isId(c.id) || !isStr(c.name, 20) || !oneOf(c.grade, GRADES) || !oneOf(c.field, FIELDS) || !oneOf(c.trait, TRAITS) || !isStr(c.pitch, 60) || !okLooks(c.looks)) return false;
  if (!['tech', 'upstream', 'ai', 'lead', 'coach'].every(k => isNum(c[k], 0, 100)) || !isNum(c.growth, 0, 3) || !isInt(c.salary, 0, 1e8) || !isInt(c.hireCost, 0, 1e9)) return false;
  return true;
}

/** 問題がなければ true。1か所でもおかしければ false（読み込まない） */
export function isValidState(s: unknown): s is GameState {
  if (!s || typeof s !== 'object') return false;
  const g = s as Record<string, unknown>;
  if (!isStr(g.company, 16) || !isInt(g.month, 0, 12) || !isInt(g.cash, -1e12, 1e12) || !isNum(g.trust, 0, 100) || !isInt(g.seats, 1, 50)
    || !isInt(g.standards, 0, 2) || !isInt(g.security, 0, 2) || !isInt(g.officeLevel, 0, 2) || !isInt(g.rng, -(2 ** 31), 2 ** 31) || !isInt(g.seed, -(2 ** 31), 2 ** 31) || !isInt(g.nextId, 0, 1e6)
    || typeof g.aiTool !== 'boolean' || !isInt(g.year, 1, 10) || !oneOf(g.challenge, ['normal', 'cliff', 'noSes', 'rookies', 'elite']) || typeof g.realGrowth !== 'boolean' || typeof g.lessons !== 'boolean' || !isInt(g.yearStartCash, -1e12, 1e12) || !arr(g.yearLog, 10) || !isInt(g.bonusRevenue, 0, 1e9) || !isInt(g.incidents, 0, 1000) || !oneOf(g.policy, POLICIES) || !isInt(g.completed, 0, 1000) || !isInt(g.completedValue, 0, 1e11) || !isInt(g.version, 1, 100)) return false;
  if (!(g.over === null || (typeof g.over === 'object' && oneOf((g.over as Record<string, unknown>).reason, ['end', 'bankrupt'])))) return false;
  if (g.over && (g.over as Record<string, unknown>).reason === 'end' && g.month !== 12) return false;
  if (!(g.yearLog as Record<string, unknown>[]).every(y => isInt(y.year, 1, 10) && isNum(y.total, 0, 200) && isStr(y.rank, 2) && isNum(y.top, 0, 100) && isInt(y.cash, -1e12, 1e12) && isInt(y.profit, -1e12, 1e12) && isInt(y.heads, 0, 50))) return false;
  if (!g.over && g.month === 12) return false;
  if (!g.clientRevenue || typeof g.clientRevenue !== 'object' || Array.isArray(g.clientRevenue) || Object.keys(g.clientRevenue).length > 60
    || !Object.entries(g.clientRevenue as Record<string, unknown>).every(([k, v]) => isStr(k, 20) && isNum(v, 0, 1e11))) return false;
  if (!arr(g.employees, 50) || !arr(g.projects, 50) || !arr(g.offers, 20) || !arr(g.candidates, 20) || !arr(g.tray, 20) || !arr(g.history, 13)
    || !arr(g.pendingCosts, 50) || !arr(g.notes, 100) || !arr(g.departed, 50) || !arr(g.policyHistory, 13) || !arr(g.hired, 20) || !arr(g.pipeline, 10) || !arr(g.legacyPool, 12) || !(g.legacyPool as Record<string, unknown>[]).every(isOkLegacy)) return false;
  if (!(g.pipeline as Record<string, unknown>[]).every(x => isId(x.id) && isStr(x.client, 20) && isStr(x.title, 30) && oneOf(x.field, FIELDS) && isNum(x.difficulty, 0, 100) && isInt(x.price, 1, 1e10) && isInt(x.required, 1, 1e5) && isInt(x.deadline, 1, 24) && isInt(x.arrives, 0, 12) && isStr(x.source, 30))) return false;
  if (!(g.hired as Record<string, unknown>[]).every(h => isId(h.empId) && !!h.cand && typeof h.cand === 'object' && isOkCand(h.cand as Record<string, unknown>))) return false;
  if (!(g.policyHistory as Record<string, unknown>[]).every(h => isInt(h.month, 0, 12) && oneOf(h.policy, POLICIES))) return false;
  for (const e of g.employees as Record<string, unknown>[]) {
    if (!isId(e.id) || !isStr(e.name, 20) || !oneOf(e.grade, GRADES) || !oneOf(e.field, FIELDS) || !oneOf(e.trait, TRAITS)) return false;
    if (!['salary', 'joined', 'sesMonths'].every(k => isInt(e[k], 0, 1e8)) || !['tech', 'upstream', 'ai', 'lead', 'coach', 'sat', 'fatigue', 'startTech'].every(k => isNum(e[k], 0, 100)) || !isNum(e.growth, 0, 3)) return false;
    if (!okAssign(e.assign) || !(e.mentorOf === null || isId(e.mentorOf)) || !okLooks(e.looks) || !isStr(e.quote, 100) || !arr(e.milestones, 30) || !(e.milestones as unknown[]).every(m => isStr(m, 40))) return false;
    if (!isInt(e.cert, 0, 3) || typeof e.vacation !== 'boolean' || !okSpecial(e.special) || !oneOf(e.rank, ['none', 'chief', 'manager', 'director']) || !(e.mastery === null || oneOf(e.mastery, ['legend', 'pm', 'sensei', 'guardian']))) return false;
    if (!oneOf(e.wish, WISHES) || typeof e.wishDone !== 'boolean' || !oneOf(e.style, STYLES) || typeof e.styleKnown !== 'boolean' || !okMemo(e.memo) || !(e.say === null || isStr(e.say, 100))) return false;
    if (!arr(e.titles, 8) || !(e.titles as unknown[]).every(t => oneOf(t, TITLES)) || !arr(e.story, 30) || !(e.story as Record<string, unknown>[]).every(x => isInt(x.m, 0, 13) && isStr(x.t, 60) && (x.y === undefined || isInt(x.y, 1, 10)))) return false;
  }
  for (const p of g.projects as Record<string, unknown>[]) {
    if (!isId(p.id) || !isStr(p.client, 20) || !oneOf(p.field, FIELDS)) return false;
    if (p.kind === 'ses') { if (!(p.assignee === null || isId(p.assignee)) || !['minTech', 'clientSat'].every(k => isNum(p[k], 0, 100)) || !isInt(p.rate, 1, 1e8) || !isInt(p.renewEvery, 1, 12) || !isInt(p.monthsToRenew, -12, 12) || !isInt(p.months, 0, 1000)) return false; }
    else if (p.kind === 'contract') { if (!isStr(p.title, 30) || !['difficulty', 'quality'].every(k => isNum(p[k], 0, 100)) || !isInt(p.price, 1, 1e10) || !isInt(p.required, 1, 1e5) || !isInt(p.progress, 0, 2e5) || !isInt(p.deadline, -24, 24) || !isInt(p.overdue, 0, 24) || !isNum(p.penalty, 0, 0.5) || !oneOf(p.mode, ['speed', 'normal', 'quality']) || !(p.needLead === undefined || isNum(p.needLead, 0, 100))) return false; }
    else return false;
  }
  for (const o of g.offers as Record<string, unknown>[]) if (!isOkOffer(o)) return false;
  if (!arr(g.accepted, 20)) return false;
  for (const a of g.accepted as Record<string, unknown>[]) {
    if (!isId(a.projectId) || !a.offer || typeof a.offer !== 'object' || !isOkOffer(a.offer as Record<string, unknown>)) return false;
    const pv = a.prev as Record<string, unknown> | undefined;
    if (pv !== undefined && (!pv || typeof pv !== 'object' || !isId(pv.empId) || !okAssign(pv.assign))) return false;
  }
  for (const c of g.candidates as Record<string, unknown>[]) if (!isOkCand(c)) return false;
  for (const t of g.tray as Record<string, unknown>[]) {
    if (!isStr(t.id, 40) || !isStr(t.type, 20) || !isStr(t.title, 80) || !isStr(t.body, 300) || !(t.target === undefined || isId(t.target)) || !arr(t.choices, 5) || !(t.choices as unknown[]).length) return false;
    if (!(t.choices as Record<string, unknown>[]).every(c => isStr(c.id, 20) && isStr(c.label, 60) && isStr(c.hint, 80) && (c.head === undefined || isStr(c.head, 24)))) return false;
  }
  for (const h of g.history as Record<string, unknown>[]) {
    if (!['month', 'revenue', 'cost', 'profit', 'cash', 'trust', 'avgTech', 'headcount'].every(k => isNum(h[k])) || !arr(h.lines, 100) || !arr(h.growth, 50) || !arr(h.quotes, 50)) return false;
    if (!(h.growth as Record<string, unknown>[]).every(x => isId(x.id) && isStr(x.name, 20) && isNum(x.dTech) && isNum(x.dUp) && isNum(x.dAi) && (x.dLead === undefined || isNum(x.dLead)) && (x.dCoach === undefined || isNum(x.dCoach)))) return false;
    if (!(h.quotes as Record<string, unknown>[]).every(x => isId(x.id) && isStr(x.quote, 100))) return false;
    if (h.lessons !== undefined && (!arr(h.lessons, 3) || !(h.lessons as unknown[]).every(x => isStr(x, 200)))) return false;
    if (h.highlights !== undefined && (!arr(h.highlights, 6) || !(h.highlights as Record<string, unknown>[]).every(okHl))) return false;
    if (!(h.lines as Record<string, unknown>[]).every(x => isStr(x.icon, 8) && isStr(x.text, 120))) return false;
  }
  if (!(g.notes as Record<string, unknown>[]).every(x => isStr(x.icon, 8) && isStr(x.text, 120))) return false;
  if (!(g.pendingCosts as Record<string, unknown>[]).every(x => isStr(x.label, 40) && isNum(x.amount, -1e8, 1e9))) return false;
  if (!(g.departed as Record<string, unknown>[]).every(x => isStr(x.name, 20) && isStr(x.reason, 30))) return false;
  if (!g.flags || typeof g.flags !== 'object' || Array.isArray(g.flags) || !Object.entries(g.flags).every(([k, v]) => /^[A-Za-z_]\w{0,40}$/.test(k) && isNum(v))) return false;
  return isConsistent(s as GameState);
}

function isOkOffer(o: Record<string, unknown>): boolean {
  if (!isId(o.id) || !oneOf(o.kind, ['ses', 'contract']) || !isStr(o.client, 20) || !oneOf(o.field, FIELDS) || !isNum(o.rate ?? o.price, 0, 1e9)) return false;
  if (o.kind === 'contract' && (!isStr(o.title, 30) || !isNum(o.required, 0, 1e5) || !isNum(o.deadline, 0, 24) || !isNum(o.difficulty, 0, 100) || !(o.needLead === undefined || isNum(o.needLead, 0, 100)))) return false;
  if (o.kind === 'ses' && !isNum(o.minTech, 0, 100)) return false;
  return true;
}
/** 社員・案件・決裁の関係が矛盾していないか */
function isConsistent(s: GameState): boolean {
  const empIds = new Set(s.employees.map(e => e.id)), projIds = new Set(s.projects.map(p => p.id));
  const all = [...s.employees.map(e => e.id), ...s.projects.map(p => p.id), ...s.offers.map(o => o.id), ...s.candidates.map(c => c.id), ...s.pipeline.map(p => p.id)];
  if (!s.hired.every(h => empIds.has(h.empId))) return false;
  if (!s.accepted.every(a => projIds.has(a.projectId) && !s.offers.some(o => o.id === a.offer.id))) return false;
  if (new Set(all).size !== all.length) return false; // IDの重複
  if (s.employees.length > s.seats) return false;
  for (const e of s.employees) {
    if (e.mentorOf !== null && (!empIds.has(e.mentorOf) || e.mentorOf === e.id)) return false;
    const a = e.assign;
    if (a.kind === 'ses') { const p = s.projects.find(x => x.id === a.projectId); if (!p || p.kind !== 'ses' || p.assignee !== e.id) return false; }
    if (a.kind === 'contract') { const p = s.projects.find(x => x.id === a.projectId); if (!p || p.kind !== 'contract') return false; }
  }
  for (const p of s.projects) if (p.kind === 'ses' && p.assignee !== null) {
    const e = s.employees.find(x => x.id === p.assignee);
    if (!e || e.assign.kind !== 'ses' || e.assign.projectId !== p.id) return false;
  }
  const candIds = new Set(s.candidates.map(c => c.id));
  for (const t of s.tray) if (t.target && !empIds.has(t.target) && !projIds.has(t.target) && !(t.type === 'rareNews' && candIds.has(t.target))) return false;
  return true;
}
