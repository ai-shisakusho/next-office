// 研修向け：その月に起きたことに対応する「現場での目安」。
// 一般的な傾向としての説明で、会社や契約によって違う。
import type { GameState, MonthLog } from './types';

interface Lesson { key: string; match: (l: { icon: string; text: string }) => boolean; text: string }

const L: Lesson[] = [
  { key: 'training', match: l => l.icon === '📖' || l.icon === '🎓', text: '新卒の基礎研修は1〜3か月ほどが多く、その後はOJTで1年ほどかけて現場に慣れていくのが一般的です。研修だけで一人前になるわけではありません。' },
  { key: 'ses', match: l => l.icon === '🚀', text: 'SESの単価は、スキル・経験年数・担当する工程で決まります。同じ人でも、設計など上流工程の経験があると単価が上がりやすくなります。' },
  { key: 'done', match: l => l.icon === '🎊', text: '受託開発は、納品したものをお客さんが確認（検収）して初めて売上になります。途中で人件費は出ていくので、資金繰りの計画が大切です。' },
  { key: 'bug', match: l => l.icon === '🐛', text: '納品後の不具合の修正は、追加の費用をもらえないことが多く、利益を大きく減らします。テストやレビューに時間をかけるのは「守り」の投資です。' },
  { key: 'rate', match: l => l.icon === '📈' || l.icon === '😅' || l.icon === '📉', text: '単価の交渉は、契約更新のタイミングで行うのが一般的です。お客さんの評価・実績・資格など、根拠を示せると話が進みやすくなります。' },
  { key: 'fatigue', match: l => l.icon === '🤒' || l.icon === '🔥' || l.icon === '🌴', text: '長時間労働が続くと、ミスや体調不良、離職につながります。計画的に休みを取ってもらうことは、結果的にチームの生産性を守ります。' },
  { key: 'mentor', match: l => l.icon === '🤝' || l.text.includes('師事') || l.text.includes('メンター'), text: 'メンター制度は新人の立ち上がりを早めるだけでなく、教える側の説明力や指導力も伸ばします。教えることは、いちばんの学び直しです。' },
  { key: 'cert', match: l => l.icon === '📜' || l.icon === '📝' && l.text.includes('資格'), text: '資格は知識の証明として、提案や単価交渉で役に立つことがあります。ただし、資格を取っただけで実務の力が上がるわけではありません。' },
  { key: 'interview', match: l => l.icon === '💭' || l.icon === '🗣️', text: '退職の多くには前兆があります。定期的な1on1（面談）で、疲れや不満を早めに拾うことが大切です。' },
  { key: 'rank', match: l => l.icon === '🎖️' || l.icon === '⭐', text: '役職に就くと、技術力だけでなく、チームをまとめる力や報連相の質がより求められるようになります。' },
  { key: 'delay', match: l => l.icon === '⏰' || l.icon === '📅' || l.icon === '💔', text: '納期が厳しいときは、早めにお客さんへ相談して、範囲や納期を調整したほうが、無理に続けるより傷が浅く済むことが多いです。' },
  { key: 'quality', match: l => l.icon === '⚠️' && l.text.includes('AI'), text: '生成AIで作ったコードも、最後は人が確認する必要があります。レビューのルール（開発標準）を決めておくと、速さと品質を両立しやすくなります。' },
  { key: 'cutover', match: l => l.icon === '🏁' || l.icon === '🛟', text: '本番稼働（カットオーバー）の前後は、切替作業や問い合わせ対応で現場がいちばん忙しくなる時期です。直後の数週間〜1か月ほどを「ハイパーケア」として、手厚く見守る体制をとることがよくあります。' },
  { key: 'onsite', match: l => l.icon === '💡' || l.icon === '🗨️' || l.icon === '🚩', text: 'SESの現場では、他社のエンジニアやお客さんと一緒に働くこと自体が学びになります。打合せへの同席やまとめ役の経験は、上流工程やリーダーへの近道です。' },
  { key: 'event', match: l => l.icon === '🚌' || l.icon === '🍖' || (l.icon === '🍻' && l.text.includes('飲み会')), text: '社員旅行や飲み会は、ふだん別の現場にいる人同士が知り合うきっかけになります。ただし参加や飲酒を強いるとハラスメントになりうるので、自由参加が基本です。' },
  { key: 'hire', match: l => l.icon === '🎉', text: '採用では、今のスキルだけでなく、チームとの相性や伸びしろも大切です。入社後に育てる前提で採用する会社も多くあります。' },
];

/** 今月の出来事から、まだあまり見せていない解説を最大2つ選ぶ */
export function pickLessons(s: GameState, log: MonthLog): string[] {
  if (!s.lessons) return [];
  const hits = L.filter(x => log.lines.some(x.match));
  hits.sort((a, b) => (s.flags[`ls_${a.key}`] ?? 0) - (s.flags[`ls_${b.key}`] ?? 0));
  const out = hits.slice(0, 2);
  for (const x of out) s.flags[`ls_${x.key}`] = (s.flags[`ls_${x.key}`] ?? 0) + 1;
  return out.map(x => x.text);
}

/** ゲームと現実の時間の違い（ヘルプに常に表示） */
export const REALITY = [
  ['給与・単価・家賃', '1か月＝1か月', 'ほぼ同じ'],
  ['SESの契約更新', '3か月ごと', 'ほぼ同じ'],
  ['受託案件', '3〜6か月', 'ほぼ同じ'],
  ['新人が一人前（中堅）になる', '半年〜1年（リアル成長：2〜3年）', '2〜3年'],
  ['中堅が上級になる', '1〜2年（リアル成長：4〜6年）', '5年以上'],
  ['主任に任命', '1年目から', '入社3〜5年目くらい'],
] as const;
