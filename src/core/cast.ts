// 特別な人材：固定キャラ（うわさの人材）・転生キャラ・SESからの紹介
// どの名前・設定もこのゲームのための架空のもの。
import type { Candidate, Employee, Field, GameState, Grade, LearnStyle, LegacyChar, Looks, Trait, Wish } from './types';
import { chance, pick, rint } from './rng';
import { CONFIG, MAN } from './config';
import { affinity } from './team';
import { isArriving } from './actions';


interface Fixed {
  key: string; name: string; grade: Grade; field: Field; trait: Trait; style: LearnStyle; wish: Wish;
  looks: Looks; tech: number; upstream: number; ai: number; lead: number; coach: number; growth: number; salaryMan: number;
  profile: string; catch: string[];
}

/** うわさの人材（固定キャラ） */
export const FIXED: Fixed[] = [
  { key: 'mirai', name: '鳳 ミライ', grade: 'junior', field: 'web', trait: 'tech', style: 'study', wish: 'service', looks: { skin: 0, hair: 3, hairStyle: 3, shirt: 4 }, tech: 34, upstream: 12, ai: 62, lead: 10, coach: 12, growth: 1.25, salaryMan: 25,
    profile: '学生時代からアプリを公開していた新卒。新しいものに目がない。', catch: ['未来は、コードで書けるんです！', 'それ、AIで3分でできますよ', '新しいフレームワーク、もう触りました？'] },
  { key: 'heizo', name: '鉄 平蔵', grade: 'senior', field: 'biz', trait: 'stable', style: 'practice', wish: 'settle', looks: { skin: 1, hair: 4, hairStyle: 2, shirt: 7 }, tech: 79, upstream: 72, ai: 15, lead: 45, coach: 70, growth: 0.85, salaryMan: 58,
    profile: '業務システム一筋30年。古いシステムの「なぜ」を全部知っている。', catch: ['動いているものは、むやみに動かすな', '仕様書はね、読むためにあるんだよ', '昔はね、紙で全部やってたんだ'] },
  { key: 'haru', name: '一ノ瀬 ハル', grade: 'mid', field: 'web', trait: 'leader', style: 'duty', wish: 'team', looks: { skin: 0, hair: 5, hairStyle: 1, shirt: 1 }, tech: 58, upstream: 55, ai: 40, lead: 68, coach: 40, growth: 1.05, salaryMan: 42,
    profile: '前職で炎上案件を何度も立て直した。段取りの鬼。', catch: ['段取り八分、仕事二分！', 'チームで勝ちましょう', 'まず全体を見せてください'] },
  { key: 'koko', name: '佐々木 ここ', grade: 'mid', field: 'biz', trait: 'teacher', style: 'pair', wish: 'nurture', looks: { skin: 0, hair: 2, hairStyle: 1, shirt: 6 }, tech: 55, upstream: 50, ai: 35, lead: 40, coach: 85, growth: 1, salaryMan: 40,
    profile: '社内勉強会を何十回も開いてきた。説明のうまさは折り紙つき。', catch: ['「わからない」は、伸びしろです', '図にすると、ほら、分かりやすいでしょ', '質問してくれて、ありがとう'] },
  { key: 'zero', name: '夜霧 ゼロ', grade: 'mid', field: 'web', trait: 'tech', style: 'practice', wish: 'service', looks: { skin: 3, hair: 0, hairStyle: 2, shirt: 7 }, tech: 70, upstream: 30, ai: 55, lead: 15, coach: 20, growth: 1.05, salaryMan: 46,
    profile: '腕は超一流、口数は超少なめ。一人で黙々と作るのが好き。', catch: ['…バグは、夜に見つかる', '静かなほうが、集中できるんで', '…できました'] },
  { key: 'madoka', name: '桃井 まどか', grade: 'junior', field: 'biz', trait: 'stable', style: 'study', wish: 'grow', looks: { skin: 0, hair: 1, hairStyle: 1, shirt: 6 }, tech: 22, upstream: 18, ai: 20, lead: 10, coach: 22, growth: 0.88, salaryMan: 22,
    profile: '覚えるのはゆっくり。でも一度覚えたことは絶対に忘れない。', catch: ['コツコツが、いちばんの近道です', 'メモ、ちゃんと取りました！', 'もう一回だけ、確認させてください'] },
  { key: 'tsuyoshi', name: '大河内 剛', grade: 'senior', field: 'biz', trait: 'leader', style: 'duty', wish: 'team', looks: { skin: 2, hair: 0, hairStyle: 2, shirt: 0 }, tech: 74, upstream: 80, ai: 25, lead: 86, coach: 55, growth: 0.9, salaryMan: 64,
    profile: '大規模案件のリーダーを歴任。豪快だが、部下思い。', catch: ['責任はオレが取る。思いっきりやれ', '報告は早めにな。悪い話ほど早く', 'よし、メシ行くか！'] },
  { key: 'hikari', name: '小鳥遊 ひかり', grade: 'junior', field: 'web', trait: 'teacher', style: 'pair', wish: 'grow', looks: { skin: 1, hair: 3, hairStyle: 0, shirt: 3 }, tech: 30, upstream: 22, ai: 38, lead: 18, coach: 40, growth: 1.15, salaryMan: 23,
    profile: '学生時代はプログラミング教室のボランティア。いつも明るい。', catch: ['みんなでやれば、こわくない！', '一緒に調べてみましょう！', 'できた！見てください！'] },
];

