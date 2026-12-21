// 社員の物語：個人目標・成長記録・過去の記憶・関係の変化・隠し覚醒・日常の演出
// プレイヤーの操作は増やさず、配置や組み合わせの結果として自然に起きる。
import type { ContractProject, Employee, GameState, Highlight, LearnStyle, Trait, Wish } from './types';
import { RngHolder, chance, pick } from './rng';
import { absMonth, clamp, note } from './util';
import { CLIENTS_CONTRACT } from './names';
import { affinity, affKey } from './team';

// ---------- 個人目標 ----------
export const WISH: Record<Wish, { text: string; done: string }> = {
  service: { text: 'いつか自分でサービスを作ってみたい', done: '自分たちのサービスづくりに関われて、本当にうれしいです！' },
  team: { text: '自分のチームを持って、案件をやり遂げたい', done: 'チームでやり遂げました。リーダーって、いいものですね' },
  nurture: { text: '後輩が一人前になる姿を見たい', done: 'あの子が一人前になって…教えてきてよかったです' },
  settle: { text: 'お客さんに頼られる存在になりたい', done: '「あなたがいてよかった」って言われました。この仕事、続けてよかった' },
  grow: { text: '早く一人前のエンジニアになりたい', done: 'やっと一人前になれました！ここまで育ててくれてありがとうございます' },
  // 一つかなえたあとの「次の目標」
  relied: { text: '後輩から頼られる人になりたい', done: '「困ったら聞いてください」って、自然に言えるようになりました' },
  expert: { text: '誰にも負けない専門性を身につけたい', done: 'この分野なら、誰にも負けない自信がつきました' },
  legacy: { text: '育てた後輩が、自分抜きでチームを率いられるようにしたい', done: '自分が抜けても回るチーム。これが、ずっと作りたかったんです' },
};
/** 目標をかなえたあと、次に目指すもの（新人→中堅→上級で変わっていく） */
export function nextWish(e: Employee): Wish | null {
  const done = (w: Wish) => !!e.memo[`w_${w}`] || (e.wish === w && e.wishDone);
  const traitWish = WISH_BY_TRAIT[e.trait];
  const order: Wish[] = [traitWish, ...(e.trait === 'tech' ? ['relied', 'expert'] : ['relied', 'legacy']) as Wish[]];
  if (e.grade === 'junior') return done(traitWish) ? null : traitWish;
  return order.find(w => !done(w)) ?? null;
}
const WISH_BY_TRAIT: Record<Trait, Wish> = { tech: 'service', leader: 'team', teacher: 'nurture', stable: 'settle' };

export const STYLE_LABEL: Record<LearnStyle, string> = {
  study: '研修でじっくり伸びるタイプ', practice: '実践で伸びるタイプ', pair: '先輩と組むと伸びるタイプ', duty: '任されると伸びるタイプ',
};

/** 新しい社員に目標・伸び方などを与える */
export function initPersonal(h: RngHolder, e: Pick<Employee, 'trait' | 'grade'> & Partial<Employee>) {
  e.wish = e.grade === 'junior' && chance(h, 0.5) ? 'grow' : WISH_BY_TRAIT[e.trait];
  e.wishDone = false;
  e.style = pick(h, ['study', 'practice', 'pair', 'duty'] as LearnStyle[]);
  e.styleKnown = false;
  e.story = []; e.titles = []; e.memo = {}; e.say = null;
}

export function addStory(s: GameState, e: Employee, t: string) {
  e.story.push({ m: s.month, y: s.year, t });
  if (e.story.length > 30) e.story.splice(1, 1); // 入社の記録は残す
}

/** 伸び方の補正。合う場面なら 1.3〜1.4 倍。初めて効いた時にタイプが分かる */
export function styleMult(s: GameState, e: Employee, scene: LearnStyle): number {
  if (e.style !== scene) return 1;
  if (!e.styleKnown) { e.styleKnown = true; addStory(s, e, `「${STYLE_LABEL[e.style]}」だと分かった`); note(s, '🔍', `${e.name}は${STYLE_LABEL[e.style]}みたい`); }
  return scene === 'study' ? 1.3 : 1.35;
}

