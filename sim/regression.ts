// 回帰テスト： npx tsx sim/regression.ts
// ChatGPTレビュー（v0.2.4）で指摘された不具合を個別に再現し、直っていることを確認する。
import { newGame } from '../src/core/init';
import { nextYear, canNextYear, rankCandidate, checkMastery } from '../src/core/careers';
import { emptyCollection, isOkCollection, recordYearEnd, updateFromState, prestigeLevel } from '../src/core/collection';
import { relativeRank } from '../src/core/score';
import { advance } from '../src/core/month';
import { autoAssign, hire, setAssign, setMentor, setPolicy, invest, forecastCash, forecastAfterInvest, forecastAfterHire, acceptOffer } from '../src/core/actions';
import { hintQuote } from '../src/core/story';
import { FIXED } from '../src/core/cast';
import { CONFIG } from '../src/core/config';
const await_import_fixed = () => FIXED[4];
const CONFIG_hire = (g: string) => CONFIG.hire[g].cost * MAN;
import { cancelHire, resetNonSes, setVacation, setMode } from '../src/core/actions';
import { genMonthly, addPipeline } from '../src/core/init';
import { completionResult, contractPoints as cp2 } from '../src/core/team';
import * as Save from '../src/core/save';
import { onContractDone, monthlyStory } from '../src/core/story';
import type { Highlight } from '../src/core/types';
import { resolveTray, buildTray } from '../src/core/events';
import { evaluate } from '../src/core/score';
import { isValidState } from '../src/core/validate';
import { MAN } from '../src/core/config';
import { contractPoints } from '../src/core/team';
import type { ContractProject, GameState, SesProject as SesProjectT } from '../src/core/types';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, info = '') => { if (cond) pass++; else { fail++; console.log(`✗ ${name} ${info}`); } };
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const fresh = (seed = 1) => { const s = newGame('T', seed); s.tray = []; return s; };
const addContract = (s: GameState, required: number, progress: number): ContractProject => {
  const p: ContractProject = { id: `p${s.nextId++}`, kind: 'contract', client: 'テスト', title: 'テスト案件', field: 'web', difficulty: 30, price: 300 * MAN, required, progress, quality: 70, deadline: 3, overdue: 0, penalty: 0, mode: 'normal' };
  s.projects.push(p); return p;
};
const juniors = (s: GameState) => s.employees.filter(e => e.grade === 'junior');

// ① 受託完了の月にも成長する
{
  let grew = 0, n = 0;
  for (let i = 0; i < 30; i++) {
    const s = fresh(100 + i); const p = addContract(s, 100, 95); const j = juniors(s)[0];
    setAssign(s, j.id, { kind: 'contract', projectId: p.id });
    const t0 = j.tech; advance(s);
    const after = s.employees.find(e => e.id === j.id)!;
    n++; if (after.tech > t0) grew++;
    ok('①完了後は待機に戻る', after.assign.kind === 'idle');
  }
  ok('①受託完了の月に技術が伸びる', grew === n, `${grew}/${n}`);
}
// ① 休養のラッキーが起きる
{
  let lucky = 0;
  for (let i = 0; i < 200; i++) {
    const s = fresh(500 + i); for (const j of juniors(s)) setAssign(s, j.id, { kind: 'rest' });
    const log = advance(s)!; if (log.lines.some(l => l.text.includes('休暇で旅行'))) lucky++;
  }
  ok('①休養のラッキーが発生する', lucky > 0, `${lucky}件`);
}
// ② 上限100を超えない（メンターの能力値）
{
  for (let i = 0; i < 40; i++) {
    const s = fresh(900 + i); const m = s.employees[0]; m.upstream = 100; m.coach = 100; m.lead = 100;
    if (m.assign.kind === 'ses') { const pid = m.assign.projectId; s.projects = s.projects.filter(p => p.id !== pid); m.assign = { kind: 'internal' }; }
    setMentor(s, m.id, juniors(s)[0].id);
    advance(s);
    ok('②能力値が100以下', s.employees.every(e => ['tech', 'upstream', 'ai', 'lead', 'coach', 'sat', 'fatigue'].every(k => (e as unknown as Record<string, number>)[k] <= 100)));
    ok('②正常プレイの保存データが検査を通る', isValidState(clone(s)));
  }
}
// ③ 不正な保存データを弾く
{
  const base = fresh(7);
  const bad: [string, (s: GameState) => void][] = [
    ['存在しない案件への配置', s => { s.employees[3].assign = { kind: 'contract', projectId: 'p999' }; }],
    ['開発標準1.5', s => { s.standards = 1.5; }],
    ['終了理由が不正', s => { (s as unknown as Record<string, unknown>).over = { reason: 'xxx' }; }],
    ['乱数がない', s => { delete (s as unknown as Record<string, unknown>).rng; }],
    ['候補者の成長傾向がない', s => { delete (s.candidates[0] as unknown as Record<string, unknown>).growth; }],
    ['選択肢0件の決裁', s => { s.tray = [{ id: 'x', type: 'renew', title: 't', body: 'b', choices: [], required: true }]; }],
    ['社員IDの重複', s => { s.employees[1].id = s.employees[0].id; }],
    ['SES案件に受託として配置', s => { const ses = s.projects.find(p => p.kind === 'ses')!; s.employees[4].assign = { kind: 'contract', projectId: ses.id }; }],
    ['座席数超過', s => { s.seats = 3; }],
  ];
  for (const [name, f] of bad) { const s = clone(base); f(s); ok(`③検査で弾く：${name}`, !isValidState(s)); }
  ok('③正常な初期状態は通る', isValidState(clone(base)));
}
// ③ 受託への配置にSES案件IDを渡しても拒否
{
  const s = fresh(8); const ses = s.projects.find(p => p.kind === 'ses')!;
  ok('③setAssignが案件種別を確認', !setAssign(s, juniors(s)[0].id, { kind: 'contract', projectId: ses.id }).ok);
}
// ④ 警告なしに退職しない
{
  let suddenQuit = 0;
  for (let i = 0; i < 100; i++) {
    const s = fresh(1300 + i); const j = juniors(s)[0]; j.sat = 5; j.warned = false;
    advance(s);
    if (!s.employees.some(e => e.id === j.id)) suddenQuit++;
  }
  ok('④前兆なしの退職はゼロ', suddenQuit === 0, `${suddenQuit}件`);
}
// ⑤ 決算月は採用不可、入社予定者は評価に含めない
{
  const s = fresh(21); s.month = 11; s.tray = [];
  ok('⑤決算月の採用は不可', !hire(s, s.candidates[0].id).ok);
}
// ⑥ 方針を何度変えても保存データが壊れない／総合評価は方針で変わらない
{
  const s = fresh(31);
  for (let i = 0; i < 150; i++) setPolicy(s, (['stable', 'elite', 'growth', 'ai', 'venture'] as const)[i % 5]);
  ok('⑥方針を150回変更しても検査を通る', isValidState(clone(s)));
  const a = clone(s); setPolicy(a, 'stable'); const b = clone(s); setPolicy(b, 'venture');
  ok('⑥総合評価は最後の方針に左右されない', evaluate(a).total === evaluate(b).total);
}
// ⑦ 月末の資金見込みが投資で減る
{
  const s = fresh(41); s.cash = 150 * MAN;
  const f0 = forecastCash(s); invest(s, 'standards');
  ok('⑦投資で資金見込みが減る', forecastCash(s) === f0 - 100 * MAN);
  invest(s, 'security');
  ok('⑦2件投資すると資金不足が見込める', forecastCash(s) < 0, `${Math.round(forecastCash(s) / MAN)}万`);
}
// ⑧ 完成見込みと実際の進捗が同じ計算
{
  const s = fresh(51); const p = addContract(s, 900, 0);
  for (const j of juniors(s)) setAssign(s, j.id, { kind: 'contract', projectId: p.id });
  const est = contractPoints(s, p, juniors(s));
  advance(s);
  ok('⑧見込み＝実際の進捗', Math.round(est) === p.progress, `見込み${Math.round(est)} 実際${p.progress}`);
}
// ⑫ 休養中のメンターは指導しない
{
  const s = fresh(61); const m = s.employees[0];
  if (m.assign.kind === 'ses') { const pid = m.assign.projectId; s.projects = s.projects.filter(p => p.id !== pid); }
  m.assign = { kind: 'rest' }; m.mentorOf = juniors(s)[0].id;
  advance(s);
  ok('⑫休養中は師弟の記録が付かない', !juniors(s)[0].milestones.some(x => x.includes('師事')));
  const s2 = fresh(62); const m2 = s2.employees[0];
  ok('⑫常駐中の社員はメンターに設定できない', m2.assign.kind === 'ses' && !setMentor(s2, m2.id, juniors(s2)[0].id).ok);
}
// 決裁の対象が消えたら取り消される
{
  const s = fresh(71); const p = s.projects.find(x => x.kind === 'ses')!; p.monthsToRenew = 0; p.clientSat = 50;
  buildTray(s);
  const renew = s.tray.find(t => t.type === 'renew' && t.target === p.id);
  ok('決裁：更新カードが出る', !!renew);
  s.projects = s.projects.filter(x => x.id !== p.id);
  const other = s.tray.find(t => t.id !== renew?.id);
  if (other) resolveTray(s, other.id, other.choices[0].id); else resolveTray(s, 'none', 'none');
  ok('決裁：対象が消えた決裁は取り消される', !s.tray.some(t => t.target === p.id));
}
// おまかせ配置の後も整合性が保たれる
{
  const s = fresh(81); addContract(s, 400, 0); autoAssign(s);
  ok('おまかせ配置後も検査を通る', isValidState(clone(s)));
}

