import { CONFIG, MAN } from './config';
import type { Candidate, Choice, ContractProject, Employee, GameState, SesProject, TrayItem } from './types';
import { chance, rint, weighted } from './rng';
import { addCost, clamp, contractProjects, fmtMan, getEmp, getProject, note, sesProjects, teamOf } from './util';
import { genContractOffer } from './init';
import { affinity, affKey } from './team';
import { isArriving } from './actions';
import { addStory, remember } from './story';
import { referralCandidate } from './cast';
import { makeName } from './names';
import { uid } from './init';
import { holdRank, promote, rankCandidate } from './careers';
import { GRADE_LABEL, RANK_LABEL, RANK_RULE, REAL } from './config';
import { absMonth } from './util';
import { styleMult } from './story';

interface EventDef {
  id: string;
  // 対象（社員ID・案件ID）または true を返す。null で発生しない
  find(s: GameState): string | true | null;
  weight(s: GameState, target: string | true): number;
  make(s: GameState, target: string | true): { title: string; body: string; choices: Choice[] };
  resolve(s: GameState, item: TrayItem, choice: string): void;
  cooldown?: number;
}

const ch = (id: string, label: string, hint: string, head?: string): Choice => (head ? { id, label, hint, head } : { id, label, hint });
const findEmp = (s: GameState, f: (e: Employee) => boolean) => s.employees.find(f)?.id ?? null;
const e_ = (s: GameState, it: TrayItem) => getEmp(s, it.target)!;

// ---- 能力が伸びるイベント用（リアル成長モードでは伸びを小さくする） ----
type StatKey = 'tech' | 'upstream' | 'ai' | 'lead' | 'coach';
const gv = (s: GameState, n: number) => s.realGrowth ? Math.round(n * REAL.growthScale * 10) / 10 : n;
const up = (s: GameState, e: Employee, k: StatKey, n: number) => { e[k] = clamp(Math.round((e[k] + gv(s, n)) * 10) / 10); };
const sesOf = (s: GameState, e: Employee) => (e.assign.kind === 'ses' ? getProject(s, e.assign.projectId) as SesProject | undefined : undefined);
/** SESで常駐中の社員（条件つき）。疲れ切っている人には持ちかけない */
const findSes = (s: GameState, f: (e: Employee, p: SesProject) => boolean) =>
  findEmp(s, e => { const p = sesOf(s, e); return !!p && !e.vacation && e.fatigue < 75 && f(e, p); });
const first = (e: Employee) => e.name.split(' ')[1] ?? e.name;
/** まだ分かっていない相性を n 組明かす */
function revealPairs(s: GameState, n: number): string[] {
  const out: string[] = [];
  const es = s.employees;
  const pairs: [Employee, Employee][] = [];
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) if (!s.flags[affKey(es[i].id, es[j].id)]) pairs.push([es[i], es[j]]);
  while (out.length < n && pairs.length) {
    const [a, b] = pairs.splice(rint(s, 0, pairs.length - 1), 1)[0];
    s.flags[affKey(a.id, b.id)] = 1; out.push(`${first(a)}と${first(b)}`);
  }
  return out;
}
/** 苦手同士が打ち解ける（相性 +1）。起きたらその2人を返す */
function warmUp(s: GameState, p: number, where: string): [Employee, Employee] | null {
  const es = s.employees; const cand: [Employee, Employee][] = [];
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    const k = `afx_${[es[i].id, es[j].id].sort().join('_')}`;
    if (affinity(s, es[i], es[j]) <= -1 && !s.flags[k]) cand.push([es[i], es[j]]);
  }
  if (!cand.length || !chance(s, p)) return null;
  const [a, b] = cand[rint(s, 0, cand.length - 1)];
  s.flags[`afx_${[a.id, b.id].sort().join('_')}`] = 1; s.flags[affKey(a.id, b.id)] = 1;
  addStory(s, a, `${where}で${first(b)}さんと打ち解けた`); addStory(s, b, `${where}で${first(a)}さんと打ち解けた`);
  return [a, b];
}

