import { companyShareText, empShareText, X_MAX, xIntentUrl, xWeight } from '../core/share';
import { CHALLENGE_GOALS, challengeTier, TIER_MARK, APP_VERSION } from '../core/config';
import { REAL, CHALLENGES, MASTERY, PRESTIGE, RANK_LABEL, COURSE_LABEL, CONFIG, FEEDBACK_URL, FIELD_LABEL, GRADE_LABEL, MAN, POLICIES, TRAIT_DESC, TRAIT_LABEL } from '../core/config';
import type { ChallengeId, Assignment, ContractProject, Employee, GameState, MonthLog, PolicyId, SesProject } from '../core/types';
import { newGame } from '../core/init';
import { advance } from '../core/month';
import { resolveTray } from '../core/events';
import { setLessons, cancelHire, resetNonSes, setMode, setVacation, forecastAfterHire, forecastAfterInvest, autoAssign, dismissTutorial, markSeenJobs, forecastMonth, forecastCash, acceptOffer, canAdvance, canSes, endSesEarly, hire, invest, investCost, InvestKind, isArriving, Result, setAssign, setMentor, setPolicy, cancelAccept, effTech } from '../core/actions';
import { evaluate, relativeRank } from '../core/score';
import { contractProjects, fmtMan, getEmp, getProject, laborCost, man, monthLabel, sesProjects, teamOf } from '../core/util';
import * as Save from '../core/save';
import { isValidState } from '../core/validate';
import { avatarURL, startOffice } from './office';
import { AWAKEN, STYLE_LABEL, WISH } from '../core/story';
import { pickLegacy, FIXED } from '../core/cast';
import { ACHIEVEMENTS, prestigeLevel, recordYearEnd, updateFromState } from '../core/collection';
import { canNextYear, maxYearsOf, nextYear } from '../core/careers';
import { REALITY } from '../core/lessons';
import { leadReqOk } from '../core/team';
import { AFF_LABEL, FATIGUE_LABEL, affinity, affKnown, completionResult, contractPoints, fatigueTier, leaderBonus, officeSupporter, qualityDelta, teamChemistry, teamLeader } from '../core/team';

type Tab = 'tray' | 'staff' | 'jobs' | 'hire' | 'invest' | 'biz';
const TABS: { id: Tab; label: string }[] = [
  { id: 'tray', label: '決裁' }, { id: 'staff', label: '社員' }, { id: 'jobs', label: '案件' },
  { id: 'hire', label: '採用' }, { id: 'invest', label: '投資' }, { id: 'biz', label: '経営' },
];

let S: GameState | null = null;
let tab: Tab = 'tray';
/** 案件タブの表示：新着・受注中・予告 */
let jobsView: 'new' | 'active' | 'pipe' = 'new';
/** 社員タブの表示：要対応だけ／全社員（未設定なら人数で決める） */
let staffView: 'need' | 'all' | null = null;
/** 今月、手をかけたほうがいい理由（なければ空） */
function needsOf(s: GameState, e: Employee): string[] {
  if (isArriving(s, e)) return [];
  const r: string[] = [];
  if (e.assign.kind === 'idle') r.push('担当未定');
  const ft = fatigueTier(e); if (ft === 'limit') r.push('疲労が限界'); else if (ft === 'tired') r.push('疲れ気味');
  if (e.warned) r.push('面談したい'); else if (e.sat < 40) r.push('不満');
  if (e.assign.kind === 'ses') { const p = getProject(s, e.assign.projectId) as SesProject | undefined; if (p && p.monthsToRenew <= 1) r.push('契約更新'); if (p && s.flags[`cw_${p.id}`]) r.push('打ち切り警告'); }
  if (e.assign.kind === 'contract' && s.flags[`cw_${e.assign.projectId}`]) r.push('打ち切り警告');
  if (s.tray.some(t => t.target === e.id)) r.push('決裁あり');
  return r;
}
let selected: string | null = null;
let advancing = false;
let homeStop: (() => void) | null = null;

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const esc = (v: unknown) => String(v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
const r0 = (v: number) => Math.round(v);
const bar = (v: number, cls = '') => `<span class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, v))}%"></i></span>`;
const ava = (e: { looks: Employee['looks'] }) => `<img class="ava" alt="" src="${avatarURL(e.looks)}">`;

// ---------- 起動 ----------
export function boot() {
  const hot = (window as unknown as { claude?: { hot?: { ready?: (f: (d: { state?: GameState; tab?: Tab }) => void) => void; snapshot?: (f: () => unknown) => void } } }).claude?.hot;
  hot?.snapshot?.(() => ({ state: S, tab }));
  const start = (d: { state?: GameState; tab?: Tab } = {}) => {
    if (d.state && isValidState(d.state)) { S = d.state; tab = d.tab ?? 'tray'; renderAll(); if (S.over) showEnd(); }
    else showStart();
  };
  if (hot?.ready) hot.ready(start); else start();
  startOffice($('#office') as HTMLCanvasElement, () => S, () => ({ selected }), id => { showEmp(id); renderAll(); });
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);
  document.addEventListener('keydown', e => { const m = $('#modal'); if (e.key === 'Escape' && !m.hidden) { if (m.dataset.kind === 'confirm') closeModal(); else if (m.dataset.close) (m.querySelector('.sheet > .x') as HTMLElement | null)?.click(); } });
  // 背景（シートの外）を押しても閉じる
  $('#modal').addEventListener('click', e => { const m = $('#modal'); if (e.target === m && m.dataset.close) (m.querySelector('.sheet > .x') as HTMLElement | null)?.click(); });
}

let saveWarned = false;
function persist() { if (S && !Save.save(S) && !saveWarned) { saveWarned = true; toast('このブラウザに保存できませんでした（プライベートモード等）。閉じると進行が消えます'); } }
function act(r: Result) { if (!r.ok) toast(r.msg); persist(); renderAll(); refreshEmp(); }
/** 社員の詳細（一覧から開くポップアップ） */
let empOpen: string | null = null;
function showEmp(id: string) {
  const s = S!; const e = getEmp(s, id); if (!e) return;
  empOpen = id; selected = id;
  openModal('emp', staffCard(s, e, true), 'empClose');
}
function refreshEmp() { if (empOpen && $('#modal').dataset.kind === 'emp') { const sc = ($('#modal .sheet') as HTMLElement)?.scrollTop ?? 0; showEmp(empOpen); const sh = $('#modal .sheet') as HTMLElement; if (sh) sh.scrollTop = sc; } }

// ---------- 全体描画 ----------
function renderAll() {
  if (!S) return;
  document.body.dataset.view = tab === 'staff' || tab === 'jobs' || tab === 'hire' ? 'list' : 'main';
  renderTop(); renderTabs(); renderPanel(); renderAdvance(); renderRoster();
}

function renderTop() {
  const s = S!; const ml = monthLabel(s.month, s.year);
  const est = estimateMonth(s);
  $('#top').innerHTML = `
    <div class="brand"><b>${esc(s.company)}</b><span class="pol">${esc(POLICIES[s.policy].name)}</span></div>
    <button class="helpBtn" data-act="help" aria-label="遊び方とステータスの説明">？</button>
    <div class="stats">
      <div><small>${s.year}年目・${s.over ? '期末' : `${s.month + 1}/12か月目`}${s.challenge !== 'normal' ? `・${CHALLENGES[s.challenge].name}` : ''}${s.realGrowth ? '・リアル成長' : ''}</small><b>${s.over ? `${monthLabel(s.month - 1, s.year).text}末` : ml.text}</b></div>
      <div><small>資金</small><b class="${s.cash < 200 * MAN ? 'warn' : ''}">${fmtMan(s.cash)}</b></div>
      <div><small>今月の見込${est.done.length ? '（検収込み）' : ''}</small><b class="${est.profit < 0 ? 'neg' : 'pos'}">${est.profit >= 0 ? '+' : ''}${fmtMan(est.profit)}</b></div>
      <div><small>社員</small><b>${s.employees.length}<span class="sub">/${s.seats}席</span></b></div>
      <div><small>顧客信頼</small><b>${r0(s.trust)}</b></div>
    </div>`;
}

function renderRoster() {
  const s = S!;
  const last = s.history[s.history.length - 1];
  // 人数が多いときは、手をかけたほうがいい社員を先に、8人まで
  const order = [...s.employees].sort((a, b) => needsOf(s, b).length - needsOf(s, a).length);
  const shown = order.slice(0, 8), more = order.length - shown.length;
  $('#roster').innerHTML = `<h3 class="rh">社員の近況${more ? `<small>（手をかけたい人から8人・ほか${more}人は社員タブで）</small>` : ''}</h3><div class="mates">` + shown.map(e => `<button class="mate k-${isArriving(s, e) ? 'arriving' : e.assign.kind} ${e.id === selected ? 'on' : ''} ${e.warned ? 'warned' : ''}" data-act="pick" data-emp="${esc(e.id)}">
    ${ava(e)}<span class="mt"><b>${esc(e.name.split(' ')[1] ?? e.name)}</b><small>${esc(assignLabel(s, e))}</small></span><span class="say">${esc(e.quote)}</span></button>`).join('') + `</div>${last?.lines.length ? `<div class="news"><h3 class="rh">先月のできごと</h3><ul>${last.lines.slice(0, 4).map(l => `<li><span>${esc(l.icon)}</span>${esc(l.text)}</li>`).join('')}</ul></div>` : ''}`;
}

function renderTabs() {
  const s = S!;
  $('#tabs').innerHTML = TABS.map(t => {
    const badge = t.id === 'tray' && s.tray.length ? `<em>${s.tray.length}</em>` : t.id === 'staff' && s.employees.some(e => e.warned) ? '<em>!</em>' : '';
    return `<button data-act="tab" data-v="${esc(t.id)}" class="${tab === t.id ? 'on' : ''}" aria-pressed="${tab === t.id}">${t.label}${badge}</button>`;
  }).join('');
}

function renderAdvance() {
  const s = S!; const b = $('#advance') as HTMLButtonElement;
  if (s.over) { b.disabled = false; b.innerHTML = '結果を見る'; return; }
  const n = s.tray.length;
  b.disabled = advancing;
  b.classList.toggle('pending', n > 0);
  b.innerHTML = n ? `決裁があと${n}件 ▶ 確認する` : `${monthLabel(s.month + 1).m}月へ進む ▶`;
}

function renderPanel() {
  const p = $('#panel');
  const f = { tray: panelTray, staff: panelStaff, jobs: panelJobs, hire: panelHire, invest: panelInvest, biz: panelBiz }[tab];
  p.innerHTML = f(S!);
  if (tab === 'biz') drawChart();
}
/** タブを切り替えたら、操作エリアの先頭が見えるようにする */
function scrollToPanel() {
  // スマホで決裁・投資・経営を開いたときはオフィスが上にあるので、操作エリアの先頭へ。それ以外はページの先頭へ
  const side = document.getElementById('side');
  const mobileMain = matchMedia('(max-width: 820px)').matches && document.body.dataset.view === 'main';
  if (!mobileMain || !side) { window.scrollTo({ top: 0 }); return; }
  const topbar = (document.getElementById('top')?.offsetHeight ?? 0) + 6;
  window.scrollTo({ top: Math.max(0, side.getBoundingClientRect().top + window.scrollY - topbar) });
}
function scrollPanel() { if (matchMedia('(max-width: 820px)').matches) $('#side').scrollIntoView({ behavior: 'smooth', block: 'start' }); }

// ---------- 見込み ----------
function estimateMonth(s: GameState) {
  const f = forecastMonth(s);
  // 今月中に検収できそうな受託（実際と同じ計算で判定）
  const done = contractProjects(s).filter(p => { const t = teamOf(s, p.id).filter(e => !isArriving(s, e)); return t.length && p.progress + contractPoints(s, p, t) >= p.required; });
  const bonus = done.reduce((a, p) => a + completionResult(p).amount, 0);
  return { rev: f.revenue + bonus, cost: f.cost, profit: f.profit + bonus, done };
}

// ---------- 決裁 ----------
/** チュートリアル用：いまの社員・配置・収支から会社の状態を説明する */
function companyStatus(s: GameState): string {
  const f = forecastMonth(s); const ses = sesProjects(s).filter(p => p.assignee);
  const juniors = s.employees.filter(e => e.grade === 'junior' && !isArriving(s, e)).length;
  const fixed = f.cost - f.decided;
  const head = ses.length ? `常駐${ses.length}名の売上（月${man(f.revenue)}万）` : 'いまは常駐の仕事がなく、毎月の売上は0円です。';
  const bal = ses.length
    ? (f.profit >= 0 ? `で、給与や家賃（月${man(fixed)}万）をまかなえています（毎月 約+${man(f.profit)}万）。` : `より、給与や家賃（月${man(fixed)}万）のほうが多く、毎月 約${man(-f.profit)}万円の赤字です。`)
    : `給与や家賃で、毎月 約${man(f.cost)}万円が出ていきます（資金 ${fmtMan(s.cash)}）。`;
  const goal = s.year > 1 ? '去年育てた社員を、どこに置くかが腕の見せどころです。'
    : juniors ? `新人${juniors}人を育てて、SESや受託で稼げるようにするのが最初の目標です。` : '受託やSESで、早めに売上を立てましょう。';
  return `${head}${bal}${goal}`;
}

