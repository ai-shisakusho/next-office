import { CONFIG, MAN, PRESTIGE, REAL, YEARLY, pressureYears } from './config';
import type { ChallengeId, LegacyChar, Candidate, ContractOffer, Employee, Field, GameState, Grade, Looks, PolicyId, SesOffer, SesProject, Trait } from './types';
import { RngHolder, chance, pick, rfloat, rint } from './rng';
import { CLIENTS_CONTRACT, CLIENTS_SES, CONTRACT_TITLES, PITCH, makeName, makeQuote } from './names';
import { buildTray, rareNews } from './events';
import { note } from './util';
import { initPersonal } from './story';
import { rareCandidate } from './cast';

export const SAVE_VERSION = 1;

export function uid(s: GameState, p: string) { return `${p}${s.nextId++}`; }

export function makeLooks(h: RngHolder): Looks {
  return { skin: rint(h, 0, 3), hair: rint(h, 0, 5), hairStyle: rint(h, 0, 3), shirt: rint(h, 0, 7) };
}

function emp(s: GameState, used: Set<string>, grade: Grade, field: Field, trait: Trait, salaryMan: number, tech: number, up: number, ai: number, lead: number, coach: number): Employee {
  return {
    id: uid(s, 'e'), name: makeName(s, used), grade, field, trait, salary: salaryMan * MAN,
    tech, upstream: up, ai, lead, coach, sat: rint(s, 62, 72), fatigue: rint(s, 15, 30), growth: Math.round(rfloat(s, 0.85, 1.2) * 100) / 100,
    assign: { kind: 'idle' }, mentorOf: null, warned: false, joined: 0, sesMonths: rint(s, 3, 10),
    looks: makeLooks(s), milestones: [], quote: '', startTech: tech,
    wish: 'grow', wishDone: false, style: 'practice', styleKnown: false, story: [], titles: [], memo: {}, say: null, cert: grade === 'senior' ? 1 : 0, vacation: false, rank: 'none', mastery: null,
  } as Employee;
}

export interface StartOpts { challenge?: ChallengeId; prestigeLv?: number; realGrowth?: boolean; lessons?: boolean }

export function newGame(company: string, seed: number, policy: PolicyId = 'stable', legacy: LegacyChar[] = [], opts: StartOpts = {}): GameState {
  const challenge = opts.challenge ?? 'normal';
  const lv = Math.max(0, Math.min(PRESTIGE.names.length - 1, opts.prestigeLv ?? 0));
  const cash = (challenge === 'cliff' ? 500 * MAN : challenge === 'rookies' ? 1500 * MAN : CONFIG.startCash) + lv * PRESTIGE.cashPerLv + (opts.realGrowth ? REAL.extraCash : 0);
  const s: GameState = {
    version: SAVE_VERSION, seed, rng: seed | 0, company: company || 'ネクスト開発',
    month: 0, year: 1, challenge, realGrowth: !!opts.realGrowth, lessons: !!opts.lessons, yearStartCash: cash, yearLog: [],
    cash, trust: CONFIG.startTrust + lv * PRESTIGE.trustPerLv, seats: CONFIG.seats[0], officeLevel: 0,
    aiTool: false, standards: 0, security: 0, policy, policyHistory: [{ month: 0, policy }],
    employees: [], projects: [], offers: [], candidates: [], hired: [], accepted: [], pipeline: [], legacyPool: legacy.slice(0, 12), tray: [], history: [], pendingCosts: [], notes: [], bonusRevenue: 0,
    completed: 0, completedValue: 0, clientRevenue: {}, incidents: 0, departed: [], flags: {}, nextId: 1, over: null,
  };
  if (lv) s.flags.prestigeLv = lv;
  const used = new Set<string>();
  const mk = (who: Employee, client: string, field: Field, minTech: number, rateMan: number, toRenew: number): SesProject => {
    const p: SesProject = { id: uid(s, 'p'), kind: 'ses', client, field, minTech, rate: rateMan * MAN, renewEvery: CONFIG.ses.renewEvery, monthsToRenew: toRenew, clientSat: rint(s, 62, 72), assignee: who.id, months: who.sesMonths };
    who.assign = { kind: 'ses', projectId: p.id };
    return p;
  };
  const cl = [...CLIENTS_SES];
  const client = () => cl.splice(rint(s, 0, cl.length - 1), 1)[0];

  if (challenge === 'rookies') {
    const traits: Trait[] = ['tech', 'stable', 'leader', 'teacher', pick(s, ['tech', 'stable', 'leader', 'teacher'] as Trait[])];
    traits.forEach((t, i) => { const e = emp(s, used, 'junior', i % 2 ? 'biz' : 'web', t, 23, rint(s, 22, 32), rint(s, 8, 18), rint(s, 15, 45), rint(s, 5, 15) + (t === 'leader' ? 10 : 0), rint(s, 10, 20) + (t === 'teacher' ? 10 : 0)); e.sesMonths = 0; s.employees.push(e); });
  } else if (challenge === 'elite') {
    const a = emp(s, used, 'senior', 'biz', 'teacher', 56, 82, 72, 35, 55, 75);
    const b = emp(s, used, 'senior', 'web', 'leader', 58, 78, 70, 45, 75, 50);
    const c = emp(s, used, 'mid', 'web', 'tech', 44, 64, 40, 60, 30, 30);
    s.employees.push(a, b, c);
    s.projects.push(mk(a, client(), 'biz', 70, 98, 2));
    b.sesMonths = 0; c.sesMonths = 0;
  } else {
    const a = emp(s, used, 'senior', 'biz', 'teacher', 55, 80, 70, 30, 55, 75);
    const b = emp(s, used, 'mid', 'biz', 'stable', 40, 58, 40, 35, 30, 45);
    const c = emp(s, used, 'mid', 'web', 'leader', 38, 52, 45, 45, 50, 35);
    const d = emp(s, used, 'junior', 'web', 'tech', 24, 28, 10, 40, 10, 15);
    const e = emp(s, used, 'junior', 'biz', 'stable', 24, 25, 15, 20, 8, 20);
    d.sesMonths = 0; e.sesMonths = 0;
    s.employees.push(a, b, c, d, e);
    if (challenge === 'noSes') { for (const x of [a, b, c]) x.sesMonths = 0; }
    else {
      s.projects.push(mk(a, client(), 'biz', 70, 95, 2));
      s.projects.push(mk(b, client(), 'biz', 50, 80, 3));
      s.projects.push(mk(c, client(), 'web', 48, 75, 1));
    }
  }

  for (const x of s.employees) { initPersonal(s, x); x.memo.joinTech = Math.round(x.tech); x.story = [{ m: 0, y: 1, t: x.grade === 'junior' ? '新人として新年度を迎えた' : 'チームの一員として新年度を迎えた' }]; x.quote = makeQuote(s, x); }
  genMonthly(s);
  return s;
}