// ---------- 関係（ペアの記録は flags に） ----------
const pk = (p: string, a: string, b: string) => `${p}_${[a, b].sort().join('_')}`;
export const pairDone = (s: GameState, a: string, b: string) => s.flags[pk('pc', a, b)] ?? 0;
export const mentorMonths = (s: GameState, m: string, t: string) => s.flags[`mm_${m}_${t}`] ?? 0;
/** 一緒に乗り越えた経験による相性の改善分 */
export const affinityBoost = (s: GameState, a: string, b: string) => s.flags[pk('afx', a, b)] ?? 0;

// ---------- 隠し覚醒 ----------
export const AWAKEN: Record<string, { title: string; name: string; quote: string; desc: string }> = {
  trusted: { title: '信頼の技術者', name: '一人では見えなかった景色', quote: 'チームで仕事をするのも、悪くないですね', desc: 'チームの生産性 +5%' },
  challenger: { title: '挑戦する心', name: '私にもできるんだ', quote: '次は、もっと難しい仕事に挑戦させてください！', desc: '成長しやすくなった' },
  master: { title: '名伯楽', name: '次の世代へ', quote: '自分が育てた後輩が、ここまで成長するとはね', desc: 'メンターの効果 ×1.3' },
  late: { title: '遅咲きの才能', name: '遅咲きの才能', quote: '時間はかかったけど…やっと分かってきました', desc: '成長しやすくなった' },
  ai: { title: 'AIの目覚め', name: 'AIへの目覚め', quote: '食わず嫌いでした。AI、すごく頼りになりますね', desc: 'AI活用力が大きく伸びた' },
  phoenix: { title: '失敗を糧に', name: '失敗を糧に', quote: 'あのときの悔しさがあったから、今回はやり切れました', desc: '技術・統率が伸びた' },
  rightHand: { title: '顧客の右腕', name: '顧客の右腕', quote: '「あなたに相談すれば大丈夫」って言ってもらえるようになりました', desc: '常駐先の満足が上がりやすい' },
  explorer: { title: '技術の探究者', name: '技術の探究者', quote: '同じ現場でも、掘れば掘るほど面白いんですよ', desc: '成長しやすくなった' },
};

/** 覚醒した後のふだんの発言（考え方が変わったことが伝わるように） */
const AFTER: Record<string, string[]> = {
  trusted: ['今回は後輩に任せてみます。困ったら私がフォローしますよ', 'みんなで作ると、一人じゃ思いつかない案が出ますね'],
  challenger: ['難しそうな案件、手を挙げてもいいですか？', '失敗しても、次に活かせばいいんですよね'],
  master: ['教えることで、自分も学び直してます', '次はどの子の面倒を見ましょうか'],
  late: ['自分のペースで、ちゃんと前に進めてます', '遅くても、積み上げたものは消えませんね'],
  ai: ['AIに下書きさせて、自分は確認に集中してます', '安定して回すためにも、AIは味方ですね'],
  phoenix: ['同じ失敗はしません。段取りから見直してます', '早めに相談する大切さが、身に染みてます'],
  rightHand: ['お客さんの次の一手、先回りして準備してます', '現場の皆さんに頼られるの、うれしいです'],
  explorer: ['この業務、仕組みから理解すると面白いんです', '現場の課題、技術で解決できそうな気がします'],
};
export function afterQuote(s: GameState, e: Employee): string | null {
  if (!e.titles.length || !chance(s, 0.4)) return null;
  return pick(s, AFTER[pick(s, e.titles)] ?? []) ?? null;
}

