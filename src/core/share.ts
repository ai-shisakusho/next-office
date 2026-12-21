// 「育てた自慢」用の文章を作る。ゲームは自動投稿しない（投稿画面を開くとき、文章がURLでXに渡る）。
// 使う情報：会社名・年度・評価・社員（すべて架空の名前）・能力・称号だけ。保存データや端末の情報は入れない。
import { GRADE_LABEL, MASTERY } from './config';
import { AWAKEN } from './story';
import { relativeRank } from './score';
import type { Employee, GameState } from './types';

// 公開版では、遊べるページのURLを添える（投稿にカードが出る）
const SITE_URL: string = (import.meta as { env?: { VITE_SITE_URL?: string } }).env?.VITE_SITE_URL ?? '';
const TAGS = `#NEXTOFFICE #経営ゲーム${SITE_URL ? `\n${SITE_URL}` : ''}`;
const r0 = (n: number) => Math.round(n);
/** 入社したときの技術力と、入社からの年数 */
const joinTech = (e: Employee): number | null => e.memo.joinTech ?? null; // 旧データには記録がないので、不正確な値は出さない
const yearsIn = (s: GameState, e: Employee) => Math.max(1, Math.ceil(((s.year - 1) * 12 + s.month - e.joined) / 12));
const badge = (e: Employee) => e.mastery ? `👑${MASTERY[e.mastery].title}` : e.titles.length ? `★${AWAKEN[e.titles[e.titles.length - 1]]?.title ?? ''}` : '';

/** いちばん自慢したい社員（最終形・覚醒・伸びの大きさ） */
export function starOf(s: GameState): Employee | null {
  if (!s.employees.length) return null;
  const v = (e: Employee) => (e.mastery ? 100 : 0) + e.titles.length * 20 + (e.tech - (joinTech(e) ?? e.startTech)) + (e.wishDone ? 10 : 0);
  return [...s.employees].sort((a, b) => v(b) - v(a))[0];
}

export function companyShareText(s: GameState, total: number): string {
  const rr = relativeRank(total, s.year);
  const st = starOf(s);
  const lines = [`小さなIT企業「${s.company}」第${s.year}期の決算は ${rr.rank}ランク（${total}点）でした！`];
  if (st) {
    const b = badge(st);
    const jt = joinTech(st);
    lines.push(`いちばんの自慢は${st.name}さん。${jt !== null ? `入社${yearsIn(s, st)}年で技術 ${r0(jt)}→${r0(st.tech)}` : `技術 ${r0(st.tech)}`}${b ? `、${b}` : ''}${st.wishDone ? '、目標もかなえました' : ''}。`);
  }
  lines.push(`社員${s.employees.length}人で、次の期もがんばります。`, TAGS);
  return lines.join('\n');
}

export function empShareText(s: GameState, e: Employee): string {
  const b = badge(e);
  const jt = joinTech(e), y = yearsIn(s, e);
  const grew = jt !== null ? `入社したときの技術力は${r0(jt)}。${y}年で${r0(e.tech)}まで成長` : `技術力${r0(e.tech)}まで成長`;
  const lines = [`うちの${e.name}さん（${GRADE_LABEL[e.grade]}）を見てください。`, `${grew}${b ? `して、${b.replace(/^[👑★]/, '')}に` : 'しました'}${b ? (e.mastery ? 'なりました' : '覚醒しました') : ''}${e.wishDone ? '。目標もかなえました' : ''}。`];
  if (e.quote) lines.push(`「${e.quote.length > 40 ? e.quote.slice(0, 39) + '…' : e.quote}」`);
  lines.push(`（${s.company}・第${s.year}期）`, TAGS);
  return lines.join('\n');
}

/** Xの文字数の数え方（全角は2、半角は1。上限280） */
export function xWeight(t: string): number {
  let n = 0; for (const ch of t) { const c = ch.codePointAt(0)!; n += c <= 0x10ff || (c >= 0x2000 && c <= 0x200d) || (c >= 0x2010 && c <= 0x201f) || (c >= 0x2032 && c <= 0x2037) ? 1 : 2; }
  return n;
}
export const X_MAX = 280;
/** 投稿画面のURL（文章は本人が確認してから投稿する） */
export const xIntentUrl = (t: string) => `https://x.com/intent/post?text=${encodeURIComponent(t)}`;