const EVENTS: EventDef[] = [
  {
    id: 'bigDeal', cooldown: 4,
    find: s => (s.month >= 2 && s.month <= 8 ? findEmp(s, e => e.tech >= 72) ?? null : null) ? true : null,
    weight: () => 3,
    make: () => ({
      title: '高単価の大型案件の打診',
      body: '以前お付き合いのあった企業から、難易度の高い大型の受託開発を相談されました。上級社員を集中させれば大きな売上になりますが、他の仕事が手薄になります。',
      choices: [ch('take', '話を聞く（案件候補に追加）', '高単価・高難度の受託が候補に並ぶ'), ch('skip', '既存顧客を優先して断る', '顧客信頼 +3')],
    }),
    resolve: (s, _i, c) => {
      if (c === 'take') { s.offers.push({ ...genContractOffer(s, true), expires: 2 }); note(s, '📨', '大型案件の候補が届いた（案件タブ）'); }
      else { s.trust = clamp(s.trust + 3); note(s, '🤝', '既存顧客を優先 → 顧客信頼 +3'); }
    },
  },
  {
    id: 'priceDown', cooldown: 3,
    find: s => sesProjects(s).find(p => p.assignee && p.clientSat < 60 && p.rate >= 70 * MAN)?.id ?? null,
    weight: () => 4,
    make: (s, t) => {
      const p = getProject(s, t as string) as SesProject;
      return {
        title: `${p.client}から単価引下げの要請`,
        body: `「予算が厳しくて…」と、月${fmtMan(p.rate)}の契約単価を${fmtMan(p.rate - 8 * MAN)}に下げたいとの相談です。担当者への評価はやや低めです。`,
        choices: [ch('accept', '条件を受け入れる', '単価 −8万、顧客満足 +10'), ch('negotiate', '実績をもとに交渉する', '担当者の技術力次第で成功・失敗'), ch('end', '契約終了を選ぶ', '担当者が社内に戻る。信頼 −3')],
      };
    },
    resolve: (s, it, c) => {
      const p = getProject(s, it.target) as SesProject; if (!p) return;
      const who = getEmp(s, p.assignee);
      if (c === 'accept') { p.rate -= 8 * MAN; p.clientSat = clamp(p.clientSat + 10); note(s, '📉', `${p.client}：単価を引下げ（月 −8万）`); }
      else if (c === 'negotiate') {
        const pOk = clamp(0.35 + ((who?.tech ?? 0) - p.minTech) / 50, 0.1, 0.9);
        if (chance(s, pOk)) { p.clientSat = clamp(p.clientSat + 8); s.trust = clamp(s.trust + 2); note(s, '💪', `${p.client}との交渉に成功。単価据え置き（${who?.name}の実績が評価された）`); }
        else { p.clientSat = clamp(p.clientSat - 15); note(s, '😣', `${p.client}との交渉は不調。顧客満足が下がった`); }
      } else { endSes(s, p); s.trust = clamp(s.trust - 3); note(s, '🚪', `${p.client}との契約を終了。${who?.name ?? ''}が社内に戻る`); }
    },
  },
  {
    id: 'juniorStall', cooldown: 4,
    find: s => s.month >= 2 ? findEmp(s, e => e.grade === 'junior' && e.tech < 40 && e.assign.kind !== 'training' && !s.employees.some(m => m.mentorOf === e.id)) : null,
    weight: () => 3,
    make: (s, t) => {
      const e = getEmp(s, t as string)!;
      return {
        title: `${e.name}さんの成長が伸び悩み`,
        body: `「最近、自分が成長している実感がなくて…」。新人の${e.name}さんが悩んでいるようです。メンターを付けたり研修に出したりすると伸びやすくなります。`,
        choices: [ch('talk', '面談して目標を一緒に立てる', '満足 +8、成長傾向が少し上がる'), ch('study', '書籍・教材を支給する（5万）', '技術力 +3'), ch('keep', '今は様子を見る', '満足 −3')],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); if (!e) return;
      if (c === 'talk') { e.sat = clamp(e.sat + 8); e.growth = Math.min(1.35, e.growth + 0.05); note(s, '🗣️', `${e.name}と面談 → やる気が出た（満足 +8）`); }
      else if (c === 'study') { addCost(s, '教材支給', 5 * MAN); e.tech = clamp(e.tech + 3); note(s, '📚', `${e.name}に教材を支給 → 技術力 +3`); }
      else { e.sat = clamp(e.sat - 3); }
    },
  },
  {
    id: 'aiWave',
    find: s => (s.month >= 3 && !s.flags.aiWave ? true : null),
    weight: () => 8,
    make: () => ({
      title: '生成AIが業界で急速に普及',
      body: '取引先でもAIを使った開発が当たり前になりつつあります。若手向けの単純な案件は単価が下がり始めるかもしれません。',
      choices: [ch('invest', 'AIツールを先行導入する（導入費15万）', '受託の生産性↑。品質リスクは開発標準で抑える'), ch('trial', 'まず一部で試す（5万）', '全員のAI活用力 +3'), ch('keep', '既存のやり方を維持', '費用なし。若手向けSESの単価が下がる')],
    }),
    resolve: (s, _i, c) => {
      s.flags.aiWave = 1;
      if (c === 'invest') { if (!s.aiTool) { s.aiTool = true; addCost(s, 'AIツール導入（割引）', 15 * MAN); } note(s, '🤖', 'AIツールを先行導入。受託の生産性が上がる（品質管理に注意）'); }
      else if (c === 'trial') { addCost(s, 'AI試行', 5 * MAN); s.employees.forEach(e => (e.ai = clamp(e.ai + 3))); note(s, '🧪', 'AIを一部で試行 → 全員のAI活用力 +3'); }
      else note(s, '📰', 'AIの波は様子見。若手向け案件の単価が下がり始めた');
    },
  },
  {
    id: 'fatigue', cooldown: 2,
    find: s => findEmp(s, e => e.fatigue >= 60 && !e.warned && e.assign.kind !== 'rest'),
    weight: () => 5,
    make: (s, t) => {
      const e = getEmp(s, t as string)!;
      return {
        title: `${e.name}さんに疲れが見える`,
        body: `ここ最近、${e.name}さんの残業が増えています（疲労 ${Math.round(e.fatigue)}）。このままだと品質や満足度に響くかもしれません。`,
        choices: [ch('rest', '有給休暇を取ってもらう', '疲労 −15、満足 +5'), ch('thanks', '慰労会を開く（5万）', '疲労 −5、満足 +6'), ch('push', '今は納期を優先してもらう', '疲労 +5、受託なら進捗 +40')],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); if (!e) return;
      if (c === 'rest') { remember(e, 'restGiven'); e.fatigue = clamp(e.fatigue - 15); e.sat = clamp(e.sat + 5); const p = e.assign.kind === 'ses' ? getProject(s, e.assign.projectId) as SesProject : null; if (p) p.clientSat = clamp(p.clientSat - 3); note(s, '🌴', `${e.name}が休暇でリフレッシュ（疲労 −15）`); }
      else if (c === 'thanks') { addCost(s, '慰労会', 5 * MAN); e.fatigue = clamp(e.fatigue - 5); e.sat = clamp(e.sat + 6); note(s, '🍻', `${e.name}を慰労 → 満足 +6`); }
      else { e.fatigue = clamp(e.fatigue + 5); if (e.assign.kind === 'contract') { const p = getProject(s, e.assign.projectId) as ContractProject; if (p) p.progress += 40; } note(s, '🔥', `${e.name}が無理をして納期を優先（疲労 +5）`); }
    },
  },
  {
    id: 'security', cooldown: 3,
    find: s => (s.month >= 1 ? true : null),
    weight: s => (0.9 + s.employees.length * 0.12 + (s.aiTool && s.standards === 0 ? 0.6 : 0)) * (1 - CONFIG.invest.securityCut * s.security) * 1.4,
    make: s => ({
      title: 'セキュリティ上の問題を検知',
      body: `社員のPCで不審な通信が見つかりました。${s.security === 0 ? '対策がまだ整っていないため、影響範囲が読めません。' : '導入済みの対策で、ある程度は封じ込められそうです。'}`,
      choices: [ch('stop', '業務を止めて全面調査（40万）', '確実に収束。顧客信頼 −2'), ch('stage', '範囲を調べて段階的に対応（15万）', `安く済むが、情報漏えいの可能性（対策Lv${s.security}）`)],
    }),
    resolve: (s, _i, c) => {
      s.incidents++;
      if (c === 'stop') { addCost(s, 'セキュリティ全面調査', 40 * MAN); s.trust = clamp(s.trust - 2); note(s, '🛡️', 'セキュリティ問題を全面調査で収束（信頼 −2）'); }
      else {
        addCost(s, 'セキュリティ調査', 15 * MAN);
        if (chance(s, 0.5 * (1 - 0.35 * s.security))) { addCost(s, '情報漏えい対応', 80 * MAN); s.trust = clamp(s.trust - 12); note(s, '🚨', '段階対応の間に情報漏えいが発生（対応費80万・信頼 −12）'); }
        else note(s, '✅', `段階対応で収束${s.security ? '（セキュリティ対策が効いた）' : '（運が良かった）'}`);
      }
    },
  },
  {
    id: 'selfService',
    find: s => (s.month >= 3 && !s.flags.venture ? findEmp(s, e => e.trait === 'tech' && e.assign.kind !== 'ses') ?? findEmp(s, e => e.trait === 'tech') : null),
    weight: s => (s.policy === 'venture' ? 6 : 2),
    make: (s, t) => {
      const e = getEmp(s, t as string)!;
      return {
        title: `${e.name}さんから自社サービスの提案`,
        body: `「業務で作ったツールを、小さなサービスにできないでしょうか？」。${e.name}さんが目を輝かせて提案してきました。`,
        choices: [ch('try', '小規模な試作をやってみる（60万）', '本人の満足・AI活用力↑、新規事業の芽'), ch('later', '今は収益事業を優先する', '本人の満足 −6')],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it);
      if (c === 'try') { s.flags.venture = 1; addCost(s, '自社サービス試作', 60 * MAN); if (e) { e.sat = clamp(e.sat + 12); e.ai = clamp(e.ai + 5); e.milestones.push('自社サービスを提案'); remember(e, 'venture'); addStory(s, e, '自社サービスを提案し、試作が始まった'); }
        for (const x of s.employees) if (x !== e && x.trait === 'tech' && !isArriving(s, x) && x.assign.kind !== 'ses' && x.assign.kind !== 'rest') { remember(x, 'venture'); addStory(s, x, '自社サービスの試作に参加した'); } note(s, '🌱', `${e?.name}の提案で自社サービスの試作を開始`); }
      else if (e) e.sat = clamp(e.sat - 6);
    },
  },
  {
    id: 'nominate', cooldown: 4,
    find: s => sesProjects(s).find(p => p.assignee && p.clientSat >= 85)?.id ?? null,
    weight: () => 4,
    make: (s, t) => {
      const p = getProject(s, t as string) as SesProject; const e = getEmp(s, p.assignee)!;
      return {
        title: `${p.client}から${e.name}さんへの高評価`,
        body: `「${e.name}さんのおかげで助かっています」。${p.client}から、単価の見直しも含めて長くお願いしたいと連絡がありました。`,
        choices: [ch('raise', '単価アップを受ける', '単価 +5万'), ch('trust', '据え置きで関係を深める', '顧客信頼 +5、本人の満足 +5')],
      };
    },
    resolve: (s, it, c) => {
      const p = getProject(s, it.target) as SesProject; if (!p) return; const e = getEmp(s, p.assignee);
      if (c === 'raise') { p.rate += 5 * MAN; note(s, '📈', `${p.client}：単価 +5万（${e?.name}の評価）`); }
      else { s.trust = clamp(s.trust + 5); if (e) e.sat = clamp(e.sat + 5); note(s, '🤝', `${p.client}との関係が深まった（信頼 +5）`); }
      if (e) { addStory(s, e, `${p.client}から高い評価を受けた`); remember(e, 'praised'); }
      p.clientSat = clamp(p.clientSat - 10);
    },
  },
  {
    id: 'studyGroup', cooldown: 4,
    find: s => (s.employees.some(e => e.grade === 'junior') ? findEmp(s, e => e.trait === 'teacher' && e.grade !== 'junior') : null),
    weight: () => 3,
    make: (s, t) => ({
      title: '社内勉強会の提案',
      body: `${getEmp(s, t as string)!.name}さんが「月末に新人向けの勉強会をやりませんか？」と言っています。`,
      choices: [ch('hold', '開催する（10万）', '新人全員の技術力 +2〜3、提案者の満足 +6'), ch('skip', '今月は見送る', '変化なし')],
    }),
    resolve: (s, it, c) => {
      if (c !== 'hold') return;
      addCost(s, '社内勉強会', 10 * MAN);
      s.employees.filter(e => e.grade === 'junior').forEach(e => (e.tech = clamp(e.tech + rint(s, 2, 3))));
      const t = e_(s, it); if (t) t.sat = clamp(t.sat + 6);
      note(s, '🎓', `${t?.name}の勉強会 → 新人の技術力が上がった`);
    },
  },
  {
    id: 'leaderPromo',
    find: s => findEmp(s, e => e.trait === 'leader' && e.tech >= 55 && e.upstream >= 45 && !e.milestones.includes('リーダーに任命')),
    weight: () => 4,
    make: (s, t) => {
      const e = getEmp(s, t as string)!;
      return {
        title: `${e.name}さんがリーダーを志望`,
        body: `「チームを任せてもらえませんか」。${e.name}さんが、リーダーとして案件をまとめたいと申し出てきました。`,
        choices: [ch('promote', 'リーダーに任命する（月給 +4万）', '満足 +15、上流 +5、統率 +8'), ch('later', 'もう少し経験を積んでから', '満足 −8')],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); if (!e) return;
      if (c === 'promote') { e.salary += 4 * MAN; e.sat = clamp(e.sat + 15); e.upstream = clamp(e.upstream + 5); e.lead = clamp(e.lead + 8); e.milestones.push('リーダーに任命'); addStory(s, e, 'リーダーに任命された'); note(s, '⭐', `${e.name}をリーダーに任命`); }
      else { e.sat = clamp(e.sat - 8); remember(e, 'heldBack'); }
    },
  },
  {
    id: 'referral', cooldown: 3,
    find: s => (s.trust >= 68 ? true : null),
    weight: () => 3,
    make: () => ({
      title: '取引先からの紹介',
      body: '「御社の仕事ぶりを聞いて」と、紹介で受託開発の相談が来ました。条件は良さそうです。',
      choices: [ch('meet', '話を聞く（案件候補に追加）', '条件の良い受託が候補に並ぶ'), ch('decline', '手一杯なので断る', '変化なし')],
    }),
    resolve: (s, _i, c) => {
      if (c !== 'meet') return;
      const o = genContractOffer(s); o.price = Math.round(o.price * 1.15 / (10 * MAN)) * 10 * MAN; o.expires = 2;
      s.offers.push(o); note(s, '📨', '紹介の受託案件が候補に追加された');
    },
  },
  {
    id: 'promoReady',
    find: s => findEmp(s, e => !!s.flags[`promo_${e.id}`]),
    weight: () => 20,
    make: (s, t) => {
      const e = getEmp(s, t as string)!; const up = e.grade === 'senior' ? 8 : 6;
      return {
        title: `${e.name}さんが${e.grade === 'senior' ? '上級' : '中堅'}クラスに成長`,
        body: `技術力が ${Math.round(e.tech)} に達し、一人前の${e.grade === 'senior' ? '上級エンジニア' : 'エンジニア'}として任せられる仕事が増えました。待遇はどうしますか？`,
        choices: [ch('raise', `昇給する（月給 +${up}万）`, '満足 +12'), ch('hold', '今は据え置く', '満足 −10')],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); if (!e) return; delete s.flags[`promo_${e.id}`];
      if (c === 'raise') { e.salary += (e.grade === 'senior' ? 8 : 6) * MAN; e.sat = clamp(e.sat + 12); remember(e, 'raised'); note(s, '💴', `${e.name}を昇給`); }
      else { e.sat = clamp(e.sat - 10); remember(e, 'heldBack'); }
    },
  },
  {
    id: 'poach', cooldown: 3,
    find: s => findEmp(s, e => e.sat < 45 && e.tech >= 55 && !s.flags[`quit_${e.id}`]),
    weight: () => 4,
    make: (s, t) => {
      const e = getEmp(s, t as string)!;
      return {
        title: `${e.name}さんに他社からの誘い`,
        body: `${e.name}さんが、他社から好条件で誘われているようです。本人も少し迷っている様子です。`,
        choices: [ch('retain', '待遇を見直して引き留める（月給 +6万）', '満足 +15'), ch('talk', 'じっくり話を聞く', '満足 +6（残るかは本人次第）'), ch('letgo', '本人の意思を尊重する', '月末に退職する')],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); if (!e) return;
      if (c === 'retain') { e.salary += 6 * MAN; e.sat = clamp(e.sat + 15); remember(e, 'raised'); addStory(s, e, '他社の誘いを断り、会社に残ると決めた'); note(s, '🤝', `${e.name}を引き留めた（月給 +6万）`); }
      else if (c === 'talk') { e.sat = clamp(e.sat + 6); note(s, '🗣️', `${e.name}とじっくり話した`); }
      else { s.flags[`quit_${e.id}`] = 1; note(s, '👋', `${e.name}は月末で退職することになった`); }
    },
  },
  {
    id: 'bonus',
    find: s => (s.month === 8 && !s.flags.bonus ? true : null),
    weight: () => 50,
    make: s => ({
      title: '冬の賞与',
      body: `年末です。社員に賞与を出しますか？（1人10万、計${s.employees.length * 10}万）`,
      choices: [ch('pay', '賞与を出す', `全員の満足 +10`), ch('skip', '今年は見送る', '全員の満足 −6')],
    }),
    resolve: (s, _i, c) => {
      s.flags.bonus = 1;
      if (c === 'pay') { addCost(s, '冬の賞与', s.employees.length * 10 * MAN); s.employees.forEach(e => (e.sat = clamp(e.sat + 10))); note(s, '🎁', '冬の賞与を支給 → 全員の満足 +10'); }
      else s.employees.forEach(e => (e.sat = clamp(e.sat - 6)));
    },
  },
  {
    id: 'delay', cooldown: 1,
    find: s => contractProjects(s).find(p => p.deadline <= 1 && p.progress < p.required * 0.75 && p.overdue === 0)?.id ?? null,
    weight: () => 30,
    make: (s, t) => {
      const p = getProject(s, t as string) as ContractProject;
      return {
        title: `「${p.title}」が遅れ気味`,
        body: `${p.client}の案件の進捗が ${Math.round((p.progress / p.required) * 100)}% です。このままでは納期に間に合いません。`,
        choices: [ch('negotiate', '顧客と納期を調整する', '納期 +1か月、顧客信頼 −3'), ch('push', '負担を承知で続行する', '担当者の疲労 +8、進捗 +60'), ch('later', '人員を追加して対応する', '（社員タブで担当を追加してください）')],
      };
    },
    resolve: (s, it, c) => {
      const p = getProject(s, it.target) as ContractProject; if (!p) return;
      if (c === 'negotiate') { p.deadline += 1; s.trust = clamp(s.trust - 3); note(s, '📅', `「${p.title}」の納期を1か月延長（信頼 −3）`); }
      else if (c === 'push') { teamOf(s, p.id).forEach(e => (e.fatigue = clamp(e.fatigue + 8))); p.progress += 60; note(s, '🔥', `「${p.title}」を突貫で進めた（チームの疲労 +8）`); }
    },
  },
  {
    id: 'clash', cooldown: 3,
    find: s => {
      for (const p of contractProjects(s)) {
        const t = teamOf(s, p.id);
        for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) if (affinity(s, t[i], t[j]) <= -1) return `${t[i].id}`;
      }
      return null;
    },
    weight: () => 4,
    make: (s, t) => {
      const a = getEmp(s, t as string)!; const p = getProject(s, (a.assign as { projectId: string }).projectId) as ContractProject;
      const b = teamOf(s, p.id).find(x => x.id !== a.id && affinity(s, a, x) <= -1)!;
      return {
        title: `${a.name.split(' ')[0]}さんと${b.name.split(' ')[0]}さんの意見がぶつかる`,
        body: `「${p.title}」の進め方をめぐって、2人の意見が合わないようです。チームの空気が少しピリピリしています。`,
        choices: [ch('talk', '話し合いの場を設ける（5万）', '2人の満足 +5。お互いを理解して少し歩み寄る'), ch('split', 'どちらかを別の担当にする', '（社員タブで担当を変えてください）'), ch('keep', '仕事は仕事、と様子を見る', '2人の満足 −4')],
        target: a.id,
      } as { title: string; body: string; choices: Choice[] };
    },
    resolve: (s, it, c) => {
      const a = e_(s, it); if (!a || a.assign.kind !== 'contract') return;
      const b = teamOf(s, a.assign.projectId).find(x => x.id !== a.id && affinity(s, a, x) <= -1);
      if (!b) return;
      s.flags[affKey(a.id, b.id)] = 1;
      if (c === 'talk') { addCost(s, '話し合いの場', 5 * MAN); a.sat = clamp(a.sat + 5); b.sat = clamp(b.sat + 5); a.coach = clamp(a.coach + 2); b.coach = clamp(b.coach + 2); note(s, '☕', `${a.name}と${b.name}が腹を割って話した（満足 +5・指導 +2）`); }
      else if (c === 'keep') { a.sat = clamp(a.sat - 4); b.sat = clamp(b.sat - 4); }
    },
  },
  {
    id: 'sesReferral', cooldown: 4,
    find: s => {
      if (s.month < 2 || s.month >= CONFIG.months - 2 || s.employees.length >= s.seats) return null;
      const p = sesProjects(s).find(x => x.assignee && x.clientSat >= 75 && x.months >= 4 && !s.flags[`rf_${x.assignee}`]);
      return p?.assignee ?? null;
    },
    weight: () => 3,
    make: (s, t) => {
      const e = getEmp(s, t as string)!; const p = getProject(s, (e.assign as { projectId: string }).projectId) as SesProject;
      return {
        title: `${e.name.split(' ')[0]}さんから人材の紹介`,
        body: `「${p.client}の現場で一緒の、別会社のエンジニアが転職を考えているんです。うちの雰囲気に合いそうなので、会ってみませんか？」と${e.name}さんが言っています。`,
        choices: [ch('meet', '会ってみる（採用候補に追加）', '紹介者と気が合う人材。採用費は半額'), ch('skip', '今は採用を考えていない', '変化なし')],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); if (!e) return;
      s.flags[`rf_${e.id}`] = 1;
      if (c !== 'meet') return;
      const p = getProject(s, (e.assign as { projectId: string }).projectId) as SesProject | undefined;
      const cand = referralCandidate(s, uid(s, 'c'), e, p?.client ?? '常駐先');
      cand.name = makeName(s, new Set([...s.employees.map(x => x.name), ...s.candidates.map(x => x.name)]));
      s.candidates.push(cand);
      note(s, '🤝', `${e.name}の紹介で、${cand.name}さんが採用候補に（採用タブ）`);
    },
  },
  {
    id: 'rankUp', cooldown: 1,
    // 1年目の最初の3か月は出さない。条件を満たしても毎月必ずではなく、ある月にふと相談が来る
    find: s => (absMonth(s) < 3 ? null : rankCandidate(s)?.e.id ?? null),
    weight: () => 4,
    make: (s, t) => {
      const e = getEmp(s, t as string)!; const to = rankCandidate(s)!.to;
      const r = RANK_RULE[to];
      return {
        title: `${e.name}さんを${RANK_LABEL[to]}に任命しますか？`,
        body: `${e.name}さんは${RANK_LABEL[to]}にふさわしい力をつけてきました（技術${Math.round(e.tech)}・統率${Math.round(e.lead)}）。${to === 'director' ? '部長は会社全体を支え、毎月みんなの満足と顧客信頼が少し上がります。' : `リーダーを務めるとチーム力 +${Math.round(r.prod * 100)}%。`}`,
        choices: [ch('promote', `任命する（月給 +${r.raise}万）`, '本人の満足 +10'), ch('hold', 'まだ早い', '本人の満足 −5（3か月後にまた相談）')],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); if (!e) return; const rc = rankCandidate(s);
      if (c === 'promote' && rc && rc.e.id === e.id) promote(s, e, rc.to); else holdRank(s, e);
    },
  },
  // ===== 社内イベント =====
  {
    id: 'companyTrip', cooldown: 1,
    find: s => (s.month === 5 && !s.flags[`trip_${s.year}`] && s.employees.length >= 3 ? true : null),
    weight: () => 6,
    make: s => {
      const n = s.employees.length;
      return {
        title: '社員旅行の季節です',
        body: `毎年恒例の社員旅行をどうするか、幹事から相談がありました（社員 ${n}人）。週末なので、常駐先の仕事には影響しません。ふだん別の現場にいる人同士が知り合う機会にもなります。`,
        choices: [
          ch('trip', '1泊2日の社員旅行', '全員 疲労 −15・満足 +8・みんなの相性が分かる・苦手同士が打ち解けることも', `費用 ${4 * n}万`),
          ch('bbq', '日帰りのBBQ', '全員 疲労 −6・満足 +4・相性が2組分かる', `費用 ${n}万`),
          ch('skip', '今年は見送る', '全員 満足 −2', '費用 0円'),
        ],
      };
    },
    resolve: (s, _i, c) => {
      s.flags[`trip_${s.year}`] = 1;
      const n = s.employees.length;
      if (c === 'trip') {
        addCost(s, '社員旅行', 4 * n * MAN);
        for (const e of s.employees) { e.fatigue = clamp(e.fatigue - 15); e.sat = clamp(e.sat + 8); remember(e, 'trip'); }
        revealPairs(s, 99);
        note(s, '🚌', `社員旅行へ！ 温泉と宴会で、全員 疲労 −15・満足 +8。みんなの相性が分かった`);
        const w = warmUp(s, 0.6, '社員旅行の夜');
        if (w) note(s, '🌙', `旅行の夜、${w[0].name}と${w[1].name}が語り明かして打ち解けた（相性が改善）`);
        const sk = s.employees.find(e => !e.styleKnown);
        if (sk && chance(s, 0.5)) { sk.styleKnown = true; addStory(s, sk, '社員旅行で、自分の伸び方を話してくれた'); note(s, '🔍', `旅先の雑談で、${sk.name}の伸び方が分かった`); }
      } else if (c === 'bbq') {
        addCost(s, '社内BBQ', n * MAN);
        for (const e of s.employees) { e.fatigue = clamp(e.fatigue - 6); e.sat = clamp(e.sat + 4); }
        const r = revealPairs(s, 2);
        note(s, '🍖', `日帰りBBQで息抜き（全員 疲労 −6・満足 +4）${r.length ? `。${r.join('、')}の相性が分かった` : ''}`);
        const w = warmUp(s, 0.25, 'BBQ');
        if (w) note(s, '🌙', `BBQで${w[0].name}と${w[1].name}が意外な共通点を見つけた（相性が改善）`);
      } else { for (const e of s.employees) e.sat = clamp(e.sat - 2); note(s, '🗓️', '今年の社員旅行は見送り（全員 満足 −2）'); }
    },
  },
  {
    id: 'drinks', cooldown: 4,
    find: s => (s.month >= 1 && s.employees.length >= 3 && !(s.month >= 5 && s.month <= 6 && !s.flags[`trip_${s.year}`]) ? findEmp(s, e => e.sat >= 55 && e.trait !== 'tech') ?? s.employees[0].id : null),
    weight: () => 2,
    make: (s, t) => {
      const e = getEmp(s, t as string)!; const n = s.employees.length; const cost = Math.max(1, Math.round(n * 0.5));
      return {
        title: `${first(e)}さんが「今日みんなで一杯どうですか？」`,
        body: `金曜の夕方、${e.name}さんが声をかけています。ふだん常駐先にいる人も、たまには顔を出せそうです。（参加は自由。お酒が苦手な人はソフトドリンクで）`,
        choices: [
          ch('pay', '会社で費用を持つ', '全員 満足 +4・疲労 −3・相性が1〜2組分かる', `費用 ${cost}万`),
          ch('self', '有志で楽しんでもらう', `${first(e)}さんたち数人の満足 +2`),
          ch('skip', '今日は見送る', '変化なし'),
        ],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it);
      if (c === 'pay') {
        addCost(s, '飲み会（会社負担）', Math.max(1, Math.round(s.employees.length * 0.5)) * MAN);
        for (const x of s.employees) { x.sat = clamp(x.sat + 4); x.fatigue = clamp(x.fatigue - 3); }
        const r = revealPairs(s, rint(s, 1, 2));
        note(s, '🍻', `会社負担の飲み会（全員 満足 +4）${r.length ? `。${r.join('、')}の相性が分かった` : ''}`);
        const w = warmUp(s, 0.3, '飲み会');
        if (w) note(s, '🌙', `飲み会で${w[0].name}と${w[1].name}の距離が縮まった（相性が改善）`);
      } else if (c === 'self') {
        const g = [e, ...s.employees.filter(x => x !== e && chance(s, 0.4))].filter(Boolean);
        for (const x of g) x.sat = clamp(x.sat + 2);
        note(s, '🍻', `有志の飲み会に${g.length}人が参加（満足 +2）`);
      }
    },
  },
  // ===== SESの現場で伸びるイベント（伸びる代わりに疲れる） =====
  {
    id: 'cutover', cooldown: 3,
    find: s => findSes(s, (e, p) => p.months >= 3 && e.sesMonths >= 2 && !s.flags[`hc_${e.id}`]),
    weight: () => 2,
    make: (s, t) => {
      const e = getEmp(s, t as string)!; const p = sesOf(s, e)!;
      return {
        title: `${p.client}がカットオーバー（本番稼働）`,
        body: `${p.client}のシステムが、いよいよ本番稼働を迎えます。週末の切替作業も含めて、${e.name}さんの力を貸してほしいと頼まれました（いまの疲労 ${Math.round(e.fatigue)}）。`,
        choices: [
          ch('full', '全力で支える', `技術 +${gv(s, 3)}・上流 +${gv(s, 2)}・顧客満足 +10・疲労 +15。翌月はハイパーケア（本番直後の手厚い対応）の相談が来る`),
          ch('normal', '通常の体制で対応する', '顧客満足 +3'),
        ],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); const p = e && sesOf(s, e); if (!e || !p) return;
      if (c === 'full') {
        up(s, e, 'tech', 3); up(s, e, 'upstream', 2); p.clientSat = clamp(p.clientSat + 10); e.fatigue = clamp(e.fatigue + 15);
        s.flags[`hc_${e.id}`] = absMonth(s) + 1;
        addStory(s, e, `${p.client}の本番稼働を支えた`);
        note(s, '🏁', `${e.name}が${p.client}のカットオーバーを支えた（技術 +${gv(s, 3)}・上流 +${gv(s, 2)}・疲労 +15）`);
      } else { p.clientSat = clamp(p.clientSat + 3); note(s, '🏁', `${p.client}のカットオーバーに通常の体制で対応`); }
    },
  },
  {
    id: 'hypercare', cooldown: 1,
    find: () => null, // ランダムでは出さない（buildTray で必ず出す）
    weight: () => 0,
    make: (s, t) => {
      const e = getEmp(s, t as string)!; const p = sesOf(s, e)!;
      return {
        title: `${p.client}：本番直後のハイパーケア期間`,
        body: `本番稼働の直後は、利用者からの問い合わせや小さな不具合が集中します。${p.client}から、${e.name}さんにもう少し張り付いてほしいと相談がありました（いまの疲労 ${Math.round(e.fatigue)}）。`,
        choices: [
          ch('stay', '張り付いて対応する', `上流 +${gv(s, 3)}・技術 +${gv(s, 1)}・顧客満足 +8・顧客信頼 +2・疲労 +12`),
          ch('hand', '引き継ぎを整えて通常体制に戻す', '顧客満足 +2・疲労 −5'),
        ],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); if (!e) return; delete s.flags[`hc_${e.id}`];
      const p = sesOf(s, e); if (!p) return;
      if (c === 'stay') {
        up(s, e, 'upstream', 3); up(s, e, 'tech', 1); p.clientSat = clamp(p.clientSat + 8); s.trust = clamp(s.trust + 2); e.fatigue = clamp(e.fatigue + 12);
        remember(e, 'cutover'); addStory(s, e, `${p.client}のハイパーケアを乗り切った`);
        e.say = 'カットオーバー、無事に乗り切りました。お客さんに「助かった」って言ってもらえて…疲れたけど、やってよかったです';
        note(s, '🛟', `${e.name}がハイパーケアを乗り切った（上流 +${gv(s, 3)}・顧客信頼 +2・疲労 +12）`);
      } else { p.clientSat = clamp(p.clientSat + 2); e.fatigue = clamp(e.fatigue - 5); note(s, '🛟', `${e.name}が引き継ぎを整えて、通常体制に戻った（疲労 −5）`); }
    },
  },
  {
    id: 'otherCoMentor', cooldown: 4,
    find: s => findSes(s, e => e.tech < 85 && e.sesMonths >= 1),
    weight: () => 2,
    make: (s, t) => {
      const e = getEmp(s, t as string)!; const p = sesOf(s, e)!;
      return {
        title: `${p.client}の現場で、他社のベテランが声をかけてくれた`,
        body: `「よかったら、設計の考え方を教えようか？」。${p.client}で一緒に働く別会社のベテランエンジニアが、${e.name}さんを気にかけてくれています。業務時間外に少し勉強会をしてくれるそうです。`,
        choices: [
          ch('learn', '教わる時間を作ってもらう', `技術 +${gv(s, 4)}・AI +${gv(s, 1)}・疲労 +4（教わって伸びるタイプなら、さらに伸びる）`),
          ch('thanks', 'お礼だけ伝えておく', '変化なし'),
        ],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); const p = e && sesOf(s, e); if (!e || !p || c !== 'learn') return;
      const m = styleMult(s, e, 'pair');
      up(s, e, 'tech', 4 * m); up(s, e, 'ai', 1); e.fatigue = clamp(e.fatigue + 4); e.sat = clamp(e.sat + 2);
      addStory(s, e, `${p.client}で他社のベテランに設計を教わった`);
      note(s, '💡', `${e.name}が他社のベテランに教わった（技術 +${gv(s, Math.round(4 * m * 10) / 10)}）`);
    },
  },
  {
    id: 'clientTalk', cooldown: 4,
    find: s => findSes(s, e => e.upstream < 85),
    weight: () => 2,
    make: (s, t) => {
      const e = getEmp(s, t as string)!; const p = sesOf(s, e)!;
      return {
        title: `${p.client}の打合せに同席してほしい`,
        body: `${p.client}の業務担当の方との打合せに、${e.name}さんも同席してほしいと頼まれました。お客さんの業務や困りごとを、直接聞ける機会です。`,
        choices: [
          ch('join', '同席して話を聞いてもらう', `上流 +${gv(s, 4)}・顧客満足 +4・疲労 +6`),
          ch('skip', '開発に専念してもらう', '変化なし'),
        ],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); const p = e && sesOf(s, e); if (!e || !p || c !== 'join') return;
      up(s, e, 'upstream', 4); p.clientSat = clamp(p.clientSat + 4); e.fatigue = clamp(e.fatigue + 6);
      remember(e, 'clientTalk');
      if ((e.memo.clientTalk ?? 0) === 2) addStory(s, e, `${p.client}のお客さんと直接話せるようになった`);
      note(s, '🗨️', `${e.name}が${p.client}の打合せに同席（上流 +${gv(s, 4)}・疲労 +6）`);
    },
  },
  {
    id: 'sesLead', cooldown: 5,
    find: s => findSes(s, e => e.sesMonths >= 3 && e.tech >= 45 && e.lead < 85),
    weight: () => 2,
    make: (s, t) => {
      const e = getEmp(s, t as string)!; const p = sesOf(s, e)!;
      return {
        title: `${p.client}で、まとめ役を任されそう`,
        body: `${p.client}から、協力会社のメンバー数人のまとめ役を${e.name}さんに任せたいと打診がありました。責任は重くなりますが、人をまとめる経験が積めます（いまの疲労 ${Math.round(e.fatigue)}）。`,
        choices: [
          ch('lead', '引き受ける', `統率 +${gv(s, 5)}・指導 +${gv(s, 2)}・顧客満足 +6・疲労 +12（任されて伸びるタイプなら、さらに伸びる）`),
          ch('decline', '今の役割に専念する', '変化なし'),
        ],
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); const p = e && sesOf(s, e); if (!e || !p || c !== 'lead') return;
      const m = styleMult(s, e, 'duty');
      up(s, e, 'lead', 5 * m); up(s, e, 'coach', 2); p.clientSat = clamp(p.clientSat + 6); e.fatigue = clamp(e.fatigue + 12);
      remember(e, 'sesLead'); addStory(s, e, `${p.client}でまとめ役を任された`);
      note(s, '🚩', `${e.name}が${p.client}でまとめ役に（統率 +${gv(s, Math.round(5 * m * 10) / 10)}・疲労 +12）`);
    },
  },
  // ===== 2年目から：主力の取り合い（特定の社員に頼りすぎない経営を考えるきっかけ） =====
  {
    id: 'keyPerson', cooldown: 5,
    find: s => {
      if (s.year < 2 || s.month >= CONFIG.months - 2 || s.challenge === 'noSes') return null; // SESなしシナリオでは起きない
      const star = [...s.employees].filter(e => e.assign.kind === 'contract' && e.tech >= 70 && !e.vacation).sort((a, b) => b.tech - a.tech)[0];
      return star?.id ?? null;
    },
    weight: () => 3,
    make: (s, t) => {
      const e = getEmp(s, t as string)!; const cp = getProject(s, (e.assign as { projectId: string }).projectId) as ContractProject;
      const client = keyClient(s); const rate = keyRate(s, e);
      const succ = successorOf(s, e);
      const choices = [ch('send', `${first(e)}さんを送り出す`, `高単価のSESが始まる・受託「${cp?.title ?? ''}」は${first(e)}さん抜きになる`, `月${Math.round(rate / MAN)}万`)];
      if (succ) choices.push(ch(`succ_${succ.id}`, `代わりに${first(succ)}さんを推薦する`, `${first(succ)}さんに大きなチャンス（満足 +6）・顧客信頼 +1・受託はそのまま`, `月${Math.round(keyRate(s, succ, true) / MAN)}万`));
      choices.push(ch('decline', '今回はお断りする', '顧客信頼 −2・受託はそのまま', '売上 増えない'));
      return {
        title: `${client}から「${first(e)}さんに来てほしい」と指名`,
        body: `${client}から、${e.name}さん（技術${Math.round(e.tech)}）を名指しで、常駐してほしいという依頼が届きました。条件は良いのですが、${first(e)}さんはいま受託「${cp?.title ?? ''}」の主力です。会社として、誰をどこに置くか決めどころです。`,
        choices,
      };
    },
    resolve: (s, it, c) => {
      const e = e_(s, it); if (!e) return;
      const client = keyClient(s);
      if (c === 'decline') { s.trust = clamp(s.trust - 2); note(s, '🙇', `${client}からの指名をお断りした（顧客信頼 −2）`); return; }
      const isSucc = c === 'succ' || c.startsWith('succ_');
      // 決裁を待つ間に配置が変わっていたら、ここで確かめ直す（同じ人がSESを二重に持たないように）
      // 旧データの選択肢ID 'succ' は、後任をその場で選び直す（指名された本人を送らない）
      const who = !isSucc ? e : c === 'succ' ? successorOf(s, e) : getEmp(s, c.slice(5));
      if (!who || who.assign.kind === 'ses' || isArriving(s, who) || (isSucc && who.id === e.id)) { note(s, '🔄', `${client}からの指名は、配置が変わっていたため見送りになった`); return; }
      const rate = keyRate(s, who, isSucc);
      const c2 = isSucc ? 'succ' : c;
      const p: SesProject = { id: uid(s, 'p'), kind: 'ses', client, field: who.field, minTech: Math.max(35, Math.round(who.tech) - 5), rate, renewEvery: CONFIG.ses.renewEvery, monthsToRenew: CONFIG.ses.renewEvery, clientSat: isSucc ? 62 : 72, assignee: who.id, months: 0 };
      s.projects.push(p);
      if (who.mentorOf) who.mentorOf = null;
      who.assign = { kind: 'ses', projectId: p.id }; who.sesMonths = 0; who.memo.sesStart = Math.round(who.tech);
      if (c2 === 'succ') { who.sat = clamp(who.sat + 6); s.trust = clamp(s.trust + 1); addStory(s, who, `${first(e)}さんの代わりに${client}へ推薦された`); note(s, '🌟', `${first(e)}さんの代わりに、${who.name}を${client}へ推薦（月${Math.round(rate / MAN)}万）`); }
      else { addStory(s, e, `${client}から名指しで呼ばれた`); note(s, '📣', `${e.name}が指名を受けて${client}へ（月${Math.round(rate / MAN)}万）`); }
    },
  },
];

