export type Grade = 'junior' | 'mid' | 'senior';
export type Field = 'biz' | 'web';
export type Trait = 'tech' | 'stable' | 'leader' | 'teacher';
export type Course = 'tech' | 'upstream' | 'ai' | 'cert';
export type ContractMode = 'speed' | 'normal' | 'quality';
export type Wish = 'service' | 'team' | 'nurture' | 'settle' | 'grow' | 'relied' | 'expert' | 'legacy';
export type LearnStyle = 'study' | 'practice' | 'pair' | 'duty';
export interface Special { kind: 'fixed' | 'legacy' | 'referral'; key: string; note: string; ref?: string }
export interface LegacyChar { name: string; looks: Looks; trait: Trait; style: LearnStyle; titles: string[]; company: string; tech: number; wish: Wish }
export interface Highlight { kind: 'awaken' | 'wish' | 'bond' | 'grow' | 'done'; id: string; title: string; text: string; quote?: string }
export type ChallengeId = 'normal' | 'cliff' | 'noSes' | 'rookies' | 'elite';
export type Rank = 'none' | 'chief' | 'manager' | 'director';
export type Mastery = 'legend' | 'pm' | 'sensei' | 'guardian';
export type PolicyId = 'stable' | 'elite' | 'growth' | 'ai' | 'venture';

export type Assignment =
  | { kind: 'ses'; projectId: string }
  | { kind: 'contract'; projectId: string }
  | { kind: 'training'; course: Course }
  | { kind: 'internal' }
  | { kind: 'rest' }
  | { kind: 'idle' };

export interface Looks { skin: number; hair: number; hairStyle: number; shirt: number }

export interface Employee {
  id: string;
  name: string;
  grade: Grade;
  field: Field;
  trait: Trait;
  salary: number; // 円/月
  tech: number;
  upstream: number;
  ai: number;
  lead: number; // 統率（リーダーシップ・管理能力）
  coach: number; // 指導（後輩に教える力・下向きのコミュニケーション）
  sat: number;
  fatigue: number;
  growth: number; // 成長傾向 0.8〜1.25
  assign: Assignment;
  mentorOf: string | null; // 指導している社員ID
  warned: boolean;
  joined: number; // 入社月（通算の月：1年目4月=0。absMonth と比べる）
  sesMonths: number; // 同じSES現場の連続月数
  looks: Looks;
  milestones: string[];
  quote: string;
  startTech: number;
  wish: Wish; // 個人目標
  wishDone: boolean;
  style: LearnStyle; // 伸び方（最初は隠れている）
  styleKnown: boolean;
  story: { m: number; t: string; y?: number }[]; // 成長記録（y：何年目）
  titles: string[]; // 隠し覚醒で得た称号
  memo: Record<string, number>; // 過去の出来事の記憶（回数）
  say: string | null; // 次の月末に話す特別なひとこと
  cert: number; // 資格（0〜3）：恒久的な強み
  vacation: boolean; // 今月、有給を取る（担当はそのまま）
  special?: Special; // うわさの人材・転生・紹介
  rank: Rank; // 役職
  mastery: Mastery | null; // 最終形（個性ごとの専用の覚醒）
}

export interface SesProject {
  id: string;
  kind: 'ses';
  client: string;
  field: Field;
  minTech: number;
  rate: number; // 円/月
  renewEvery: number;
  monthsToRenew: number;
  clientSat: number;
  assignee: string | null;
  months: number; // 継続月数
}

export interface ContractProject {
  id: string;
  kind: 'contract';
  client: string;
  title: string;
  field: Field;
  difficulty: number; // 推奨技術力
  price: number;
  required: number; // 必要達成量
  progress: number;
  quality: number;
  deadline: number; // 残り月数
  overdue: number;
  penalty: number; // 減額率
  premium?: boolean;
  mode: ContractMode; // 進め方：スピード重視・標準・品質重視
  needLead?: number; // 大型案件：この統率以上のリーダーが必要
}

export type Project = SesProject | ContractProject;

export interface SesOffer { id: string; kind: 'ses'; client: string; field: Field; minTech: number; rate: number; expires: number }
export interface ContractOffer {
  id: string; kind: 'contract'; client: string; title: string; field: Field; difficulty: number;
  price: number; required: number; deadline: number; expires: number; premium?: boolean; needLead?: number;
}
export type Offer = SesOffer | ContractOffer;

/** 先の予定：いつごろ・どれくらいの予算の案件が出そうか */
export interface Pipeline { id: string; client: string; title: string; field: Field; difficulty: number; price: number; required: number; deadline: number; arrives: number; source: string }

export interface Candidate {
  id: string; name: string; grade: Grade; field: Field; trait: Trait; salary: number; hireCost: number;
  tech: number; upstream: number; ai: number; lead: number; coach: number; growth: number; looks: Looks; pitch: string;
  special?: Special; stay?: number; // 特別な候補者は2か月いる
}

export interface Choice { id: string; label: string; hint: string; head?: string } // head：比べやすいように大きく出す一言（金額など）
export interface TrayItem {
  id: string;
  type: string; // イベントID
  title: string;
  body: string;
  choices: Choice[];
  target?: string; // 社員IDや案件ID
  required: boolean;
}

export interface MonthLog {
  month: number;
  year?: number;
  revenue: number;
  cost: number;
  profit: number;
  cash: number;
  trust: number;
  avgTech: number;
  headcount: number;
  lines: { icon: string; text: string }[];
  growth: { id: string; name: string; dTech: number; dUp: number; dAi: number; dLead?: number; dCoach?: number }[];
  quotes: { id: string; quote: string }[];
  highlights?: Highlight[];
  lessons?: string[]; // 研修向けの解説
}

export interface GameState {
  version: number;
  seed: number;
  rng: number;
  company: string;
  month: number; // 0..11 （0=4月）
  year: number; // 何年目（1〜）
  challenge: ChallengeId;
  realGrowth: boolean; // おまけ：リアル成長モード（成長が約1/3・最長10年）
  lessons: boolean; // 研修向け：現場の解説を表示
  yearStartCash: number; // その年度の期首の資金（評価用）
  yearLog: { year: number; total: number; rank: string; top: number; cash: number; profit: number; heads: number }[];
  cash: number;
  trust: number;
  seats: number;
  officeLevel: number;
  aiTool: boolean;
  standards: number; // 0..2
  security: number; // 0..2
  policy: PolicyId;
  policyHistory: { month: number; policy: PolicyId }[];
  employees: Employee[];
  projects: Project[];
  offers: Offer[];
  candidates: Candidate[];
  hired: { empId: string; cand: Candidate }[]; // 今月採用を決めた人（月内なら取り消せる）
  accepted: { projectId: string; offer: Offer; prev?: { empId: string; assign: Assignment } }[]; // 今月受注した案件（月内なら取り消せる）
  pipeline: Pipeline[];
  legacyPool: LegacyChar[]; // 前のプレイで活躍した社員（転生して現れることがある）
  tray: TrayItem[];
  history: MonthLog[];
  pendingCosts: { label: string; amount: number }[]; // 今月の一時費用（研修・投資・採用）
  notes: { icon: string; text: string }[]; // 今月の判断とその影響（月次結果に表示）
  bonusRevenue: number; // イベント等による今月の臨時売上
  completed: number;
  completedValue: number; // 検収した受託の売上合計
  clientRevenue: Record<string, number>; // 顧客ごとの売上（依存度の評価用）
  incidents: number;
  departed: { name: string; reason: string; month: number }[];
  flags: Record<string, number>;
  nextId: number;
  over: null | { reason: 'end' | 'bankrupt' };
}