function awaken(s: GameState, e: Employee, id: string, hl: Highlight[]) {
  // 覚醒は1か月に1人まで、同じ種類は1社で1回まで（特別感を保つ）
  if (e.titles.includes(id) || s.flags[`aw_${id}`]) return;
  if (hl.some(h => h.kind === 'awaken')) { s.flags[`awq_${id}_${e.id}`] = 1; return; } // 今月は枠がないので来月以降に
  delete s.flags[`awq_${id}_${e.id}`];
  s.flags[`aw_${id}`] = 1;
  const a = AWAKEN[id];
  e.titles.push(id);
  if (id === 'trusted') { e.lead = clamp(e.lead + 15); e.coach = clamp(e.coach + 10); }
  if (id === 'challenger') { e.growth = Math.min(1.6, e.growth + 0.15); e.tech = clamp(e.tech + 8); }
  if (id === 'master') { e.coach = clamp(e.coach + 15); e.sat = clamp(e.sat + 15); }
  if (id === 'late') { e.growth = Math.min(1.6, e.growth + 0.2); }
  if (id === 'ai') { e.ai = clamp(e.ai + 15); }
  if (id === 'phoenix') { e.tech = clamp(e.tech + 5); e.lead = clamp(e.lead + 5); }
  if (id === 'rightHand') { e.upstream = clamp(e.upstream + 10); }
  if (id === 'explorer') { e.tech = clamp(e.tech + 6); e.ai = clamp(e.ai + 5); e.growth = Math.min(1.6, e.growth + 0.1); }
  e.sat = clamp(e.sat + 5);
  e.say = a.quote;
  addStory(s, e, `覚醒「${a.name}」― ${a.title}`);
  note(s, '🌟', `覚醒！${e.name}「${a.name}」（${a.title}：${a.desc}）`);
  hl.push({ kind: 'awaken', id: e.id, title: `覚醒「${a.name}」`, text: `${e.name}が「${a.title}」になった（${a.desc}）`, quote: a.quote });
}

// ---------- 記憶（過去の判断が言葉になって返ってくる） ----------
const MEMORY: { key: string; text: (e: Employee, s: GameState) => string }[] = [
  { key: 'trainedEarly', text: () => '入社したばかりの頃、研修に行かせてもらったこと、今でも覚えています。おかげで自信を持って取り組めました！' },
  { key: 'restGiven', text: () => 'あのとき休ませてもらえたから、今も頑張れています' },
  { key: 'raised', text: () => '待遇を見直してもらったこと、ちゃんと覚えてます。期待に応えたかったんです' },
  { key: 'heldBack', text: () => '前は見送られちゃいましたけど、今回は認めてもらえるよう頑張りました' },
  { key: 'mentored', text: (e, s) => { const m = s.employees.find(x => s.flags[`mm_${x.id}_${e.id}`] >= 2); return m ? `${m.name.split(' ')[0]}さんに教わったことが、やっと形になりました` : ''; } },
];
/** 大きな出来事のときに、まだ話していない記憶があれば1つ口にする */
export function recall(s: GameState, e: Employee): string | null {
  for (const m of MEMORY) {
    if (!e.memo[m.key] || e.memo[`said_${m.key}`]) continue;
    const t = m.text(e, s); if (!t) continue;
    e.memo[`said_${m.key}`] = 1;
    return t;
  }
  return null;
}
export const remember = (e: Employee, key: string) => { e.memo[key] = (e.memo[key] ?? 0) + 1; };

