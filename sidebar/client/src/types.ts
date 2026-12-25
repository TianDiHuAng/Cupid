// Client-side mirror of the server game state shapes (server/src/game.ts).
export type Gender = "f" | "m";
export type ViewMode = "mini" | "side" | "wide";
export type BrandKind = "warm" | "elite" | "swift";
export type NeighborId = "florist" | "cafe" | "bookstore";

export interface ClientStory {
  title: string;
  origin: string;
  knot: string;
  wish: string;
  knotDim: string;
  wishVenue: string;
}

export interface Client {
  id: string;
  name: string;
  gender: Gender;
  age: number;
  job: string;
  income: number;
  height: number;
  personality: string;
  hobbies: string[];
  patience: number;
  trust: number;
  vip: boolean;
  portrait: string;
  revealed: { income: boolean; height: boolean; hobbies: boolean; wants: boolean; secret: boolean };
  wants: { ageMin: number; ageMax: number; incomeMin: number; heightMin: number };
  secret: string;
  secretKind: "mine" | "heart";
  wingman: number;
  failDim: string | null;
  arrivedDay: number;
  buddyDone: boolean;
  story: ClientStory;
  storyUnlocked: number;
  hasStoryEvent: boolean;
  storyEventDone: boolean;
  storyAttempted: boolean;
  interactions: number;
  visits: number;
  source: string | null;
  growthNote: string | null;
  growthLevel: number;
}

export interface Neighbor {
  id: NeighborId;
  level: number;
  referrals: number;
  earned: number;
}

export interface Alumni {
  client: Client;
  leftDay: number;
  returnDay: number;
  reason: string;
}

export interface PeriodBase {
  day: number;
  coins: number;
  reputation: number;
  matched: number;
  failed: number;
  buddies: number;
  chats: number;
  stories: number;
  earned: number;
}

export interface MonthlyReport {
  id: string;
  label: string;
  day: number;
  matched: number;
  failed: number;
  buddies: number;
  chats: number;
  stories: number;
  arrivals: number;
  left: number;
  returned: number;
  feeIncome: number;
  coinsDelta: number;
  repDelta: number;
  rating: "S" | "A" | "B" | "C";
  title: string;
  suggestion: string;
  bonus: number;
}

export interface AnnualReport {
  id: string;
  label: string;
  day: number;
  matched: number;
  married: number;
  broken: number;
  buddies: number;
  stories: number;
  letters: number;
  feeIncome: number;
  coinsDelta: number;
  repDelta: number;
  bestCouple: string | null;
  title: string;
  summary: string;
  bonus: number;
}

export interface Couple {
  id: string;
  aName: string;
  bName: string;
  aPortrait: string;
  bPortrait: string;
  compat: number;
  bond: number;
  startDay: number;
  stage: number;
  status: "together" | "married" | "broken";
  fee: number;
  storyLine: string;
  aSnapshot?: Client;
  bSnapshot?: Client;
}

export interface Buddy {
  id: string;
  aName: string;
  bName: string;
  aPortrait: string;
  bPortrait: string;
  gender: Gender;
  chemistry: number;
  startDay: number;
  stage: number;
  status: "sworn" | "drifted";
}

export interface Goal {
  kind: "earn" | "rep" | "match" | "chat";
  label: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardRep: number;
  claimed: boolean;
}

export interface GameEvent {
  title: string;
  body: string;
  choices: { label: string; hint: string }[];
  kind: string;
}

export interface Fortune {
  kind: "thread" | "wealth" | "people";
  label: string;
  desc: string;
}

export interface Letter {
  id: string;
  day: number;
  from: string;
  text: string;
  aPortrait: string;
  bPortrait: string;
}

export interface StoryBookEntry {
  id: string;
  day: number;
  name: string;
  portrait: string;
  chapter: string;
  title: string;
  text: string;
}

export interface StoryEvent {
  clientId: string;
  title: string;
  body: string;
  choices: { label: string; hint: string }[];
}

export interface GameState {
  version: number;
  day: number;
  slots: number;
  coins: number;
  reputation: number;
  level: number;
  clients: Client[];
  couples: Couple[];
  buddies: Buddy[];
  goal: Goal | null;
  goalChoices: Goal[] | null;
  event: GameEvent | null;
  log: { day: number; text: string; tone: "good" | "bad" | "info" }[];
  viewMode: ViewMode;
  buddyDiscovered: boolean;
  catPetsToday: number;
  catMood: number;
  stats: { matched: number; failed: number; earned: number; chats: number; buddies: number; stories: number };
  seq: number;
  fortune: Fortune | null;
  fortuneChoices: Fortune[] | null;
  streak: number;
  actedToday: boolean;
  milestonesClaimed: number[];
  combo: number;
  bestCombo: number;
  letters: Letter[];
  tomorrow: { arrivals: number; vip: boolean } | null;
  storyBook: StoryBookEntry[];
  storyEvent: StoryEvent | null;
  brand: BrandKind | null;
  brandSinceDay: number;
  neighbors: Neighbor[];
  pendingReferrals: NeighborId[];
  alumni: Alumni[];
  monthBase: PeriodBase;
  yearBase: PeriodBase;
  periodArrivals: number;
  periodLeft: number;
  periodReturned: number;
  monthlyReports: MonthlyReport[];
  annualReports: AnnualReport[];
}

