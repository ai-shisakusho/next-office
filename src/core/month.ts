import { CONFIG, MAN, REAL } from './config';
import type { ContractProject, Employee, GameState, MonthLog, SesProject } from './types';
import { chance, rint } from './rng';
import { absMonth, clamp, contractProjects, getEmp, getProject, note, sesProjects, teamOf } from './util';
import { effTech, isArriving } from './actions';
import { endSes } from './events';
import { genMonthly } from './init';
import { makeQuote } from './names';
import { specialQuote } from './cast';
import { checkMastery, companyAura } from './careers';
import { pickLessons } from './lessons';
import { addStory, afterQuote, dailyMoment, hintQuote, monthlyStory, onContractDone, recall, remember, styleMult } from './story';
import type { Highlight } from './types';
import { AFF_LABEL, affKey, affinity, aiMult, canTeachNow, completionResult, contractPoints, fatigueTier, leaderBonus, officeSupporter, qualityDelta, teamChemistry, teamLeader } from './team';
import { addPipeline } from './init';

const r1 = (v: number) => Math.round(v * 10) / 10;

const HL_ORDER: Record<Highlight['kind'], number> = { awaken: 0, wish: 1, grow: 2, bond: 3, done: 4 };
const STATS = ['tech', 'upstream', 'ai', 'lead', 'coach', 'sat', 'fatigue'] as const;

/** 今月この社員を指導できるメンター（指導される側が休養中・常駐中なら無し） */
function mentorOf(s: GameState, e: Employee) {
  if (e.assign.kind === 'rest' || e.assign.kind === 'ses') return undefined;
  return s.employees.find(m => m.mentorOf === e.id && canTeachNow(s, m));
}
const addClient = (s: GameState, client: string, amount: number) => { s.clientRevenue[client] = (s.clientRevenue[client] ?? 0) + amount; };