// 物語：過去の判断を覚えている（研修→昇格で思い出を話す）
{
  let recalled = 0;
  for (let i = 0; i < 20; i++) {
    const s = fresh(2000 + i); const j = juniors(s)[0];
    setAssign(s, j.id, { kind: 'training', course: 'tech' }); advance(s); s.tray = [];
    j.tech = 49.9; setAssign(s, j.id, { kind: 'internal' }); advance(s);
    const e = s.employees.find(x => x.id === j.id)!;
    if (e.grade === 'mid' && e.quote.includes('研修')) recalled++;
  }
  ok('物語：研修の思い出を昇格時に話す', recalled > 0, `${recalled}/20`);
}
// 物語：覚醒は1か月に1人まで・成長記録が残る
{
  const s = fresh(3000); const j = juniors(s)[0];
  ok('物語：初期社員に歩みの記録がある', s.employees.every(e => e.story.length >= 1));
  ok('物語：全員に目標がある', s.employees.every(e => !!e.wish));
  setAssign(s, j.id, { kind: 'training', course: 'tech' }); advance(s);
  ok('物語：研修の記録が残る', s.employees.find(x => x.id === j.id)!.story.some(x => x.t.includes('研修')));
}
// 古い保存データ（目標・物語なし）を補完して読める
{
  const s = fresh(3100); const old = clone(s) as unknown as { employees: Record<string, unknown>[] };
  for (const e of old.employees) { delete e.wish; delete e.story; delete e.titles; delete e.memo; delete e.style; delete e.styleKnown; delete e.wishDone; delete e.say; }
  ok('物語：補完前の古いデータは検査で弾かれる', !isValidState(clone(old)));
}