const fixedByKey = (k: string) => FIXED.find(f => f.key === k);

/** 固定キャラ・転生キャラの口ぐせ（ふだんの発言の半分くらいで出る） */
export function specialQuote(s: GameState, e: Employee): string | null {
  const sp = e.special; if (!sp || !chance(s, 0.5)) return null;
  if (sp.kind === 'fixed') { const f = fixedByKey(sp.key); return f ? pick(s, f.catch) : null; }
  if (sp.kind === 'legacy') return pick(s, ['なんだか、この会社…懐かしい気がします', '前にも、こんなふうに働いていた気がするんです', '今度こそ、もっと遠くまで行けそうです']);
  return null;
}

// ---------- 転生（前のプレイの社員） ----------
export type { LegacyChar };

/** 決算時に、次回へ受け継ぐ社員を選ぶ（覚醒・目標達成・大きな成長） */
export function pickLegacy(s: GameState): LegacyChar[] {
  return s.employees
    .filter(e => !isArriving(s, e) && (e.titles.length || e.wishDone || e.tech - e.startTech >= 25))
    .sort((a, b) => b.titles.length - a.titles.length || (b.tech - b.startTech) - (a.tech - a.startTech))
    .slice(0, 3)
    .map(e => ({ name: e.name, looks: e.looks, trait: e.trait, style: e.style, titles: e.titles.slice(0, 3), company: s.company, tech: Math.round(e.tech), wish: e.wish }));
}

// ---------- 候補者の生成 ----------
function baseCand(s: GameState, id: string, o: Omit<Candidate, 'id' | 'hireCost'> & { hireCost?: number }): Candidate {
  return { ...o, id, hireCost: o.hireCost ?? CONFIG.hire[o.grade].cost * MAN };
}

/** 今月、特別な候補者が来るか（固定キャラ・転生キャラ）。来ない月は null */
export function rareCandidate(s: GameState, id: string): Candidate | null {
  if (s.month >= CONFIG.months - 1) return null;
  const usedNames = new Set([...s.employees.map(e => e.name), ...s.candidates.map(c => c.name)]);
  // 転生キャラ（前のプレイの社員）
  const legacy = (s.legacyPool ?? []).filter(l => !usedNames.has(l.name) && !s.flags[`lg_${l.name.length}_${l.looks.skin}${l.looks.hair}${l.looks.hairStyle}${l.looks.shirt}`]);
  if (legacy.length && chance(s, 0.12)) {
    const l = pick(s, legacy);
    s.flags[`lg_${l.name.length}_${l.looks.skin}${l.looks.hair}${l.looks.hairStyle}${l.looks.shirt}`] = 1;
    const tech = Math.min(42, 28 + l.titles.length * 4);
    return baseCand(s, id, {
      name: l.name, grade: 'junior', field: pick(s, ['biz', 'web'] as Field[]), trait: l.trait, salary: 24 * MAN,
      tech, upstream: 15, ai: 30, lead: 12 + l.titles.length * 3, coach: 15 + l.titles.length * 3, growth: 1.2, looks: { ...l.looks },
      pitch: 'なんだか、ここで働くのは初めてじゃない気がするんです',
      special: { kind: 'legacy', key: l.style, note: `前世の記憶：「${l.company}」で${l.titles.length ? `「${l.titles.map(t => TITLE_NAME[t] ?? t).join('・')}」として活躍` : '大きく成長'}した` },
      stay: 2,
    });
  }
  // うわさの人材（固定キャラ）
  const fixed = FIXED.filter(f => !usedNames.has(f.name) && !s.flags[`fx_${f.key}`]);
  if (fixed.length && chance(s, 0.1)) {
    const f = pick(s, fixed);
    s.flags[`fx_${f.key}`] = 1;
    return baseCand(s, id, {
      name: f.name, grade: f.grade, field: f.field, trait: f.trait, salary: f.salaryMan * MAN,
      tech: f.tech, upstream: f.upstream, ai: f.ai, lead: f.lead, coach: f.coach, growth: f.growth, looks: { ...f.looks },
      pitch: f.catch[0], special: { kind: 'fixed', key: f.key, note: f.profile }, stay: 2,
    });
  }
  return null;
}
const TITLE_NAME: Record<string, string> = { trusted: '信頼の技術者', challenger: '挑戦する心', master: '名伯楽', late: '遅咲きの才能', ai: 'AIの目覚め', phoenix: '失敗を糧に', rightHand: '顧客の右腕', explorer: '技術の探究者' };

