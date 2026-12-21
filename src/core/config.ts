export const APP_VERSION = '0.4.7';
// ゲームバランス用の調整値。すべて仮設定。変更時は docs/balance-log.md に記録する。
// 金額は円の整数。
export const MAN = 10000;

export const CONFIG = {
  months: 12,
  startYear: 2027,
  startMonth: 4,
  startCash: 1000 * MAN,
  startTrust: 55,
  maxYears: 5,
  seats: [6, 10, 15],
  officeFixed: [50 * MAN, 70 * MAN, 95 * MAN],
  officeExpandCost: [300 * MAN, 500 * MAN],
  laborFactor: 1.2,

  ses: {
    rate: { junior: [55, 65], mid: [70, 85], senior: [90, 110] } as Record<string, [number, number]>,
    renewEvery: 3,
    juniorMinTech: 35,
  },
  contract: {
    ptsPerTech: 1.2,
    fieldMismatch: 0.8,
    mentorPenalty: 0.3,
    teacherMentorPenalty: 0.15,
    tiredFactor: 0.85,
    overduePenaltyStep: 0.05,
    overduePenaltyMax: 0.3,
  },
  training: {
    cost: 20 * MAN,
    techGain: [6, 10],
    upGain: [5, 8],
    aiGain: [10, 15],
  },
  ojt: { ses: [1, 2], contract: [2, 3], mentor: [2, 4] },
  diminish: (v: number) => (v < 60 ? 1 : v < 80 ? 0.6 : 0.35),
  juniorGrowthBonus: 1.2,

  hire: {
    junior: { salary: [22, 25], cost: 50 },
    mid: { salary: [38, 46], cost: 120 },
    senior: { salary: [52, 62], cost: 150 },
  } as Record<string, { salary: [number, number]; cost: number }>,

  invest: {
    aiToolSetup: 30 * MAN,
    aiToolPerHead: 3 * MAN,
    aiGainMax: 0.4,
    standards: [100 * MAN, 200 * MAN],
    standardsRiskCut: [0, 0.5, 0.8],
    security: [80 * MAN, 150 * MAN],
    securityCut: 0.3,
  },

  // 疲労の段階：元気（〜30）・ふつう・疲れ気味（70〜）・限界（85〜）
  fatigueTier: { fresh: 30, tired: 70, limit: 85, freshProd: 1.05, tiredProd: 0.85, limitProd: 0.7, tiredQuality: 1.5, sickChance: 0.3 },
  vacation: { fatigue: -14, sat: 3, prod: 0.85, clientSat: -1 },
  mode: { speed: { prod: 1.15, quality: -3 }, normal: { prod: 1, quality: 0 }, quality: { prod: 0.85, quality: 3 } } as Record<string, { prod: number; quality: number }>,
  // 完成時の品質による結果
  qualityTier: [{ min: 85, pay: 1.1, trust: 5, label: '大満足' }, { min: 70, pay: 1, trust: 2, label: '満足' }, { min: 55, pay: 0.95, trust: -1, label: 'やや不満' }, { min: 0, pay: 0.85, trust: -5, label: '不具合多発' }],
  bugfixCost: 20 * 10000,
  cert: { cost: 10 * 10000, req: [30, 50, 70], names: ['基礎資格', '応用資格', '高度資格'], sesBonus: 2 * 10000, tech: 3 },
  rateNegotiate: 5 * 10000,
  pipelineMax: 3,
  contractPriceFactor: 0.9, // 受託の強さの調整（v0.2.9 で 1.0 → 0.9）
  fatigue: { ses: 3, sesStable: 2, contract: 6, crunch: 6, training: -6, internal: -4, idle: -12, rest: -22 },
  // お客さんからの打ち切り：この値を下回ると警告、翌月も下回ったままなら打ち切り。ok 以上で警告解除
  cutoff: { ses: 30, sesOk: 40, contract: 40, contractOk: 50 },
  warnFatigue: 72,
  warnSat: 32,
  quitChance: 0.55,

  gradeUp: { mid: 50, senior: 75 },

  team: { leadProdDiv: 800, leadQualityDiv: 50, leadGrowthDiv: 400, chemProd: 0.03, supportMinCoach: 50 },
  score: { contractValuePer: 60, contractCap: 30, vetCap: 24, legacyCap: 30 }, // vet・legacy：2年目からの人材評価（ベテランの定着・育成の実り）
  // 相対評価：シミュレーター（なにもしない・初心者・安定・AI・人材育成 各200回）の分布。[点数, 上位%]
  percentiles: [[30, 99], [42, 90], [65, 75], [74, 50], [80, 25], [86, 10], [88, 3], [95, 1]] as [number, number][], // 顧客評価：受託の売上60万円ごとに1点（上限30）
  eventsPerMonth: 2,
  eventsEarly: 1, // 最初の2か月はイベントを1件まで（覚えることを減らす）
  luck: { training: 0.07, internal: 0.08, contract: 0.06, ses: 0.05, rest: 0.12, idle: 0.05, mentor: 0.06 } as Record<string, number>,
};