const KEY_CLIENTS = ['ミナト物流', 'カザミ製薬', 'オオトリ不動産', 'ツムギ銀行'];
const keyClient = (s: GameState) => { const used = new Set(s.projects.filter(p => p.kind === 'ses').map(p => p.client)); return KEY_CLIENTS.find(c => !used.has(c)) ?? KEY_CLIENTS[s.year % KEY_CLIENTS.length]; };
/** 指名された人の単価（相場より高め）。推薦した後任は相場どおり */
function keyRate(_s: GameState, e: Employee, plain = false) {
  const t = e.tech >= 70 ? 'senior' : e.tech >= 50 ? 'mid' : 'junior';
  const [lo, hi] = CONFIG.ses.rate[t];
  return Math.round(plain ? (lo + hi) / 2 : hi + 10) * MAN;
}
/** 後任候補：常駐していない、技術50以上の別の社員 */
const successorOf = (s: GameState, e: Employee) => [...s.employees].filter(o => o.id !== e.id && o.assign.kind !== 'ses' && o.tech >= 50 && !isArriving(s, o)).sort((a, b) => b.tech - a.tech)[0] ?? null;

// ---- 決裁トレイの組み立て ----
/** 保存データの上限に収まるように文章の長さをそろえる */
export function fitItem(t: TrayItem): TrayItem {
  const cut = (v: string, n: number) => (v.length > n ? v.slice(0, n - 1) + '…' : v);
  return { ...t, title: cut(t.title, 80), body: cut(t.body, 300), choices: t.choices.map(c => ({ ...c, label: cut(c.label, 60), hint: cut(c.hint, 80), ...(c.head ? { head: cut(c.head, 24) } : {}) })) };
}
export function buildTray(s: GameState) {
  const tray: TrayItem[] = [];
  // SES 契約更新
  for (const p of sesProjects(s)) {
    if (p.monthsToRenew > 0) continue;
    const e = getEmp(s, p.assignee);
    if (p.clientSat < 40) {
      tray.push({ id: `renew_${p.id}`, type: 'renewEnd', title: `${p.client}が契約を更新しない意向`, body: `顧客満足が低く（${Math.round(p.clientSat)}）、今期で契約終了の連絡がありました。${e?.name ?? ''}さんは来月から社内に戻ります。`, choices: [ch('ok', '了解した', '担当者は社内に戻る')], target: p.id, required: true });
    } else {
      const rm = Math.round(p.rate / MAN); const who = e ? e.name.split(' ')[1] ?? e.name : '担当者';
      const choices = [ch('continue', '継続する', `安定した売上が3か月続く・${who}さんは3か月 社内の仕事に回せない`, `月${rm}万`), ch('end', '今回で終了する', `${who}さんが社内に戻る・受託や新人育成に回せる`, `売上 −${rm}万/月`)];
      if (p.clientSat >= 75) choices.splice(1, 0, ch('raise', `単価アップを交渉する（+${Math.round(CONFIG.rateNegotiate / MAN)}万）`, `評価が高いので交渉の余地あり・失敗すると顧客満足 −8`, `月${rm + Math.round(CONFIG.rateNegotiate / MAN)}万？（成功率 約${Math.round(raiseChance(s, p) * 100)}%）`));
      tray.push({ id: `renew_${p.id}`, type: 'renew', title: `${p.client}との契約更新`, body: `月${fmtMan(p.rate)}・担当 ${e?.name ?? '未定'}。顧客満足 ${Math.round(p.clientSat)}。次の${p.renewEvery}か月も継続しますか？`, choices, target: p.id, required: true });
    }
  }
  // 面談（退職の前兆）
  for (const e of s.employees) {
    if (!e.warned) continue;
    tray.push({
      id: `iv_${e.id}`, type: 'interview', title: `${e.name}さんとの面談`,
      body: `${e.name}さんの様子が気になります（満足 ${Math.round(e.sat)}・疲労 ${Math.round(e.fatigue)}）。このままだと退職につながるかもしれません。`,
      choices: [ch('rest', '休養させる（来月は休み）', '疲労 −22、満足 +8'), ch('raise', '待遇を上げる（月給 +3万）', '満足 +15'), ch('listen', '話を聞く', '満足 +5')],
      target: e.id, required: true,
    });
  }
  // カットオーバーの翌月は、必ずハイパーケアの相談が来る
  const hc = EVENTS.find(ev => ev.id === 'hypercare')!;
  for (const e of s.employees) {
    if (s.flags[`hc_${e.id}`] === undefined) continue;
    if (s.flags[`hc_${e.id}`] !== absMonth(s) || !sesOf(s, e)) { delete s.flags[`hc_${e.id}`]; continue; }
    const m = hc.make(s, e.id);
    tray.push({ id: `ev_hypercare_${e.id}_${s.month}`, type: 'hypercare', title: m.title, body: m.body, choices: m.choices, target: e.id, required: true });
  }
  // 社員旅行：9月に出なかったら、10月に必ず相談が来る
  if (s.month === 6 && !s.flags[`trip_${s.year}`] && s.employees.length >= 3) {
    const m = EVENTS.find(ev => ev.id === 'companyTrip')!.make(s, true);
    tray.push({ id: `ev_companyTrip_${s.month}`, type: 'companyTrip', title: m.title, body: m.body, choices: m.choices, required: true });
  }
  // ランダムイベント
  const picked: TrayItem[] = [];
  const pool = EVENTS.filter(ev => ev.id !== 'hypercare').map(ev => ({ ev, t: s.flags[`cd_${ev.id}`] && s.flags[`cd_${ev.id}`] > s.month ? null : ev.find(s) }))
    .filter(x => x.t !== null);
  for (let n = 0; n < (s.month < 2 ? CONFIG.eventsEarly : CONFIG.eventsPerMonth) && pool.length; n++) {
    const sel = weighted(s, pool.map(x => ({ item: x, w: x.ev.weight(s, x.t!) * (n === 0 ? 1 : 0.6) })));
    if (!sel) break;
    if (n > 0 && !chance(s, 0.55)) break;
    pool.splice(pool.indexOf(sel), 1);
    const m = sel.ev.make(s, sel.t!);
    picked.push({ id: `ev_${sel.ev.id}_${s.month}`, type: sel.ev.id, title: m.title, body: m.body, choices: m.choices, target: sel.t === true ? undefined : sel.t!, required: true });
    s.flags[`cd_${sel.ev.id}`] = s.month + (sel.ev.cooldown ?? 99);
  }
  s.tray = [...tray, ...picked].map(fitItem);
}