/** SESで評価の高い社員が、現場で知り合った転職希望のエンジニアを紹介してくれる */
export function referralCandidate(s: GameState, id: string, ref: Employee, client: string): Candidate {
  // 紹介者と組みやすい個性を選ぶ
  const traits: Trait[] = ['tech', 'stable', 'leader', 'teacher'];
  const good = traits.filter(t => ({ 'leader|stable': 1, 'leader|teacher': 1, 'stable|stable': 1, 'tech|tech': 1, 'teacher|tech': 1 } as Record<string, number>)[[ref.trait, t].sort().join('|')]);
  const trait = good.length ? pick(s, good) : pick(s, traits);
  const grade: Grade = chance(s, 0.6) ? 'mid' : 'senior';
  const tech = grade === 'mid' ? rint(s, 55, 64) : rint(s, 72, 80);
  return baseCand(s, id, {
    name: '', grade, field: pick(s, ['biz', 'web'] as Field[]), trait, salary: (grade === 'mid' ? rint(s, 40, 46) : rint(s, 54, 60)) * MAN,
    tech, upstream: tech - rint(s, 5, 15), ai: rint(s, 25, 55), lead: rint(s, 30, 55), coach: rint(s, 30, 55), growth: 1.05, looks: { skin: rint(s, 0, 3), hair: rint(s, 0, 5), hairStyle: rint(s, 0, 3), shirt: rint(s, 0, 7) },
    pitch: `${ref.name.split(' ')[0]}さんと${client}の現場でご一緒しました。こういう会社で働きたいと思っていたんです`,
    hireCost: Math.round(CONFIG.hire[grade].cost * MAN / 2),
    special: { kind: 'referral', key: 'ref', note: `${ref.name}さんの紹介（${client}の現場で一緒だった別会社のエンジニア）`, ref: ref.id }, stay: 2,
  });
}

/** 採用したときの特別な処理（相性・物語・伸び方） */
export function onHireSpecial(s: GameState, e: Employee) {
  const sp = e.special; if (!sp) return;
  if (sp.kind === 'fixed') {
    const f = fixedByKey(sp.key); if (!f) return;
    e.style = f.style; e.wish = f.wish;
    e.story = [{ m: s.month + 1, t: `うわさの人材として入社（${f.profile}）` }];
  }
  if (sp.kind === 'legacy') {
    e.style = sp.key as LearnStyle; e.styleKnown = true; // 前世の記憶で、伸び方が最初から分かっている
    e.story = [{ m: s.month + 1, t: sp.note }, { m: s.month + 1, t: '新卒として入社（どこか懐かしい気がする）' }];
  }
  if (sp.kind === 'referral' && sp.ref) {
    const r = s.employees.find(x => x.id === sp.ref);
    if (r) {
      const k = [r.id, e.id].sort().join('_');
      const cur = affinity(s, r, e);
      if (cur < 1) s.flags[`afx_${k}`] = 1 - cur; // 紹介なので、気が合う
      s.flags[`af_${k}`] = 1;
      e.story = [{ m: s.month + 1, t: `${r.name.split(' ')[0]}さんの紹介で入社` }];
      r.story.push({ m: s.month, t: `現場で知り合った${e.name.split(' ')[0]}さんを会社に紹介した` });
      r.sat = Math.min(100, r.sat + 5);
    }
  }
}