export const COURSE_LABEL = { tech: '技術研修', upstream: '上流・マネジメント研修', ai: 'AI活用研修', cert: '資格の勉強' } as const;
// ---------- やりこみ ----------
export const CHALLENGES = {
  normal: { name: '通常', desc: '社員5名・資金1,000万円からのスタート' },
  cliff: { name: '崖っぷち', desc: '資金500万円。1か月の赤字が命取り' },
  noSes: { name: 'SESなし', desc: '常駐の仕事がない。受託だけで食べていく' },
  rookies: { name: '新人だけ', desc: '社員は新人5人だけ（資金1,500万円）。育てるしかない' },
  elite: { name: '少数精鋭', desc: '上級2人と中堅1人だけ。少ない人数で勝負' },
} as const;
/** チャレンジの達成段階：🥉決算までたどり着く／🥈🥇は総合評価 */
export const CHALLENGE_GOALS: Record<keyof typeof CHALLENGES, { silver: number; gold: number }> = {
  normal: { silver: 72, gold: 85 }, cliff: { silver: 62, gold: 78 }, noSes: { silver: 64, gold: 80 }, rookies: { silver: 66, gold: 80 }, elite: { silver: 70, gold: 84 },
};
export function challengeTier(c: keyof typeof CHALLENGES, best: number, cleared: boolean): 0 | 1 | 2 | 3 {
  if (!cleared) return 0; const g = CHALLENGE_GOALS[c]; return best >= g.gold ? 3 : best >= g.silver ? 2 : 1;
}
export const TIER_MARK = ['', '🥉', '🥈', '🥇'] as const;
export const RANK_LABEL = { none: '', chief: '主任', manager: '課長', director: '部長' } as const;
export const RANK_RULE = {
  chief: { tech: 60, lead: 50, up: 0, year: 1, raise: 3, prod: 0.03, quality: 0 },
  manager: { tech: 65, lead: 65, up: 60, year: 2, raise: 6, prod: 0.06, quality: 1 },
  director: { tech: 70, lead: 80, up: 75, year: 3, raise: 10, prod: 0.08, quality: 1.5 },
} as const;
export const MASTERY = {
  legend: { trait: 'tech', title: '伝説のエンジニア', quote: 'まだ、作りたいものがたくさんあるんです', desc: '本人の作業 ×1.2' },
  pm: { trait: 'leader', title: '名プロジェクトマネージャー', quote: 'どんな案件でも、このチームなら大丈夫です', desc: 'リーダー補正 ×2' },
  sensei: { trait: 'teacher', title: '育成の達人', quote: 'みんなが育っていくのが、何よりの楽しみです', desc: '現場サポートの効果 ×2' },
  guardian: { trait: 'stable', title: '会社の守り神', quote: 'この会社を、ずっと守っていきます', desc: '毎月 顧客信頼 +0.5・常駐先の満足↑' },
} as const;
// 会社の格：累計の格ポイント（各年度の総合評価÷10）で決まる。次の会社の初期資金と信頼が少し有利になる
// 年が進むほど市場は厳しくなる（2年目以降に毎年かかる）
// おまけ：リアル成長モード
export const REAL = { growthScale: 0.22, maxYears: 10, extraCash: 500 * MAN }; // 新人が中堅になるまで約2〜3年。育つまでの期間を見込んで初期資金を上乗せ
/** 年が進むことによる市場の厳しさ（年数）。リアル成長モードは半分、5年目で頭打ち */
export const pressureYears = (s: { year: number; realGrowth?: boolean }) => Math.min(4, s.year - 1) * (s.realGrowth ? 0.5 : 1);
export const YEARLY = { raise: 0.03, difficulty: 4, sesRateDrop: 2 * MAN, rankShift: 1.5 };
export const PRESTIGE = { thresholds: [0, 10, 25, 45, 70, 100], names: ['創業期', '成長期', '中堅企業', '有名企業', '業界の雄', '伝説の会社'], cashPerLv: 50 * MAN, trustPerLv: 2 };

export const FEEDBACK_URL = ''; // 公開時に、ご意見フォーム（Googleフォーム等）のURLを入れると「ご意見」ボタンが出る
export const TRAIT_LABEL = { tech: '新技術好き', stable: '安定志向', leader: 'リーダー志向', teacher: '教え好き' } as const;
export const TRAIT_DESC = {
  tech: '研修やAIでぐんぐん伸びる。同じ現場が長いと飽きてくる。',
  stable: 'SESの継続案件で力を発揮。炎上案件は苦手。',
  leader: '受託開発で上流力が伸びる。待機が続くと不満。',
  teacher: 'メンターにすると後輩がよく育つ。教えるのが好き。',
} as const;
export const GRADE_LABEL = { junior: '新人', mid: '中堅', senior: '上級' } as const;
export const FIELD_LABEL = { biz: '業務システム', web: 'Web開発' } as const;

export const POLICIES = {
  stable: { name: '安定経営', desc: '継続案件で着実に稼ぐ', goal: '期末資金と契約継続' },
  elite: { name: '少数精鋭', desc: '高単価案件で勝負する', goal: '1人あたり売上' },
  growth: { name: '人材育成', desc: '社員を育てて強くなる', goal: '社員の成長量' },
  ai: { name: 'AI活用', desc: 'AIで少人数でも多くこなす', goal: 'AI活用力と受託実績' },
  venture: { name: '新規挑戦', desc: '自社サービスの芽を育てる', goal: '新規事業への挑戦' },
} as const;