/** 珍しい人材が来たときの知らせ（決裁トレイの先頭に出す） */
export function rareNews(s: GameState, c: Candidate): TrayItem | null {
  if (!c.special || c.special.kind === 'referral') return null;
  const fixed = c.special.kind === 'fixed';
  return fitItem({
    id: `rare_${c.id}`, type: 'rareNews', target: c.id, required: true,
    title: fixed ? `社長、業界で有名な${c.name}さんが転職先を探しているそうです` : `社長、どこか見覚えのある${c.name}さんが応募してきました`,
    body: `${fixed ? 'うわさの人材です。' : ''}${c.special.note}。この人は${c.stay ?? 1}か月だけ採用の候補にいます（${GRADE_LABEL[c.grade]}・技術${c.tech}・採用費${Math.round(c.hireCost / MAN)}万）。`,
    choices: [ch('meet', '採用タブで会ってみる', '採用タブが開きます（採用するかはそこで決める）'), ch('pass', '今回は見送る', '候補から外れる')],
  });
}

/** テスト用：指定のイベントを、指定の対象で決裁に作る */
export function makeEventItem(s: GameState, type: string, target?: string): TrayItem | null {
  const ev = EVENTS.find(x => x.id === type); if (!ev) return null;
  const m = ev.make(s, target ?? true);
  return { id: `ev_${type}_${s.month}_t`, type, title: m.title, body: m.body, choices: m.choices, target, required: true };
}
export function forceEvent(s: GameState, type: string) { const it = makeEventItem(s, type); if (it) s.tray.push(it); return !!it; }