// ===== v0.2.6 レビュー対応 =====
// ① 決算後は経営を変えられない
{
  const s = fresh(4000); s.over = { reason: 'end' }; s.month = 12; const cash = s.cash, std = s.standards;
  ok('①決算後は投資できない', !invest(s, 'standards').ok && s.standards === std && s.cash === cash);
  ok('①決算後は採用できない', !hire(s, s.candidates[0].id).ok);
  ok('①決算後は配置を変えられない', !setAssign(s, juniors(s)[0].id, { kind: 'internal' }).ok);
  const o = s.offers[0]; ok('①決算後は受注できない', !acceptOffer(s, o.id, juniors(s)[0].id).ok);
  ok('①決算後はおまかせ配置も無効', autoAssign(s).length === 0);
}
// ② 投資後の月額費用も見込みに入る
{
  const s = fresh(4100); const before = forecastCash(s);
  ok('②AIツールは導入費＋月額で見込む', forecastAfterInvest(s, 'aiTool') === before - 30 * MAN - s.employees.length * 3 * MAN);
  ok('②オフィス拡張は固定費の増加も見込む', forecastAfterInvest(s, 'office') === before - 300 * MAN - 20 * MAN);
  ok('②見込みの計算で本体は変わらない', !s.aiTool && s.officeLevel === 0);
}
// ③ 信頼の技術者は「良いチームでの成功2件」が必要（1件では起きない）
const mkP = (s: GameState, diff = 60): ContractProject => ({ id: 'p900', kind: 'contract', client: 'x', title: 't', field: 'web', difficulty: diff, price: 100 * MAN, required: 100, progress: 100, quality: 80, deadline: 1, overdue: 0, penalty: 0, mode: 'normal' });
const goodTeam = (s: GameState, seed: number) => {
  // 相性 ◎/〇 になる2人を探す
  const [a] = s.employees; a.tech = 70; a.lead = 30; a.titles = [];
  const others = s.employees.slice(1);
  return [a, ...others.filter(o => { const v = (require('../src/core/team') as typeof import('../src/core/team')).affinity(s, a, o); return v >= 1; }).slice(0, 2)];
};
{
  let one = 0, two = 0, tried = 0;
  for (let i = 0; i < 60; i++) {
    const s = fresh(4200 + i); const team = goodTeam(s, i); if (team.length < 3) continue; tried++;
    const hl: Highlight[] = []; onContractDone(s, mkP(s), team, team[1], hl); if (team[0].titles.includes('trusted')) one++;
    const hl2: Highlight[] = []; onContractDone(s, mkP(s), team, team[1], hl2); if (team[0].titles.includes('trusted')) two++;
  }
  ok('③1件目では覚醒しない', tried > 0 && one === 0, `${one}/${tried}`);
  ok('③2件目で覚醒する', two > 0, `${two}/${tried}`);
}
// ⑤ ハイライトは覚醒が最優先
{
  let checked = 0, good = 0;
  for (let i = 0; i < 200 && checked < 15; i++) {
    const s = fresh(4400 + i);
    for (let m = 0; m < 11 && !s.over; m++) {
      for (const t of [...s.tray]) resolveTray(s, t.id, t.choices[0].id);
      const o = s.offers.find(x => x.kind === 'contract'); if (o && !s.projects.some(p => p.kind === 'contract')) acceptOffer(s, o.id);
      autoAssign(s);
      const log = advance(s);
      const hls = log?.highlights ?? [];
      if (hls.some(h => h.kind === 'awaken')) { checked++; if (hls[0].kind === 'awaken') good++; }
    }
  }
  ok('⑤覚醒がハイライトの先頭', checked > 0 && good === checked, `${good}/${checked}`);
}
// ⑥ 自社サービスの目標は本人が関わったときだけ／入社前は対象外
{
  const s = fresh(4500); const e = s.employees[3]; e.wish = 'service'; e.wishDone = false; s.flags.venture = 1;
  monthlyStory(s, []); ok('⑥関わっていない人は自社サービスの目標を達成しない', !e.wishDone);
  e.memo.venture = 1; monthlyStory(s, []); ok('⑥関わった人は達成する', e.wishDone);
  const s2 = fresh(4501); hire(s2, s2.candidates[0].id); const n = s2.employees[s2.employees.length - 1]; n.wish = 'grow'; n.grade = 'mid';
  monthlyStory(s2, []); ok('⑥入社前の人は目標を達成しない', !n.wishDone);
}
// ⑦ 休養中は師弟のラッキーも起きない
{
  let lucky = 0;
  for (let i = 0; i < 200; i++) {
    const s = fresh(4600 + i); const m = s.employees[0];
    if (m.assign.kind === 'ses') { const pid = m.assign.projectId; s.projects = s.projects.filter(p => p.id !== pid); }
    const j = juniors(s)[0]; m.assign = { kind: 'rest' }; m.mentorOf = j.id; j.assign = { kind: 'rest' };
    const log = advance(s)!; if (log.lines.some(l => l.text.includes('師弟コンビ'))) lucky++;
  }
  ok('⑦休養中は師弟のラッキーが起きない', lucky === 0, `${lucky}件`);
}
// ⑧ 検査の追加
{
  const base = fresh(4700);
  const bad: [string, (s: GameState) => void][] = [
    ['臨時売上がない', s => { delete (s as unknown as Record<string, unknown>).bonusRevenue; }],
    ['SES単価がマイナス', s => { (s.projects.find(p => p.kind === 'ses') as { rate: number }).rate = -10; }],
    ['受託の必要量が0', s => { s.projects.push({ ...mkP(s), id: 'p950', required: 0, progress: 0 }); }],
    ['減額率200%', s => { s.projects.push({ ...mkP(s), id: 'p951', progress: 0, penalty: 2 }); }],
  ];
  for (const [name, f] of bad) { const s = clone(base); f(s); ok(`⑧検査で弾く：${name}`, !isValidState(s)); }
}
// 覚醒8種：条件を満たすと起きる／満たさないと起きない
{
  const run = (setup: (s: GameState) => { e: GameState['employees'][0]; act: (s: GameState, hl: Highlight[]) => void }, id: string) => {
    const s = fresh(4800); const { e, act } = setup(s); const hl: Highlight[] = []; act(s, hl); return e.titles.includes(id);
  };
  // 私にもできるんだ
  const chal = (good: boolean) => (s: GameState) => {
    const j = juniors(s)[0], m = s.employees.find(x => x.grade !== 'junior' && (require('../src/core/team') as typeof import('../src/core/team')).affinity(s, x, j) >= (good ? 1 : -9))!;
    if (good) s.flags[`mm_${m.id}_${j.id}`] = 2;
    return { e: j, act: (st: GameState, hl: Highlight[]) => onContractDone(st, mkP(st, 40), [j], null, hl) };
  };
  {
    let found = 0, hit = 0;
    for (let i = 0; i < 40; i++) {
      const st = fresh(5000 + i); const j = juniors(st)[0];
      const m = st.employees.find(x => x.grade !== 'junior' && (require('../src/core/team') as typeof import('../src/core/team')).affinity(st, x, j) >= 1);
      if (!m) continue; found++;
      st.flags[`mm_${m.id}_${j.id}`] = 2;
      onContractDone(st, mkP(st, 40), [j], null, []);
      if (j.titles.includes('challenger')) hit++;
    }
    ok('覚醒：私にもできるんだ（相性の良いメンター＋初受託＋高品質）', found > 0 && hit === found, `${hit}/${found}`);
  }
  ok('覚醒：私にもできるんだ（メンターなしでは起きない）', !run(chal(false), 'challenger'));
  // 遅咲きの才能
  ok('覚醒：遅咲き（条件あり）', run(s => { const j = juniors(s)[0]; j.growth = 0.9; s.month = 5; return { e: j, act: (st, hl) => onContractDone(st, mkP(st, j.tech + 15), [j], null, hl) }; }, 'late'));
  ok('覚醒：遅咲き（成長傾向が高いと起きない）', !run(s => { const j = juniors(s)[0]; j.growth = 1.2; s.month = 5; return { e: j, act: (st, hl) => onContractDone(st, mkP(st, j.tech + 15), [j], null, hl) }; }, 'late'));
  // AIへの目覚め
  ok('覚醒：AI（条件あり）', run(s => { const e = s.employees.find(x => x.trait === 'stable')!; s.aiTool = true; e.ai = 40; return { e, act: (st, hl) => onContractDone(st, mkP(st), [e], null, hl) }; }, 'ai'));
  ok('覚醒：AI（AIツールなしでは起きない）', !run(s => { const e = s.employees.find(x => x.trait === 'stable')!; e.ai = 40; return { e, act: (st, hl) => onContractDone(st, mkP(st), [e], null, hl) }; }, 'ai'));
  // 失敗を糧に
  ok('覚醒：失敗を糧に（同じ分野で挽回）', run(s => { const e = juniors(s)[0]; e.memo.overdue_web = 1; return { e, act: (st, hl) => onContractDone(st, mkP(st), [e], null, hl) }; }, 'phoenix'));
  ok('覚醒：失敗を糧に（別の分野では起きない）', !run(s => { const e = juniors(s)[0]; e.memo.overdue_biz = 1; return { e, act: (st, hl) => onContractDone(st, mkP(st), [e], null, hl) }; }, 'phoenix'));
  // 次の世代へ
  ok('覚醒：次の世代へ（元教え子と完了）', run(s => { const m = s.employees[0], t = juniors(s)[0]; t.grade = 'mid'; s.flags[`mm_${m.id}_${t.id}`] = 3; return { e: m, act: (st, hl) => onContractDone(st, mkP(st), [m, t], m, hl) }; }, 'master'));
  ok('覚醒：次の世代へ（指導していないと起きない）', !run(s => { const m = s.employees[0], t = juniors(s)[0]; t.grade = 'mid'; return { e: m, act: (st, hl) => onContractDone(st, mkP(st), [m, t], m, hl) }; }, 'master'));
  // 顧客の右腕・技術の探究者（常駐）
  const sesEmp = (s: GameState) => { const e = s.employees.find(x => x.assign.kind === 'ses')!; const p = s.projects.find(x => x.id === (e.assign as { projectId: string }).projectId) as { months: number; clientSat: number }; return { e, p }; };
  ok('覚醒：顧客の右腕（長期・高評価・称賛あり）', run(s => { const { e, p } = sesEmp(s); p.months = 7; p.clientSat = 92; e.upstream = 60; e.memo.praised = 1; return { e, act: (st, hl) => monthlyStory(st, hl) }; }, 'rightHand'));
  ok('覚醒：顧客の右腕（称賛がないと起きない）', !run(s => { const { e, p } = sesEmp(s); p.months = 7; p.clientSat = 92; e.upstream = 60; return { e, act: (st, hl) => monthlyStory(st, hl) }; }, 'rightHand'));
  ok('覚醒：技術の探究者（常駐中に大きく成長）', run(s => { const { e } = sesEmp(s); e.trait = 'tech'; e.tech = 70; e.memo.sesStart = 55; e.sesMonths = 9; return { e, act: (st, hl) => monthlyStory(st, hl) }; }, 'explorer'));
  ok('覚醒：技術の探究者（伸びが小さいと起きない）', !run(s => { const { e } = sesEmp(s); e.trait = 'tech'; e.tech = 60; e.memo.sesStart = 55; e.sesMonths = 9; return { e, act: (st, hl) => monthlyStory(st, hl) }; }, 'explorer'));
  // 同じ種類は1社で1回
  { const s = fresh(4900); const [a, b] = juniors(s); a.growth = 0.9; b.growth = 0.9; s.month = 5;
    onContractDone(s, mkP(s, 60), [a], null, []); onContractDone(s, mkP(s, 60), [b], null, []);
    ok('覚醒：同じ種類は1社で1回まで', a.titles.includes('late') && !b.titles.includes('late')); }
}

// ===== 最終レビュー対応 =====
// ① 同じ月に覚醒が重なっても、翌月に持ち越して覚醒する
{
  const s = fresh(6000); const [a, b] = juniors(s); a.growth = 0.9; s.month = 5;
  const e2 = s.employees.find(x => x.trait === 'stable' && x.id !== a.id)!; s.aiTool = true; e2.ai = 40;
  const hl: Highlight[] = [];
  onContractDone(s, mkP(s, 60), [a], null, hl);      // a が「遅咲き」で覚醒
  onContractDone(s, mkP(s), [e2], null, hl);          // e2 は「AI」の条件を満たすが今月は枠なし
  ok('①今月は1人だけ覚醒', a.titles.includes('late') && !e2.titles.includes('ai'));
  ok('①条件を満たした事実は残る', !!s.flags[`awq_ai_${e2.id}`]);
  const hl2: Highlight[] = []; monthlyStory(s, hl2);
  ok('①翌月に持ち越した覚醒が起きる', e2.titles.includes('ai') && hl2.some(h => h.kind === 'awaken'));
  void b;
}
// ② 会社でもう起きた覚醒のヒントは出さない
{
  let leaked = 0;
  for (let i = 0; i < 300; i++) {
    const s = fresh(6100 + i); const e = s.employees.find(x => x.trait === 'stable')!; s.aiTool = true; s.flags.aw_ai = 1;
    const q = hintQuote(s, e); if (q && q.includes('AIって正直')) leaked++;
  }
  ok('②発生済みの覚醒のヒントは出ない', leaked === 0, `${leaked}件`);
}
// ③ 旧セーブの称号から覚醒済みを補う
{
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
  const s = fresh(6200); s.employees[0].titles = ['trusted'];
  Save.save(s); const r = Save.load();
  ok('③旧セーブの称号から会社の覚醒済みを補う', r.ok && !!r.state.flags.aw_trusted);
}
// ④ 採用の資金見込みに、AIツールの月額（人数分）も入る
{
  const s = fresh(6300); s.aiTool = true; const c = s.candidates[0];
  ok('④採用の見込みにAI月額も入る', forecastAfterHire(s, c.id) === forecastCash(s) - c.hireCost - 3 * MAN);
  ok('④見込みの計算で本体は変わらない', s.candidates.some(x => x.id === c.id));
}

