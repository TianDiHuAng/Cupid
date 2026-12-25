// Client-side mirror of the server game state shapes (server/src/game.ts).
export type Gender = "f" | "m";
export type ViewMode = "mini" | "side" | "wide";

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
  stats: { matched: number; failed: number; earned: number; chats: number; buddies: number };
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
