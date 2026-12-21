import type { Employee, Trait } from './types';
import { RngHolder, pick, rint } from './rng';

const FAMILY = ['佐倉', '高見', '水野', '早川', '森下', '小田切', '青木', '藤崎', '川端', '日向', '真壁', '柏木', '野々村', '朝比奈', '桐島', '宮園', '白石', '久遠', '三國', '有馬', '千早', '花岡', '戸川', '瀬名'];
const GIVEN = ['陽太', '葵', '湊', '結衣', '蒼', '紬', '律', '美月', '颯', '茜', '悠真', '凛', '大和', '琴音', '晴', '詩織', '航', '彩花', '蓮', '真央', '樹', '杏', '奏', '千尋'];

export function makeName(h: RngHolder, used: Set<string>): string {
  const fams = new Set([...used].map(n => n.split(' ')[0]));
  const givens = new Set([...used].map(n => n.split(' ')[1]));
  for (let i = 0; i < 120; i++) {
    const n = `${pick(h, FAMILY)} ${pick(h, GIVEN)}`;
    const [f, g] = n.split(' ');
    if (!used.has(n) && (i > 100 || (!fams.has(f) && !givens.has(g)))) { used.add(n); return n; }
  }
  return `新井 ${rint(h, 1, 99)}`;
}

export const CLIENTS_SES = ['ミナモ物流', 'コトブキ精機', 'ツバメ食品', 'ヒカリ商事', 'アカツキ製薬', 'ナギサ電機', 'イブキ保険', 'カエデ百貨店', 'ソラマチ運輸', 'ハルカ化学'];
export const CLIENTS_CONTRACT = ['まちのパン工房', 'ひだまり歯科', 'しろくま不動産', 'みどり学習塾', 'あさひ印刷', 'なないろ保育園', 'こもれび旅館', 'ほたる酒造', 'ゆうなぎ観光', 'つむぎ工務店'];
export const CONTRACT_TITLES = {
  web: ['予約サイトの刷新', '会員向けWebアプリ', 'ECサイト改修', '社内ポータル構築', 'スマホ対応リニューアル'],
  biz: ['在庫管理システム', '販売管理の改修', '勤怠集計ツール', '受発注システム', '会計データ連携'],
};

const Q: Record<Trait, { good: string[]; tired: string[]; bored: string[]; training: string[] }> = {
  tech: {
    good: ['新しいフレームワーク、触ってみたいです！', '昨日試したAIツール、けっこう使えますよ', 'この設計、もっと良くできそう'],
    tired: ['最近ちょっと、追いつけてない感じがします…', '少し休めたら新しいこと試したいな'],
    bored: ['同じ作業ばかりで、ちょっと飽きてきたかも', 'そろそろ新しい技術に挑戦したいです'],
    training: ['研修楽しいです！吸収しまくってます', 'これ現場で使ってみたい！'],
  },
  stable: {
    good: ['今の現場、落ち着いて仕事できてます', 'コツコツ積み上げるのが性に合ってます', 'お客さんとも良い関係です'],
    tired: ['最近バタバタしてて、ちょっと疲れました', '定時で帰れる日が欲しいです…'],
    bored: ['このままで大丈夫かな、と少し不安です'],
    training: ['基礎からしっかり固めます', 'ノートにまとめながら進めてます'],
  },
  leader: {
    good: ['チームをまとめるの、やりがいあります', 'お客さんとの打合せ、任せてください', '次はもっと大きい案件を回したい'],
    tired: ['正直、ちょっと抱えすぎてます', '少し肩の荷を下ろしたいです'],
    bored: ['待機が続くと落ち着かないですね…', '何か任せてもらえませんか？'],
    training: ['設計の考え方、勉強になります', 'リーダーとして必要なこと、学んでます'],
  },
  teacher: {
    good: ['後輩の成長を見るのが楽しいです', '分からないことあったら聞いてね', 'みんなで勉強会しませんか？'],
    tired: ['ちょっと余裕がなくなってきました', '教える時間が取れなくて…'],
    bored: ['誰かに教える機会があるといいな'],
    training: ['教え方の引き出しを増やしてます', '学び直しも大事ですね'],
  },
};

export function makeQuote(h: RngHolder, e: Employee): string {
  const q = Q[e.trait];
  if (e.fatigue >= 65) return pick(h, q.tired);
  if (e.assign.kind === 'training') return pick(h, q.training);
  if (e.assign.kind === 'idle' || (e.trait === 'tech' && e.sesMonths >= 6) || (e.trait === 'teacher' && !e.mentorOf && e.grade !== 'junior' && e.sat < 55)) return pick(h, q.bored);
  if (e.sat < 40) return pick(h, q.bored);
  return pick(h, q.good);
}

export const PITCH: Record<Trait, string[]> = {
  tech: ['個人開発でAIアプリを作っています', '新しい技術を追いかけるのが好きです'],
  stable: ['長く腰を据えて働ける会社を探しています', '地道な改善が得意です'],
  leader: ['いずれはチームを率いたいです', '前職では小さなチームのまとめ役でした'],
  teacher: ['勉強会の運営をしていました', '人に説明するのが得意です'],
};