// ---------- 受託の完了時 ----------
export function onContractDone(s: GameState, p: ContractProject, team: Employee[], leader: Employee | null, hl: Highlight[]) {
  // ペアの記録・関係の変化
  for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) {
    const a = team[i], b = team[j], k = pk('pc', a.id, b.id);
    s.flags[k] = (s.flags[k] ?? 0) + 1;
    const af = affinity(s, a, b);
    if (s.flags[k] === 2 && af >= 0) {
      addStory(s, a, `${b.name.split(' ')[0]}さんと名コンビに`); addStory(s, b, `${a.name.split(' ')[0]}さんと名コンビに`);
      note(s, '🤜', `${a.name}と${b.name}が名コンビに（2人一緒だと生産性アップ）`);
      hl.push({ kind: 'bond', id: a.id, title: '名コンビ誕生', text: `${a.name}と${b.name}は、もう息ぴったり` });
    }
    if (af <= -1 && !s.flags[pk('afx', a.id, b.id)]) {
      s.flags[pk('afx', a.id, b.id)] = 2; s.flags[affKey(a.id, b.id)] = 1;
      a.sat = clamp(a.sat + 5); b.sat = clamp(b.sat + 5);
      addStory(s, a, `苦手だった${b.name.split(' ')[0]}さんと打ち解けた`); addStory(s, b, `苦手だった${a.name.split(' ')[0]}さんと打ち解けた`);
      note(s, '🌈', `雨降って地固まる：${a.name}と${b.name}が案件を通して打ち解けた（相性が改善）`);
      hl.push({ kind: 'bond', id: a.id, title: '雨降って地固まる', text: `ぶつかってばかりだった${a.name.split(' ')[0]}さんと${b.name.split(' ')[0]}さんが、案件を通して打ち解けた` });
    }
  }
  // 「お客さんに頼られる存在」：同じお客さんから2回目以降の受託を、高い品質でやり遂げた（SESがなくてもかなう）
  const ci = CLIENTS_CONTRACT.indexOf(p.client);
  if (ci >= 0) {
    const k = `clr_${ci}`; const repeat = (s.flags[k] ?? 0) >= 1; s.flags[k] = (s.flags[k] ?? 0) + 1;
    if (repeat && p.quality >= 75) for (const e of team) {
      if (e.wish === 'settle' && !e.wishDone) { achieveWish(s, e, hl); e.say = `${p.client}さんから「また${e.name.split(' ')[0]}さんにお願いしたい」って。…うれしいですね`; }
    }
  }
  if (leader && team.length >= 2) remember(leader, 'ledDone');
  if (leader && team.length >= 2 && (leader.grade === 'senior' || leader.rank !== 'none')) s.flags.yr_vet = (s.flags.yr_vet ?? 0) + 1; // ベテランの活躍
  // 目標「自分がいなくても活躍できるチーム」：自分が育てた後輩がリーダーになり、自分抜きのチームで案件をやり遂げた
  if (leader && team.length >= 2 && p.quality >= 65) for (const e of s.employees) {
    if (e.wish !== 'legacy' || e.wishDone || team.includes(e) || mentorMonths(s, e.id, leader.id) < 2) continue;
    achieveWish(s, e, hl);
    addStory(s, leader, `${e.name.split(' ')[0]}さんに教わったやり方で、チームを率いてやり遂げた`);
    e.say = `${leader.name.split(' ')[0]}さんのチーム、もう私がいなくても大丈夫ですね。…ちょっと寂しいけど、うれしいです`;
  }
  for (const e of team) {
    // 相性の良い仲間がいたチームで成功した案件の数（1案件につき1回）
    if (team.some(o => o.id !== e.id && affinity(s, e, o) >= 1)) {
      remember(e, 'goodPairDone');
      if (e.memo.goodPairDone === 1 && e.tech >= 58 && e.lead <= 40 && !e.say) e.say = '一人で仕事をするより、いいものができた気がします';
    }
    const first = !e.memo.contracts;
    remember(e, 'contracts');
    if (first) addStory(s, e, `はじめての受託「${p.title}」を完了`);
    // 目標：チームを持つ
    if (e.wish === 'team' && leader?.id === e.id && team.length >= 2) achieveWish(s, e, hl);
    // 隠し覚醒
    if (e.tech >= 66 && e.lead <= 38 && (e.memo.goodPairDone ?? 0) >= 2 && team.length >= 2 && p.difficulty >= 52) awaken(s, e, 'trusted', hl);
    if (e.startTech < 40 && first && p.quality >= 70 && s.employees.some(m => mentorMonths(s, m.id, e.id) >= 2 && affinity(s, m, e) >= 1)) awaken(s, e, 'challenger', hl);
    const mentee = team.find(t => t.id !== e.id && mentorMonths(s, e.id, t.id) >= 2 && t.grade !== 'junior' && t.startTech < 40);
    if (mentee) awaken(s, e, 'master', hl);
    if (e.growth < 0.95 && s.month >= 4 && p.difficulty >= e.tech + 10) awaken(s, e, 'late', hl);
    if (e.trait === 'stable' && s.aiTool && e.ai >= 35) awaken(s, e, 'ai', hl);
    // 失敗を糧に：以前に遅らせたのと同じ分野の案件を、納期内・高品質で仕上げる
    if ((e.memo[`overdue_${p.field}`] ?? 0) >= 1 && !p.overdue && p.quality >= 72) awaken(s, e, 'phoenix', hl);
    if (p.overdue) { remember(e, 'overdue'); remember(e, `overdue_${p.field}`); }
    if (!e.say) e.say = recall(s, e);
  }
}