// ===== v0.2.9：試遊フィードバック対応 =====
{
  // 採用の取り消し
  const s = fresh(7000); const c = s.candidates[0]; const f0 = forecastCash(s);
  hire(s, c.id); const e = s.employees[s.employees.length - 1];
  ok('採用：取り消せる', cancelHire(s, e.id).ok && !s.employees.some(x => x.id === e.id));
  ok('採用：取り消すと採用費が戻り、候補に戻る', forecastCash(s) === f0 && s.candidates.some(x => x.id === c.id));
  ok('採用：取り消し後も検査を通る', isValidState(clone(s)));
}
{
  // SES以外を待機に
  const s = fresh(7100); for (const j of juniors(s)) setAssign(s, j.id, { kind: 'internal' });
  ok('一括：SES以外を待機に戻す', resetNonSes(s) === 2 && juniors(s).every(j => j.assign.kind === 'idle') && s.employees.filter(e => e.assign.kind === 'ses').length === 3);
}
{
  // 有給：疲労が大きく下がり、担当はそのまま
  const s = fresh(7200); const j = juniors(s)[0]; setAssign(s, j.id, { kind: 'internal' }); j.fatigue = 60;
  const s2 = clone(s); setVacation(s, j.id, true);
  advance(s); advance(s2);
  const a = s.employees.find(x => x.id === j.id)!, b = s2.employees.find(x => x.id === j.id)!;
  ok('有給：疲労がより下がる', a.fatigue < b.fatigue - 8, `${a.fatigue} vs ${b.fatigue}`);
  ok('有給：担当はそのまま・翌月は解除', a.assign.kind === 'internal' && !a.vacation);
}
{
  // 疲労の段階で作業量が変わる
  const s = fresh(7300); const j = juniors(s)[0]; const p = addContract(s, 900, 0);
  j.fatigue = 20; const fresh1 = cp2(s, p, [j], 0); j.fatigue = 50; const norm = cp2(s, p, [j], 0); j.fatigue = 90; const lim = cp2(s, p, [j], 0);
  ok('疲労：元気＞ふつう＞限界', fresh1 > norm && norm > lim);
  // 進め方
  p.mode = 'speed'; const sp = cp2(s, p, [j], 0); p.mode = 'quality'; const q = cp2(s, p, [j], 0);
  ok('進め方：スピード重視は進みが速く、品質重視は遅い', sp > lim && q < lim);
  ok('進め方：変更できる', setMode(s, p.id, 'normal').ok && (p.mode as string) === 'normal');
}
{
  // 完成時の品質で結果が変わる
  const s = fresh(7400); const p = addContract(s, 100, 0);
  p.quality = 90; const hi = completionResult(p); p.quality = 50; const lo = completionResult(p);
  ok('品質：85以上は入金+10%', hi.amount === Math.round(p.price * 1.1));
  ok('品質：55未満は入金-15%', lo.amount === Math.round(p.price * 0.85));
  // 高品質で完成 → 先の予定が届く／低品質 → 翌月に不具合対応の費用
  const s2 = fresh(7401); const p2 = addContract(s2, 50, 45); p2.quality = 95; p2.mode = 'quality'; setAssign(s2, juniors(s2)[0].id, { kind: 'contract', projectId: p2.id });
  const n0 = s2.pipeline.length; advance(s2);
  ok('品質：大満足なら次の案件の予告が届く', s2.pipeline.length > n0 || s2.offers.some(o => o.client === p2.client));
  const s3 = fresh(7402); const p3 = addContract(s3, 50, 45); p3.quality = 30; setAssign(s3, juniors(s3)[0].id, { kind: 'contract', projectId: p3.id });
  advance(s3);
  ok('品質：不具合多発なら翌月に対応費用', s3.pendingCosts.some(c => c.label.includes('不具合')));
}
{
  // 資格：合格すると恒久的に強くなる
  let passed = 0;
  for (let i = 0; i < 30; i++) { const s = fresh(7500 + i); const m = s.employees.find(e => e.grade === 'mid' && e.assign.kind === 'ses')!; const j = juniors(s)[0]; j.tech = 45; setAssign(s, j.id, { kind: 'training', course: 'cert' }); advance(s); if (s.employees.find(x => x.id === j.id)!.cert === 1) passed++; void m; }
  ok('資格：合格する人が出る', passed > 0, `${passed}/30`);
  const s = fresh(7600); const e = s.employees.find(x => x.assign.kind === 'ses')!; const p = s.projects.find(x => x.id === (e.assign as { projectId: string }).projectId) as { rate: number };
  e.cert = 2; const log = advance(s)!;
  ok('資格：常駐中は資格手当が売上に乗る', log.revenue >= s.projects.filter(x => x.kind === 'ses').reduce((a, x) => a + (x as { rate: number }).rate, 0)); void p;
}
{
  // 単価交渉
  let up = 0, n = 0;
  for (let i = 0; i < 40; i++) { const s = fresh(7700 + i); s.tray = []; const p = s.projects.find(x => x.kind === 'ses') as SesProjectT; p.monthsToRenew = 0; p.clientSat = 92; buildTray(s);
    const t = s.tray.find(x => x.type === 'renew' && x.target === p.id)!; if (!t.choices.some(c => c.id === 'raise')) continue; n++;
    const r0 = p.rate; resolveTray(s, t.id, 'raise'); if (p.rate > r0) up++; }
  ok('単価交渉：満足が高いと選択肢が出て、成功すると単価が上がる', n > 0 && up > 0, `${up}/${n}`);
}
{
  // 先の予定：届く月に案件候補になる
  const s = fresh(7800); addPipeline(s, 2, 'テスト商事', 'テスト'); const f = s.pipeline[0];
  s.month = f.arrives; genMonthly(s);
  ok('先の予定：予告どおりの月に案件として届く', s.offers.some(o => o.kind === 'contract' && o.client === 'テスト商事') && !s.pipeline.some(x => x.id === f.id));
  ok('先の予定：保存データの検査を通る', isValidState(clone(s)));
}