export interface PairInfo {
  aId: string;
  bId: string;
  sameSex: boolean;
  compat: number;
  dims: { label: string; score: number }[];
  reasons: { text: string; good: boolean }[];
  successRate: number;
  fee: number;
  wishVenues: { name: string; venueId: string; venueName: string }[];
}

export interface ActionResult {
  kind: string;
  title: string;
  body: string;
  tone: "good" | "bad" | "info";
  coinsDelta: number;
  repDelta: number;
  aPortrait?: string;
  bPortrait?: string;
  aName?: string;
  bName?: string;
}

export interface Envelope {
  state: GameState;
  pairs: PairInfo[];
  todo: number;
  result: ActionResult | null;
}

export const LEVELS = [
  { name: "街角小铺", capacity: 8, feeMul: 1, upgradeCost: 0 },
  { name: "温馨小店", capacity: 10, feeMul: 1.25, upgradeCost: 400 },
  { name: "红娘会馆", capacity: 12, feeMul: 1.6, upgradeCost: 1000 },
  { name: "姻缘大厦", capacity: 14, feeMul: 2.1, upgradeCost: 2400 },
  { name: "月老殿", capacity: 16, feeMul: 2.8, upgradeCost: 5200 },
];

export const VENUES = [
  { id: "cafe", name: "咖啡馆", cost: 0, bonus: 0, hint: "稳妥不出错" },
  { id: "park", name: "公园野餐", cost: 20, bonus: 4, hint: "轻松自然 +4%" },
  { id: "escape", name: "密室逃脱", cost: 50, bonus: 8, hint: "患难见真情 +8%" },
  { id: "corner", name: "相亲角", cost: 0, bonus: -4, hint: "省钱但气氛一般 −4%" },
];

export const FOLLOWUP_DAYS = [30, 180, 365];
export const FOLLOWUP_LABELS = ["满月", "半年", "一年"];

export const BRANDS: { id: BrandKind; name: string; icon: string; pros: string; cons: string }[] = [
  { id: "warm", name: "温情小店", icon: "🌸", pros: "介绍成功率 +4%，聊天深挖信任 +2，回访更稳", cons: "介绍费 −10%" },
  { id: "elite", name: "高端会馆", icon: "👑", pros: "介绍费 +25%，VIP 客人更常登门", cons: "周租金 +60，新客耐心 −2 天" },
  { id: "swift", name: "高效红娘", icon: "⚡", pros: "每天多 1 个时段（共 5 个）", cons: "介绍成功率 −5%，聊天深挖信任 −2" },
];

export const REBRAND_COST = 300;

export const NEIGHBOR_DEFS: {
  id: NeighborId; shop: string; owner: string; icon: string;
  effect: string; costs: number[];
}[] = [
  {
    id: "florist", shop: "街角花店", owner: "阿婆", icon: "💐",
    effect: "联名花束：介绍成功率 +2%/级，牵成另有花束分成 +15 金币/级",
    costs: [120, 260, 480],
  },
  {
    id: "cafe", shop: "巷口咖啡馆", owner: "老板娘", icon: "☕",
    effect: "联名场子：去咖啡馆约会成功率 +3%/级，推荐的客人更信任你",
    costs: [120, 260, 480],
  },
  {
    id: "bookstore", shop: "旧书店", owner: "店主老周", icon: "📚",
    effect: "故事沙龙：聊天深挖信任 +2/级，故事溢价 +10 金币/级",
    costs: [120, 260, 480],
  },
];

export function neighborLevel(state: GameState, id: NeighborId): number {
  return state.neighbors?.find((n) => n.id === id)?.level ?? 0;
}

export function slotsPerDay(state: GameState): number {
  return state.brand === "swift" ? 5 : 4;
}

/** 熟客成长标签： based on how much you've actually interacted. */
export function growthBadge(c: Client): string | null {
  if (c.visits >= 2) return "🔁 回流老客";
  if (c.interactions >= 6 || c.trust >= 85) return "🌿 老朋友";
  if (c.interactions >= 3) return "🌱 熟客";
  return null;
}

export const STORY_CHAPTERS = ["来历", "心结", "愿望"];
export const FOLLOWUP_DILEMMAS = [
  "第一次大吵架：一个想冷静冷静，一个想立刻把话说清，僵住了。",
  "一方收到异地的好机会，去还是留，两个人拿不定主意。",
  "见家长和婚房的压力一起来了，甜蜜里掺着焦虑。",
];