function achieveWish(s: GameState, e: Employee, hl: Highlight[]) {
  if (e.wishDone) return;
  s.flags.yr_wish = (s.flags.yr_wish ?? 0) + 1;
  e.wishDone = true; e.sat = clamp(e.sat + 15); e.memo[`w_${e.wish}`] = 1; e.memo.wishAt = absMonth(s);
  e.say = WISH[e.wish].done;
  addStory(s, e, `目標「${WISH[e.wish].text}」をかなえた`);
  note(s, '🎯', `${e.name}の目標がかなった：「${WISH[e.wish].text}」`);
  hl.push({ kind: 'wish', id: e.id, title: '目標達成', text: `${e.name}「${WISH[e.wish].text}」`, quote: WISH[e.wish].done });
}

/** 毎月の締めで確認する目標・関係（受託完了以外） */
export function monthlyStory(s: GameState, hl: Highlight[]) {
  // 持ち越した覚醒（条件はすでに満たしている）
  for (const k of Object.keys(s.flags).filter(k => k.startsWith('awq_'))) {
    const [, id, eid] = k.split('_');
    const e = s.employees.find(x => x.id === eid);
    if (!e || s.flags[`aw_${id}`] || !AWAKEN[id]) { delete s.flags[k]; continue; }
    if (!hl.some(h => h.kind === 'awaken')) awaken(s, e, id, hl);
  }
  for (const e of s.employees) {
    if (e.wishDone || e.joined > absMonth(s)) continue; // 入社前の人は対象外
    if (e.wish === 'service' && e.memo.venture) achieveWish(s, e, hl);
    if (e.wish === 'grow' && e.grade !== 'junior') achieveWish(s, e, hl);
    if (e.wish === 'settle' && e.assign.kind === 'ses') {
      const p = s.projects.find(x => x.id === (e.assign as { projectId: string }).projectId);
      if (p && p.kind === 'ses' && (p.clientSat >= 85 || p.months >= 9)) achieveWish(s, e, hl);
    }
    if (e.wish === 'nurture' && s.employees.some(t => mentorMonths(s, e.id, t.id) >= 2 && t.grade !== 'junior' && t.startTech < 40)) achieveWish(s, e, hl);
    if (e.wish === 'relied' && e.coach >= 55 && !!e.mentorOf && mentorMonths(s, e.id, e.mentorOf) >= 2) achieveWish(s, e, hl);
    if (e.wish === 'expert' && e.tech >= 90) achieveWish(s, e, hl);
  }
  // 目標をかなえて2か月たったら、次の目標が見つかる
  for (const e of s.employees) {
    if (!e.wishDone || absMonth(s) - (e.memo.wishAt ?? -99) < 2) continue;
    e.memo[`w_${e.wish}`] = 1; // かなえた目標は二度と出さない
    const nw = nextWish(e); if (!nw) continue;
    e.wish = nw; e.wishDone = false;
    addStory(s, e, `新しい目標：「${WISH[nw].text}」`);
    note(s, '🌱', `${e.name}に新しい目標ができた：「${WISH[nw].text}」`);
    if (!e.say) e.say = `次は、${WISH[nw].text.replace(/たい$/, 'たいんです')}`;
  }
  // 常駐している社員の物語
  for (const e of s.employees) {
    if (e.assign.kind !== 'ses') continue;
    const p = s.projects.find(x => x.id === (e.assign as { projectId: string }).projectId);
    if (!p || p.kind !== 'ses') continue;
    if (e.memo.sesStart === undefined) e.memo.sesStart = Math.round(e.tech);
    if (p.months === 6 && !e.memo[`ses6_${p.id}`]) { e.memo[`ses6_${p.id}`] = 1; addStory(s, e, `${p.client}での常駐が半年に`); }
    if (p.months >= 6 && p.clientSat >= 90 && e.upstream >= 55 && (e.memo.praised ?? 0) >= 1) { const n = hl.length; awaken(s, e, 'rightHand', hl); if (hl.length > n) p.clientSat = clamp(p.clientSat + 10); }
    if (e.sesMonths >= 8 && e.tech - e.memo.sesStart >= 12 && e.tech < 75 && (e.trait === 'tech' || e.style === 'practice')) awaken(s, e, 'explorer', hl);
  }

  // 教え子が師匠を超える
  for (const m of s.employees) for (const t of s.employees) {
    if (m.id === t.id || mentorMonths(s, m.id, t.id) < 2 || t.tech <= m.tech || s.flags[`over_${t.id}_${m.id}`]) continue;
    s.flags[`over_${t.id}_${m.id}`] = 1;
    m.sat = clamp(m.sat + 8); t.sat = clamp(t.sat + 8);
    addStory(s, t, `師匠の${m.name.split(' ')[0]}さんの技術力を超えた`); addStory(s, m, `教え子の${t.name.split(' ')[0]}さんに技術力で追い抜かれた`);
    t.say = `${m.name.split(' ')[0]}さんを超えたなんて…まだまだ教わりたいことだらけです`;
    hl.push({ kind: 'bond', id: t.id, title: '教え子から師匠へ', text: `${t.name}が、師匠の${m.name}の技術力を超えた`, quote: t.say });
  }
}