/** 対象（社員・案件）がもう存在しない決裁を取り消す */
/** 単価交渉の成功率：顧客満足と、担当者の技術の余裕で決まる */
export function raiseChance(s: GameState, p: SesProject) {
  const e = getEmp(s, p.assignee);
  return clamp((p.clientSat - 60) / 40 + ((e?.tech ?? 0) - p.minTech) / 100 + (e?.cert ?? 0) * 0.05, 0.2, 0.9);
}

export function pruneTray(s: GameState) {
  s.tray = s.tray.filter(t => !t.target || s.employees.some(e => e.id === t.target) || s.projects.some(p => p.id === t.target) || s.candidates.some(c => c.id === t.target));
}

export function endSes(s: GameState, p: SesProject) {
  const e = getEmp(s, p.assignee);
  if (e) { e.assign = { kind: 'idle' }; e.sesMonths = 0; }
  s.projects = s.projects.filter(x => x.id !== p.id);
}

export function resolveTray(s: GameState, itemId: string, choiceId: string) {
  if (s.over) return;
  const it = s.tray.find(t => t.id === itemId);
  if (!it || !it.choices.some(c => c.id === choiceId)) { pruneTray(s); return; }
  s.tray = s.tray.filter(t => t.id !== itemId);
  try { resolveItem(s, it, choiceId); } finally { pruneTray(s); }
}