// ---- 毎月の案件・候補者の生成 ----
export function genSesOffer(s: GameState, tier?: Grade): SesOffer {
  const t = tier ?? (pick(s, ['junior', 'junior', 'mid', 'mid', 'senior'] as Grade[]));
  const [lo, hi] = CONFIG.ses.rate[t];
  const minTech = t === 'junior' ? rint(s, 35, 42) : t === 'mid' ? rint(s, 48, 62) : rint(s, 70, 80);
  let rate = rint(s, lo, hi) + Math.round((s.trust - 55) / 10);
  if (s.month >= 6 && t === 'junior' && s.flags.aiWave) rate -= 3; // AI普及で下位案件の単価が下がる
  if (t !== 'senior') rate -= Math.round(pressureYears(s) * YEARLY.sesRateDrop / MAN); // 年々、若手・中堅向けの単価は下がっていく
  const used = new Set(s.projects.filter(p => p.kind === 'ses').map(p => p.client));
  const free = CLIENTS_SES.filter(c => !used.has(c));
  return { id: uid(s, 'o'), kind: 'ses', client: pick(s, free.length ? free : CLIENTS_SES), field: pick(s, ['biz', 'web'] as Field[]), minTech, rate: rate * MAN, expires: 1 };
}

export function genContractOffer(s: GameState, premium = false): ContractOffer {
  const field = pick(s, ['biz', 'web'] as Field[]);
  const difficulty = Math.min(95, (premium ? rint(s, 70, 78) : rint(s, 30, 62) + Math.round((s.trust - 55) / 5)) + Math.round(pressureYears(s) * YEARLY.difficulty));
  const required = premium ? rint(s, 8, 10) * 100 : rint(s, 3, 6) * 100 + (difficulty > 50 ? 100 : 0);
  const priceMan = Math.round((required * (0.9 + difficulty / 150) * (premium ? 1.25 : 1) * CONFIG.contractPriceFactor) / 10) * 10;
  const deadline = Math.ceil(required / (premium ? 230 : 160)) + 1;
  return { id: uid(s, 'o'), kind: 'contract', client: pick(s, CLIENTS_CONTRACT), title: pick(s, CONTRACT_TITLES[field]), field, difficulty, price: priceMan * MAN, required, deadline, expires: 1, premium };
}

export function genBigTeamOffer(s: GameState): ContractOffer {
  const o = genContractOffer(s, true);
  const required = Math.round(o.required * 1.6 / 100) * 100;
  return { ...o, title: `${o.title}（大規模）`, required, price: Math.round(o.price * 1.6 / MAN / 10) * 10 * MAN, deadline: Math.ceil(required / 300) + 1, expires: 2, needLead: Math.min(70, 50 + 5 * (s.year - 2)) };
}