// ---------- 発言のヒント（隠し覚醒に近づいているとき） ----------
export function hintQuote(s: GameState, e: Employee): string | null {
  const H: [boolean, string][] = [
    [!e.titles.includes('trusted') && e.tech >= 58 && e.lead <= 40, '一人で黙々とやるほうが気楽なんですけど…チームも悪くないのかな'],
    [!e.titles.includes('challenger') && e.startTech < 40 && e.grade === 'junior' && s.employees.some(m => m.mentorOf === e.id), '先輩みたいに、いつか一人で案件を任されたいな…'],
    [!e.titles.includes('master') && !!e.mentorOf, 'あの子、いつか自分を追い越すかもしれませんね'],
    [!e.titles.includes('late') && e.growth < 1 && e.tech < 55, '覚えるのが遅くて…でも、少し難しい仕事にも挑戦してみたいです'],
    [!e.titles.includes('ai') && e.trait === 'stable' && s.aiTool, 'AIって正直よく分からないんですけど…現場で使ってみようかな'],
    [!e.titles.includes('phoenix') && (e.memo.overdue ?? 0) >= 1, '前の案件の遅れ、まだ引きずってます…次こそは'],
    [!e.titles.includes('rightHand') && e.assign.kind === 'ses' && e.sesMonths >= 4, 'お客さんの困りごと、だんだん分かるようになってきました'],
    [!e.titles.includes('explorer') && e.assign.kind === 'ses' && e.trait !== 'stable', '現場の仕組み、もっと深く知りたくなってきました'],
  ];
  const ids = ['trusted', 'challenger', 'master', 'late', 'ai', 'phoenix', 'rightHand', 'explorer'];
  const c = H.filter((x, i) => x[0] && !s.flags[`aw_${ids[i]}`]);
  return c.length && chance(s, 0.3) ? pick(s, c)[1] : null;
}

// ---------- 日常の演出（操作なし） ----------
export function dailyMoment(s: GameState) {
  const arrived = s.employees.filter(e => e.joined === absMonth(s) && absMonth(s) > 0);
  if (arrived.length) {
    s.employees.forEach(e => (e.sat = clamp(e.sat + 2)));
    note(s, '🎉', `${arrived.map(e => e.name.split(' ')[0]).join('・')}さんの歓迎会を開いた（みんなの満足 +2）`);
    return;
  }
  if (s.month === 8) { s.employees.forEach(e => (e.sat = clamp(e.sat + 2))); note(s, '🍲', 'みんなで忘年会。今年もよく頑張った（みんなの満足 +2）'); return; }
  const pairs: [Employee, Employee][] = [];
  for (const a of s.employees) for (const b of s.employees) if (a.id < b.id && s.flags[affKey(a.id, b.id)] && affinity(s, a, b) >= 1) pairs.push([a, b]);
  if (pairs.length && chance(s, 0.6)) {
    const [a, b] = pick(s, pairs);
    const topic = pick(s, ['新しい技術の話', '週末に行ったお店の話', '昔の失敗談', '次の案件の進め方', 'おすすめの技術書']);
    note(s, '☕', `${a.name.split(' ')[0]}さんと${b.name.split(' ')[0]}さんが、休憩スペースで${topic}で盛り上がっていた`);
  }
}

export function migratePersonal(h: RngHolder, x: Record<string, unknown>) {
  if (x.wish === undefined) {
    const tmp = { trait: x.trait as Trait, grade: x.grade as Employee['grade'] } as Employee;
    initPersonal(h, tmp);
    Object.assign(x, { wish: tmp.wish, wishDone: false, style: tmp.style, styleKnown: false, story: [], titles: [], memo: {}, say: null });
  }
}