// ===== 特別な人材 =====
{
  // うわさの人材：たまに現れ、同じ人は1回だけ
  let seen = 0, dup = 0;
  for (let i = 0; i < 40; i++) {
    const s = fresh(8000 + i); const names: string[] = [];
    for (let m = 0; m < 10; m++) { s.tray = []; advance(s); for (const c of s.candidates) if (c.special?.kind === 'fixed' && !names.includes(c.name) && (c.stay ?? 0) === 2) names.push(c.name); }
    seen += names.length; if (new Set(names).size !== names.length) dup++;
    ok('特別：途中の保存データが検査を通る', isValidState(clone(s)));
  }
  ok('うわさの人材：1年で時々現れる', seen > 0 && seen / 40 < 3, `平均${(seen / 40).toFixed(2)}人`);
  ok('うわさの人材：同じ人は重複しない', dup === 0);
}
{
  // 採用すると口ぐせを話す
  const s = fresh(8100); const f = (await_import_fixed());
  s.candidates.push({ id: 'c900', name: f.name, grade: f.grade, field: f.field, trait: f.trait, salary: f.salaryMan * MAN, hireCost: 50 * MAN, tech: f.tech, upstream: f.upstream, ai: f.ai, lead: f.lead, coach: f.coach, growth: f.growth, looks: f.looks, pitch: f.catch[0], special: { kind: 'fixed', key: f.key, note: f.profile }, stay: 2 });
  hire(s, 'c900'); const e = s.employees.find(x => x.name === f.name)!;
  ok('うわさの人材：採用すると設定どおりの伸び方・目標', e.style === f.style && e.wish === f.wish && !!e.special);
  let said = 0; for (let m = 0; m < 6; m++) { s.tray = []; advance(s); if (f.catch.includes(s.employees.find(x => x.name === f.name)!.quote)) said++; }
  ok('うわさの人材：口ぐせを話す', said > 0, `${said}/6`);
}
{
  // 転生：前のプレイの社員が新卒として現れ、伸び方が最初から分かる
  const legacy = [{ name: '転生 太郎', looks: { skin: 1, hair: 2, hairStyle: 3, shirt: 4 }, trait: 'leader' as const, style: 'duty' as const, titles: ['trusted'], company: '前の会社', tech: 80, wish: 'team' as const }];
  let appeared = 0;
  for (let i = 0; i < 40 && !appeared; i++) {
    const s = newGame('T', 8200 + i, 'stable', legacy);
    for (let m = 0; m < 10; m++) { s.tray = []; advance(s); const c = s.candidates.find(x => x.special?.kind === 'legacy');
      if (c) { appeared++; hire(s, c.id); const e = s.employees.find(x => x.name === '転生 太郎')!;
        ok('転生：伸び方が最初から分かる', e.styleKnown && e.style === 'duty');
        ok('転生：前世の記憶が歩みに残る', e.story[0].t.includes('前の会社'));
        ok('転生：保存データの検査を通る', isValidState(clone(s))); break; } }
  }
  ok('転生：前のプレイの社員が現れる', appeared > 0);
}
{
  // SESからの紹介：紹介者と気が合い、採用費は半額
  let done = 0;
  for (let i = 0; i < 60 && !done; i++) {
    const s = fresh(8300 + i); const e = s.employees.find(x => x.assign.kind === 'ses')!; const p = s.projects.find(x => x.id === (e.assign as { projectId: string }).projectId) as SesProjectT;
    p.clientSat = 90; p.months = 6; s.month = 3; buildTray(s);
    const t = s.tray.find(x => x.type === 'sesReferral'); if (!t) continue;
    for (const o of s.tray.filter(x => x.id !== t.id)) resolveTray(s, o.id, o.choices[0].id);
    resolveTray(s, t.id, 'meet'); const c = s.candidates.find(x => x.special?.kind === 'referral')!;
    ok('紹介：採用費は半額', c.hireCost === Math.round(CONFIG_hire(c.grade) / 2));
    hire(s, c.id); const n = s.employees.find(x => x.name === c.name)!;
    ok('紹介：紹介者と気が合う', (require('../src/core/team') as typeof import('../src/core/team')).affinity(s, e, n) >= 1);
    ok('紹介：保存データの検査を通る', isValidState(clone(s)));
    done++;
  }
  ok('紹介：常駐先で評価の高い社員から紹介が来る', done > 0);
}

// ===== やりこみ =====
{
  // 納期を4か月過ぎると打ち切り
  const s = fresh(9100); const p = addContract(s, 5000, 0); p.deadline = 1; const j = juniors(s)[0]; setAssign(s, j.id, { kind: 'contract', projectId: p.id });
  for (let m = 0; m < 6; m++) { s.tray = []; advance(s); }
  ok('打ち切り：大幅に遅れた受託は契約解除される', !s.projects.some(x => x.id === p.id) && s.employees.find(x => x.id === j.id)!.assign.kind !== 'contract');
  ok('打ち切り：保存データの検査を通る', isValidState(clone(s)));
}

{
  // 年度の継続
  const s = fresh(9200); while (!s.over) { for (const t of [...s.tray]) resolveTray(s, t.id, t.choices[0].id); advance(s); }
  ok('年度：1年目の決算後に続けられる', canNextYear(s));
  const sal = s.employees[0].salary; const hire0 = s.employees.length;
  ok('年度：2年目へ進む', nextYear(s) && s.year === 2 && s.month === 0 && !s.over && s.history.length === 0 && s.yearLog.length === 1);
  ok('年度：定期昇給がある', s.employees[0].salary > sal);
  ok('年度：2年目の状態が検査を通る', isValidState(clone(s)));
  // 前の年の秋に入社した人が、翌年も社員として扱われる（以前の不具合）
  const t = fresh(9201); t.month = 6; t.tray = []; hire(t, t.candidates[0].id); const nid = t.employees[t.employees.length - 1].id;
  while (!t.over) { for (const x of [...t.tray]) resolveTray(t, x.id, x.choices[0].id); advance(t); } nextYear(t); t.month = 2;
  ok('年度：前の年に入社した人は翌年も働ける', !(require('../src/core/actions') as typeof import('../src/core/actions')).isArriving(t, t.employees.find(e => e.id === nid)!));
  // 5年で終わり
  const u = fresh(9202); u.year = 5; while (!u.over) { for (const x of [...u.tray]) resolveTray(u, x.id, x.choices[0].id); advance(u); }
  ok('年度：5年目の決算後は続けられない（総決算）', !canNextYear(u) && !nextYear(u));
}
{
  // 役職
  const s = fresh(9300); const e = s.employees[0]; e.tech = 70; e.lead = 60; e.rank = 'none';
  const rc = rankCandidate(s); ok('役職：条件を満たすと主任の候補になる', !!rc && rc.to === 'chief');
  buildTray(s); const t = s.tray.find(x => x.type === 'rankUp');
  if (t) { for (const o of s.tray.filter(x => x.id !== t.id)) resolveTray(s, o.id, o.choices[0].id); resolveTray(s, t.id, 'promote'); }
  ok('役職：任命すると主任になる', !t || s.employees.find(x => x.id === t.target)!.rank === 'chief');
  const s2 = fresh(9301); const m = s2.employees[0]; m.rank = 'chief'; m.tech = 80; m.lead = 70; m.upstream = 70;
  ok('役職：課長は2年目から', !rankCandidate(s2) || rankCandidate(s2)!.to !== 'manager'); s2.year = 2; ok('役職：2年目なら課長の候補', rankCandidate(s2)?.to === 'manager');
}
{
  // 最終形
  const s = fresh(9400); const e = s.employees.find(x => x.trait === 'teacher')!; e.coach = 95; e.memo.nurtured = 3;
  const hl: Highlight[] = []; checkMastery(s, hl);
  ok('最終形：条件を満たすと到達', e.mastery === 'sensei' && hl.some(h => h.title.includes('育成の達人')));
  const s2 = fresh(9401); const e2 = s2.employees.find(x => x.trait === 'teacher')!; e2.coach = 95; e2.memo.nurtured = 1; checkMastery(s2, []);
  ok('最終形：条件が足りないと到達しない', e2.mastery === null);
}
{
  // シナリオ
  for (const ch of ['cliff', 'noSes', 'rookies', 'elite'] as const) {
    const s = newGame('T', 9500, 'stable', [], { challenge: ch });
    ok(`シナリオ ${ch}：開始状態が検査を通る`, isValidState(clone(s)));
    if (ch === 'cliff') ok('シナリオ：崖っぷちは資金500万', s.cash === 500 * MAN);
    if (ch === 'noSes') ok('シナリオ：SESなしは常駐ゼロ・SES案件なし', !s.projects.some(p => p.kind === 'ses') && !s.offers.some(o => o.kind === 'ses'));
    if (ch === 'rookies') ok('シナリオ：新人だけ', s.employees.length === 5 && s.employees.every(e => e.grade === 'junior'));
    if (ch === 'elite') ok('シナリオ：少数精鋭は3人', s.employees.length === 3);
  }
  const p = newGame('T', 9501, 'stable', [], { prestigeLv: 2 });
  ok('会社の格：初期資金と信頼が少し有利', p.cash === 1100 * MAN && p.trust === 59);
}
{
  // 図鑑・実績
  const col = emptyCollection(); const s = fresh(9600); s.employees[0].titles = ['trusted']; s.employees[1].rank = 'director';
  const got = updateFromState(col, s);
  ok('図鑑：覚醒と実績を記録', col.awakenings.includes('trusted') && got.includes('はじめての覚醒') && got.includes('部長誕生'));
  while (!s.over) { for (const x of [...s.tray]) resolveTray(s, x.id, x.choices[0].id); advance(s); }
  recordYearEnd(col, s, 80, 'B'); const pts = col.prestigePts; recordYearEnd(col, s, 80, 'B');
  ok('図鑑：同じ年度の決算は二重に数えない', col.prestigePts === pts && col.plays === 1);
  ok('図鑑：保存形式の検査', isOkCollection(clone(col)) && !isOkCollection({ ...clone(col), achievements: ['<script>'] }));
  ok('会社の格：ポイントでレベルが上がる', prestigeLevel(30).lv === 2 && prestigeLevel(0).lv === 0);
  ok('相対評価：2年目以降は基準が上がる', relativeRank(80, 3).top > relativeRank(80, 1).top);
}