function panelTray(s: GameState): string {
  let h = '';
  const idleN = s.employees.filter(e => e.assign.kind === 'idle' && !isArriving(s, e)).length;
  if (s.month <= 1 && !s.flags.tutorialDone) {
    const steps: [boolean, string][] = [
      [!s.tray.length, s.tray.length ? `決裁を選ぶ（あと${s.tray.length}件）` : '決裁を選んだ'],
      [!idleN, idleN ? `<a href="#" data-act="tab" data-v="staff">待機${idleN}名の担当</a>を決める <button class="inline" data-act="auto">おまかせ</button>` : '担当が決まった'],
      [!!s.flags[`seenJobs${s.month}`], `<a href="#" data-act="tab" data-v="jobs">案件</a>を見る`],
      [false, `「${monthLabel(s.month + 1).m}月へ進む」`],
    ];
    h += `<div class="guide2"><b>今月やること</b><ol class="chk">${steps.map(([d, t]) => `<li class="${d ? 'done' : ''}">${t}</li>`).join('')}</ol><button class="gx" data-act="tutorialDone" aria-label="ガイドを閉じる">×</button>
      ${s.month === 0 ? `<details class="gst"><summary>今の会社の状態</summary><p class="small">${companyStatus(s)}</p><p class="muted small">オフィスの社員をタップすると詳細が開きます。壁の客先ボードは、お客さん先に常駐している社員です。</p></details>` : ''}</div>`;
  }
  if (!s.tray.length) h += `<div class="card done"><h3>今月の決裁はすべて完了</h3><p class="muted">担当や案件を見直したら、右下のボタンで次の月へ進みましょう。</p></div>`;
  else h += `<div class="sec" id="trayTop"><h2>今月の決裁</h2><span>あと${s.tray.length}件。すべて選ぶと次の月へ進めます</span></div>`;
  h += s.tray.map((t, i) => `<article class="card tray">
      <div class="tag"><b>決裁 ${i + 1}</b><span>どれか1つ選んでください</span></div>
      <h3>${esc(t.title)}</h3><p>${esc(t.body)}</p>
      <div class="choices ${t.choices.some(c => c.head) ? 'cmp' : ''} n${t.choices.length}">${t.choices.map(c => choiceCard(t.id, c)).join('')}</div>
    </article>`).join('');
  const hints = monthHints(s);
  if (hints.length) h += `<div class="card hints"><h3>今月の気づき</h3><ul>${hints.map(x => `<li>${x}</li>`).join('')}</ul></div>`;
  return h;
}