/** 月次締め。1回呼ぶと1か月進む。canAdvance が true の時だけ呼ぶこと。 */
export function advance(s: GameState): MonthLog | null {
  if (s.over || s.tray.length) return null;
  const C = CONFIG;
  const working = s.employees.filter(e => !isArriving(s, e));
  const before = new Map(s.employees.map(e => [e.id, { t: e.tech, u: e.upstream, a: e.ai, l: e.lead, c: e.coach }]));
  const teamInfo = new Map<string, { growth: number; chem: number; isLeader: boolean }>();
  const discover = (a: Employee, b: Employee) => {
    const k = affKey(a.id, b.id); if (s.flags[k]) return;
    s.flags[k] = 1; const v = affinity(s, a, b);
    if (v !== 0) note(s, v > 0 ? '💞' : '💢', `相性発見：${a.name}と${b.name}は「${AFF_LABEL[v].mark} ${AFF_LABEL[v].text}」`);
  };
  let revenue = s.bonusRevenue;
  const finished: Employee[] = []; // 今月受託を終えた社員（成長計算の後で待機に戻す）
  const hl: Highlight[] = []; // 今月のハイライト
  const endedTraining: string[] = [];

  // 1) SES売上と顧客満足
  for (const p of sesProjects(s)) {
    const e = getEmp(s, p.assignee); if (!e) continue;
    const pay = p.rate + e.cert * C.cert.sesBonus; // 資格手当
    revenue += pay; addClient(s, p.client, pay);
    const ft = fatigueTier(e);
    const d = clamp((effTech(e, p.field) - p.minTech) / 10, -3, 3) + (e.trait === 'stable' ? 1 : 0) - (ft === 'limit' ? 5 : ft === 'tired' ? 2 : 0) + (e.vacation ? C.vacation.clientSat : 0) + e.cert * 0.5 + (s.trust - 55) / 30 + e.upstream / 60 - 0.5 + rint(s, -2, 2);
    p.clientSat = clamp(p.clientSat + d + (e.titles.includes('rightHand') ? 1.5 : 0) + (e.mastery === 'guardian' ? 1 : 0));
    p.months++; p.monthsToRenew--; e.sesMonths++; remember(e, 'sesTotal');
  }

  // 2) 受託開発の進捗・品質
  for (const p of contractProjects(s)) {
    const team = teamOf(s, p.id).filter(e => !isArriving(s, e));
    if (!team.length) { note(s, '⏸️', `「${p.title}」に担当者がいない（進捗なし）`); }
    const leader = teamLeader(team), lb = leaderBonus(leader), chem = teamChemistry(s, team);
    const pts = contractPoints(s, p, team);
    const risk = team.reduce((a, e) => a + (aiMult(s, e) - 1) * 14, 0);
    for (const e of team) teamInfo.set(e.id, { growth: lb.growth, chem, isLeader: e === leader });
    for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) discover(team[i], team[j]);
    const remainingNeed = Math.max(0, p.required - p.progress);
    const crunch = team.length > 0 && p.deadline > 0 && remainingNeed / p.deadline > pts * 1.05;
    const dq = qualityDelta(s, p, team);
    p.progress += Math.round(pts);
    if (team.length) {
      const aiRisk = (risk / team.length) * (1 - C.invest.standardsRiskCut[s.standards]);
      p.quality = clamp(p.quality + dq + rint(s, -2, 2));
      for (const e of team) e.fatigue = clamp(e.fatigue + (crunch ? C.fatigue.crunch : 0) * (e.trait === 'stable' ? 1.3 : 1));
      if (aiRisk >= 2 && s.standards === 0 && p.quality < 70) note(s, '⚠️', `「${p.title}」：AI生成コードのレビュー不足で品質が低下（開発標準で軽減できる）`);
    }
    if (p.quality < 45 && chance(s, 0.35)) { p.progress = Math.max(0, p.progress - Math.round(p.required * 0.12)); note(s, '🔁', `「${p.title}」で手戻りが発生（品質 ${Math.round(p.quality)}）`); }
    p.deadline--;
    if (p.progress >= p.required) {
      const { amount, tier } = completionResult(p);
      revenue += amount; s.completed++; s.completedValue += amount; addClient(s, p.client, amount);
      s.trust = clamp(s.trust + tier.trust + (p.overdue ? -3 : 0));
      note(s, '🎊', `「${p.title}」が検収完了！ +${Math.round(amount / MAN)}万（品質 ${Math.round(p.quality)}・お客さん「${tier.label}」${p.overdue ? '・遅延あり' : ''}）`);
      if (tier.min >= 85) { addPipeline(s, 1 + (s.month >= 9 ? 0 : 1), p.client, '前回の仕事に満足した顧客から'); note(s, '💌', `${p.client}が大満足。次の案件の相談が来そう（案件タブの「先の予定」）`); }
      if (tier.min === 0) { s.flags.bugfix = (s.flags.bugfix ?? 0) + C.bugfixCost; team.forEach(e => (e.fatigue += 6)); note(s, '🐛', `「${p.title}」は納品後に不具合が多発。来月、対応費用（${Math.round(C.bugfixCost / MAN)}万）がかかる`); }
      for (const e of team) { if (!e.milestones.includes('はじめての受託完了')) e.milestones.push('はじめての受託完了'); e.sat = clamp(e.sat + 4); finished.push(e); }
      hl.push({ kind: 'done', id: team[0]?.id ?? '', title: '検収完了', text: `「${p.title}」+${Math.round(amount / MAN)}万（品質 ${Math.round(p.quality)}）` });
      onContractDone(s, p, team, leader, hl);
      p.progress = p.required; p.deadline = Math.max(p.deadline, 0); (p as ContractProject & { done?: boolean }).done = true;
    } else if (p.deadline <= 0) {
      if (!p.overdue) team.forEach(e => { remember(e, 'overdue'); remember(e, `overdue_${p.field}`); });
      p.overdue++; p.penalty = Math.min(C.contract.overduePenaltyMax, p.penalty + C.contract.overduePenaltyStep);
      s.trust = clamp(s.trust - 2);
      note(s, '⏰', `「${p.title}」が納期遅延（減額 ${Math.round(p.penalty * 100)}%・信頼 −2）`);
      if (p.overdue >= 4) {
        // 大幅な遅れで、お客さんから契約を打ち切られる
        s.trust = clamp(s.trust - 8);
        team.forEach(e => { e.sat = clamp(e.sat - 5); addStory(s, e, `「${p.title}」が遅れすぎて契約を打ち切られた`); remember(e, 'overdue'); });
        for (const e of s.employees) if (e.assign.kind === 'contract' && e.assign.projectId === p.id) e.assign = { kind: 'idle' };
        (p as ContractProject & { done?: boolean }).done = true;
        note(s, '💔', `「${p.title}」は納期を大幅に過ぎ、${p.client}から契約を打ち切られた（信頼 −8・入金なし）`);
      }
    }
  }

  // 2.5) お客さんからの打ち切り：満足（品質）が低いと、まず警告。翌月も低いままなら打ち切られる
  for (const p of [...s.projects]) {
    if ((p as ContractProject & { done?: boolean }).done) continue;
    const low = p.kind === 'ses' ? p.clientSat < C.cutoff.ses : p.quality < C.cutoff.contract;
    const ok2 = p.kind === 'ses' ? p.clientSat >= C.cutoff.sesOk : p.quality >= C.cutoff.contractOk;
    const k = `cw_${p.id}`;
    const name = p.kind === 'ses' ? p.client : `「${p.title}」の${p.client}`;
    if (low && !s.flags[k]) {
      s.flags[k] = 1;
      note(s, '⚠️', p.kind === 'ses'
        ? `${p.client}から「このままでは契約を打ち切らざるをえない」と連絡（顧客満足 ${Math.round(p.clientSat)}）。来月までに立て直さないと打ち切られます`
        : `${name}から「品質に不安がある。このままなら契約を見直す」と連絡（品質 ${Math.round(p.quality)}）。来月までに品質を上げないと打ち切られます`);
    } else if (low && s.flags[k]) {
      delete s.flags[k];
      s.trust = clamp(s.trust - (p.kind === 'ses' ? 3 : 5));
      if (p.kind === 'ses') {
        const e = getEmp(s, p.assignee);
        if (e) { e.sat = clamp(e.sat - 4); addStory(s, e, `${p.client}から契約を打ち切られた`); }
        endSes(s, p);
        note(s, '💔', `${p.client}から契約を打ち切られた（顧客信頼 −3）。${e?.name ?? ''}が帰社`);
      } else {
        const team = teamOf(s, p.id);
        team.forEach(e => { e.sat = clamp(e.sat - 5); addStory(s, e, `「${p.title}」の品質が届かず、契約を打ち切られた`); });
        for (const e of team) e.assign = { kind: 'idle' };
        s.projects = s.projects.filter(q => q.id !== p.id);
        note(s, '💔', `${name}から契約を打ち切られた（品質 ${Math.round(p.quality)}・顧客信頼 −5・入金なし）`);
      }
    } else if (s.flags[k] && ok2) { delete s.flags[k]; note(s, '😮‍💨', `${name}との関係を立て直した。打ち切りの心配はなくなった`); }
  }

  // 3) 成長・疲労・満足
  let trainees = 0, certStudents = 0;
  const sup = officeSupporter(s);
  let supported = 0;
  for (const e of working) {
    const dim = (v: number) => C.diminish(v);
    const base = e.growth * (e.grade === 'junior' ? C.juniorGrowthBonus : 1);
    const a = e.assign;
    let dF = 0, dS = (60 - e.sat) * 0.05;
    if (a.kind === 'training') {
      trainees++; e.memo.lastTrain = absMonth(s);
      if (!e.memo.trainedOnce && a.course !== 'cert') { remember(e, 'trainedOnce'); addStory(s, e, `${({ tech: '技術', upstream: '上流・マネジメント', ai: 'AI活用', cert: '' } as const)[a.course]}研修を受けた`); if (s.month <= 2) remember(e, 'trainedEarly'); }
      if (a.course === 'cert') {
        trainees--; certStudents++;
        const lv = Math.min(2, e.cert), req = C.cert.req[lv];
        const pass = e.cert < 3 && chance(s, clamp(0.5 + (e.tech - req) / 30, 0.1, 0.92));
        if (pass) {
          e.cert++; e.tech += C.cert.tech; e.sat = clamp(e.sat + 8);
          addStory(s, e, `${C.cert.names[lv]}に合格`); note(s, '📜', `${e.name}が${C.cert.names[lv]}に合格！（技術 +${C.cert.tech}、常駐すると資格手当 +${Math.round(C.cert.sesBonus / MAN)}万/月）`);
          hl.push({ kind: 'grow', id: e.id, title: '資格取得', text: `${e.name}が${C.cert.names[lv]}に合格した`, quote: '勉強した甲斐がありました！' });
          e.assign = { kind: 'idle' };
        } else { e.tech += 1; note(s, '📝', `${e.name}は${C.cert.names[lv]}に惜しくも不合格（技術 +1）。次こそ！`); remember(e, 'certFail'); }
      }
      const st = styleMult(s, e, 'study');
      if (a.course === 'tech') e.tech += rint(s, ...C.training.techGain as [number, number]) * base * dim(e.tech) * (e.trait === 'tech' ? 1.4 : 1) * st;
      if (a.course === 'upstream') { e.upstream += rint(s, ...C.training.upGain as [number, number]) * e.growth * dim(e.upstream) * (e.trait === 'leader' ? 1.3 : 1) * st; e.lead += rint(s, 3, 5) * e.growth * dim(e.lead) * (e.trait === 'leader' ? 1.3 : 1); }
      if (a.course === 'ai') e.ai += rint(s, ...C.training.aiGain as [number, number]) * e.growth * dim(e.ai) * (e.trait === 'tech' ? 1.4 : 1) * st;
      dF = C.fatigue.training; dS += e.trait === 'tech' ? 5 : 3;
    } else if (a.kind === 'ses') {
      e.tech += rint(s, ...C.ojt.ses as [number, number]) * base * dim(e.tech) * 0.8 * styleMult(s, e, 'practice');
      e.upstream += 0.5 * dim(e.upstream);
      dF = e.trait === 'stable' ? C.fatigue.sesStable : C.fatigue.ses;
      if (e.trait === 'stable') dS += 1;
      if (e.trait === 'tech' && e.sesMonths >= 6) dS -= 2;
    } else if (a.kind === 'contract') {
      const ti = teamInfo.get(e.id) ?? { growth: 0, chem: 0, isLeader: false };
      const cp = s.projects.find(x => x.id === a.projectId) as ContractProject | undefined;
      const duty = ti.isLeader || (!!cp && cp.difficulty > e.tech) ? styleMult(s, e, 'duty') : 1;
      e.tech += rint(s, ...C.ojt.contract as [number, number]) * base * dim(e.tech) * (1 + ti.growth) * styleMult(s, e, 'practice') * duty;
      e.upstream += rint(s, 1, 2) * (e.trait === 'leader' ? 1.8 : 1) * dim(e.upstream) * (1 + ti.growth);
      e.lead += (ti.isLeader ? rint(s, 2, 3) * (e.trait === 'leader' ? 1.5 : 1) : 0.4) * dim(e.lead);
      dS += ti.chem + (ti.isLeader && e.trait === 'leader' ? 2 : 0);
      if (s.aiTool) e.ai += 1.5 * dim(e.ai) * (e.trait === 'tech' ? 1.4 : 1);
      dF = C.fatigue.contract * (e.trait === 'stable' ? 1.3 : 1);
    } else if (a.kind === 'internal') {
      e.tech += 0.8 * base * dim(e.tech); e.ai += s.aiTool ? 1 : 0; dF = C.fatigue.internal;
    } else if (a.kind === 'rest') { dF = C.fatigue.rest; dS += 2; }
    else { dF = C.fatigue.idle; dS -= e.trait === 'leader' ? 4 : 2; }

    // 現場サポート：社内に指導力の高い先輩がいると、新人が少し伸びる
    if (sup && sup.id !== e.id && e.grade === 'junior' && a.kind !== 'ses' && a.kind !== 'rest') {
      e.tech += rint(s, 1, 2) * (sup.coach / 100) * (sup.mastery === 'sensei' ? 2 : 1) * e.growth * dim(e.tech) * styleMult(s, e, 'pair'); supported++;
    }
    const mentor = mentorOf(s, e);
    if (mentor) {
      const af = affinity(s, mentor, e); discover(mentor, e);
      e.tech += rint(s, ...C.ojt.mentor as [number, number]) * (0.6 + mentor.coach / 100) * (mentor.trait === 'teacher' ? 1.3 : 1) * (mentor.titles.includes('master') ? 1.3 : 1) * (1 + 0.15 * af) * e.growth * dim(e.tech) * styleMult(s, e, 'pair');
      const mk = `mm_${mentor.id}_${e.id}`; s.flags[mk] = (s.flags[mk] ?? 0) + 1;
      if (s.flags[mk] === 1) { addStory(s, e, `${mentor.name.split(' ')[0]}さんと師弟関係に`); addStory(s, mentor, `${e.name.split(' ')[0]}さんのメンターになった`); remember(e, 'mentored'); }
      e.sat = clamp(e.sat + af);
      mentor.coach += rint(s, 1, 2) * (mentor.trait === 'teacher' ? 1.4 : 1) * dim(mentor.coach);
      mentor.upstream += 0.8 * dim(mentor.upstream);
      mentor.fatigue += 2;
      if (mentor.trait === 'teacher') mentor.sat = clamp(mentor.sat + 3);
      if (!e.milestones.includes(`${mentor.name}に師事`)) e.milestones.push(`${mentor.name}に師事`);
    }
    if (e.trait === 'teacher' && e.grade !== 'junior' && !e.mentorOf) dS -= 0.5;
    if (e.vacation) { dF += C.vacation.fatigue; dS += C.vacation.sat; }
    if (fatigueTier(e) === 'tired') dS -= 3;
    if (fatigueTier(e) === 'limit') dS -= 6;
    e.fatigue = clamp(e.fatigue + dF);
    e.sat = clamp(e.sat + dS);
    const b = before.get(e.id)!;
    if (e.tech - b.t >= 5) e.sat = clamp(e.sat + 2);
  }

  if (sup && supported) { sup.coach = clamp(r1(sup.coach + 0.6 * C.diminish(sup.coach))); note(s, '🤝', `現場サポート：${sup.name}が新人${supported}名を見守った（新人の成長アップ）`); }

  // 3.5) たまに起きるラッキー
  for (const e of working) {
    const k = e.assign.kind === 'rest' ? 'rest' : e.assign.kind;
    if (!chance(s, C.luck[k] ?? 0)) continue;
    const n = e.name;
    if (k === 'training') { e.tech = clamp(e.tech + 4); e.ai = clamp(e.ai + 2); note(s, '✨', `ラッキー！${n}が研修中にひらめいた（技術 +4・AI +2）`); }
    else if (k === 'internal') { s.pendingCosts.push({ label: '業務改善で節約', amount: -10 * MAN }); note(s, '✨', `ラッキー！${n}の業務改善で経費が10万円浮いた`); }
    else if (k === 'contract') { const p = getProject(s, (e.assign as { projectId: string }).projectId) as ContractProject | undefined; if (p) p.quality = clamp(p.quality + 8); s.trust = clamp(s.trust + 2); note(s, '✨', `ラッキー！${n}の提案にお客さんが大喜び（品質 +8・信頼 +2）`); }
    else if (k === 'ses') { const p = getProject(s, (e.assign as { projectId: string }).projectId) as SesProject | undefined; if (p) p.clientSat = clamp(p.clientSat + 10); e.tech = clamp(e.tech + 2); note(s, '✨', `ラッキー！${n}が常駐先で頼りにされた（顧客満足 +10・技術 +2）`); }
    else if (k === 'rest') { e.sat = clamp(e.sat + 8); e.fatigue = clamp(e.fatigue - 8); note(s, '✨', `ラッキー！${n}は休暇で旅行に行き、元気いっぱい（満足 +8）`); }
    else if (k === 'idle') { e.tech = clamp(e.tech + 3); note(s, '✨', `ラッキー！${n}が空き時間に自習して技術 +3`); }
  }
  for (const m of working) {
    const t0 = canTeachNow(s, m) ? getEmp(s, m.mentorOf) : null;
    const t = t0 && mentorOf(s, t0)?.id === m.id ? t0 : null;
    if (t && chance(s, C.luck.mentor)) { t.tech = clamp(t.tech + 3); t.sat = clamp(t.sat + 5); m.sat = clamp(m.sat + 5); note(s, '✨', `ラッキー！${m.name}と${t.name}の師弟コンビが息ぴったり（${t.name}の技術 +3）`); }
  }

  // 限界まで疲れていると、体調を崩すことがある
  for (const e of working) {
    if (e.fatigue < C.fatigueTier.limit || e.assign.kind === 'rest' || !chance(s, C.fatigueTier.sickChance)) continue;
    e.fatigue -= 20; e.sat = clamp(e.sat - 4);
    if (e.assign.kind === 'ses') { const p = getProject(s, e.assign.projectId) as SesProject | undefined; if (p) p.clientSat = clamp(p.clientSat - 8); }
    if (e.assign.kind === 'contract') { const p = getProject(s, e.assign.projectId) as ContractProject | undefined; if (p && !(p as ContractProject & { done?: boolean }).done) { p.progress = Math.max(0, p.progress - 20); p.quality = clamp(p.quality - 3); } }
    note(s, '🤒', `${e.name}が疲れから体調を崩し、数日休んだ（休暇を取らせると防げる）`);
  }
  dailyMoment(s);

  // 3.9) 能力値の確定（全員の処理が終わってから丸め・上限補正）と、担当の後片付け
  // おまけ：リアル成長モードでは、今月伸びた分を約1/5にする（疲労・満足はそのまま）
  if (s.realGrowth) for (const e of s.employees) {
    const b = before.get(e.id); if (!b) continue;
    const pairs: [keyof typeof b, 'tech' | 'upstream' | 'ai' | 'lead' | 'coach'][] = [['t', 'tech'], ['u', 'upstream'], ['a', 'ai'], ['l', 'lead'], ['c', 'coach']];
    for (const [bk, k] of pairs) { const d = e[k] - b[bk]; if (d > 0) e[k] = b[bk] + d * REAL.growthScale; }
  }
  for (const e of s.employees) for (const k of STATS) e[k] = clamp(r1(e[k]));
  for (const e of s.employees) if (e.milestones.length > 30) e.milestones.splice(1, e.milestones.length - 30); // 保存データの上限（最初の記録は残す）
  for (const e of finished) if (e.assign.kind === 'contract') e.assign = { kind: 'idle' };
  for (const e of working) {
    if (e.assign.kind === 'rest') e.assign = { kind: 'idle' };
    // 研修は1か月で終わる（続けたいときは、もう一度研修に入れる）
    if (e.assign.kind === 'training') { e.assign = { kind: 'idle' }; endedTraining.push(e.name.split(' ')[1] ?? e.name); }
    e.vacation = false;
  }
  if (endedTraining.length) note(s, '🎓', `${endedTraining.join('・')}さんの研修が終わり、待機に戻った（次の担当を決めましょう）`);
  s.projects = s.projects.filter(p => !(p.kind === 'contract' && (p as ContractProject & { done?: boolean }).done));

  // 4) 費用
  const labor = Math.round(working.reduce((x, e) => x + e.salary, 0) * C.laborFactor);
  const office = C.officeFixed[s.officeLevel];
  const training = trainees * C.training.cost + certStudents * C.cert.cost;
  const aiRun = s.aiTool ? s.employees.length * C.invest.aiToolPerHead : 0;
  const oneOff = s.pendingCosts.reduce((x, c) => x + c.amount, 0);
  const cost = labor + office + training + aiRun + oneOff;
  s.cash += revenue - cost;

  // 5) 退職・前兆・昇格
  for (const e of [...s.employees]) {
    if (isArriving(s, e)) continue;
    let reason = '';
    if (s.flags[`quit_${e.id}`]) reason = '他社へ転職';
    else if (e.sat <= 22 && s.flags[`warn_${e.id}`] !== undefined && s.flags[`warn_${e.id}`] < absMonth(s) && chance(s, C.quitChance)) reason = e.fatigue >= 70 ? '疲れ切ってしまった' : '会社に不満があった';
    if (reason) { quit(s, e, reason); continue; }
    if (!e.warned && (e.fatigue >= C.warnFatigue || e.sat <= C.warnSat)) { e.warned = true; s.flags[`warn_${e.id}`] = absMonth(s); note(s, '💭', `${e.name}の様子が少し気になる（来月 面談）`); }
    else if (e.sat >= C.warnSat + 20 && e.fatigue <= C.warnFatigue - 20) delete s.flags[`warn_${e.id}`];
    const g = e.grade;
    const up = g === 'junior' && e.tech >= C.gradeUp.mid ? 'mid' : g === 'mid' && e.tech >= C.gradeUp.senior ? 'senior' : null;
    if (up) {
      const label = up === 'mid' ? '中堅' : '上級';
      e.grade = up; s.flags[`promo_${e.id}`] = 1; if (s.employees.some(m => (s.flags[`mm_${m.id}_${e.id}`] ?? 0) >= 2)) s.flags.yr_mentee = (s.flags.yr_mentee ?? 0) + 1; /* 後輩の育成実績 */ e.milestones.push(`${label}に成長`);
      if (up === 'mid') for (const m of s.employees) if ((s.flags[`mm_${m.id}_${e.id}`] ?? 0) >= 2) remember(m, 'nurtured');
      addStory(s, e, `${label}エンジニアに成長`); note(s, '🌟', `${e.name}が${label}エンジニアに成長！`);
      e.say = e.say ?? recall(s, e);
      hl.push({ kind: 'grow', id: e.id, title: `${label}に成長`, text: `${e.name}が${label}エンジニアになった（技術 ${Math.round(e.tech)}）`, quote: e.say ?? undefined });
    }
  }

  monthlyStory(s, hl);
  checkMastery(s, hl);
  companyAura(s);

  // 6) ひとことと記録（特別なひとこと → 覚醒のヒント → ふだんの発言 の順）
  for (const e of s.employees) {
    e.quote = isArriving(s, e) && e.joined === absMonth(s) + 1 ? 'よろしくお願いします！' : e.say ?? specialQuote(s, e) ?? hintQuote(s, e) ?? afterQuote(s, e) ?? makeQuote(s, e);
    e.say = null;
  }
  const log: MonthLog = {
    month: s.month, year: s.year, revenue, cost, profit: revenue - cost, cash: s.cash, trust: s.trust,
    avgTech: s.employees.length ? s.employees.reduce((a, e) => a + e.tech, 0) / s.employees.length : 0,
    headcount: s.employees.length,
    lines: [
      ...s.notes,
      ...(training ? [{ icon: '📖', text: `研修・資格の勉強 ${trainees + certStudents}名（費用 ${Math.round(training / MAN)}万・この月の売上は無し）` }] : []),
    ],
    growth: s.employees.filter(e => before.has(e.id)).map(e => { const b = before.get(e.id)!; return { id: e.id, name: e.name, dTech: r1(e.tech - b.t), dUp: r1(e.upstream - b.u), dAi: r1(e.ai - b.a), dLead: r1(e.lead - b.l), dCoach: r1(e.coach - b.c) }; }),
    quotes: s.employees.map(e => ({ id: e.id, quote: e.quote })),
    highlights: hl.filter(h => h.id).sort((a, b) => HL_ORDER[a.kind] - HL_ORDER[b.kind]).slice(0, 6),
  };
  const ls = pickLessons(s, log); if (ls.length) log.lessons = ls;
  (log as MonthLog & { breakdown?: unknown }).breakdown = { labor, office, training, aiRun, oneOff: s.pendingCosts.slice() };
  s.history.push(log);

  // 7) 次の月へ
  s.notes = []; s.pendingCosts = []; s.bonusRevenue = 0; s.hired = []; s.accepted = [];
  if (s.flags.bugfix) { s.pendingCosts.push({ label: '納品後の不具合対応', amount: s.flags.bugfix }); delete s.flags.bugfix; }
  s.month++;
  if (s.cash < 0) s.over = { reason: 'bankrupt' };
  else if (s.month >= C.months) s.over = { reason: 'end' };
  if (!s.over) genMonthly(s);
  return log;
}

function quit(s: GameState, e: Employee, reason: string) {
  if (e.assign.kind === 'ses') {
    const p = getProject(s, e.assign.projectId) as SesProject;
    if (p) { endSes(s, p); s.trust = clamp(s.trust - 4); }
  }
  s.employees.forEach(m => { if (m.mentorOf === e.id) m.mentorOf = null; });
  s.employees = s.employees.filter(x => x.id !== e.id);
  delete s.flags[`quit_${e.id}`]; delete s.flags[`warn_${e.id}`];
  s.departed.push({ name: e.name, reason, month: s.month });
  note(s, '😢', `${e.name}が退職した（${reason}）`);
}

export type { ContractProject };