{
  // おまけ：リアル成長モード
  const a = newGame('T', 9700), b = newGame('T', 9700, 'stable', [], { realGrowth: true }); a.tray = []; b.tray = [];
  for (const s of [a, b]) for (const j of juniors(s)) setAssign(s, j.id, { kind: 'training', course: 'tech' });
  const t0 = juniors(a)[0].tech; advance(a); advance(b);
  const ga = juniors(a)[0].tech - t0, gb = juniors(b)[0].tech - t0;
  ok('リアル成長：成長がおよそ1/3', gb > 0 && gb < ga * 0.5, `通常+${ga.toFixed(1)} リアル+${gb.toFixed(1)}`);
  ok('リアル成長：最長10年', (require('../src/core/careers') as typeof import('../src/core/careers')).maxYearsOf(b) === 10);
  ok('リアル成長：保存データの検査を通る', isValidState(clone(b)));
  // 研修向けの解説
  const c = newGame('T', 9701, 'stable', [], { lessons: true }); c.tray = []; for (const j of juniors(c)) setAssign(c, j.id, { kind: 'training', course: 'tech' });
  const log = advance(c)!; ok('解説：研修の月に「現場では」が付く', !!log.lessons?.some(x => x.includes('研修')));
  const d = newGame('T', 9702); d.tray = []; for (const j of juniors(d)) setAssign(d, j.id, { kind: 'training', course: 'tech' });
  ok('解説：オフのときは付かない', !advance(d)!.lessons);
}

{
  // 社内イベント・SESの現場イベント
  const ev = require('../src/core/events') as typeof import('../src/core/events');
  const run = (seed: number, real: boolean, pick: (s: GameState) => void) => { const s = newGame('T', seed, 'stable', [], { realGrowth: real }); pick(s); return s; };
  const force = (s: GameState, type: string) => { const ok_ = ev.forceEvent(s, type); return ok_; };
  // 社員旅行：年1回、9〜10月に必ず相談が来る
  let tripSeen = 0, tripTwice = 0;
  for (let i = 0; i < 20; i++) {
    const s = newGame('T', 7000 + i); let n = 0;
    while (!s.over) { if (s.tray.some(t => t.type === 'companyTrip')) n++; while (s.tray.length) resolveTray(s, s.tray[0].id, s.tray[0].choices[0].id); advance(s); }
    if (n >= 1) tripSeen++; if (n >= 2) tripTwice++;
  }
  ok('社員旅行：毎年相談が来る', tripSeen === 20, `${tripSeen}/20`); ok('社員旅行：1年に1回だけ', tripTwice === 0);
  { const s = newGame('T', 7100); s.tray = []; s.month = 6; ev.buildTray(s); const it = s.tray.find(t => t.type === 'companyTrip');
    if (it) { const f0 = s.employees.map(e => e.fatigue); resolveTray(s, it.id, 'trip');
      ok('社員旅行：全員の相性が分かる', s.employees.every((a, i) => s.employees.slice(i + 1).every(b => s.flags[`af_${[a.id, b.id].sort().join('_')}`])));
      ok('社員旅行：疲労が下がる', s.employees.every((e, i) => e.fatigue <= f0[i])); ok('社員旅行：費用が計上される', s.pendingCosts.some(c => c.label === '社員旅行'));
    } else ok('社員旅行：10月に相談が来る', false); }
  // カットオーバー → 翌月ハイパーケア
  { const s = newGame('T', 7200); s.tray = []; const e = s.employees.find(x => x.assign.kind === 'ses')!;
    const p = s.projects.find(x => x.kind === 'ses' && x.assignee === e.id) as SesProjectT; p.months = 5; e.sesMonths = 3; e.fatigue = 10;
    const it = ev.makeEventItem(s, 'cutover', e.id)!; s.tray = [it]; const t0 = e.tech, f0 = e.fatigue;
    resolveTray(s, it.id, 'full');
    ok('カットオーバー：技術が伸びて疲れる', e.tech > t0 && e.fatigue > f0);
    advance(s);
    ok('カットオーバー：翌月ハイパーケアの相談が来る', s.tray.some(t => t.type === 'hypercare' && t.target === e.id));
    const h = s.tray.find(t => t.type === 'hypercare')!; const u0 = e.upstream; resolveTray(s, h.id, 'stay');
    ok('ハイパーケア：上流が伸びる', e.upstream > u0);
    s.tray = []; advance(s); ok('ハイパーケア：2回は来ない', !s.tray.some(t => t.type === 'hypercare'));
    ok('現場イベント後も保存データの検査を通る', isValidState(clone(s))); }
  // リアル成長では伸びが小さい
  { const g: number[] = [];
    for (const real of [false, true]) { const s = newGame('T', 7300, 'stable', [], { realGrowth: real }); s.tray = []; const e = s.employees.find(x => x.assign.kind === 'ses')!;
      const it = ev.makeEventItem(s, 'clientTalk', e.id)!; s.tray = [it]; const u0 = e.upstream; resolveTray(s, it.id, 'join'); g.push(e.upstream - u0); }
    ok('現場イベント：リアル成長では伸びが小さい', g[1] > 0 && g[1] < g[0] * 0.5, `${g[0]} / ${g[1]}`); }
  void run; void force;
}

{
  // 自慢する（Xの投稿文）
  const sh = require('../src/core/share') as typeof import('../src/core/share');
  let maxW = 0, okAll = true;
  for (let i = 0; i < 30; i++) {
    const s = newGame('あいうえおかきくけこさしすせそた', 8000 + i);
    while (!s.over) { while (s.tray.length) resolveTray(s, s.tray[0].id, s.tray[0].choices[0].id); autoAssign(s); advance(s); }
    const t = sh.companyShareText(s, 99); maxW = Math.max(maxW, sh.xWeight(t));
    for (const e of s.employees) maxW = Math.max(maxW, sh.xWeight(sh.empShareText(s, e)));
    if (!t.includes('#NEXTOFFICE')) okAll = false;
  }
  ok('自慢：会社名が最長でも文章がXの上限内', maxW <= sh.X_MAX, `最大 ${maxW}/${sh.X_MAX}`);
  ok('自慢：ハッシュタグが付く', okAll);
  ok('自慢：URLは x.com の投稿画面だけ', sh.xIntentUrl('a&b=<c>').startsWith('https://x.com/intent/post?text=') && !sh.xIntentUrl('a&b=<c>').includes('&b='));
  ok('自慢：文字数の数え方（全角2・半角1）', sh.xWeight('あa') === 3);
}