function resolveItem(s: GameState, it: TrayItem, choiceId: string) {
  if (it.type === 'rareNews') {
    const c = s.candidates.find(x => x.id === it.target); if (!c) return;
    if (choiceId === 'pass') { s.candidates = s.candidates.filter(x => x.id !== c.id); note(s, '👋', `${c.name}さんとの面談は見送った`); }
    else note(s, '📇', `${c.name}さんと会ってみることに（採用タブ）`);
    return;
  }
  if (it.type === 'renew' || it.type === 'renewEnd') {
    const p = getProject(s, it.target) as SesProject; if (!p) return;
    if (choiceId === 'continue') { p.monthsToRenew = p.renewEvery; note(s, '📝', `${p.client}との契約を継続`); }
    else if (choiceId === 'raise') {
      p.monthsToRenew = p.renewEvery;
      if (chance(s, raiseChance(s, p))) { p.rate += CONFIG.rateNegotiate; const e = getEmp(s, p.assignee); if (e) { e.sat = clamp(e.sat + 5); addStory(s, e, `${p.client}との単価交渉がまとまった`); } note(s, '📈', `${p.client}との単価交渉に成功！（月 +${Math.round(CONFIG.rateNegotiate / MAN)}万）`); }
      else { p.clientSat = clamp(p.clientSat - 8); note(s, '😅', `${p.client}との単価交渉は見送りに。契約は同じ条件で継続（顧客満足 −8）`); }
    }
    else { const n = getEmp(s, p.assignee)?.name; endSes(s, p); note(s, '🏠', `${p.client}との契約が終了。${n ?? ''}が帰社`); }
    return;
  }
  if (it.type === 'interview') {
    const e = getEmp(s, it.target); if (!e) return;
    e.warned = false;
    if (choiceId === 'rest') {
      remember(e, 'restGiven');
      if (e.assign.kind === 'ses') { const p = getProject(s, e.assign.projectId) as SesProject; if (p) p.clientSat = clamp(p.clientSat - 5); e.fatigue = clamp(e.fatigue - 15); e.sat = clamp(e.sat + 8); note(s, '🌴', `${e.name}に長めの休暇（常駐先の満足 −5）`); }
      else { e.assign = { kind: 'rest' }; e.sat = clamp(e.sat + 8); note(s, '🌴', `${e.name}は今月休養する`); }
    } else if (choiceId === 'raise') { e.salary += 3 * MAN; e.sat = clamp(e.sat + 15); remember(e, 'raised'); note(s, '💴', `${e.name}の待遇を改善（月給 +3万）`); }
    else { e.sat = clamp(e.sat + 5); note(s, '🗣️', `${e.name}の話を聞いた`); }
    return;
  }
  EVENTS.find(ev => ev.id === it.type)?.resolve(s, it, choiceId);
}