/** 選択肢のカード。説明を「良いこと／気になること」に分けて、比べやすくする */
function choiceCard(itemId: string, c: { id: string; label: string; hint: string; head?: string }): string {
  // 「・」「。」で区切る。ただし（ ）の中は区切らない（例：「（育成・受託に回せる）」）
  const parts: string[] = []; let cur = '', depth = 0;
  for (const ch of c.hint) {
    if (ch === '（' || ch === '(') depth++; else if ((ch === '）' || ch === ')') && depth) depth--;
    if (!depth && (ch === '・' || ch === '。')) { if (cur.trim()) parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  const tone = (x: string) => {
    const neg = /−|ー\d|下がる|減|なし|できない|回せない|失敗|抜き|不満|遅|赤字|出ていく/.test(x);
    const pos = /\+|＋|上がる|伸び|回復|分かる|打ち解け|チャンス|安定|増|戻る|回せる|育成/.test(x);
    const tired = /疲労|疲れ/.test(x); // 疲労は「下がる」が良いこと
    if (tired) return /−/.test(x) ? 'pos' : 'neg';
    return neg && !pos ? 'neg' : pos && !neg ? 'pos' : '';
  };
  return `<button class="ch" data-act="choose" data-item="${esc(itemId)}" data-choice="${esc(c.id)}"><b>${esc(c.label)}</b>${c.head ? `<span class="hd ${/−|増えない/.test(c.head) ? 'neg' : ''}">${esc(c.head)}</span>` : ''}${parts.length > 1 ? `<ul>${parts.map(x => `<li class="${tone(x)}">${esc(x)}</li>`).join('')}</ul>` : `<small>${esc(c.hint)}</small>`}</button>`;
}

function monthHints(s: GameState): string[] {
  const out: string[] = [];
  const idle = s.employees.filter(e => e.assign.kind === 'idle' && !isArriving(s, e));
  if (idle.length) out.push(`待機中の社員が${idle.length}名います（${idle.map(e => esc(e.name.split(' ')[0])).join('・')}）。<a href="#" data-act="tab" data-v="staff">自分で決める</a>か、<button class="inline" data-act="auto">おまかせ配置</button>`);
  for (const p of contractProjects(s)) if (!teamOf(s, p.id).length) out.push(`受託「${esc(p.title)}」に担当者がいません。`);
  const jr = s.employees.filter(e => e.assign.kind !== 'ses' && s.offers.some(o => o.kind === 'ses' && canSes(s, e, o.minTech, o.field).ok));
  if (jr.length) out.push(`${jr.map(e => esc(e.name.split(' ')[0])).join('・')}さんが参画できるSES案件があります。`);
  if (s.employees.some(e => e.fatigue >= 65)) out.push('疲れの溜まっている社員がいます。休養や配置替えを検討しましょう。');
  return out;
}

// ---------- 社員 ----------
function assignValue(a: Assignment) { return a.kind === 'training' ? `tr:${a.course}` : a.kind === 'contract' ? `c:${a.projectId}` : a.kind; }
function assignLabel(s: GameState, e: Employee) {
  if (isArriving(s, e)) return '来月入社';
  const a = e.assign;
  if (a.kind === 'ses') { const p = getProject(s, a.projectId) as SesProject; return `常駐：${p?.client ?? ''}`; }
  if (a.kind === 'contract') { const p = getProject(s, a.projectId) as ContractProject; return `受託：${p?.title ?? ''}`; }
  if (a.kind === 'training') return COURSE_LABEL[a.course];
  return { internal: '社内業務', rest: '休職', idle: '待機' }[a.kind];
}

type Kind = 'contract' | 'training' | 'internal' | 'idle' | 'rest' | 'ses' | 'arriving';
function kindOf(s: GameState, e: Employee): Kind { return isArriving(s, e) ? 'arriving' : e.assign.kind; }
const KIND_LABEL: Record<Kind, string> = { contract: '受託', training: '研修・資格', internal: '社内業務', idle: '待機', rest: '休職', ses: '常駐（SES）', arriving: '入社予定' };

/** 技術力から見たSES単価の目安 */
function rateGuide(tech: number) {
  const R = CONFIG.ses.rate;
  if (tech < 35) return null;
  const t = tech < 50 ? R.junior : tech < 70 ? R.mid : R.senior;
  return { lo: t[0], hi: t[1] };
}

/** 受託の来月の見込み（実際と同じ計算） */
function projectPreview(s: GameState, p: ContractProject) {
  const team = teamOf(s, p.id).filter(e => !isArriving(s, e));
  const pts = Math.round(contractPoints(s, p, team));
  const next = Math.min(100, Math.round(((p.progress + pts) / p.required) * 100));
  const left = pts > 0 ? Math.ceil(Math.max(0, p.required - p.progress) / pts) : null;
  const dq = qualityDelta(s, p, team);
  return { team, pts, next, left, dq, q2: Math.max(0, Math.min(100, Math.round(p.quality + dq))) };
}
function previewHtml(s: GameState, p: ContractProject) {
  const v = projectPreview(s, p);
  if (!v.team.length) return '<p class="small neg">担当者がいません。下の社員の担当を、この案件に変えてください。</p>';
  const late = v.left !== null && v.left > p.deadline;
  const lr = p.needLead && !leadReqOk(p, v.team) ? `<p class="small neg">👑 リーダー条件（統率${p.needLead}以上）を満たしていないため、進みが4割落ちています。統率の高い人をチームに入れましょう。</p>` : p.needLead ? `<p class="small pos">👑 リーダー条件（統率${p.needLead}以上）を満たしています</p>` : '';
  return lr + `<p class="small prev">来月：<b>+${v.pts}pt → ${v.next}%</b>・完成まであと約<b class="${late ? 'neg' : ''}">${v.left}か月</b>（納期まで${Math.max(0, p.deadline)}か月）・品質 ${r0(p.quality)} → <b class="${v.dq < 0 ? 'neg' : 'pos'}">${v.q2}</b></p>
    <div class="modes" role="group" aria-label="進め方">${([['speed', 'スピード重視'], ['normal', '標準'], ['quality', '品質重視']] as const).map(([k, l]) => `<button class="${p.mode === k ? 'on' : ''}" data-act="mode" data-p="${esc(p.id)}" data-v="${k}" aria-pressed="${p.mode === k}">${l}</button>`).join('')}</div>`;
}

function panelStaff(s: GameState): string {
  const idleN = s.employees.filter(e => kindOf(s, e) === 'idle').length;
  const nonSes = s.employees.filter(e => kindOf(s, e) !== 'ses' && kindOf(s, e) !== 'arriving').length;
  let h = `<div class="staffbar"><p class="muted small">担当は翌月もそのまま続きます（研修は1か月）。カードを押すと詳しく見られます。<a href="#" data-act="help">見かた</a></p>
    <div class="bulkbtns">${idleN ? `<button data-act="auto" class="autoBtn">おまかせ配置（待機${idleN}名）</button>` : ''}
    ${nonSes ? `<button class="ghost sm" data-act="reAuto">全員おまかせし直す</button><button class="ghost sm" data-act="resetIdle">SES以外を待機に</button><button class="ghost sm" data-act="bulk">まとめて設定</button>` : ''}</div></div>`;
  const card = (e: Employee) => staffCard(s, e);
  const need = s.employees.filter(e => needsOf(s, e).length);
  const view = staffView ?? (s.employees.length >= 8 && need.length ? 'need' : 'all');
  h += `<div class="segs sm">${[['need', '要対応', need.length], ['all', '全社員', s.employees.length]].map(([v, l, n]) => `<button class="seg ${view === v ? 'on' : ''}" data-act="staffView" data-v="${v}">${l}<span class="cnt">${n}</span></button>`).join('')}</div>`;
  if (view === 'need') {
    h += need.length ? `<div class="cards">${need.map(card).join('')}</div>` : '<p class="muted">いま手をかける必要のある社員はいません。</p>';
    return h;
  }
  const rest = (k: Kind[]) => s.employees.filter(e => k.includes(kindOf(s, e)));
  for (const p of contractProjects(s)) {
    const list = teamOf(s, p.id).filter(e => !isArriving(s, e));
    h += `<div class="grp g-contract"><h3><span class="tag">受託</span>${esc(p.title)}<small>進捗 ${r0(Math.min(100, p.progress / p.required * 100))}%</small></h3>${previewHtml(s, p)}<div class="cards">${list.map(card).join('') || '<p class="muted small">（担当者なし）</p>'}</div></div>`;
  }
  const groups: [string, string, Kind[]][] = [['g-training', '研修・資格', ['training']], ['g-internal', '社内（社内業務・待機・休職）', ['idle', 'internal', 'rest']], ['g-ses', '常駐（SES）', ['ses']], ['g-arriving', '入社予定', ['arriving']]];
  for (const [cls, title, kinds] of groups) {
    const list = rest(kinds).sort((a, b) => kinds.indexOf(kindOf(s, a)) - kinds.indexOf(kindOf(s, b)));
    if (list.length) h += `<div class="grp ${cls}"><h3><span class="tag">${title.split('（')[0]}</span>${title.includes('（') ? `<small>${title.slice(title.indexOf('（'))}</small>` : ''}</h3><div class="cards">${list.map(card).join('')}</div></div>`;
  }
  return h;
}

function staffCard(s: GameState, e: Employee, full = false): string {
  if (!full) return staffCompact(s, e);
  const open = true;
  const k = kindOf(s, e);
  const arriving = k === 'arriving';
  const onSes = k === 'ses';
  const mentees = s.employees.filter(x => x.id !== e.id && x.tech < e.tech && !isArriving(s, x));
  const mentorBy = s.employees.find(m => m.mentorOf === e.id);
  const ft = fatigueTier(e);
  const rg = rateGuide(e.tech);
  return `<article class="card emp k-${k} ${open ? 'open' : ''} ${e.warned ? 'warned' : ''}" id="emp_${esc(e.id)}">
    <header data-act="select" data-emp="${esc(e.id)}">
      <span class="bigava">${ava(e)}</span>
      <div class="who"><b class="nm">${esc(e.name)}</b><span class="chips"><i>${GRADE_LABEL[e.grade]}</i><i>${FIELD_LABEL[e.field]}</i><i class="trait t-${e.trait}">${TRAIT_LABEL[e.trait]}</i>${e.cert ? `<i class="cert">${CONFIG.cert.names[e.cert - 1]}</i>` : ''}${e.rank !== 'none' ? `<i class="rk">${RANK_LABEL[e.rank]}</i>` : ''}${e.special ? `<i class="spc sp-${e.special.kind}" title="${esc(e.special.note)}">${e.special.kind === 'fixed' ? '★うわさの人材' : e.special.kind === 'legacy' ? '↺転生' : '🤝紹介'}</i>` : ''}</span></div>
      <div class="now"><span class="kd">${KIND_LABEL[k]}</span>${k === 'contract' || k === 'ses' || k === 'training' ? `<br>${esc(assignLabel(s, e).replace(/^(受託|常駐)：/, ''))}` : ''}</div>
    </header>
    <p class="quote bubble">${esc(e.quote || '…')}</p>
    ${(() => {
      const g = s.history[s.history.length - 1]?.growth.find(x => x.id === e.id);
      const d = g ? g.dTech : 0; const jt = e.memo.joinTech;
      const sat = e.sat >= 65 ? ['😊', '満足', 'good'] : e.sat >= 40 ? ['🙂', 'ふつう', 'mid'] : ['😟', '不満', 'bad'];
      return `<div class="growrow"><div class="gt"><small>技術</small><b>${r0(e.tech)}</b>${r0(e.tech) - r0(e.tech - d) >= 1 ? `<em class="up">▲${r0(e.tech) - r0(e.tech - d)}</em>` : ''}${jt !== undefined && r0(e.tech) > jt ? `<small class="jt">入社時 ${jt}</small>` : ''}</div>
        <span class="st ft-${ft}"><small>疲れ</small>${FATIGUE_LABEL[ft]}</span><span class="st s-${sat[2]}"><small>気持ち</small>${sat[0]} ${sat[1]}</span></div>`;
    })()}
    <p class="wish ${e.wishDone ? 'done' : ''}">${e.wishDone ? 'かなえた目標' : '目標'}：${esc(WISH[e.wish].text)}</p>
    ${e.titles.length || e.mastery ? `<p class="titles">${e.mastery ? `<i class="mst" title="${esc(MASTERY[e.mastery].desc)}">👑 ${esc(MASTERY[e.mastery].title)}</i>` : ''}${e.titles.map(t => `<i title="${esc(AWAKEN[t].desc)}">★ ${esc(AWAKEN[t].title)}</i>`).join('')}</p>` : ''}
    ${open ? `<div class="meters">
      <label>技術 <b>${r0(e.tech)}</b>${bar(e.tech)}</label>
      <label>上流 <b>${r0(e.upstream)}</b>${bar(e.upstream)}</label>
      <label>AI <b>${r0(e.ai)}</b>${bar(e.ai)}</label>
      <label>統率 <b>${r0(e.lead)}</b>${bar(e.lead, 'lead')}</label>
      <label>指導 <b>${r0(e.coach)}</b>${bar(e.coach, 'coach')}</label>
      <label>満足 <b>${r0(e.sat)}</b>${bar(e.sat, e.sat < 40 ? 'bad' : 'good')}</label>
      <label>疲労 <b>${r0(e.fatigue)}</b>${bar(e.fatigue, ft === 'limit' || ft === 'tired' ? 'bad' : 'tired')}</label></div>` : ''}
    ${arriving ? `<div class="row"><span class="muted">来月から出社します。</span>${s.hired.some(h => h.empId === e.id) ? `<button class="ghost danger" data-act="cancelHire" data-emp="${esc(e.id)}">採用を取り消す</button>` : ''}</div>` : onSes
      ? `<div class="row"><span>常駐中（${esc(assignLabel(s, e).replace('常駐：', ''))}）</span><button class="ghost danger" data-act="endses" data-p="${esc((e.assign as { projectId: string }).projectId)}">契約を途中終了</button></div>`
      : `<button class="assignBtn ${e.assign.kind === 'idle' ? 'idle' : ''}" data-act="assignOpen" data-emp="${esc(e.id)}"><small>今月の担当</small><b>${esc(assignLabel(s, e))}</b><span>変える ›</span></button>`}
    ${!arriving && k !== 'rest' ? `<label class="vac"><input type="checkbox" data-act="vac" data-emp="${esc(e.id)}" ${e.vacation ? 'checked' : ''}> 今月、有給を取る（数日）<small>疲労 ${CONFIG.vacation.fatigue}・作業 −${Math.round((1 - CONFIG.vacation.prod) * 100)}%</small></label>` : ''}
    ${open ? `<div class="detail">
      <p><b>${TRAIT_LABEL[e.trait]}</b>：${TRAIT_DESC[e.trait]}</p>
      <p class="muted">月給 ${fmtMan(e.salary)}・成長傾向 ${e.growth >= 1.1 ? '伸び盛り' : e.growth >= 0.95 ? 'ふつう' : 'マイペース'}${mentorBy ? `・メンター：${esc(mentorBy.name)}` : ''}</p>
      <p class="small"><b>SESの相場の目安</b>：${rg ? `月${rg.lo}〜${rg.hi}万${e.cert ? `＋資格手当${e.cert * man(CONFIG.cert.sesBonus)}万` : ''}` : 'まだ常駐は難しい（技術35から）'}</p>
      ${e.grade !== 'junior' && !onSes && !arriving ? `<label class="sel">メンター（後輩の指導）<select data-act="mentor" data-emp="${esc(e.id)}"><option value="">指導しない</option>${mentees.map(m => `<option value="${esc(m.id)}" ${e.mentorOf === m.id ? 'selected' : ''}>${esc(m.name)}（技術${r0(m.tech)}${affKnown(s, e.id, m.id) ? `・相性${AFF_LABEL[affinity(s, e, m)].mark}` : ''}）</option>`).join('')}</select></label>
        <p class="muted small">指導中は本人の受託の生産性が${e.trait === 'teacher' ? '15' : '30'}%下がりますが、後輩が早く育ちます。指導力が高いほど効果が大きく、相性も影響します。</p>` : ''}
      ${(() => { const known = s.employees.filter(o => o.id !== e.id && affKnown(s, e.id, o.id)); return `<p class="small"><b>相性</b>：${known.length ? known.map(o => { const v = affinity(s, e, o); return `<span class="aff a${v}">${AFF_LABEL[v].mark} ${esc(o.name.split(' ')[1] ?? o.name)}</span>`; }).join(' ') : '<span class="muted">まだ分かりません（一緒に働くと分かります）</span>'}</p>`; })()}
      ${officeSupporter(s)?.id === e.id ? '<p class="small role">🤝 いま現場サポート役として新人の成長を後押ししています</p>' : ''}
      <p class="small"><b>伸び方</b>：${e.styleKnown ? esc(STYLE_LABEL[e.style]) : '<span class="muted">？？？（いろいろな仕事を任せると分かります）</span>'}</p>
      <h4 class="tl-h">${esc(e.name.split(' ')[1] ?? e.name)}さんの歩み</h4>
      <ol class="timeline">${e.story.map(x => `<li><b>${(x.y ?? 1) > 1 ? `${x.y}年目 ` : ''}${monthLabel(Math.min(11, x.m)).m}月</b>${esc(x.t)}</li>`).join('')}</ol>
    </div>` : `<button class="more" data-act="select" data-emp="${esc(e.id)}">詳しく</button>`}
  </article>`;
}

/** 一覧用のコンパクトな社員カード（顔・名前・セリフ・成長・担当・健康を優先） */
function staffCompact(s: GameState, e: Employee): string {
  const k = kindOf(s, e); const ft = fatigueTier(e);
  const g = s.history[s.history.length - 1]?.growth.find(x => x.id === e.id);
  const d = g ? g.dTech : 0;
  const sat = e.sat >= 65 ? ['😊', '満足', 'good'] : e.sat >= 40 ? ['🙂', 'ふつう', 'mid'] : ['😟', '不満', 'bad'];
  const assign = k === 'arriving'
    ? (s.hired.some(h => h.empId === e.id) ? `<button class="ghost sm danger" data-act="cancelHire" data-emp="${esc(e.id)}">採用を取り消す</button>` : '<span class="muted small">来月入社</span>')
    : k === 'ses' ? `<span class="asg ses">常駐：${esc(assignLabel(s, e).replace('常駐：', ''))}</span>`
    : `<button class="asg ${e.assign.kind === 'idle' ? 'idle' : ''}" data-act="assignOpen" data-emp="${esc(e.id)}">${e.assign.kind === 'idle' ? '担当を決める' : esc(assignLabel(s, e))}<span>›</span></button>`;
  return `<article class="card emp cmp k-${k} ${e.warned ? 'warned' : ''}" id="emp_${esc(e.id)}">
    <header data-act="select" data-emp="${esc(e.id)}">
      <span class="bigava">${ava(e)}</span>
      <div class="who"><b class="nm">${esc(e.name)}</b><span class="chips"><i>${GRADE_LABEL[e.grade]}</i><i>${FIELD_LABEL[e.field]}</i>${e.titles.length || e.mastery ? `<i class="star">${e.mastery ? '👑' : '★'}${e.titles.length + (e.mastery ? 1 : 0)}</i>` : ''}${needsOf(s, e).filter(x => x !== '担当未定').map(x => `<i class="need">${esc(x)}</i>`).join('')}</span></div>
      <span class="det">詳しく ›</span>
    </header>

    <p class="quote bubble">${esc(e.quote || '…')}</p>
    <div class="botrow"><div class="stline"><span class="gt"><small>技術</small><b>${r0(e.tech)}</b>${r0(e.tech) - r0(e.tech - d) >= 1 ? `<em class="up">▲${r0(e.tech) - r0(e.tech - d)}</em>` : ''}</span><span class="st ft-${ft}">${FATIGUE_LABEL[ft]}</span><span class="st s-${sat[2]}">${sat[0]} ${sat[1]}</span>${e.vacation ? '<span class="st">有給</span>' : ''}</div>
    <div class="asgrow">${assign}</div></div>
  </article>`;
}

// 担当ごとの効果（この社員の場合の見込み）
interface Opt { v: string; name: string; effect: string; luck: string; good?: string; cost?: string }
function assignOptions(s: GameState, e: Employee): Opt[] {
  const base = e.growth * (e.grade === 'junior' ? CONFIG.juniorGrowthBonus : 1);
  const rng = (lo: number, hi: number, v: number, mult = 1) => { const d = CONFIG.diminish(v) * mult; return `${Math.max(1, Math.round(lo * d))}〜${Math.max(1, Math.round(hi * d))}`; };
  const [tl, th] = CONFIG.training.techGain, [ul, uh] = CONFIG.training.upGain, [al, ah] = CONFIG.training.aiGain;
  const tc = `${man(CONFIG.training.cost)}万`;
  const lv = Math.min(2, e.cert);
  const passP = Math.round(Math.max(0.1, Math.min(0.92, 0.5 + (e.tech - CONFIG.cert.req[lv]) / 30)) * 100);
  const o: Opt[] = [
    ...contractProjects(s).map(p => {
      const others = teamOf(s, p.id).filter(x => x.id !== e.id);
      const willLead = others.length >= 1 && others.every(x => x.lead < e.lead);
      const affs = others.filter(x => affKnown(s, e.id, x.id)).map(x => `${AFF_LABEL[affinity(s, e, x)].mark}${x.name.split(' ')[1] ?? ''}`);
      return { v: `c:${p.id}`, name: `受託：${p.title}`,
        effect: `案件を約${Math.round(contractPoints(s, p, [e], 0))}pt/月進める（完成時に売上）。技術・上流が伸び、疲れる。${others.length ? `メンバー：${others.map(x => x.name.split(' ')[1]).join('・')}` : 'まだ誰もいない'}${willLead ? `。統率が一番高いので「リーダー」になる（チーム力 +${Math.round(leaderBonus(e).prod * 100)}%）` : ''}${affs.length ? `。相性 ${affs.join(' ')}` : ''}`,
        luck: 'お客さんが大喜びで品質・信頼アップ', good: e.trait === 'leader' ? 'チームをまとめるのが好き' : undefined };
    }),
    { v: 'tr:tech', name: '技術研修', effect: `技術 +${rng(tl, th, e.tech, base * (e.trait === 'tech' ? 1.4 : 1))}。1か月で終わり、待機に戻る。この月の売上はなし`, cost: tc, luck: 'ひらめいて技術・AIがさらに伸びる', good: e.trait === 'tech' ? '新しいことを学ぶのが好き' : undefined },
    { v: 'tr:upstream', name: '上流・マネジメント研修', effect: `上流 +${rng(ul, uh, e.upstream, e.growth * (e.trait === 'leader' ? 1.3 : 1))}・統率 +${rng(3, 5, e.lead, e.growth * (e.trait === 'leader' ? 1.3 : 1))}。設計や報連相、チームをまとめる力がつく`, cost: tc, luck: 'ひらめいて技術・AIがさらに伸びる', good: e.trait === 'leader' ? 'リーダーを目指している' : undefined },
    { v: 'tr:ai', name: 'AI活用研修', effect: `AI +${rng(al, ah, e.ai, e.growth * (e.trait === 'tech' ? 1.4 : 1))}。AIツール導入後の受託がはかどる`, cost: tc, luck: 'ひらめいて技術・AIがさらに伸びる', good: e.trait === 'tech' ? '新しい技術が大好き' : undefined },
    ...(e.cert < 3 ? [{ v: 'tr:cert', name: `資格の勉強（${CONFIG.cert.names[lv]}）`, effect: `合格率 約${passP}%。合格すると技術 +${CONFIG.cert.tech}、常駐中は資格手当 +${man(CONFIG.cert.sesBonus)}万/月（ずっと続く）。合格したら待機に戻る`, cost: `${man(CONFIG.cert.cost)}万`, luck: 'ひらめいて技術・AIがさらに伸びる', good: e.style === 'study' && e.styleKnown ? '研修で伸びるタイプ' : undefined }] : []),
    { v: 'internal', name: '社内業務', effect: `会社の仕事を手伝う。疲れが少し取れ、技術も少し伸びる${e.grade !== 'junior' && e.coach >= 50 ? '。社内にいると現場サポート役として新人を見守れる' : ''}`, luck: '業務改善で経費が浮く', good: e.trait === 'teacher' && e.coach >= 50 ? '新人を見守るのが好き' : undefined },
    { v: 'idle', name: '待機', effect: '何もしない。疲れは取れるが満足が少しずつ下がる', luck: '自習で技術が伸びる' },
    { v: 'rest', name: '休職（1か月）', effect: '限界まで疲れた人向け。1か月しっかり休んで疲れを大きく回復（翌月は待機に戻る）。少しの疲れなら「有給」がおすすめ', luck: '旅行で元気いっぱいになる', good: fatigueTier(e) === 'limit' ? 'いま限界まで疲れている' : undefined },
  ];
  return o;
}

function showAssign(empId: string) {
  const s = S!; const e = getEmp(s, empId); if (!e) return;
  const cur = assignValue(e.assign);
  openModal('assign', `<div class="ah">${ava(e)}<div><h2>${esc(e.name)}さんの担当</h2><p class="muted small">${GRADE_LABEL[e.grade]}・${TRAIT_LABEL[e.trait]}・技術${r0(e.tech)}・疲労${r0(e.fatigue)}（${FATIGUE_LABEL[fatigueTier(e)]}）</p></div></div>
    ${(() => { const opts = assignOptions(s, e);
      const grp: [string, (v: string) => boolean][] = [['受託', v => v.startsWith('c:')], ['研修・資格', v => v.startsWith('tr:')], ['社内業務・待機・休養', v => !v.startsWith('c:') && !v.startsWith('tr:')]];
      return grp.map(([t, f]) => { const os = opts.filter(o => f(o.v)); return os.length ? `<h3 class="og">${t}</h3><ul class="opts">${os.map(o => `<li><button class="opt k-${o.v.startsWith('c:') ? 'contract' : o.v.startsWith('tr:') ? 'training' : o.v} ${o.v === cur ? 'on' : ''}" data-act="assignSet" data-emp="${esc(e.id)}" data-v="${esc(o.v)}">
      <b>${esc(o.name)}${o.cost ? `<em>${o.cost}</em>` : ''}${o.v === cur ? '<em class="cur">いまの担当</em>' : ''}</b>
      <span>${esc(o.effect)}</span>
      ${o.good ? `<span class="good">★ 向いている：${esc(o.good)}</span>` : ''}
      <span class="luck">✨ たまに：${esc(o.luck)}</span></button></li>`).join('')}</ul>` : ''; }).join(''); })()}
    <p class="muted small">SESへの参画は「案件」タブから。受託・社内業務は翌月以降もそのまま続きます。研修・資格の勉強は1か月で終わり、待機に戻ります。</p>`, 'cancel');
}

function showBulk() {
  const s = S!;
  const list = s.employees.filter(e => kindOf(s, e) !== 'ses' && kindOf(s, e) !== 'arriving');
  openModal('bulk', `<h2>まとめて設定</h2><p class="muted small">常駐していない社員の担当を一覧で変えられます。選んだ時点で反映されます。</p>
    <ul class="bulkList">${list.map(e => `<li>${ava(e)}<div class="bn"><b>${esc(e.name)}</b><small>技術${r0(e.tech)}・疲労${r0(e.fatigue)}（${FATIGUE_LABEL[fatigueTier(e)]}）</small></div>
      <select data-act="assign" data-emp="${esc(e.id)}" aria-label="${esc(e.name)}の担当">${assignOptions(s, e).map(o => `<option value="${esc(o.v)}" ${assignValue(e.assign) === o.v ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
      <label class="vac sm"><input type="checkbox" data-act="vac" data-emp="${esc(e.id)}" ${e.vacation ? 'checked' : ''}> 有給</label></li>`).join('')}</ul>
    <button class="big" data-act="cancel">完了</button>`, 'cancel');
}

// ---------- 案件 ----------
function freeCapacity(s: GameState) {
  const free = s.employees.filter(e => !isArriving(s, e) && e.assign.kind !== 'ses' && e.assign.kind !== 'contract');
  return { free, pts: contractPoints(s, { field: 'web' }, free, 0) };
}
/** 空いている社員で受けた場合の完成までの月数（相性が分からない組み合わせは幅で示す） */
function estimateMonths(s: GameState, field: 'web' | 'biz', required: number) {
  const free = freeCapacity(s).free; if (!free.length) return null;
  const known = free.every((a, i) => free.slice(i + 1).every(b => affKnown(s, a.id, b.id)));
  const hi = contractPoints(s, { field }, free, known ? undefined : 1), lo = contractPoints(s, { field }, free, known ? undefined : -1);
  return { min: Math.ceil(required / hi), max: Math.ceil(required / lo) };
}

function panelJobs(s: GameState): string {
  const ses = sesProjects(s), con = contractProjects(s);
  const cap = freeCapacity(s);
  const acc = new Set(s.accepted.map(a => a.projectId));
  const warn = (id: string) => (s.flags[`cw_${id}`] ? `<p class="small neg cutwarn">⚠️ <b>打ち切りの警告が来ています。</b>来月までに立て直さないと、契約を打ち切られます</p>` : '');
  const cancelBtn = (id: string) => (acc.has(id) ? `<button class="ghost sm" data-act="cancelAccept" data-p="${esc(id)}">受注を取り消す</button>` : '');
  const seg = (v: typeof jobsView, label: string, n: number) => `<button class="seg ${jobsView === v ? 'on' : ''}" data-act="jobsView" data-v="${v}">${label}<span class="cnt">${n}</span></button>`;
  let h = `<div class="segs" role="tablist">${seg('new', '新着', s.offers.length)}${seg('active', '受注中', ses.length + con.length)}${seg('pipe', '予告', s.pipeline.length)}</div>`;
  if (jobsView === 'active') {
  if (!ses.length && !con.length) h += `<p class="muted">受注中の案件はありません。「新着」から選びましょう。</p>`;
  h += '<div class="cards jobs">' + ses.map(p => { const e = getEmp(s, p.assignee); return `<article class="card job ses">
    <div class="jt"><span class="kind">SES</span><b>${esc(p.client)}</b><span class="price">月${fmtMan(p.rate)}</span></div>
    <p class="muted small">${FIELD_LABEL[p.field]}・必要技術 ${p.minTech}・継続 ${p.months}か月・更新まで ${Math.max(0, p.monthsToRenew)}か月${e?.cert ? `・資格手当 +${e.cert * man(CONFIG.cert.sesBonus)}万` : ''}${p.clientSat >= 75 ? '・<b class="pos">次の更新で単価交渉できそう</b>' : ''}</p>
    <div class="row">${e ? `${ava(e)}<span>${esc(e.name)}</span>` : ''}<label class="grow">顧客満足 <b>${r0(p.clientSat)}</b>${bar(p.clientSat, p.clientSat < 45 ? 'bad' : 'good')}</label></div>
    ${warn(p.id)}${acc.has(p.id) ? `<div class="row end">${cancelBtn(p.id)}</div>` : ''}
  </article>`; }).join('');
  h += con.map(p => { const team = teamOf(s, p.id); const pct = Math.min(100, (p.progress / p.required) * 100); return `<article class="card job con">
    <div class="jt"><span class="kind c">受託</span><b>${esc(p.title)}</b><span class="price">${fmtMan(p.price)}</span></div>
    <p class="muted small">${esc(p.client)}・${FIELD_LABEL[p.field]}・難易度 ${p.difficulty}・${p.deadline > 0 ? `納期まで ${p.deadline}か月` : `<span class="neg">納期超過（減額${r0(p.penalty * 100)}%）</span>`}</p>
    <label><span>進捗 <b>${r0(pct)}%</b> <small class="muted">（${p.progress}/${p.required}pt）</small></span>${bar(pct)}</label>
    <label><span>品質 <b>${r0(p.quality)}</b> <small class="muted">（いま完成するとお客さん「${completionResult(p).tier.label}」）</small></span>${bar(p.quality, p.quality < 55 ? 'bad' : 'good')}</label>
    ${previewHtml(s, p)}
    ${warn(p.id)}
    <div class="row members"><p class="small grow">担当：${team.length ? team.map(e => `${ava(e)}${esc(e.name.split(' ')[0])}`).join(' ') : '<span class="neg">未配置</span>'}</p><button class="sm" data-act="pickTeam" data-p="${esc(p.id)}">👥 メンバーを選ぶ</button>${cancelBtn(p.id)}</div>
    ${(() => { const l = teamLeader(team); if (!l) return team.length === 1 ? '<p class="small muted">1人で担当中（2人以上でリーダーが決まり、チーム力が上がる）</p>' : ''; const ch = teamChemistry(s, team); const known = team.every((a, i) => team.slice(i + 1).every(b => affKnown(s, a.id, b.id)));
      return `<p class="small">👑 リーダー：<b>${esc(l.name)}</b>（統率${r0(l.lead)}）・チーム力 <b>+${Math.round(leaderBonus(l).prod * 100)}%</b>・相性 ${known ? `${ch >= 0.5 ? '良い' : ch <= -0.5 ? 'いまいち' : 'ふつう'}` : 'まだ分からない'}</p>`; })()}
  </article>`; }).join('') + '</div>';
  }
  if (jobsView === 'new') {
  h += `<p class="muted small">候補は毎月入れ替わります。空いている社員の力：約${r0(cap.pts)}pt/月（${cap.free.length}名・リーダーや相性で変わります）</p>`;
  h += '<div class="cards jobs">' + s.offers.map(o => {
    if (o.kind === 'ses') {
      const cands = s.employees.filter(e => e.assign.kind !== 'ses');
      const okList = cands.filter(e => canSes(s, e, o.minTech, o.field).ok);
      return `<article class="card job ses offer">
        <div class="jt"><span class="kind">SES</span><b>${esc(o.client)}</b><span class="price">月${fmtMan(o.rate)}</span></div>
        <p class="muted small">${FIELD_LABEL[o.field]}・必要技術 ${o.minTech}・1名・3か月ごとに更新</p>
        ${(() => { const g = rateGuide(o.minTech); if (!g) return ''; const r = man(o.rate); return `<p class="small">相場の目安：必要技術${o.minTech}なら月${g.lo}〜${g.hi}万 → この単価は<b class="${r > g.hi ? 'pos' : r < g.lo ? 'neg' : ''}">${r > g.hi ? '高め' : r < g.lo ? '安め' : '相場どおり'}</b></p>`; })()}
        ${okList.length ? `<div class="row"><select id="ses_${esc(o.id)}" aria-label="参画する社員">${okList.map(e => `<option value="${esc(e.id)}">${esc(e.name)}（技術${r0(e.tech)}・${esc(assignLabel(s, e))}）</option>`).join('')}</select><button data-act="accept" data-o="${esc(o.id)}">参画させる</button></div>`
          : `<p class="small neg">条件を満たす社員がいません（研修で技術力を上げると参画できます）</p>`}
      </article>`;
    }
    const est = estimateMonths(s, o.field, o.required);
    const months = est ? est.max : null;
    const fit = months !== null && months <= o.deadline;
    const left = CONFIG.months - s.month;
    const late = est !== null && est.min > left;
    return `<article class="card job con offer ${o.premium ? 'premium' : ''}">
      <div class="jt"><span class="kind c">受託</span><b>${esc(o.title)}</b><span class="price">${fmtMan(o.price)}</span></div>
      <p class="muted small">${esc(o.client)}・${FIELD_LABEL[o.field]}・難易度 ${o.difficulty}・必要量 ${o.required}pt・納期 ${o.deadline}か月${o.premium ? '・大型案件' : ''}</p>
      <p class="small ${fit ? 'pos' : 'neg'}">${!est ? '空いている社員がいません' : `今の空き社員なら${est.min === est.max ? `約${est.min}` : `約${est.min}〜${est.max}`}か月で完成見込み${fit ? '' : '（納期に間に合わない恐れ）'}`}</p>
      ${late ? `<p class="small neg">今期の残り${left}か月では完成しない見込みです。未完成分は今期の売上になりません。</p>` : ''}
      ${o.needLead ? (() => { const best = [...s.employees].sort((a, b) => b.lead - a.lead)[0]; const okL = !!best && best.lead >= o.needLead!; return `<p class="small need ${okL ? 'pos' : 'neg'}">👑 <b>リーダー必須</b>：統率${o.needLead}以上の人が率いる2人以上のチームでないと、進みが4割落ちます。${best ? `いちばん統率が高いのは${esc(best.name)}さん（統率${r0(best.lead)}）${okL ? '。任せられます' : '。リーダーを育てるのが先かも'}` : ''}</p>`; })() : ''}
      <div class="row"><span class="muted small">入金は検収（完成）時に一括。受注するとメンバーを選ぶ画面が開きます</span><button data-act="accept" data-o="${esc(o.id)}">受注する</button></div>
    </article>`;
  }).join('') + '</div>';
  if (!s.offers.length) h += `<p class="muted">今月の新着はもうありません。来月また届きます。</p>`;
  h += `<p class="muted small">受注した月のうちなら、「受注中」から取り消せます。</p>`;
  }
  if (jobsView === 'pipe') {
  h += `<h2>先の予定</h2><p class="muted small">信頼している顧客から「そのうちお願いしたい」と相談が来ることがあります。届く月までに、技術力を上げたり人を空けたりして備えましょう。</p>`;
  h += s.pipeline.length ? s.pipeline.map(f => `<article class="card job pipe">
      <div class="jt"><span class="kind f">予告</span><b>${esc(f.title)}</b><span class="price">予算 約${fmtMan(f.price)}</span></div>
      <p class="small"><b>${monthLabel(f.arrives).m}月ごろ</b>に正式な依頼の見込み・${esc(f.client)}（${esc(f.source)}）</p>
      <p class="muted small">${FIELD_LABEL[f.field]}・難易度 ${f.difficulty}（技術${f.difficulty}前後の人がいると安心）・規模 ${f.required}pt・納期 ${f.deadline}か月</p>
    </article>`).join('') : '<p class="muted small">いまは予告されている案件はありません（顧客信頼が高いほど届きやすくなります）。</p>';
  }
  return h;
}

// ---------- 採用 ----------
function panelHire(s: GameState): string {
  if (s.month >= CONFIG.months - 1) return '<div class="card"><h3>決算月です</h3><p class="muted">今月採用しても入社は来期になるため、採用はお休みです。</p></div>';
  const full = s.employees.length >= s.seats;
  const decided = s.hired.map(h => { const e = getEmp(s, h.empId); return e ? `<div class="card hired">${ava(e)}<span><b>${esc(e.name)}</b>（来月入社・採用費 ${fmtMan(h.cand.hireCost)}）</span><button class="ghost danger" data-act="cancelHire" data-emp="${esc(e.id)}">取り消す</button></div>` : ''; }).join('');
  return (decided ? `<h2>今月採用を決めた人</h2><p class="muted small">今月中なら取り消せます（採用費は戻ります）。</p>${decided}<h2>候補者</h2>` : '') + `<p class="muted small">座席 ${s.employees.length}/${s.seats}。採用すると翌月入社・翌月から給与が発生します。${full ? '<b class="neg">座席が満席です（投資タブでオフィス拡張）</b>' : ''}</p>` +
    '<div class="cards">' + s.candidates.map(c => `<article class="card cand ${c.special ? `sp-${c.special.kind}` : ''}">
      ${c.special ? `<p class="spbadge">${c.special.kind === 'fixed' ? '★ うわさの人材' : c.special.kind === 'legacy' ? '↺ 転生' : '🤝 紹介'}<span>${esc(c.special.note)}</span></p>` : ''}
      <header>${ava(c)}<div class="who"><b>${esc(c.name)}</b><span class="chips"><i>${c.grade === 'junior' ? '新卒' : `経験者（${GRADE_LABEL[c.grade]}）`}</i><i>${FIELD_LABEL[c.field]}</i><i class="trait t-${c.trait}">${TRAIT_LABEL[c.trait]}</i></span></div></header>
      <p class="quote">「${esc(c.pitch)}」</p>
      <div class="mstats"><span class="mt"><small>技術</small><b>${c.tech}</b></span><span><small>上流</small><b>${c.upstream}</b></span><span><small>AI</small><b>${c.ai}</b></span><span><small>統率</small><b>${c.lead}</b></span><span><small>指導</small><b>${c.coach}</b></span></div>
      <div class="row"><span>月給 <b>${fmtMan(c.salary)}</b>・採用費 <b>${fmtMan(c.hireCost)}</b></span><button data-act="hire" data-c="${esc(c.id)}" ${full ? 'disabled' : ''}>採用する</button></div>
    </article>`).join('') + '</div>' + (s.candidates.length ? '' : '<p class="muted">今月の候補者はもういません。</p>');
}

// ---------- 投資 ----------
function panelInvest(s: GameState): string {
  const items: { k: InvestKind; name: string; lv: string; desc: string }[] = [
    { k: 'aiTool', name: 'AIツール導入', lv: s.aiTool ? '導入済み' : '未導入', desc: `受託の生産性が社員のAI活用力に応じて最大+40%。月額 ${man(CONFIG.invest.aiToolPerHead)}万×社員数。レビュー体制がないと品質が下がりやすい。SESの単価は自動では上がらない。` },
    { k: 'standards', name: '開発標準・レビュー体制', lv: `Lv${s.standards}/2`, desc: '受託の品質が毎月上がりやすくなり、AIによる品質低下を抑える（Lv1:半減／Lv2:8割減）。' },
    { k: 'security', name: 'セキュリティ対策', lv: `Lv${s.security}/2`, desc: 'セキュリティ事故の発生と被害を抑える。ゼロにはならない。' },
    { k: 'office', name: 'オフィス拡張', lv: `${s.seats}席`, desc: s.officeLevel === 0 ? `座席を10席に増やし、採用の上限が上がる。固定費 +${man(CONFIG.officeFixed[1] - CONFIG.officeFixed[0])}万/月。` : s.officeLevel === 1 ? `さらに15席の大きなフロアへ（2年目から）。固定費 +${man(CONFIG.officeFixed[2] - CONFIG.officeFixed[1])}万/月。${s.year < 2 ? '<b>2年目から選べます</b>' : ''}` : 'これ以上は拡張できない' },
  ];
  const f = forecastMonth(s);
  return `<p class="small">今の資金 <b>${fmtMan(s.cash)}</b>・月末の資金見込み <b class="${f.cashEnd < 0 ? 'neg' : ''}">${fmtMan(f.cashEnd)}</b>（今月決定済みの支出 ${fmtMan(f.decided)}を含む）</p><div class="cards inv4">` + items.map(i => { const c = investCost(s, i.k); return `<article class="card inv">
    <div class="jt"><b>${i.name}</b><span class="lv">${i.lv}</span></div><p class="small">${i.desc}</p>
    <div class="row"><span>${c === null ? '最大まで強化済み' : `費用 <b>${fmtMan(c)}</b>`}</span>${c === null ? '' : `<button data-act="invest" data-k="${i.k}">${i.k === 'aiTool' ? '導入する' : '実施する'}</button>`}</div>
  </article>`; }).join('') + '</div>';
}

// ---------- 経営 ----------
function panelBiz(s: GameState): string {
  const last = s.history[s.history.length - 1];
  const g = CHALLENGE_GOALS[s.challenge];
  return `<div class="card chalgoal"><b>シナリオ「${CHALLENGES[s.challenge].name}」の目標</b><p class="small">1年目の決算で：🥉 決算までたどり着く ／ 🥈 総合評価 ${g.silver}点以上 ／ 🥇 ${g.gold}点以上<br><span class="muted">${s.year === 1 ? '今年の決算でメダルが決まります。' : 'メダルは1年目で決まりました。ここからは、社員の最終形や実績を目指しましょう。'}</span></p></div>
  <h2>年度方針</h2><p class="muted small">方針は目標です。いつでも変えられ、経営の選択肢は制限されません。期末に、総合評価とは別に「方針の達成度」を表示します。</p>
  <div class="policies">${(Object.keys(POLICIES) as PolicyId[]).map(p => `<button class="pol-card ${s.policy === p ? 'on' : ''}" data-act="policy" data-v="${p}" aria-pressed="${s.policy === p}"><b>${POLICIES[p].name}</b><small>${POLICIES[p].desc}</small><small class="goal">評価：${POLICIES[p].goal}</small></button>`).join('')}</div>
  <h2>資金の推移</h2><div class="chart" id="chart"></div>
  <div class="kv"><span>月の人件費</span><b>${fmtMan(laborCost(s))}</b><span>オフィス費用</span><b>${fmtMan(CONFIG.officeFixed[s.officeLevel])}</b>${last ? `<span>先月の利益</span><b class="${last.profit < 0 ? 'neg' : 'pos'}">${fmtMan(last.profit)}</b>` : ''}<span>受託完了</span><b>${s.completed}件</b></div>
  ${s.departed.length ? `<p class="small">退職した社員：${s.departed.map(d => `${esc(d.name)}（${esc(d.reason)}）`).join('、')}</p>` : ''}
  <div class="row"><button class="ghost" data-act="collection">図鑑・実績を見る</button><label class="opt-check sm"><input type="checkbox" data-act="lessons" ${s.lessons ? 'checked' : ''}> 研修向けの解説を表示</label></div>
  <h2>これまでの記録</h2>${s.history.length ? [...s.history].reverse().map(h => `<details class="log"><summary><b>${monthLabel(h.month, h.year ?? s.year).text}</b><span class="${h.profit < 0 ? 'neg' : 'pos'}">${h.profit >= 0 ? '+' : ''}${fmtMan(h.profit)}</span><span class="muted">資金 ${fmtMan(h.cash)}</span></summary><ul class="lines">${h.lines.map(l => `<li><span>${esc(l.icon)}</span>${esc(l.text)}</li>`).join('')}</ul></details>`).join('') : '<p class="muted small">まだ記録はありません。</p>'}
  ${FEEDBACK_URL ? `<h2>ご意見・ご要望</h2><p class="small">「こうしたら面白そう」など、気軽に送ってください。</p><a class="fb" href="${esc(FEEDBACK_URL)}" target="_blank" rel="noopener">ご意見フォームを開く</a>` : ''}
  <h2>セーブ</h2><p class="muted small">進行は自動でこのブラウザに保存されます（他の端末には引き継がれません）。</p>
  <div class="row"><button class="ghost danger" data-act="reset">最初からやり直す</button></div>`;
}

function drawChart() {
  const el = document.getElementById('chart'); if (!el || !S) return;
  // 年度はじめの資金から描く（2年目以降やシナリオでは、ゲーム開始時の金額と違う）
  const start = S.yearStartCash;
  const pts = [{ m: -1, cash: start }, ...S.history.filter(h => (h.year ?? 1) === S!.year).map(h => ({ m: h.month, cash: h.cash }))];
  const w = Math.max(240, el.clientWidth), h = 140, pad = 28, padR = 22;
  const max = Math.max(...pts.map(p => p.cash), start) * 1.1, min = Math.min(0, ...pts.map(p => p.cash));
  const x = (m: number) => pad + ((m + 1) / 12) * (w - pad - padR), y = (v: number) => 10 + (1 - (v - min) / (max - min)) * (h - 30);
  const line = pts.map(p => `${x(p.m).toFixed(1)},${y(p.cash).toFixed(1)}`).join(' ');
  const lastP = pts[pts.length - 1];
  el.innerHTML = `<svg width="${w}" height="${h}" role="img" aria-label="資金の推移">
    <line x1="${pad}" x2="${w - padR}" y1="${y(start)}" y2="${y(start)}" class="base"/>
    <text x="2" y="${y(start) + 4}" class="lbl">開始</text>
    ${min < 0 ? `<line x1="${pad}" x2="${w - padR}" y1="${y(0)}" y2="${y(0)}" class="zero"/>` : ''}
    <polyline points="${line}" class="ln"/>
    ${pts.map(p => `<circle cx="${x(p.m)}" cy="${y(p.cash)}" r="3" class="dot"/>`).join('')}
    <text x="${Math.min(w - 60, x(lastP.m) + 6)}" y="${y(lastP.cash) - 6}" class="val">${fmtMan(lastP.cash)}</text>
    ${[0, 3, 6, 9, 11].map(m => `<text x="${Math.min(w - 2, x(m))}" y="${h - 4}" class="lbl" text-anchor="${m === 11 ? 'end' : 'middle'}">${monthLabel(m).m}月</text>`).join('')}
  </svg>`;
}

// ---------- 入力 ----------
function onClick(ev: MouseEvent) {
  const el = (ev.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
  if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
  const a = el.dataset.act!;
  if (a !== 'select') ev.preventDefault();
  const s = S;
  switch (a) {
    case 'tab': { const fromTabs = !!el.closest('#tabs'); tab = el.dataset.v as Tab; if (tab === 'jobs' && s && !s.flags[`seenJobs${s.month}`]) { markSeenJobs(s); persist(); jobsView = s.offers.length ? 'new' : 'active'; } renderAll(); if (fromTabs) scrollToPanel(); return; }
    case 'assignOpen': showAssign(el.dataset.emp!); return;
    case 'assignSet': {
      if (!s) return; const v = el.dataset.v!; let a: Assignment;
      if (v.startsWith('tr:')) a = { kind: 'training', course: v.slice(3) as 'tech' };
      else if (v.startsWith('c:')) a = { kind: 'contract', projectId: v.slice(2) };
      else a = { kind: v as 'idle' };
      const back = empOpen; closeModal(); act(setAssign(s, el.dataset.emp!, a)); if (back) showEmp(back); return;
    }
    case 'auto': { if (!s) return; const r = autoAssign(s); toast(r.length ? `おまかせ配置：${r.join('、')}` : '待機中の社員はいません'); persist(); renderAll(); return; }
    case 'help': showHelp(); return;
    case 'bulk': showBulk(); return;
    case 'resetIdle': { if (!s) return; const n = resetNonSes(s); toast(n ? `${n}名を待機に戻しました` : '待機に戻す人はいません'); persist(); renderAll(); return; }
    case 'reAuto': { if (!s) return; resetNonSes(s); const r = autoAssign(s); toast(r.length ? `おまかせ配置：${r.join('、')}` : '配置できる人がいません'); persist(); renderAll(); return; }
    case 'cancelHire': if (s) { const e = getEmp(s, el.dataset.emp); confirmBox('採用を取り消しますか？', `${e?.name ?? ''}さんの採用を取り消します。採用費は戻り、候補者の一覧に戻ります。`, () => act(cancelHire(s, el.dataset.emp!))); } return;
    case 'mode': if (s) act(setMode(s, el.dataset.p!, el.dataset.v as 'speed')); return;
    case 'pick': case 'select': showEmp(el.dataset.emp!); renderAll(); return;
    case 'empClose': empOpen = null; selected = null; closeModal(); renderAll(); return;
    case 'tutorialDone': if (s) { dismissTutorial(s); persist(); renderAll(); } return;
    case 'choose': if (s) { const toHire = el.dataset.item!.startsWith('rare_') && el.dataset.choice === 'meet'; resolveTray(s, el.dataset.item!, el.dataset.choice!); if (toHire) tab = 'hire'; persist(); renderAll(); } return;
    case 'accept': {
      if (!s) return; const sel = document.getElementById(`ses_${el.dataset.o}`) as HTMLSelectElement | null;
      const o = s.offers.find(x => x.id === el.dataset.o); const r = acceptOffer(s, el.dataset.o!, sel?.value);
      act(r);
      if (r.ok && o?.kind === 'contract') { const p = s.projects[s.projects.length - 1]; if (p?.kind === 'contract') showTeamPicker(p.id, true); }
      else if (r.ok) toast('受注しました（「受注中」で確認・今月中なら取り消せます）');
      return;
    }
    case 'staffView': staffView = el.dataset.v as 'need'; renderAll(); scrollToPanel(); return;
    case 'jobsView': jobsView = el.dataset.v as typeof jobsView; renderAll(); scrollToPanel(); return;
    case 'cancelAccept': if (s) { act(cancelAccept(s, el.dataset.p!)); toast('受注を取り消しました（新着に戻りました）'); } return;
    case 'pickTeam': if (s) showTeamPicker(el.dataset.p!, false); return;
    case 'teamOk': if (s) { applyTeamPicker(el.dataset.p!); } return;
    case 'teamClose': closeModal(); renderAll(); return;
    case 'hire': {
      if (!s) return; const c = s.candidates.find(x => x.id === el.dataset.c); if (!c) return;
      const after = forecastAfterHire(s, c.id);
      if (after < 0) confirmBox('資金が足りなくなる見込みです', `採用すると、月末の資金は ${fmtMan(after)} になる見込みです（月末に資金がマイナスだと経営継続が難しくなります）。それでも採用しますか？`, () => act(hire(s, c.id)));
      else act(hire(s, c.id));
      return;
    }
    case 'invest': {
      if (!s) return; const k = el.dataset.k as InvestKind; const c = investCost(s, k); if (c === null) return;
      const after = forecastAfterInvest(s, k);
      if (after < 0) confirmBox('資金が足りなくなる見込みです', `今の資金 ${fmtMan(s.cash)}・今月決定済みの支出 ${fmtMan(forecastMonth(s).decided)}・今回 ${fmtMan(c)}${k === 'aiTool' ? '（月額の利用料も発生）' : k === 'office' ? '（家賃も毎月上がる）' : ''}。月末の資金は ${fmtMan(after)} になる見込みです。それでも実施しますか？`, () => act(invest(s, k)));
      else act(invest(s, k));
      return;
    }
    case 'policy': if (s) { setPolicy(s, el.dataset.v as PolicyId); persist(); renderAll(); } return;
    case 'endses': if (s) confirmBox('契約を途中で終了しますか？', '担当者は社内に戻りますが、顧客信頼が4下がります。', () => act(endSesEarly(s, el.dataset.p!))); return;
    case 'reset': confirmBox('最初からやり直しますか？', '今の会社のデータは消えます。', () => { Save.clear(); S = null; closeModal(); showStart(); }); return;
    case 'start': startGame(); return;
    case 'continue': { const r = Save.load(); if (r.ok) { S = r.state; closeModal(); renderAll(); if (S.over) showEnd(); } return; }
    case 'pickPolicy': document.querySelectorAll('.start .pols .pol-card').forEach(b => b.classList.toggle('on', b === el)); startSum(); return;
    case 'pickChal': document.querySelectorAll('.start .chals .pol-card').forEach(b => b.classList.toggle('on', b === el)); startSum(); return;
    case 'collection': { const back = !!S === false || $('#modal').dataset.kind === 'start'; showCollection(); if (back) ($('#modal') as HTMLElement).dataset.back = 'start'; return; }
    case 'nextYear': if (S && nextYear(S)) { persist(); closeModal(); tab = 'tray'; renderAll(); toast(`🌸 ${S.year}年目がはじまりました`); } return;
    case 'closeResult': closeModal(); if (S?.over) showEnd(); return;
    case 'share': if (s) showShare(el.dataset.emp); return;
    case 'shareBack': closeModal(); if (S?.over) showEnd(); return;
    case 'shareCopy': {
      const ta = document.getElementById('shareText') as HTMLTextAreaElement | null; if (!ta) return;
      const done = () => toast('文章をコピーしました');
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(ta.value).then(done, () => { ta.select(); document.execCommand('copy'); done(); });
      else { ta.select(); document.execCommand('copy'); done(); }
      return;
    }
    case 'ok': { const f = okHandler; closeModal(); f?.(); return; }
    case 'cancel': { const back = $('#modal').dataset.back; closeModal(); $('#modal').dataset.back = ''; if (back === 'start') showStart(); return; }
    case 'again': Save.clear(); S = null; showStart(); return;
  }
}

function onChange(ev: Event) {
  const el = ev.target as HTMLSelectElement;
  if (!S || !el.dataset.act) return;
  if (el.dataset.act === 'assign') {
    const v = el.value; let a: Assignment;
    if (v.startsWith('tr:')) a = { kind: 'training', course: v.slice(3) as 'tech' };
    else if (v.startsWith('c:')) a = { kind: 'contract', projectId: v.slice(2) };
    else a = { kind: v as 'idle' };
    act(setAssign(S, el.dataset.emp!, a));
  }
  if (el.dataset.act === 'mentor') act(setMentor(S, el.dataset.emp!, el.value || null));
  if (el.dataset.act === 'lessons') { setLessons(S, (el as unknown as HTMLInputElement).checked); persist(); return; }
  if (el.dataset.act === 'vac') act(setVacation(S, el.dataset.emp!, (el as unknown as HTMLInputElement).checked));
}

export function bindAdvance() {
  $('#advance').addEventListener('click', () => {
    if (!S) return;
    if (S.over) { showEnd(); return; }
    if (S.tray.length) { goTray(); return; }
    if (!canAdvance(S) || advancing) return;
    advancing = true; renderAdvance();
    const log = advance(S);
    persist();
    syncCollection(!!S.over);
    advancing = false;
    renderAll();
    if (log) showResult(log);
  });
}

function goTray() {
  tab = 'tray'; renderAll();
  const first = document.querySelector('.card.tray') as HTMLElement | null;
  if (!first) return;
  first.scrollIntoView({ behavior: 'smooth', block: 'center' });
  first.classList.remove('flash'); void first.offsetWidth; first.classList.add('flash');
}

function showHelp() {
  const row = (k: string, v: string) => `<li><b>${k}</b><span>${v}</span></li>`;
  openModal('help', `<h2>遊び方とステータス</h2>
    <h3>1か月の流れ</h3>
    <ol class="flow"><li>決裁カードを選ぶ</li><li>社員の担当を決める（迷ったら「おまかせ配置」）</li><li>新しい案件を受けるか考える</li><li>「翌月へ進む」で1か月が進み、結果が出る</li></ol>
    <p class="small muted">受託・社内業務・常駐は翌月もそのまま続きます。研修と資格の勉強は1か月で終わって待機に戻ります。毎月すべてを触る必要はありません。</p>
    <h3>社員のステータス（0〜100）</h3>
    <ul class="glos">
      ${row('技術', '開発の実力。受託の進み方、参画できるSESの単価が決まる。50で中堅、75で上級に成長')}
      ${row('上流', '設計や、顧客・上司とのやりとり（上向きのコミュニケーション）。受託の品質や常駐先の評価に効く')}
      ${row('統率', 'リーダーシップ・管理能力。受託チームでは統率が一番高い人が自動でリーダーになり、チームの生産性・品質・成長を上げる')}
      ${row('指導', '後輩に教える力（下向きのコミュニケーション）。メンターの効果が上がる。指導50以上の先輩が社内にいると、現場サポート役として新人が伸びやすい')}
      ${row('AI', 'AIを使いこなす力。AIツール導入後、受託が最大4割はかどる')}
      ${row('満足', '会社への満足度。低くなると面談が必要になり、放っておくと退職することも')}
      ${row('疲労', '溜まると作業が遅くなり、満足も下がる。休養や社内業務で回復')}
      ${row('個性', '新技術好き・安定志向・リーダー志向・教え好き。向いている担当では伸びやすく、満足も上がる')}
      ${row('相性', '一緒に働くと分かる（◎〇―△×）。相性が良いと成長と満足が上がり、悪いと意見がぶつかることも')}
    </ul>
    <h3>会社と案件</h3>
    <ul class="glos">
      ${row('SES', 'お客さん先に常駐して働く。毎月決まった売上が入る。3か月ごとに契約更新')}
      ${row('受託', '会社で作って納品する。完成（検収）したときに一括で売上。納期を過ぎると減額')}
      ${row('顧客満足', 'SES先がその社員をどう見ているか。高いと単価アップ、低いと値下げや契約終了')}
      ${row('進捗・品質', '受託の完成度と出来ばえ。品質が低いと手戻りが起きる')}
      ${row('顧客信頼', '会社の評判。高いほど良い案件や紹介が来る')}
      ${row('研修', '1人20万円。その月はその社員の売上がないが、確実に伸びる')}
    </ul>
    <h3>社員の物語</h3>
    <ul class="glos">
      ${row('目標', '一人ひとりに目標があります。かなえられる環境を作ると、本人の満足が大きく上がります')}
      ${row('伸び方', '研修・実践・先輩と組む・任される、のどれで伸びやすいかは人それぞれ。最初は分からず、働かせるうちに分かります')}
      ${row('覚醒', 'ある経験を積むと、社員が「覚醒」して称号を得ることがあります。条件はひみつ。社員のひとことにヒントがあるかも')}
      ${row('歩み', '社員の詳細に、入社からの出来事が記録されます。過去の判断を、本人が覚えていることも')}
    </ul>
    <h3>ラッキー</h3><p class="small">どの担当にも、たまに良いことが起きます（研修でひらめく、休暇で元気いっぱい など）。月末の結果に ✨ で表示されます。</p>
    <h3>データとプライバシー</h3><p class="small">遊んだ記録（会社・社員・図鑑）は、<b>このブラウザの中（localStorage）にだけ</b>保存されます。ログインやサーバーはなく、ゲームが自動で外部に送ることはありません。外に出るのは「Xで自慢する」で投稿画面を開いたときの投稿文だけで、そのとき文章がXに渡ります。記録を消したいときは、ブラウザのサイトデータを削除してください。${import.meta.env.VITE_SELF_FONTS === '1' ? '' : '（この版は、文字のフォントを Google Fonts から読み込みます）'}</p>
    <p class="small muted">AI試作所 PROTOTYPE 007 ・ v${APP_VERSION}</p>
    <h3>クレジット</h3><p class="small muted">登場する会社・人物・取引先はすべて架空です。オフィスや社員の絵はこのゲームのためにプログラムで描いたオリジナルです。フォント：DotGothic16、Zen Kaku Gothic New（どちらも SIL Open Font License 1.1）。</p>
    <h3>疲労と休み</h3>
    <ul class="glos">
      ${row('元気', `疲労${CONFIG.fatigueTier.fresh}以下。作業が5%はかどる`)}
      ${row('疲れ気味', `疲労${CONFIG.fatigueTier.tired}以上。作業が15%遅れ、受託の品質が下がり、常駐先の評価も下がる`)}
      ${row('限界', `疲労${CONFIG.fatigueTier.limit}以上。作業が30%遅れ、体調を崩して休むことがある`)}
      ${row('有給', '担当はそのまま、今月数日休む。疲労が大きく下がる（作業は少し減る）。常駐中でも取れる')}
      ${row('休職', '限界まで疲れた人向け。1か月まるごと休む')}
    </ul>
    <h3>受託の品質</h3>
    <ul class="glos">
      ${row('進め方', 'スピード重視（進み +15%・品質が下がりやすい）／標準／品質重視（進み −15%・品質が上がりやすい）')}
      ${row('完成時', '品質85以上：入金 +10%・次の案件の予告が来る／70以上：通常／55以上：入金 −5%／55未満：入金 −15%・翌月に不具合対応の費用')}
    </ul>
    <h3>SESの単価</h3>
    <ul class="glos">
      ${row('相場', `技術35〜49：月${CONFIG.ses.rate.junior[0]}〜${CONFIG.ses.rate.junior[1]}万／50〜69：月${CONFIG.ses.rate.mid[0]}〜${CONFIG.ses.rate.mid[1]}万／70以上：月${CONFIG.ses.rate.senior[0]}〜${CONFIG.ses.rate.senior[1]}万`)}
      ${row('単価交渉', '顧客満足75以上なら、契約更新のときに単価アップを交渉できる')}
      ${row('資格', `資格の勉強（${man(CONFIG.cert.cost)}万）で合格すると、技術 +${CONFIG.cert.tech}と常駐時の資格手当 +${man(CONFIG.cert.sesBonus)}万/月がずっと続く（3段階）`)}
      ${row('先の予定', '信頼している顧客から「〇月ごろ・予算〇万」の予告が届く。案件タブの一番下')}
    </ul>
    <h3>現場で伸びる・みんなで集まる</h3>
    <ul class="glos">
      ${row('現場の経験', 'SESで常駐していても、たまに「伸びるチャンス」の相談が来る。受けると能力が伸びるが、疲れる')}
      ${row('カットオーバー', '常駐先の本番稼働。支えると技術・上流が伸びる。翌月は「ハイパーケア」（本番直後の手厚い対応）の相談が必ず来る')}
      ${row('他社に教わる', '常駐先の他社ベテランから教わる → 技術。教わって伸びるタイプはさらに伸びる')}
      ${row('打合せに同席', 'お客さんと直接話す → 上流（顧客と話す力）')}
      ${row('まとめ役', '常駐先で協力会社のまとめ役 → 統率・指導。任されて伸びるタイプはさらに伸びる')}
      ${row('社員旅行', '年に1回、9〜10月。疲れが取れ、みんなの相性が分かる。苦手同士が打ち解けることも')}
      ${row('飲み会', 'ときどき誰かが声をかける。会社が費用を持つと、相性が少し分かる（参加は自由）')}
    </ul>
    <h3>2年目から</h3>
    <ul class="glos">
      ${row('大規模な案件', '統率の高いリーダーが率いるチームでないと、進みが4割落ちる。次のリーダーを育てておこう')}
      ${row('主力の指名', 'お客さんが主力社員を名指しで呼びに来る。送り出す・後任を推薦する・断るの3択')}
      ${row('次の目標', '目標をかなえた社員は、2か月ほどで次の目標を見つける（一人前→個性の目標→後輩から頼られる人→自分がいなくても回るチーム／誰にも負けない専門性）')}
    </ul>
    <h3>ゲームと現実の違い</h3>
    <p class="small muted">遊びやすさのため、社員の成長は現実の約3倍の速さにしています（おまけの「リアル成長モード」では現実に近い速さ）。</p>
    <table class="yl"><tr><th>できごと</th><th>ゲーム</th><th>現実の目安</th></tr>${REALITY.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</table>
    <h3>長く遊ぶ</h3>
    <ul class="glos">
      ${row('年度', `決算のあと、同じ会社・社員で最長${CONFIG.maxYears}年（リアル成長モードは${REAL.maxYears}年）まで続けられる。毎年、定期昇給があり、市場も少しずつ厳しくなる`)}
      ${row('役職', '主任 → 課長（2年目〜）→ 部長（3年目〜・1人だけ）。条件を満たすと任命するか相談が来る。リーダーを務めるとチーム力が上がり、部長は会社全体を支える')}
      ${row('最終形', '個性ごとに、長い年月の先にたどり着く姿がある（条件はひみつ）')}
      ${row('図鑑・実績', 'うわさの人材・覚醒・最終形・実績を集められる。遊ぶたびに積み上がる')}
      ${row('会社の格', '決算の点数がたまると上がり、次の会社は初期資金と信頼が少し有利になる')}
      ${row('シナリオ', '崖っぷち・SESなし・新人だけ・少数精鋭。1年間やり遂げると達成')}
    </ul>
    ${FEEDBACK_URL ? `<h3>ご意見・ご要望</h3><p class="small"><a class="fb" href="${esc(FEEDBACK_URL)}" target="_blank" rel="noopener">ご意見フォームを開く</a></p>` : ''}
    <button class="big" data-act="cancel">閉じる</button>`, 'cancel');
}

// ---------- 受託のメンバーを選ぶ ----------
function showTeamPicker(pid: string, justAccepted: boolean) {
  const s = S!; const p = getProject(s, pid); if (!p || p.kind !== 'contract') return;
  const rows = s.employees.filter(e => !isArriving(s, e)).sort((a, b) => (a.assign.kind === 'ses' ? 1 : 0) - (b.assign.kind === 'ses' ? 1 : 0) || effTech(b, p.field) - effTech(a, p.field)).map(e => {
    const on = e.assign.kind === 'contract' && e.assign.projectId === p.id;
    const ses = e.assign.kind === 'ses';
    const fit = e.field === p.field;
    const ft = fatigueTier(e);
    return `<label class="pick ${ses ? 'dis' : ''}"><input type="checkbox" name="tm" value="${esc(e.id)}" ${on ? 'checked' : ''} ${ses ? 'disabled' : ''}>
      ${ava(e)}<span class="pn"><b>${esc(e.name)}</b><small>${esc(GRADE_LABEL[e.grade])}・${ses ? '常駐中（選べません）' : `いま：${esc(assignLabel(s, e))}`}</small></span>
      <span class="ps"><small>技術</small><b>${r0(e.tech)}</b>${fit ? '<i class="fit">得意分野</i>' : ''}</span>
      <span class="ps pl"><small>統率</small><b>${r0(e.lead)}</b></span>
      <span class="ps ${ft === 'tired' || ft === 'limit' ? 'neg' : ''}"><small>疲労</small><b>${FATIGUE_LABEL[ft]}</b></span></label>`;
  }).join('');
  openModal('team', `<h3>${justAccepted ? '受注しました。' : ''}「${esc(p.title)}」のメンバー</h3>
    <p class="small muted">${esc(p.client)}・${FIELD_LABEL[p.field]}・残り ${Math.max(0, p.required - p.progress)}pt・納期 ${p.deadline}か月${p.needLead ? `・👑リーダーは統率${p.needLead}以上` : ''}</p>
    <div class="picks">${rows}</div>
    <p class="small tmsum" id="tmSum"></p>
    <button class="big" data-act="teamOk" data-p="${esc(p.id)}">このメンバーにする</button>
    <div class="row end">${justAccepted ? `<button class="ghost" data-act="cancelAccept" data-p="${esc(p.id)}">やっぱり取り消す</button>` : ''}<button class="ghost" data-act="teamClose">あとで決める</button></div>`, 'teamClose');
  const sum = document.getElementById('tmSum')!;
  const upd = () => {
    const ids = [...document.querySelectorAll<HTMLInputElement>('.picks input[name=tm]:checked')].map(i => i.value);
    const team = ids.map(id => getEmp(s, id)!).filter(Boolean);
    if (!team.length) { sum.innerHTML = '<span class="neg">だれも選ばれていません（このままだと進みません）</span>'; return; }
    const pts = contractPoints(s, p, team); const need = Math.max(0, p.required - p.progress);
    const m = pts > 0 ? Math.ceil(need / pts) : 99; const l = teamLeader(team);
    const lr = p.needLead && !leadReqOk(p, team) ? `<br><span class="neg">👑 リーダー条件（統率${p.needLead}以上）を満たしていません（進み −40%）</span>` : '';
    sum.innerHTML = `${team.length}人・月 約${r0(pts)}pt → <b class="${m <= p.deadline ? 'pos' : 'neg'}">約${m}か月で完成見込み</b>（納期 ${p.deadline}か月）${l ? `・リーダー ${esc(l.name.split(' ')[0])}` : ''}${lr}`;
  };
  document.querySelectorAll('.picks input').forEach(i => i.addEventListener('change', upd)); upd();
}
function applyTeamPicker(pid: string) {
  const s = S!; const ids = new Set([...document.querySelectorAll<HTMLInputElement>('.picks input[name=tm]:checked')].map(i => i.value));
  let err = '';
  for (const e of s.employees) {
    const on = e.assign.kind === 'contract' && e.assign.projectId === pid;
    if (ids.has(e.id) && !on) { const r = setAssign(s, e.id, { kind: 'contract', projectId: pid }); if (!r.ok) err = r.msg; }
    else if (!ids.has(e.id) && on) setAssign(s, e.id, { kind: 'idle' });
  }
  closeModal(); persist(); renderAll();
  toast(err || `メンバーを決めました（${ids.size}人）。外した人は待機になります`);
}

// ---------- 自慢する（Xの投稿画面を開くだけ。ゲームからは何も送らない） ----------
function showShare(empId?: string) {
  const s = S!; const e = empId ? getEmp(s, empId) : undefined;
  const text = e ? empShareText(s, e) : companyShareText(s, evaluate(s).total);
  openModal('share', `<h3>📣 ${e ? `${esc(e.name)}さんを自慢する` : '会社を自慢する'}</h3>
    <p class="small">投稿する文章です。自由に書き換えられます。</p>
    <textarea id="shareText" rows="7" maxlength="400">${esc(text)}</textarea>
    <p class="small right" id="shareCount"></p>
    <div class="note small">🔒 ゲームが自動で投稿することはありません。下のボタンを押すと、この文章を入れた状態でXの投稿画面が新しいタブで開きます（<b>文章はそのときXに渡ります</b>）。<b>内容を確かめてから、ご自身で投稿</b>してください（ログインしていない場合はXのログイン画面になります）。<br>会社名に実在の名前（勤め先など）を入れている場合は、ここで書き換えておくと安心です。保存データや遊んでいる端末の情報は文章に入りません。</div>
    <div class="row end"><button class="ghost" data-act="shareCopy">文章をコピー</button><a class="btn" id="shareGo" target="_blank" rel="noopener noreferrer" href="#">Xの投稿画面を開く</a></div>
    <button class="big" data-act="shareBack">決算に戻る</button>`, 'shareBack');
  const ta = document.getElementById('shareText') as HTMLTextAreaElement, go = document.getElementById('shareGo') as HTMLAnchorElement, cnt = document.getElementById('shareCount')!;
  const upd = () => { const w = xWeight(ta.value); const over = w > X_MAX; cnt.textContent = over ? `長すぎます（${w}/${X_MAX}）。少し短くしてください` : `${w}/${X_MAX}（全角は2文字分）`; cnt.classList.toggle('neg', over); go.href = xIntentUrl(ta.value); go.classList.toggle('disabled', over); go.setAttribute('aria-disabled', String(over)); };
  ta.addEventListener('input', upd); upd();
  go.addEventListener('click', ev => { if (go.classList.contains('disabled')) ev.preventDefault(); });
}

// ---------- モーダル ----------
let okHandler: (() => void) | null = null;
function openModal(kind: string, html: string, closeAct?: string) {
  const m = $('#modal'); m.dataset.kind = kind; m.dataset.close = closeAct ?? '';
  m.innerHTML = `<div class="sheet ${kind}">${closeAct ? `<button class="x" data-act="${closeAct}" aria-label="閉じる">×</button>` : ''}${html}</div>`;
  m.hidden = false; document.body.classList.add('locked');
}
function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; m.dataset.kind = ''; okHandler = null; homeStop?.(); homeStop = null; document.body.classList.remove('locked'); }
function confirmBox(title: string, body: string, ok: () => void) {
  openModal('confirm', `<h3>${esc(title)}</h3><p>${esc(body)}</p><div class="row end"><button class="ghost" data-act="cancel">やめる</button><button data-act="ok">はい</button></div>`, 'cancel');
  okHandler = ok;
}
function toast(msg: string) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout((t as unknown as { _t: number })._t); (t as unknown as { _t: number })._t = window.setTimeout(() => t.classList.remove('show'), 2600); }

function showStart() {
  const saved = Save.load();
  const col = Save.loadCollection(); const pl = prestigeLevel(col.prestigePts);
  const hall = Save.loadLegacy();
  openModal('start', `<div class="title"><p class="proto">AI試作所 PROTOTYPE 007</p><h1>NEXT OFFICE</h1><p>小さなIT企業の社長になって、社員と一緒に会社を育てよう。</p><p class="small muted">ログイン不要。遊んだ記録は、このブラウザの中にだけ保存されます。</p></div>
    ${saved.ok ? `<button class="big" data-act="continue">つづきから（${esc(saved.state.company)}・${saved.state.year}年目・${monthLabel(Math.min(11, saved.state.month), saved.state.year).text}）</button><hr>` : ''}
    ${!saved.ok && saved.reason !== 'none' ? `<p class="neg small">保存データを読み込めませんでした（${saved.reason === 'version' ? '古い形式のデータ' : 'データが壊れている'}）。新しく始めてください。</p>` : ''}
    <label class="field">会社名<input id="cname" maxlength="16" value="ネクスト開発" autocomplete="off"></label>
    <button class="big" data-act="start">新しく会社を始める</button>
    <p class="small muted center" id="startSum">シナリオ「通常」・経営方針「安定経営」で始めます</p>
    <details class="more"><summary>遊び方を変える（シナリオ・経営方針・おまけ）</summary>
    <p class="lbl">シナリオ</p>
    <div class="policies chals">${(Object.keys(CHALLENGES) as ChallengeId[]).map((c, i) => { const r = col.challenges[c]; return `<button class="pol-card ${i === 0 ? 'on' : ''}" data-act="pickChal" data-v="${c}"><b>${CHALLENGES[c].name} ${TIER_MARK[challengeTier(c, r?.best1 ?? 0, !!r?.cleared)]}</b><small>${CHALLENGES[c].desc}</small><small class="goal">1年目の決算で 🥉決算まで／🥈${CHALLENGE_GOALS[c].silver}点／🥇${CHALLENGE_GOALS[c].gold}点${r?.best1 ? `・1年目の最高 ${r.best1}点` : ''}</small></button>`; }).join('')}</div>
    <p class="lbl">今年の経営方針（あとで変更できます）</p>
    <div class="policies pols">${(Object.keys(POLICIES) as PolicyId[]).map((p, i) => `<button class="pol-card ${i === 0 ? 'on' : ''}" data-act="pickPolicy" data-v="${p}"><b>${POLICIES[p].name}</b><small>${POLICIES[p].desc}</small></button>`).join('')}</div>
    <p class="lbl">おまけ</p>
    <label class="opt-check"><input type="checkbox" id="optReal"> <span><b>リアル成長モード</b><small>社員の成長が約1/5。新人が一人前になるまで約2年かかる。最長${REAL.maxYears}年まで続けられる上級者向け</small></span></label>
    <label class="opt-check"><input type="checkbox" id="optLessons"> <span><b>研修向けの解説を表示</b><small>月の結果に「現場では」として、現実の目安を表示（社内研修の教材向け）</small></span></label>
    </details>
    <div class="prest slim"><div><small>会社の格</small><b>${pl.name}</b><span>Lv${pl.lv}</span></div>
      <p class="small">${pl.lv ? `次の会社は 初期資金 +${man(pl.lv * PRESTIGE.cashPerLv)}万・顧客信頼 +${pl.lv * PRESTIGE.trustPerLv} でスタート` : '決算の成績がたまると、次の会社が少し有利になります'}${pl.next !== null ? `（次の格まで ${pl.next - pl.pts}pt）` : ''}${hall.length ? `・殿堂 ${hall.length}人` : ''}</p>
      <button class="ghost sm" data-act="collection">図鑑・実績を見る</button></div>
    <p class="muted small">1ターン＝1か月、12か月で決算。決算後は同じ会社で最長${CONFIG.maxYears}年まで続けられます。登場する会社・人物はすべて架空です。</p>`);
}

function startSum() {
  const pol = (document.querySelector('.start .pols .pol-card.on') as HTMLElement)?.dataset.v as PolicyId ?? 'stable';
  const chal = (document.querySelector('.start .chals .pol-card.on') as HTMLElement)?.dataset.v as ChallengeId ?? 'normal';
  const el = document.getElementById('startSum'); if (el) el.textContent = `シナリオ「${CHALLENGES[chal].name}」・経営方針「${POLICIES[pol].name}」で始めます`;
}

function startGame() {
  const name = ((document.getElementById('cname') as HTMLInputElement)?.value || '').replace(/[<>]/g, '').trim().slice(0, 16) || 'ネクスト開発';
  const pol = (document.querySelector('.start .pols .pol-card.on') as HTMLElement)?.dataset.v as PolicyId ?? 'stable';
  const chal = (document.querySelector('.start .chals .pol-card.on') as HTMLElement)?.dataset.v as ChallengeId ?? 'normal';
  const lv = prestigeLevel(Save.loadCollection().prestigePts).lv;
  const realGrowth = (document.getElementById('optReal') as HTMLInputElement | null)?.checked ?? false;
  const lessons = (document.getElementById('optLessons') as HTMLInputElement | null)?.checked ?? false;
  S = newGame(name, (Date.now() % 2147483647) | 0, pol, Save.loadLegacy(), { challenge: chal, prestigeLv: lv, realGrowth, lessons });
  tab = 'tray'; selected = null;
  persist(); closeModal(); renderAll();
}

/** 図鑑・実績を更新し、新しく解除した実績を知らせる */
function syncCollection(final = false) {
  if (!S) return;
  const col = Save.loadCollection();
  let got: string[];
  if (final) { const sc = evaluate(S); got = recordYearEnd(col, S, sc.total, relativeRank(sc.total, S.year).rank); }
  else got = updateFromState(col, S);
  Save.saveCollection(col);
  if (got.length) toast(`🏆 実績解除：${got.join('、')}`);
}

function showCollection() {
  const col = Save.loadCollection(); const pl = prestigeLevel(col.prestigePts); const hall = Save.loadLegacy();
  const lock = '<span class="lk">？？？</span>';
  openModal('collection', `<h2>図鑑・実績</h2>
    <div class="kv"><span>会社の格</span><b>${pl.name}（Lv${pl.lv}・${pl.pts}pt）</b><span>決算した年度</span><b>${col.plays}回</b><span>最高得点</span><b>${col.bestScore || '―'}点${col.bestRank ? `（${col.bestRank}）` : ''}</b></div>
    <h3>実績 ${col.achievements.length}/${ACHIEVEMENTS.length}</h3>
    <ul class="achs">${ACHIEVEMENTS.map(a => { const on = col.achievements.includes(a.id); return `<li class="${on ? 'on' : ''}"><b>${on ? '🏆' : '・'} ${esc(a.name)}</b><small>${esc(a.desc)}</small></li>`; }).join('')}</ul>
    <h3>うわさの人材 <small>発見 ${col.fixedMet.length}/${FIXED.length}・採用 ${col.fixedHired.length}/${FIXED.length}</small></h3>
    <ul class="zukan">${FIXED.map(f => { const met = col.fixedMet.includes(f.key), hired = col.fixedHired.includes(f.key); return `<li class="${met ? 'met' : ''}">${met ? `${ava(f)}<div><b>${esc(f.name)}${hired ? ' ★採用' : ''}</b><small>${esc(f.profile)}</small><q>${esc(f.catch[0])}</q></div>` : `<span class="sil"></span><div>${lock}<small>まだ出会っていない</small></div>`}</li>`; }).join('')}</ul>
    <h3>覚醒 ${col.awakenings.length}/${Object.keys(AWAKEN).length}</h3>
    <ul class="zukan aw">${Object.entries(AWAKEN).map(([k, a]) => col.awakenings.includes(k) ? `<li class="met"><div><b>★ ${esc(a.title)}</b><small>「${esc(a.name)}」— ${esc(a.desc)}</small><q>${esc(a.quote)}</q></div></li>` : `<li><div>${lock}<small>条件はひみつ。社員のひとことにヒントがあるかも</small></div></li>`).join('')}</ul>
    <h3>最終形 ${col.masteries.length}/${Object.keys(MASTERY).length}</h3>
    <ul class="zukan aw">${(Object.keys(MASTERY) as (keyof typeof MASTERY)[]).map(k => col.masteries.includes(k) ? `<li class="met"><div><b>👑 ${esc(MASTERY[k].title)}</b><small>${esc(MASTERY[k].desc)}</small><q>${esc(MASTERY[k].quote)}</q></div></li>` : `<li><div>${lock}<small>${TRAIT_LABEL[MASTERY[k].trait as keyof typeof TRAIT_LABEL]}の社員が、長い年月の先にたどり着くかも</small></div></li>`).join('')}</ul>
    <h3>チャレンジ</h3>
    <ul class="achs">${(Object.keys(CHALLENGES) as ChallengeId[]).map(c => { const r = col.challenges[c]; return `<li class="${r?.cleared ? 'on' : ''}"><b>${esc(CHALLENGES[c].name)} ${[1, 2, 3].map(t => challengeTier(c, r?.best1 ?? 0, !!r?.cleared) >= t ? TIER_MARK[t] : '・').join('')}</b><small>${esc(CHALLENGES[c].desc)}${r?.best1 ? `・1年目の最高 ${r.best1}点` : ''}${r?.best ? `・全期間の最高 ${r.best}点` : ''}<br>メダルは1年目の決算で判定：🥉決算までたどり着く／🥈${CHALLENGE_GOALS[c].silver}点以上／🥇${CHALLENGE_GOALS[c].gold}点以上</small></li>`; }).join('')}</ul>
    <h3>殿堂（${hall.length}人）</h3>
    ${hall.length ? `<ul class="zukan">${hall.map(h => `<li class="met">${ava(h)}<div><b>${esc(h.name)}</b><small>${esc(h.company)}・技術${h.tech}${h.titles.length ? `・${h.titles.map(t => esc(AWAKEN[t]?.title ?? t)).join('・')}` : ''}</small></div></li>`).join('')}</ul>` : '<p class="muted small">決算で活躍した社員がここに残り、次の会社に生まれ変わって現れることがあります。</p>'}
    <button class="big" data-act="cancel">閉じる</button>`, 'cancel');
}

function showResult(log: MonthLog) {
  const s = S!;
  const ml = monthLabel(log.month, log.year ?? s.year);
  const grew = log.growth.filter(g => g.dTech >= 1 || g.dUp >= 1 || g.dAi >= 1 || (g.dLead ?? 0) >= 1 || (g.dCoach ?? 0) >= 1).sort((a, b) => b.dTech - a.dTech);
  const bd = (log as MonthLog & { breakdown?: { labor: number; office: number; training: number; aiRun: number; oneOff: { label: string; amount: number }[] } }).breakdown;
  const totalTech = log.growth.reduce((a, g) => a + Math.max(0, g.dTech), 0);
  const idleNext = s.employees.filter(e => e.assign.kind === 'idle' && !isArriving(s, e)).length;
  const nextTodo: string[] = [];
  if (idleNext) nextTodo.push(`待機中の社員${idleNext}人の担当を決めましょう`);
  if (s.tray.length) nextTodo.push(`決裁が${s.tray.length}件届いています`);
  if (s.projects.some(p => s.flags[`cw_${p.id}`])) nextTodo.push('⚠️ 打ち切りの警告が来ている案件があります（案件タブ）');
  if (s.employees.some(e => fatigueTier(e) === 'limit')) nextTodo.push('限界まで疲れている社員がいます。休ませましょう');
  openModal('result', `<h2>${ml.text}の結果</h2>
    <div class="pl big2">
      <div><small>今月の利益</small><b class="${log.profit < 0 ? 'neg' : 'pos'}">${log.profit >= 0 ? '+' : ''}${fmtMan(log.profit)}</b><span class="muted small">売上 ${fmtMan(log.revenue)}・費用 ${fmtMan(log.cost)}</span></div>
      <div><small>月末資金</small><b>${fmtMan(log.cash)}</b></div>
    </div>
    ${log.profit < 0 && totalTech >= 3 ? `<p class="cheer">赤字でも、みんなの技術は合計 <b>+${r0(totalTech)}</b>。育てた分は、これから返ってきます。</p>` : ''}
    ${log.highlights?.length ? `<section class="hl">${log.highlights.map(h => { const e = getEmp(s, h.id); return `<div class="hlc k-${h.kind}">${e ? ava(e) : ''}<div><b>${esc(h.title)}</b><span>${esc(h.text)}</span>${h.quote ? `<q>${esc(h.quote.replace(/^「|」$/g, ''))}</q>` : ''}</div></div>`; }).join('')}</section>` : ''}
    ${grew.length ? `<section class="grewsec"><h3>🌱 今月伸びた社員（${grew.length}名）</h3><ul class="grow">${grew.map(g => { const e = getEmp(s, g.id); return `<li>${e ? ava(e) : ''}<b>${esc(g.name)}</b>${(() => { const after = e ? r0(e.tech) : 0, before = e ? r0(e.tech - g.dTech) : 0, d = e ? after - before : r0(g.dTech); return d >= 1 ? `<i class="tg">技術 ${e ? `${before}→<b>${after}</b>` : ''} +${d}</i>` : ''; })()}${g.dUp >= 1 ? `<i>上流+${r0(g.dUp)}</i>` : ''}${g.dAi >= 1 ? `<i>AI+${r0(g.dAi)}</i>` : ''}${(g.dLead ?? 0) >= 1 ? `<i>統率+${r0(g.dLead!)}</i>` : ''}${(g.dCoach ?? 0) >= 1 ? `<i>指導+${r0(g.dCoach!)}</i>` : ''}</li>`; }).join('')}</ul></section>` : ''}
    ${nextTodo.length ? `<section class="nexttodo"><h3>来月やること</h3><ul>${nextTodo.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>` : ''}
    ${log.lessons?.length ? `<section class="lesson"><b>📘 現場では</b>${log.lessons.map(t => `<p>${esc(t)}</p>`).join('')}</section>` : ''}
    <canvas id="home" class="office small"></canvas>
    ${bd ? `<details><summary>費用の内訳</summary><p class="small">人件費 ${fmtMan(bd.labor)}・オフィス ${fmtMan(bd.office)}${bd.training ? `・研修 ${fmtMan(bd.training)}` : ''}${bd.aiRun ? `・AIツール ${fmtMan(bd.aiRun)}` : ''}${bd.oneOff.map(c => `・${esc(c.label)} ${fmtMan(c.amount)}`).join('')}</p></details>` : ''}
    ${log.lines.length ? `<h3>今月のできごと</h3><ul class="lines">${log.lines.slice(0, 5).map(l => `<li><span>${esc(l.icon)}</span>${esc(l.text)}</li>`).join('')}</ul>
      ${log.lines.length > 5 ? `<details><summary>ほかのできごと（${log.lines.length - 5}件）</summary><ul class="lines">${log.lines.slice(5).map(l => `<li><span>${esc(l.icon)}</span>${esc(l.text)}</li>`).join('')}</ul></details>` : ''}` : ''}
    <details><summary>みんなのひとこと</summary><ul class="quotes">${log.quotes.map(q => { const e = getEmp(s, q.id); return e ? `<li>${ava(e)}<span><b>${esc(e.name.split(' ')[0])}</b>${esc(q.quote)}</span></li>` : ''; }).join('')}</ul></details>
    <p class="muted small">過去の月のできごとは「経営」タブの「これまでの記録」でも見られます。</p>
    <button class="big" data-act="closeResult">${s.over ? '決算へ' : `${monthLabel(s.month).m}月の経営へ`}</button>`, 'closeResult');
  const cv = document.getElementById('home') as HTMLCanvasElement;
  homeStop = startOffice(cv, () => S, () => ({ homecoming: true }));
}

let legacySavedFor = -1;
function showEnd() {
  const s = S!; const sc = evaluate(s);
  const hall = pickLegacy(s);
  if (legacySavedFor !== s.seed && !s.over?.reason?.startsWith('bank')) { Save.addLegacy(hall); legacySavedFor = s.seed; }
  const bankrupt = s.over?.reason === 'bankrupt';
  const last = s.year >= maxYearsOf(s);
  openModal('end', `<h2>${bankrupt ? '経営継続が難しくなりました' : `${esc(s.company)} 第${s.year}期 決算${last ? '（総決算）' : ''}`}</h2>
    ${bankrupt ? `<p>${monthLabel(s.month - 1, s.year).text}末に資金がマイナスになりました。ここまでの経営を振り返りましょう。</p>` : ''}
    ${(() => { const rr = relativeRank(sc.total, s.year); return `<div class="score"><b>${sc.total}</b><small>総合評価</small><span class="rank r-${rr.rank}">${rr.rank}</span></div>
    <p class="rel">いろいろな遊び方の中で<b>上位 ${rr.top}% くらい</b>。${rr.comment}<br><small class="muted">${s.year === 1 ? '目安：何もしない経営 約42点／おまかせ中心の経営 約72点／じっくり育てた経営 約83点' : `${s.year}年目の基準（育った会社が当たり前になるぶん、少し厳しめ）で評価しています`}</small></p>`; })()}
    ${s.yearLog.length ? `<h3>これまでの決算</h3><table class="yl"><tr><th>年度</th><th>評価</th><th>ランク</th><th>期末資金</th><th>社員</th></tr>${[...s.yearLog, { year: s.year, total: sc.total, rank: relativeRank(sc.total, s.year).rank, cash: s.cash, heads: s.employees.length }].map(y => `<tr><td>${y.year}年目</td><td>${y.total}</td><td>${y.rank}</td><td>${fmtMan(y.cash)}</td><td>${y.heads}人</td></tr>`).join('')}</table>` : ''}
    ${!bankrupt && s.year >= 2 ? `<p class="chal-res small muted">シナリオのメダルは1年目の決算で判定します（もう一度最初から挑戦すると更新できます）</p>` : ''}
    ${!bankrupt && s.year === 1 ? (() => { const g = CHALLENGE_GOALS[s.challenge]; const t = challengeTier(s.challenge, sc.total, true); return `<p class="chal-res">シナリオ「${CHALLENGES[s.challenge].name}」：<b>${TIER_MARK[t]} ${['', '銅', '銀', '金'][t]}達成</b>${t < 3 ? `<small>（${t === 1 ? `🥈まであと${g.silver - sc.total}点` : `🥇まであと${g.gold - sc.total}点`}）</small>` : ''}</p>`; })() : ''}
    ${!bankrupt ? `<button class="ghost share-btn" data-act="share">📣 この会社をXで自慢する</button>` : ''}
    ${sc.awards.length ? `<p class="awards">${sc.awards.map(a => `<i>${esc(a)}</i>`).join('')}</p>` : ''}
    <ul class="cats">${sc.cats.map(c => `<li><span>${c.label}</span>${bar(c.value)}<b>${c.value}</b><small>${esc(c.detail)}</small></li>`).join('')}</ul>
    <p class="small">年度方針「${POLICIES[s.policy].name}」の達成度：<b>${Math.round(sc.policyBonus)}/10</b>（${POLICIES[s.policy].goal}）※総合評価とは別枠</p>
    ${s.flags.legacyRecord ? '<p class="small muted">※古いバージョンで遊んだ期間の受託売上は記録がないため、評価に含まれていません。</p>' : ''}
    ${sc.unfinished.length ? `<p class="small muted">来期に持ち越す受託：${sc.unfinished.map(u => `${esc(u.title)}（進捗${u.pct}%）`).join('、')}</p>` : ''}
    <h3>社員たちの1年</h3>${s.employees.map(e => `<details class="yr"><summary>${ava(e)}<b>${esc(e.name)}</b><i>${GRADE_LABEL[e.grade]}</i><i>技術 ${r0(e.startTech)}→${r0(e.tech)}</i>${e.wishDone ? '<i class="ok">目標達成</i>' : ''}${e.titles.map(t => `<i class="aw">★ ${esc(AWAKEN[t].title)}</i>`).join('')}</summary>
      <p class="small">目標：${esc(WISH[e.wish].text)}${e.wishDone ? '（かなえた）' : ''}</p>
      <ol class="timeline">${e.story.map(x => `<li><b>${(x.y ?? 1) > 1 ? `${x.y}年目 ` : ''}${monthLabel(Math.min(11, x.m)).m}月</b>${esc(x.t)}</li>`).join('')}</ol>
      <p class="quote">「${esc(e.quote)}」</p><button class="ghost sm share-btn" data-act="share" data-emp="${esc(e.id)}">📣 ${esc(e.name.split(' ')[1] ?? e.name)}さんを自慢する</button></details>`).join('')}
    ${hall.length && s.over?.reason === 'end' ? `<h3>殿堂入り</h3><p class="small">${hall.map(h => `<b>${esc(h.name)}</b>`).join('、')}が殿堂入りしました。次の会社で、生まれ変わって入社してくるかもしれません。</p>` : ''}
    ${(() => { const pl = prestigeLevel(Save.loadCollection().prestigePts); return `<p class="small prest-line">会社の格：<b>${pl.name}</b>（Lv${pl.lv}・${pl.pts}pt）${pl.next !== null ? `・次の格まで ${pl.next - pl.pts}pt` : ''}</p>`; })()}
    ${canNextYear(s) ? `<button class="big" data-act="nextYear">${s.year + 1}年目へ進む（同じ社員で続ける）</button><button class="ghost wide" data-act="again">新しい会社を始める</button>`
      : `<p class="muted small">${last && !bankrupt ? `${maxYearsOf(s)}年間、おつかれさまでした。` : ''}別のシナリオや方針で、もう一度会社を作ってみましょう。</p><button class="big" data-act="again">新しい会社を始める</button>`}
    <button class="ghost wide" data-act="collection">図鑑・実績を見る</button>`);
}