export function genCandidate(s: GameState, grade?: Grade): Candidate {
  const g = grade ?? pick(s, ['junior', 'junior', 'mid', 'senior'] as Grade[]);
  const c = CONFIG.hire[g];
  const trait = pick(s, ['tech', 'stable', 'leader', 'teacher'] as Trait[]);
  const used = new Set([...s.employees.map(e => e.name), ...s.candidates.map(c => c.name)]);
  const tech = g === 'junior' ? rint(s, 20, 34) : g === 'mid' ? rint(s, 50, 62) : rint(s, 72, 82);
  return {
    id: uid(s, 'c'), name: makeName(s, used), grade: g, field: pick(s, ['biz', 'web'] as Field[]), trait,
    salary: rint(s, c.salary[0], c.salary[1]) * MAN, hireCost: c.cost * MAN,
    tech, upstream: Math.max(5, tech - rint(s, 10, 25)), ai: rint(s, 15, trait === 'tech' ? 65 : 45),
    lead: Math.min(90, (g === 'junior' ? rint(s, 5, 15) : g === 'mid' ? rint(s, 25, 45) : rint(s, 40, 65)) + (trait === 'leader' ? 15 : 0)),
    coach: Math.min(90, (g === 'junior' ? rint(s, 10, 20) : g === 'mid' ? rint(s, 25, 45) : rint(s, 40, 70)) + (trait === 'teacher' ? 15 : 0)),
    growth: Math.round(rfloat(s, g === 'junior' ? 0.95 : 0.8, g === 'junior' ? 1.25 : 1.1) * 100) / 100,
    looks: makeLooks(s), pitch: pick(s, PITCH[trait]),
  };
}

/** 先の予定（予告案件）を追加する。source は「どこからの話か」 */
export function addPipeline(s: GameState, ahead: number, client?: string, source?: string) {
  const sesFriends = s.projects.filter(p => p.kind === 'ses' && p.clientSat >= 70).map(p => p.client);
  const c = client ?? (sesFriends.length && chance(s, 0.6) ? pick(s, sesFriends) : pick(s, CLIENTS_CONTRACT));
  const o = genContractOffer(s, chance(s, 0.35));
  const arrives = Math.min(CONFIG.months - 2, s.month + ahead);
  if (arrives <= s.month) return;
  s.pipeline.push({ id: uid(s, 'f'), client: c, title: o.title, field: o.field, difficulty: o.difficulty, price: Math.round(o.price * 1.05 / (10 * MAN)) * 10 * MAN, required: o.required, deadline: o.deadline, arrives, source: source ?? (sesFriends.includes(c) ? '常駐先からの相談' : '取引先のうわさ') });
}

export function genMonthly(s: GameState) {
  const keep = s.offers.filter(o => o.expires > 1).map(o => ({ ...o, expires: o.expires - 1 }));
  s.offers = [...keep, ...(s.challenge === 'noSes' ? [genContractOffer(s)] : [genSesOffer(s), genSesOffer(s)]), genContractOffer(s)];
  if (chance(s, 0.6)) s.offers.push(genContractOffer(s));
  // 2年目から：リーダーが率いるチームにしか任せられない大型案件（次のリーダーを育てる理由）
  if (s.year >= 2 && s.month <= 8 && chance(s, 0.35) && !s.offers.some(o => o.kind === 'contract' && o.needLead)) s.offers.push(genBigTeamOffer(s));
  // 予告していた案件が届く
  for (const p of s.pipeline.filter(x => x.arrives <= s.month)) {
    s.offers.push({ id: uid(s, 'o'), kind: 'contract', client: p.client, title: p.title, field: p.field, difficulty: p.difficulty, price: p.price, required: p.required, deadline: p.deadline, expires: 2, premium: true });
    note(s, '📨', `予告されていた「${p.title}」（${p.client}）の正式な依頼が届いた`);
  }
  s.pipeline = s.pipeline.filter(x => x.arrives > s.month);
  // 信頼している顧客から、先の案件の予告が来る
  if (s.pipeline.length < CONFIG.pipelineMax && s.month <= 8 && chance(s, 0.25 + (s.trust - 55) / 120)) addPipeline(s, rint(s, 2, 3));
  const stay = s.candidates.filter(c => (c.stay ?? 0) > 1).map(c => ({ ...c, stay: (c.stay ?? 1) - 1 }));
  const rare = rareCandidate(s, uid(s, 'c'));
  s.candidates = [...stay, genCandidate(s, 'junior'), rare ?? genCandidate(s)];
  buildTray(s);
  const news = rare && rareNews(s, rare); if (news) s.tray.unshift(news);
}