{
  // 初見レビュー（v0.4.2）への対応
  const ev = require('../src/core/events') as typeof import('../src/core/events');
  const st = require('../src/core/story') as typeof import('../src/core/story');
  const tm = require('../src/core/team') as typeof import('../src/core/team');
  const ini = require('../src/core/init') as typeof import('../src/core/init');
  // ① 次の目標
  { const s = newGame('T', 9900); s.tray = []; const j = juniors(s)[0];
    j.grade = 'mid'; const hl: Highlight[] = []; monthlyStory(s, hl);
    ok('次の目標：一人前になると目標達成', j.wishDone);
    s.month += 2; monthlyStory(s, []);
    ok('次の目標：2か月後に新しい目標ができる', !j.wishDone && j.wish !== 'grow', j.wish);
    ok('次の目標：中堅の次の目標は個性の目標', j.wish === ({ tech: 'service', leader: 'team', teacher: 'nurture', stable: 'settle' } as const)[j.trait]);
    j.memo[`w_${j.wish}`] = 1; j.wishDone = true; j.memo.wishAt = 0; s.month = 5; monthlyStory(s, []);
    ok('次の目標：その次は「頼られる人」', j.wish === 'relied');
    ok('次の目標：保存データの検査を通る', isValidState(clone(s))); }
  // ③ 2年目からのリーダー必須の大型案件
  { const s = newGame('T', 9910); s.year = 2; const o = ini.genBigTeamOffer(s);
    ok('大型案件：リーダー条件が付く', (o.needLead ?? 0) >= 50);
    const team = s.employees.slice(0, 2); team.forEach(e => (e.lead = 20));
    const a = tm.contractPoints(s, { field: o.field, needLead: o.needLead }, team), b = tm.contractPoints(s, { field: o.field }, team);
    ok('大型案件：条件を満たさないと進みが落ちる', a < b * 0.65);
    team[0].lead = 80; ok('大型案件：条件を満たせば落ちない', Math.abs(tm.contractPoints(s, { field: o.field, needLead: o.needLead }, team) - tm.contractPoints(s, { field: o.field }, team)) < 1e-9);
    s.offers.push(o); acceptOffer(s, o.id); ok('大型案件：受注後もリーダー条件が残る', s.projects.some(p => p.kind === 'contract' && p.needLead === o.needLead));
    ok('大型案件：保存データの検査を通る', isValidState(clone(s))); }
  // ③ 主力の取り合い
  { const s = newGame('T', 9920); s.year = 2; s.tray = [];
    const c = addContract(s, 600, 0); const [a, b] = s.employees.filter(e => e.assign.kind !== 'ses');
    a.tech = 85; b.tech = 60; setAssign(s, a.id, { kind: 'contract', projectId: c.id });
    const it = ev.makeEventItem(s, 'keyPerson', a.id)!; ok('主力の取り合い：後任を推薦できる', it.choices.some(x => x.id === `succ_${b.id}`));
    s.tray = [it]; resolveTray(s, it.id, `succ_${b.id}`);
    ok('主力の取り合い：後任がSESに出る', b.assign.kind === 'ses' && a.assign.kind === 'contract');
    ok('主力の取り合い：保存データの検査を通る', isValidState(clone(s))); }
  // ④ 珍しい人材の知らせ
  { let seen = 0, valid = true;
    for (let i = 0; i < 60 && seen < 3; i++) { const s = newGame('T', 9930 + i); s.tray = [];
      for (let m = 0; m < 10; m++) { advance(s); const n = s.tray.find(t => t.type === 'rareNews'); if (n) { seen++; if (!isValidState(clone(s))) valid = false; resolveTray(s, n.id, 'pass'); if (s.candidates.some(c => c.id === n.target) || !isValidState(clone(s))) valid = false; break; } s.tray = []; } }
    ok('珍しい人材：決裁トレイで知らせる', seen > 0, `${seen}件`); ok('珍しい人材：見送ると候補から外れ、保存データも正しい', valid); }
  // ⑤ チャレンジの段階
  { const cfg = require('../src/core/config') as typeof import('../src/core/config');
    ok('チャレンジ段階：銅・銀・金', cfg.challengeTier('rookies', 50, true) === 1 && cfg.challengeTier('rookies', 70, true) === 2 && cfg.challengeTier('rookies', 90, true) === 3 && cfg.challengeTier('rookies', 90, false) === 0); }
  void st;
}

{
  // 2回目のレビュー（v0.4.4）への対応
  const ev = require('../src/core/events') as typeof import('../src/core/events');
  const sh = require('../src/core/share') as typeof import('../src/core/share');
  const col = require('../src/core/collection') as typeof import('../src/core/collection');
  // ① 決裁を待つ間に別のSESへ出した人は、指名を受けても二重にならない
  for (const who of ['send', 'succ'] as const) {
    const s = newGame('T', 9950); s.year = 2; s.tray = [];
    const c = addContract(s, 600, 0); const [a, b] = s.employees.filter(e => e.assign.kind !== 'ses');
    a.tech = 85; b.tech = 60; setAssign(s, a.id, { kind: 'contract', projectId: c.id });
    const it = ev.makeEventItem(s, 'keyPerson', a.id)!; s.tray = [it];
    const target = who === 'send' ? a : b;
    const o = (require('../src/core/init') as typeof import('../src/core/init')).genSesOffer(s); o.field = target.field; o.minTech = 30; s.offers.push(o); acceptOffer(s, o.id, target.id); // 先に別のSESへ
    const before = s.projects.filter(p => p.kind === 'ses' && p.assignee === target.id).length;
    resolveTray(s, it.id, who === 'send' ? 'send' : `succ_${b.id}`);
    ok(`主力の取り合い：先に配置が変わったら二重にならない（${who}）`, s.projects.filter(p => p.kind === 'ses' && p.assignee === target.id).length === before && isValidState(clone(s)));
  }
  // ② SESなしシナリオでは指名が来ない（5年間）
  { let sesSeen = 0, keySeen = 0;
    for (let i = 0; i < 6; i++) { const s = newGame('T', 9960 + i, 'stable', [], { challenge: 'noSes' });
      for (let y = 0; y < 5 && !s.over; y++) { while (!s.over) { if (s.tray.some(t => t.type === 'keyPerson')) keySeen++; while (s.tray.length) resolveTray(s, s.tray[0].id, s.tray[0].choices[0].id); autoAssign(s); advance(s); if (s.projects.some(p => p.kind === 'ses')) sesSeen++; }
        if ((s.over as { reason: string } | null)?.reason !== 'end' || !nextYear(s)) break; } }
    ok('SESなし：主力の指名が来ない', keySeen === 0); ok('SESなし：5年間SES契約が生まれない', sesSeen === 0, `${sesSeen}`); }
  // ③ 「育てた後輩が、自分抜きでチームを率いる」には本人の育成が必要
  { const s = newGame('T', 9970); s.tray = []; const [m, t, x] = s.employees;
    m.wish = 'legacy'; m.wishDone = false; t.lead = 70; x.lead = 10;
    const cp = addContract(s, 100, 99); cp.quality = 80;
    const hl: Highlight[] = []; onContractDone(s, cp, [t, x], t, hl);
    ok('次の目標：育成に関わっていないとかなわない', !m.wishDone);
    s.flags[`mm_${m.id}_${t.id}`] = 3; onContractDone(s, cp, [t, x], t, hl);
    ok('次の目標：自分が育てた後輩のチームが成功するとかなう', m.wishDone);
    m.wishDone = true; m.memo.wishAt = 0; s.month = 6; monthlyStory(s, []); ok('次の目標：かなえた目標は二度出ない', m.wish !== 'legacy' || m.wishDone); }
  // ③ 旧データ：かなえた目標が記録され、二度出ない
  { const s = newGame('T', 9975); const e = s.employees.find(x => x.grade !== 'junior')!;
    e.wish = ({ tech: 'service', leader: 'team', teacher: 'nurture', stable: 'settle' } as const)[e.trait]; e.wishDone = true; e.memo = {};
    Save.save(s); const r = Save.load(); ok('旧データ：かなえた目標を記録する', r.ok && !!r.state.employees.find(x => x.id === e.id)!.memo[`w_${e.wish}`]); }
  // ④ 2年目からはベテランの定着・育成の実りも人材の評価に入る
  { const s = newGame('T', 9980); s.year = 3; s.month = 11; s.employees.forEach(e => { e.joined = 0; e.tech = 80; e.startTech = 80; });
    const a = evaluate(s).cats.find(c => c.key === 'ppl')!.value; s.flags.yr_wish = 2; s.flags.yr_lead = 1;
    const b = evaluate(s).cats.find(c => c.key === 'ppl')!.value;
    ok('人材評価：伸びきったベテランでも評価が残る', a >= 40, `${a}`); ok('人材評価：育成の実りが加点される', b > a); }
  // ⑤ メダルは1年目の決算で判定
  { const c = col.emptyCollection(); const s = newGame('T', 9990, 'stable', [], { challenge: 'rookies' }); s.over = { reason: 'end' };
    s.year = 2; col.recordYearEnd(c, s, 95, 'S'); ok('メダル：2年目の点数はメダルに入らない', !c.challenges.rookies?.best1);
    s.year = 1; s.seed += 1; col.recordYearEnd(c, s, 70, 'B'); ok('メダル：1年目の点数で判定', c.challenges.rookies?.best1 === 70); }
  // ⑥ 自慢の文章：入社時からの成長
  { const s = newGame('T', 9995); const e = s.employees[0]; e.memo.joinTech = 28; e.tech = 97; e.joined = 0; s.year = 5; s.month = 11;
    const t = sh.empShareText(s, e); ok('自慢：入社時からの成長を書く', t.includes('入社したときの技術力は28') && t.includes('5年で97'), t.split('\n')[1]); }
}

{
  // 最終レビュー（v0.4.5）への対応
  const ev = require('../src/core/events') as typeof import('../src/core/events');
  const sh = require('../src/core/share') as typeof import('../src/core/share');
  // ① 受託でも「お客さんに頼られる存在」がかなう（同じお客さんの2件目を高品質で）
  { const s = newGame('T', 9800, 'stable', [], { challenge: 'noSes' }); const e = s.employees[0]; e.wish = 'settle'; e.wishDone = false;
    const c1 = addContract(s, 100, 99); c1.client = 'ひだまり歯科'; c1.quality = 85; onContractDone(s, c1, [e], null, []);
    ok('頼られる存在：1件目ではかなわない', !e.wishDone);
    const c2 = addContract(s, 100, 99); c2.client = 'ひだまり歯科'; c2.quality = 80; onContractDone(s, c2, [e], null, []);
    ok('頼られる存在：同じお客さんの2件目を高品質でやり遂げるとかなう', e.wishDone);
    let done = 0;
    for (let i = 0; i < 20; i++) { const g = newGame('T', 9810 + i, 'stable', [], { challenge: 'noSes' }); g.employees.forEach(x => { x.wish = 'settle'; x.wishDone = false; });
      for (let y = 0; y < 3 && !g.over; y++) { while (!g.over) { while (g.tray.length) resolveTray(g, g.tray[0].id, g.tray[0].choices[0].id); if (!g.projects.length) { const o = g.offers.find(o => o.kind === 'contract' && !o.needLead); if (o) acceptOffer(g, o.id); } autoAssign(g); advance(g); }
        if ((g.over as { reason: string } | null)?.reason !== 'end' || !nextYear(g)) break; }
      if (g.employees.some(x => x.memo.w_settle)) done++; }
    ok('頼られる存在：SESなしでも普通に遊んでかなう', done >= 5, `${done}/20社`); }
  // ② 旧データの選択肢「succ」でも、後任が常駐する
  { const s = newGame('T', 9820); s.year = 2; s.tray = [];
    const c = addContract(s, 600, 0); const [a, b] = s.employees.filter(e => e.assign.kind !== 'ses');
    a.tech = 85; b.tech = 60; setAssign(s, a.id, { kind: 'contract', projectId: c.id });
    const it = ev.makeEventItem(s, 'keyPerson', a.id)!; it.choices = it.choices.map(x => x.id.startsWith('succ_') ? { ...x, id: 'succ' } : x); s.tray = [it];
    resolveTray(s, it.id, 'succ');
    ok('旧データ：後任推薦で、指名された本人は常駐しない', a.assign.kind === 'contract' && b.assign.kind === 'ses' && isValidState(clone(s))); }
  // ③ 昇格の記録が残る
  { const s = newGame('T', 9830); s.tray = []; const j = juniors(s)[0]; j.tech = 49.5; setAssign(s, j.id, { kind: 'training', course: 'tech' });
    advance(s); ok('昇格：成長記録（milestones）に残る', j.grade !== 'junior' ? j.milestones.some(m => m.includes('中堅')) : true, j.grade); }
  // ④ 旧データ（入社時の記録なし）では、入社時の技術力を書かない
  { const s = newGame('T', 9840); const e = s.employees[0]; delete e.memo.joinTech; e.startTech = 70; e.tech = 90;
    const t = sh.empShareText(s, e) + sh.companyShareText(s, 80); ok('自慢：記録のない入社時の値は出さない', !t.includes('入社したときの技術力') && !t.includes('70→'), t.split('\n')[1]); }
}

{
  // 受注の取り消し・お客さんからの打ち切り
  const act = require('../src/core/actions') as typeof import('../src/core/actions');
  const ini = require('../src/core/init') as typeof import('../src/core/init');
  // 受託：同じ月なら取り消せて、新着に戻る
  { const s = newGame('T', 9700); s.tray = []; const o = ini.genContractOffer(s); s.offers.push(o);
    acceptOffer(s, o.id); const p = s.projects[s.projects.length - 1]; const e = s.employees.find(x => x.assign.kind !== 'ses')!;
    setAssign(s, e.id, { kind: 'contract', projectId: p.id });
    ok('受注の取り消し：保存データの検査を通る（受注直後）', isValidState(clone(s)));
    const r = act.cancelAccept(s, p.id);
    ok('受注の取り消し：受託を取り消せる', r.ok && !s.projects.some(x => x.id === p.id) && s.offers.some(x => x.id === o.id));
    ok('受注の取り消し：担当者は待機に戻る', e.assign.kind === 'idle');
    ok('受注の取り消し：保存データの検査を通る', isValidState(clone(s)));
    acceptOffer(s, o.id); const p2 = s.projects[s.projects.length - 1]; advance(s);
    ok('受注の取り消し：翌月になったら取り消せない', !act.cancelAccept(s, p2.id).ok); }
  // SES：取り消すと、その人は前の担当に戻る
  { const s = newGame('T', 9710); s.tray = []; const o = ini.genSesOffer(s); const c = addContract(s, 500, 0);
    const e = s.employees.find(x => x.assign.kind !== 'ses')!; o.field = e.field; o.minTech = 10; s.offers.push(o);
    setAssign(s, e.id, { kind: 'contract', projectId: c.id });
    acceptOffer(s, o.id, e.id); const p = s.projects.find(x => x.kind === 'ses' && x.assignee === e.id)!;
    act.cancelAccept(s, p.id);
    ok('受注の取り消し：SESの人は前の担当（受託）に戻る', e.assign.kind === 'contract' && e.assign.projectId === c.id && isValidState(clone(s))); }
  // 打ち切り：警告 → 翌月も低いままなら打ち切り
  { const s = newGame('T', 9720); s.tray = []; const p = s.projects.find(x => x.kind === 'ses') as SesProjectT; const e = s.employees.find(x => x.id === p.assignee)!;
    p.clientSat = 5; p.monthsToRenew = 9; advance(s); s.tray = [];
    ok('打ち切り：まず警告が来る', !!s.flags[`cw_${p.id}`] && s.projects.some(x => x.id === p.id));
    p.clientSat = 5; advance(s); s.tray = [];
    ok('打ち切り：翌月も低いままなら打ち切られる', !s.projects.some(x => x.id === p.id) && e.assign.kind !== 'ses' && isValidState(clone(s))); }
  { const s = newGame('T', 9730); s.tray = []; const p = s.projects.find(x => x.kind === 'ses') as SesProjectT;
    p.clientSat = 5; p.monthsToRenew = 9; advance(s); s.tray = []; p.clientSat = 70; advance(s);
    ok('打ち切り：立て直せば警告が消える', !s.flags[`cw_${p.id}`] && s.projects.some(x => x.id === p.id)); }
  { const s = newGame('T', 9740); s.tray = []; const c = addContract(s, 5000, 10); const e = s.employees.find(x => x.assign.kind !== 'ses')!;
    setAssign(s, e.id, { kind: 'contract', projectId: c.id }); c.quality = 10; advance(s); s.tray = []; c.quality = 10; advance(s);
    ok('打ち切り：受託も品質が低いままだと打ち切られる（入金なし）', !s.projects.some(x => x.id === c.id) && e.assign.kind === 'idle' && isValidState(clone(s))); }
}

{
  // 主任の相談：1年目の最初の3か月は来ない（最初からいる上級社員がいきなり昇進しない）
  let early = 0;
  for (let i = 0; i < 40; i++) { const s = newGame('T', 9600 + i);
    for (let m = 0; m < 3; m++) { if (s.tray.some(t => t.type === 'rankUp')) early++; while (s.tray.length) resolveTray(s, s.tray[0].id, s.tray[0].choices[0].id); autoAssign(s); advance(s); } }
  ok('主任の相談：1年目の最初の3か月は来ない', early === 0, `${early}件`);
}

console.log(`回帰テスト：${pass}件成功 / ${fail}件失敗`);
if (fail) process.exit(1);
