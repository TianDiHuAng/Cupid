// Sidebar matchmaking game engine — a compact, complete loop:
// clients wander in, you chat to learn what they hide, tie the red
// thread between two of them, earn coins/reputation, upgrade the
// shop, and follow couples at 1 month / 6 months / 1 year.
// Same-sex picks secretly score 义气 (buddy chemistry) as an easter
// egg; the main line stays male-female romance.

export type Gender = "f" | "m";
export type ViewMode = "mini" | "side" | "wide";

export interface Client {
  id: string;
  name: string;
  gender: Gender;
  age: number;
  job: string;
  income: number; // 万 / year
  height: number; // cm
  personality: string;
  hobbies: string[];
  patience: number; // days left before leaving
  trust: number; // 0-100
  vip: boolean;
  portrait: string; // f01..f18 / m01..m18 / mf01.. / mm01..
  revealed: { income: boolean; height: boolean; hobbies: boolean; wants: boolean; secret: boolean };
  wants: { ageMin: number; ageMax: number; incomeMin: number; heightMin: number };
  secret: string; // 雷区 / 真心话, revealed by chatting
  secretKind: "mine" | "heart";
  wingman: number; // bonus % on next romance match (from buddy oath)
  failDim: string | null; // dimension they remember failing on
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
  stage: number; // follow-ups claimed: 0..3 (30/180/365 days)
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

export interface LogEntry {
  day: number;
  text: string;
  tone: "good" | "bad" | "info";
}

export interface GameState {
  version: number;
  day: number;
  slots: number; // time slots left today (4 per day)
  coins: number;
  reputation: number;
  level: number; // 0..4 shop level
  clients: Client[];
  couples: Couple[];
  buddies: Buddy[];
  goal: Goal | null;
  goalChoices: Goal[] | null; // pick one each morning
  event: GameEvent | null;
  log: LogEntry[];
  viewMode: ViewMode;
  buddyDiscovered: boolean;
  catPetsToday: number;
  catMood: number;
  // retention pack (optional in old saves; normalizeState fills defaults)
  fortune: Fortune | null;
  fortuneChoices: Fortune[] | null;
  streak: number; // consecutive operating days (acted, then advanced)
  actedToday: boolean;
  milestonesClaimed: number[];
  combo: number; // consecutive successful romance introductions
  bestCombo: number;
  letters: Letter[];
  tomorrow: { arrivals: number; vip: boolean } | null;
  stats: { matched: number; failed: number; earned: number; chats: number; buddies: number };
  seq: number;
}

export interface PairInfo {
  aId: string;
  bId: string;
  sameSex: boolean;
  compat: number; // romance compat, or 义气 when sameSex (hidden until discovered)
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

const FEMALE_NAMES = ["林小满", "苏晴", "沈亦舟", "顾念", "唐果", "江晚晴", "陆遥", "宋知夏", "许诺", "程一诺", "白露", "叶蓁蓁", "何以宁", "周小渔", "孟晚舟", "秦桑", "罗小葵", "方圆圆", "谢安然", "杜若", "韩雪儿", "梁静姝", "郑小溪", "冯晚晚", "于小棠", "董卿卿", "萧瑟瑟", "程灵素", "袁小满", "邓小闲"];
const MALE_NAMES = ["陈默", "陆则明", "沈括", "顾长风", "江枫", "林一舟", "苏子墨", "程野", "许之衡", "白敬亭", "叶修", "何以琛", "周慕云", "孟浩然", "秦放", "罗晋", "方天择", "谢霆锋", "杜子腾", "韩子昂", "梁朝伟", "郑成功", "冯绍峰", "于谦之", "董子健", "萧敬腾", "程咬金", "袁弘", "邓超然", "陆毅然"];
const JOBS_F = ["插画师", "小学老师", "产品经理", "护士", "咖啡师", "律师", "数据分析师", "花艺师", "公务员", "新媒体运营", "建筑师", "钢琴老师"];
const JOBS_M = ["程序员", "医生", "建筑师", "金融分析师", "消防员", "摄影师", "创业者", "中学老师", "工程师", "健身教练", "律师", "咖啡馆老板"];
const PERSONALITIES = ["温柔体贴", "活泼开朗", "沉稳可靠", "幽默风趣", "文艺细腻", "直爽豪气", "慢热内敛", "阳光自信"];
const HOBBIES = ["看电影", "爬山", "做饭", "打游戏", "看书", "跑步", "摄影", "听音乐", "养猫", "旅行", "打羽毛球", "画画", "喝茶", "滑雪", "种花", "看球赛"];
const MINES = ["最讨厌对方迟到，迟到十分钟就想走", "对烟味过敏，闻到就头疼", "不接受异地恋，一天都不行", "手机里存着前任照片还没删", "周末必须睡到中午，谁叫谁翻脸", "一吵架就冷战，能冷三天"];
const HEARTS = ["其实很想早点成家，就是嘴上不说", "偷偷学了做饭，想给喜欢的人露一手", "攒了首付，就差一个一起看房的人", "表面高冷，私下是猫奴晚期", "写了一本子情书，还没送出去过", "最想要的是有人陪着吃晚饭"];

function rnd(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
function ri(min: number, max: number): number {
  return Math.floor(rnd(min, max + 1));
}
function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)] as T;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export function portraitPool(gender: Gender, age: number): string[] {
  if (age >= 42) return gender === "f" ? ["mf01", "mf02", "mf03", "mf04"] : ["mm01", "mm02", "mm03", "mm04"];
  // f11 is actually male art that slipped into the female set: it belongs
  // to the young-male pool, never to young women.
  if (gender === "f") {
    return Array.from({ length: 18 }, (_, i) => `f${String(i + 1).padStart(2, "0")}`).filter((k) => k !== "f11");
  }
  return [...Array.from({ length: 18 }, (_, i) => `m${String(i + 1).padStart(2, "0")}`), "f11"];
}

function assignPortrait(state: GameState, name: string, gender: Gender, age: number): string {
  const pool = portraitPool(gender, age);
  const used = new Set(state.clients.map((c) => c.portrait));
  const start = hashStr(name) % pool.length;
  for (let i = 0; i < pool.length; i++) {
    const candidate = pool[(start + i) % pool.length] as string;
    if (!used.has(candidate)) return candidate;
  }
  return pool[start] as string;
}

function makeClient(state: GameState, gender?: Gender): Client {
  const g: Gender = gender ?? (Math.random() < 0.5 ? "f" : "m");
  const usedNames = new Set([
    ...state.clients.map((c) => c.name),
    ...state.couples.flatMap((c) => [c.aName, c.bName]),
  ]);
  const namePool = (g === "f" ? FEMALE_NAMES : MALE_NAMES).filter((n) => !usedNames.has(n));
  const name = namePool.length ? pick(namePool) : `${g === "f" ? "林" : "陈"}小${ri(1, 99)}`;
  const mature = Math.random() < 0.14;
  const age = mature ? ri(42, 58) : ri(22, 38);
  const vip = Math.random() < 0.12;
  const income = Math.round((vip ? rnd(60, 160) : rnd(10, 70)) * (age > 35 ? 1.3 : 1));
  const height = g === "f" ? ri(155, 175) : ri(168, 190);
  const hobbies: string[] = [];
  while (hobbies.length < 3) {
    const h = pick(HOBBIES);
    if (!hobbies.includes(h)) hobbies.push(h);
  }
  const secretKind = Math.random() < 0.5 ? "mine" : "heart";
  state.seq += 1;
  return {
    id: `c${state.seq}`,
    name,
    gender: g,
    age,
    job: pick(g === "f" ? JOBS_F : JOBS_M),
    income,
    height,
    personality: pick(PERSONALITIES),
    hobbies,
    patience: ri(6, 14),
    trust: ri(45, 75),
    vip,
    portrait: assignPortrait(state, name, g, age),
    revealed: { income: false, height: false, hobbies: false, wants: false, secret: false },
    wants: {
      ageMin: Math.max(20, age - ri(2, 6)),
      ageMax: age + ri(2, 7),
      incomeMin: Math.round(income * rnd(0.5, 1.1)),
      heightMin: g === "f" ? ri(168, 182) : ri(155, 168),
    },
    secret: pick(secretKind === "mine" ? MINES : HEARTS),
    secretKind,
    wingman: 0,
    failDim: null,
    arrivedDay: state.day,
    buddyDone: false,
  };
}

function log(state: GameState, text: string, tone: LogEntry["tone"] = "info"): void {
  state.log.unshift({ day: state.day, text, tone });
  state.log = state.log.slice(0, 60);
}

function goalOptions(state: GameState): Goal[] {
  const lvl = state.level;
  return [
    { kind: "earn", label: `今日进账 ${150 + lvl * 80} 金币`, target: 150 + lvl * 80, progress: 0, rewardCoins: 80 + lvl * 30, rewardRep: 2, claimed: false },
    { kind: "match", label: "今日成功牵线 1 对", target: 1, progress: 0, rewardCoins: 60, rewardRep: 5, claimed: false },
    { kind: "chat", label: "今日聊天打听 3 次", target: 3, progress: 0, rewardCoins: 40, rewardRep: 4, claimed: false },
  ];
}

const FORTUNES: Fortune[] = [
  { kind: "thread", label: "🧵 红线签", desc: "今日介绍成功率 +8%" },
  { kind: "wealth", label: "🪙 财运签", desc: "今日介绍费 +25%" },
  { kind: "people", label: "💬 人缘签", desc: "全员耐心 +1，今日聊天信任翻倍" },
];

function fortuneOptions(): Fortune[] {
  // three distinct signs, shuffled order each morning; pick exactly one
  return [...FORTUNES].sort(() => Math.random() - 0.5);
}

function planTomorrow(state: GameState): { arrivals: number; vip: boolean } {
  const capacity = (LEVELS[state.level] ?? LEVELS[0])?.capacity ?? 8;
  const arrivals = state.clients.length < capacity - 2 ? ri(1, 2) : 1;
  const vip = Math.random() < (state.reputation >= 60 ? 0.3 : 0.15);
  return { arrivals, vip };
}

const LETTER_LINES = [
  "谢谢红娘让我们遇见，第一次见面就聊到打烊。",
  "本来以为相亲很尴尬，结果笑了一整晚，谢谢你。",
  "你挑的人太对了，我们已经约好下周去爬山。",
  "感谢牵线！他/她就是我一直想找的那种人。",
  "店猫也很可爱，下次带喜糖来店里。",
  "谢谢你没放弃我这个挑剔鬼，终于等到了。",
];

function addLetter(state: GameState, from: string, aPortrait: string, bPortrait: string, text?: string): void {
  state.seq += 1;
  state.letters.unshift({
    id: `l${state.seq}`, day: state.day, from,
    text: text ?? pick(LETTER_LINES), aPortrait, bPortrait,
  });
  state.letters = state.letters.slice(0, 40);
}

/** Fill retention-pack defaults and self-heal old saves (incl. f11). */
export function normalizeState(state: GameState): boolean {
  let changed = false;
  const fill = <K extends keyof GameState>(key: K, value: GameState[K]) => {
    if (state[key] === undefined) { state[key] = value; changed = true; }
  };
  fill("fortune", null);
  fill("fortuneChoices", null);
  fill("streak", 0);
  fill("actedToday", false);
  fill("milestonesClaimed", []);
  fill("combo", 0);
  fill("bestCombo", 0);
  fill("letters", []);
  fill("tomorrow", null);
  if (!state.fortune && !state.fortuneChoices) { state.fortuneChoices = fortuneOptions(); changed = true; }
  if (!state.tomorrow) { state.tomorrow = planTomorrow(state); changed = true; }
  // f11 self-heal: young women wearing the male f11 portrait get a fresh
  // unused female portrait; men keeping f11 is correct now.
  for (const c of state.clients) {
    if (c.gender === "f" && c.portrait === "f11") {
      c.portrait = assignPortrait(state, c.name, "f", c.age);
      changed = true;
    }
  }
  for (const b of state.buddies) {
    if (b.gender === "f") {
      if (b.aPortrait === "f11") { b.aPortrait = "f01"; changed = true; }
      if (b.bPortrait === "f11") { b.bPortrait = "f02"; changed = true; }
    }
  }
  for (const c of state.couples) {
    // couple order is unknown; only heal when the name is a known female name
    if (c.aPortrait === "f11" && FEMALE_NAMES.includes(c.aName)) { c.aPortrait = "f03"; changed = true; }
    if (c.bPortrait === "f11" && FEMALE_NAMES.includes(c.bName)) { c.bPortrait = "f04"; changed = true; }
  }
  return changed;
}

export function newGame(): GameState {
  const state: GameState = {
    version: 1,
    day: 1,
    slots: 4,
    coins: 300,
    reputation: 50,
    level: 0,
    clients: [],
    couples: [],
    buddies: [],
    goal: null,
    goalChoices: null,
    event: null,
    log: [],
    viewMode: "side",
    buddyDiscovered: false,
    catPetsToday: 0,
    catMood: 50,
    fortune: null,
    fortuneChoices: null,
    streak: 0,
    actedToday: false,
    milestonesClaimed: [],
    combo: 0,
    bestCombo: 0,
    letters: [],
    tomorrow: null,
    stats: { matched: 0, failed: 0, earned: 0, chats: 0, buddies: 0 },
    seq: 0,
  };
  for (let i = 0; i < 4; i++) state.clients.push(makeClient(state, "f"));
  for (let i = 0; i < 4; i++) state.clients.push(makeClient(state, "m"));
  state.goalChoices = goalOptions(state);
  state.fortuneChoices = fortuneOptions();
  state.tomorrow = planTomorrow(state);
  log(state, "街角小铺开张啦，红线牵起来！先抽一支今日运势签吧。", "good");
  return state;
}

// ---------- compatibility ----------

function personalityScore(a: string, b: string): number {
  const pairs: Record<string, string[]> = {
    "温柔体贴": ["沉稳可靠", "阳光自信", "幽默风趣"],
    "活泼开朗": ["幽默风趣", "阳光自信", "直爽豪气"],
    "沉稳可靠": ["温柔体贴", "慢热内敛", "文艺细腻"],
    "幽默风趣": ["活泼开朗", "温柔体贴", "直爽豪气"],
    "文艺细腻": ["慢热内敛", "沉稳可靠", "温柔体贴"],
    "直爽豪气": ["活泼开朗", "幽默风趣", "阳光自信"],
    "慢热内敛": ["文艺细腻", "温柔体贴", "沉稳可靠"],
    "阳光自信": ["活泼开朗", "温柔体贴", "直爽豪气"],
  };
  if (a === b) return 72;
  return (pairs[a] ?? []).includes(b) ? 92 : 58;
}

export function pairInfo(state: GameState, a: Client, b: Client): PairInfo {
  const sameSex = a.gender === b.gender;
  const reasons: { text: string; good: boolean }[] = [];

  // 年龄
  const ageDiff = Math.abs(a.age - b.age);
  let ageScore = clamp(100 - ageDiff * 6, 25, 100);
  const aAgeOk = b.age >= a.wants.ageMin && b.age <= a.wants.ageMax;
  const bAgeOk = a.age >= b.wants.ageMin && a.age <= b.wants.ageMax;
  if (!aAgeOk) { ageScore -= 18; reasons.push({ text: `${a.name}觉得对方年龄不太合心意`, good: false }); }
  if (!bAgeOk) { ageScore -= 18; reasons.push({ text: `${b.name}觉得对方年龄不太合心意`, good: false }); }
  if (ageDiff <= 3) reasons.push({ text: "年龄相仿，聊得来", good: true });

  // 条件（收入）
  const incRatio = Math.min(a.income, b.income) / Math.max(a.income, b.income);
  let incomeScore = clamp(45 + incRatio * 55, 30, 100);
  if (b.income < a.wants.incomeMin) { incomeScore -= 20; reasons.push({ text: `${a.name}希望对方收入再高些`, good: false }); }
  if (a.income < b.wants.incomeMin) { incomeScore -= 20; reasons.push({ text: `${b.name}希望对方收入再高些`, good: false }); }
  if (incRatio > 0.75) reasons.push({ text: "收入水平接近，消费观合拍", good: true });

  // 身高
  const tall = a.gender === "m" ? a : b;
  const short = a.gender === "m" ? b : a;
  let heightScore = 75;
  if (!sameSex) {
    const diff = tall.height - short.height;
    heightScore = diff >= 5 && diff <= 22 ? 95 : diff > 0 ? 78 : 45;
    if (diff < 0) reasons.push({ text: "身高差有点微妙", good: false });
    else if (diff >= 8 && diff <= 18) reasons.push({ text: "最萌身高差", good: true });
    if (tall.height < short.wants.heightMin) { heightScore -= 15; reasons.push({ text: `${short.name}对身高有点执念`, good: false }); }
  }

  // 性格
  const persScore = personalityScore(a.personality, b.personality);
  if (persScore >= 90) reasons.push({ text: `${a.personality} × ${b.personality}，性格互补`, good: true });
  else if (persScore <= 60) reasons.push({ text: "性格节奏不太一样", good: false });

  // 爱好
  const shared = a.hobbies.filter((h) => b.hobbies.includes(h));
  const hobbyScore = clamp(40 + shared.length * 28, 30, 100);
  if (shared.length) reasons.push({ text: `都喜欢${shared.join("、")}`, good: true });
  else reasons.push({ text: "没有共同爱好", good: false });

  // 缘分（稳定哈希，同两人结果一致）
  const fate = 35 + (hashStr(`${a.name}|${b.name}`) % 65);
  if (fate >= 85) reasons.push({ text: "月老簿上名字挨得很近", good: true });

  const dims = [
    { label: "年龄", score: Math.round(clamp(ageScore, 5, 100)) },
    { label: "条件", score: Math.round(clamp(incomeScore, 5, 100)) },
    { label: "身高", score: Math.round(clamp(heightScore, 5, 100)) },
    { label: "性格", score: persScore },
    { label: "爱好", score: hobbyScore },
    { label: "缘分", score: fate },
  ];
  let compat = Math.round(dims.reduce((s, d) => s + d.score, 0) / dims.length);

  // 失败记忆：上次栽在哪一维，这次同类短板更敏感
  for (const [self] of [[a], [b]] as const) {
    if (self.failDim) {
      const dim = dims.find((d) => d.label === self.failDim);
      if (dim && dim.score < 55) {
        compat -= 4;
        reasons.push({ text: `${self.name}上次就栽在「${self.failDim}」上，这次更敏感（−4）`, good: false });
      }
    }
  }
  compat = clamp(compat, 5, 99);

  if (sameSex) {
    // 义气契合：性格+爱好+缘分权重更高
    const chemistry = clamp(Math.round(persScore * 0.4 + hobbyScore * 0.35 + fate * 0.25), 5, 99);
    return {
      aId: a.id, bId: b.id, sameSex,
      compat: chemistry,
      dims: [
        { label: "脾气", score: persScore },
        { label: "爱好", score: hobbyScore },
        { label: "缘分", score: fate },
      ],
      reasons,
      successRate: chemistry >= 70 ? 100 : chemistry,
      fee: 30,
    };
  }

  const wingman = a.wingman + b.wingman;
  const trustAvg = (a.trust + b.trust) / 2;
  const successRate = clamp(Math.round(compat * 0.95 + (trustAvg - 60) * 0.25 + wingman), 5, 97);
  const level = LEVELS[state.level] ?? LEVELS[0];
  const fee = Math.round((60 + compat * 1.6 + (a.vip || b.vip ? 120 : 0)) * (level?.feeMul ?? 1));
  return { aId: a.id, bId: b.id, sameSex, compat, dims, reasons: reasons.slice(0, 5), successRate, fee };
}

export function allPairs(state: GameState): PairInfo[] {
  const out: PairInfo[] = [];
  for (let i = 0; i < state.clients.length; i++) {
    for (let j = i + 1; j < state.clients.length; j++) {
      const a = state.clients[i];
      const b = state.clients[j];
      if (a && b) out.push(pairInfo(state, a, b));
    }
  }
  return out;
}

// ---------- helpers ----------

function bumpGoal(state: GameState, kind: Goal["kind"], amount: number): void {
  const goal = state.goal;
  if (!goal || goal.claimed || goal.kind !== kind) return;
  goal.progress += amount;
  if (goal.progress >= goal.target) {
    goal.claimed = true;
    state.coins += goal.rewardCoins;
    state.reputation = clamp(state.reputation + goal.rewardRep, 0, 999);
    log(state, `每日目标达成「${goal.label}」，奖励 ${goal.rewardCoins} 金币、口碑 +${goal.rewardRep}`, "good");
  }
}

function spendSlot(state: GameState): boolean {
  if (state.slots <= 0) return false;
  state.slots -= 1;
  state.actedToday = true;
  return true;
}

export function chooseFortune(state: GameState, index: number): ActionResult {
  if (!state.fortuneChoices) return result("noop", "今日运势已经定啦", "明天再抽新签。", "info");
  const fortune = state.fortuneChoices[index] ?? state.fortuneChoices[0];
  if (!fortune) return result("noop", "签筒空了", "", "info");
  state.fortune = fortune;
  state.fortuneChoices = null;
  state.actedToday = true;
  if (fortune.kind === "people") {
    for (const c of state.clients) c.patience = Math.min(16, c.patience + 1);
  }
  log(state, `今日运势抽到「${fortune.label}」：${fortune.desc}`, "good");
  return result("fortune", `抽到${fortune.label}`, fortune.desc + "。三签互斥，明天重新抽。", "good");
}

function result(kind: string, title: string, body: string, tone: ActionResult["tone"], coinsDelta = 0, repDelta = 0): ActionResult {
  return { kind, title, body, tone, coinsDelta, repDelta };
}

// ---------- actions ----------

export function chooseGoal(state: GameState, index: number): ActionResult {
  if (!state.goalChoices) return result("noop", "今天的目标已经定啦", "明天再选新的吧。", "info");
  const goal = state.goalChoices[index] ?? state.goalChoices[0];
  if (!goal) return result("noop", "没有可选目标", "", "info");
  state.goal = goal;
  state.goalChoices = null;
  state.actedToday = true;
  log(state, `今日目标：${goal.label}`);
  return result("goal", "今日目标定啦", goal.label, "info");
}

export function talkClient(state: GameState, clientId: string): ActionResult {
  const client = state.clients.find((c) => c.id === clientId);
  if (!client) return result("noop", "这位客户已经不在店里了", "", "bad");
  if (!spendSlot(state)) return result("noop", "今天的时段用完啦", "推进到明天再继续接待吧。", "bad");
  state.stats.chats += 1;
  bumpGoal(state, "chat", 1);
  const trustGain = ri(3, 7) * (state.fortune?.kind === "people" ? 2 : 1);
  client.trust = clamp(client.trust + trustGain, 0, 100);
  const order: (keyof Client["revealed"])[] = ["income", "hobbies", "height", "wants", "secret"];
  const next = order.find((k) => !client.revealed[k]);
  if (!next) {
    client.patience += 1;
    return result("talk", `和${client.name}聊了聊`, "底细都摸清了，耐心 +1，信任也涨了。", "good");
  }
  client.revealed[next] = true;
  const lines: Record<keyof Client["revealed"], string> = {
    income: `${client.name}年收入约 ${client.income} 万（${client.job}）。`,
    hobbies: `${client.name}喜欢${client.hobbies.join("、")}。`,
    height: `${client.name}身高 ${client.height}cm。`,
    wants: `${client.name}想找 ${client.wants.ageMin}–${client.wants.ageMax} 岁、收入 ${client.wants.incomeMin} 万以上${client.gender === "f" ? `、身高 ${client.wants.heightMin}cm 以上` : ""}的对象。`,
    secret: client.secretKind === "mine"
      ? `聊出雷区：${client.name}${client.secret}。`
      : `聊出真心话：${client.name}${client.secret}。`,
  };
  log(state, `和${client.name}聊天打听：${lines[next]}`);
  const res = result("talk", `打听到${client.name}的底细`, lines[next], "good");
  res.aPortrait = client.portrait;
  res.aName = client.name;
  return res;
}

export function introduce(state: GameState, aId: string, bId: string, venueId: string): ActionResult {
  const a = state.clients.find((c) => c.id === aId);
  const b = state.clients.find((c) => c.id === bId);
  if (!a || !b || a.id === b.id) return result("noop", "先选两位客户", "", "bad");
  const venue = VENUES.find((v) => v.id === venueId) ?? VENUES[0];
  if (!venue) return result("noop", "场子不存在", "", "bad");
  if (state.coins < venue.cost) return result("noop", "金币不够订这个场子", `需要 ${venue.cost} 金币。`, "bad");
  if (!spendSlot(state)) return result("noop", "今天的时段用完啦", "推进到明天再介绍吧。", "bad");
  state.coins -= venue.cost;
  const info = pairInfo(state, a, b);
  const faces = { aPortrait: a.portrait, bPortrait: b.portrait, aName: a.name, bName: b.name };

  if (info.sameSex) {
    state.buddyDiscovered = true;
    const label = a.gender === "m" ? "铁哥们" : "铁姐们";
    if (info.compat >= 70 && !a.buddyDone && !b.buddyDone) {
      a.buddyDone = true;
      b.buddyDone = true;
      a.wingman += 10;
      b.wingman += 10;
      a.trust = clamp(a.trust + 8, 0, 100);
      b.trust = clamp(b.trust + 8, 0, 100);
      state.coins += 30;
      state.stats.buddies += 1;
      state.seq += 1;
      state.buddies.unshift({
        id: `b${state.seq}`, aName: a.name, bName: b.name,
        aPortrait: a.portrait, bPortrait: b.portrait, gender: a.gender,
        chemistry: info.compat, startDay: state.day, stage: 0, status: "sworn",
      });
      log(state, `${a.name}和${b.name}义气契合 ${info.compat}，当场结拜${label}！茶水费 +30 金币`, "good");
      return { ...result("buddy", `结拜${label}！`, `${a.name}和${b.name}越聊越投机，当场拜了把子。两人还留在店里，下次恋爱介绍成功率 +10%（僚机加成）。茶水费 +30 金币。`, "good", 30 - venue.cost, 0), ...faces };
    }
    a.patience = Math.max(1, a.patience - 1);
    b.patience = Math.max(1, b.patience - 1);
    log(state, `${a.name}和${b.name}聊了聊，义气契合 ${info.compat}，没到结拜的火候`, "info");
    return { ...result("buddy-fail", "聊得来，但没到结拜火候", `义气契合 ${info.compat}，需要 ≥70 才能结拜${label}。两人耐心各 −1。`, "info", -venue.cost, 0), ...faces };
  }

  const fortuneBonus = state.fortune?.kind === "thread" ? 8 : 0;
  const rate = clamp(info.successRate + venue.bonus + fortuneBonus, 3, 98);
  const roll = Math.random() * 100;
  if (roll < rate) {
    state.combo += 1;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    const comboBonus = state.combo >= 2 ? Math.min((state.combo - 1) * 20, 100) : 0;
    const wealthBonus = state.fortune?.kind === "wealth" ? Math.round(info.fee * 0.25) : 0;
    const totalFee = info.fee + comboBonus + wealthBonus;
    state.coins += totalFee;
    const repGain = info.compat >= 80 ? 6 : info.compat >= 65 ? 4 : 2;
    state.reputation = clamp(state.reputation + repGain, 0, 999);
    state.stats.matched += 1;
    state.stats.earned += totalFee;
    bumpGoal(state, "match", 1);
    bumpGoal(state, "earn", totalFee);
    state.seq += 1;
    state.couples.unshift({
      id: `p${state.seq}`, aName: a.name, bName: b.name,
      aPortrait: a.portrait, bPortrait: b.portrait,
      compat: info.compat, bond: info.compat, startDay: state.day,
      stage: 0, status: "together", fee: info.fee,
    });
    state.clients = state.clients.filter((c) => c.id !== a.id && c.id !== b.id);
    addLetter(state, `${a.name} & ${b.name}`, a.portrait, b.portrait);
    const bonusNote = [
      comboBonus ? `连击 ×${state.combo} 奖励 +${comboBonus}` : state.combo >= 2 ? "" : "再连成一对有连击奖励",
      wealthBonus ? `财运签 +${wealthBonus}` : "",
    ].filter(Boolean).join("，");
    log(state, `${a.name} ❤ ${b.name} 在${venue.name}看对眼啦！介绍费 +${totalFee} 金币，口碑 +${repGain}${state.combo >= 2 ? `，连击 ×${state.combo}` : ""}`, "good");
    return { ...result("match", state.combo >= 2 ? `牵线成功 · 连击 ×${state.combo}！` : "牵线成功！", `${a.name}和${b.name}在${venue.name}聊得火热，当场交换了联系方式。介绍费 +${totalFee} 金币${bonusNote ? `（${bonusNote}）` : ""}，口碑 +${repGain}。感谢信已收进情侣相册，满月、半年、一年记得回访。`, "good", totalFee - venue.cost, repGain), ...faces };
  }

  state.stats.failed += 1;
  const lostCombo = state.combo;
  state.combo = 0;
  const weakest = [...info.dims].sort((x, y) => x.score - y.score)[0];
  for (const c of [a, b]) {
    c.patience = Math.max(1, c.patience - 2);
    c.trust = clamp(c.trust - 6, 0, 100);
    if (weakest) c.failDim = weakest.label;
  }
  const repLoss = info.compat < 45 ? 3 : 1;
  state.reputation = clamp(state.reputation - repLoss, 0, 999);
  log(state, `${a.name}和${b.name}在${venue.name}没看对眼，口碑 −${repLoss}`, "bad");
  return { ...result("match-fail", "没看对眼…", `${a.name}和${b.name}在${venue.name}尬聊了一场。短板在「${weakest?.label ?? "缘分"}」，两人记住了这次教训，耐心各 −2，口碑 −${repLoss}${lostCombo >= 2 ? `，连击 ×${lostCombo} 中断` : ""}。换个组合再试，或先聊天打听摸清底细。`, "bad", -venue.cost, -repLoss), ...faces };
}

const FOLLOWUP_DAYS = [30, 180, 365];
const FOLLOWUP_LABELS = ["满月", "半年", "一年"];

export function dueFollowup(state: GameState, startDay: number, stage: number): boolean {
  const due = FOLLOWUP_DAYS[stage];
  return due !== undefined && state.day - startDay >= due;
}

export function claimFollowup(state: GameState, coupleId: string): ActionResult {
  const couple = state.couples.find((c) => c.id === coupleId);
  if (!couple || couple.status === "broken") return result("noop", "这对已经不在档案里了", "", "bad");
  if (!dueFollowup(state, couple.startDay, couple.stage)) return result("noop", "还没到回访时间", "", "info");
  const label = FOLLOWUP_LABELS[couple.stage] ?? "回访";
  const breakChance = clamp(38 - couple.bond * 0.35, 4, 40);
  couple.stage += 1;
  if (Math.random() * 100 < breakChance) {
    couple.status = "broken";
    const refund = Math.min(state.coins, Math.round(couple.fee * 0.4));
    state.coins -= refund;
    state.reputation = clamp(state.reputation - 5, 0, 999);
    log(state, `${couple.aName}和${couple.bName}${label}回访：已经分手了，退费 ${refund} 金币，口碑 −5`, "bad");
    return result("followup-bad", `${label}回访：分手了`, `${couple.aName}和${couple.bName}没能走下去。按规矩退费 ${refund} 金币，口碑 −5。`, "bad", -refund, -5);
  }
  const stageIdx = couple.stage - 1;
  const payout = [80, 200, 500][stageIdx] ?? 80;
  const repGain = [3, 5, 10][stageIdx] ?? 3;
  state.coins += payout;
  state.reputation = clamp(state.reputation + repGain, 0, 999);
  bumpGoal(state, "earn", payout);
  let body = `${couple.aName}和${couple.bName}感情稳定，送来锦旗和红包 +${payout} 金币，口碑 +${repGain}。`;
  if (stageIdx === 2) {
    couple.status = "married";
    body = `${couple.aName}和${couple.bName}领证啦！喜糖红包 +${payout} 金币，口碑 +${repGain}。月老殿的招牌又亮了一分。`;
  }
  addLetter(state, `${couple.aName} & ${couple.bName}`, couple.aPortrait, couple.bPortrait,
    stageIdx === 2 ? "我们领证啦！喜糖随后就到，谢谢红娘把我们牵到一起。" : `${label}啦，感情越来越好，谢谢你当初的介绍。`);
  log(state, `${couple.aName} ❤ ${couple.bName} ${label}回访圆满，红包 +${payout} 金币`, "good");
  const res = result("followup", `${label}回访圆满`, body, "good", payout, repGain);
  res.aPortrait = couple.aPortrait;
  res.bPortrait = couple.bPortrait;
  res.aName = couple.aName;
  res.bName = couple.bName;
  return res;
}

export function claimBuddyFollowup(state: GameState, buddyId: string): ActionResult {
  const buddy = state.buddies.find((b) => b.id === buddyId);
  if (!buddy || buddy.status === "drifted") return result("noop", "这对铁子已经散了", "", "bad");
  if (!dueFollowup(state, buddy.startDay, buddy.stage)) return result("noop", "还没到回访时间", "", "info");
  const label = FOLLOWUP_LABELS[buddy.stage] ?? "回访";
  buddy.stage += 1;
  if (Math.random() < 0.12) {
    buddy.status = "drifted";
    log(state, `${buddy.aName}和${buddy.bName}${label}回访：慢慢疏远了`, "bad");
    return result("buddy-followup-bad", `${label}回访：疏远了`, `${buddy.aName}和${buddy.bName}各忙各的，联系少了。`, "bad");
  }
  const payout = [40, 90, 180][buddy.stage - 1] ?? 40;
  state.coins += payout;
  state.reputation = clamp(state.reputation + 2, 0, 999);
  bumpGoal(state, "earn", payout);
  log(state, `${buddy.aName}和${buddy.bName}${label}回访：还给店里介绍了新客户，茶水钱 +${payout}`, "good");
  return result("buddy-followup", `${label}回访：铁子还铁着`, `${buddy.aName}和${buddy.bName}关系依旧，还帮店里拉了客。+${payout} 金币，口碑 +2。`, "good", payout, 2);
}

export function upgrade(state: GameState): ActionResult {
  const next = LEVELS[state.level + 1];
  if (!next) return result("noop", "已经是月老殿啦", "店面升到顶了。", "info");
  if (state.coins < next.upgradeCost) return result("noop", "金币不够升级", `升到「${next.name}」需要 ${next.upgradeCost} 金币。`, "bad");
  state.coins -= next.upgradeCost;
  state.level += 1;
  state.reputation = clamp(state.reputation + 8, 0, 999);
  log(state, `店面升级为「${next.name}」！容量 ${next.capacity} 人，介绍费 ×${next.feeMul}`, "good");
  return result("upgrade", `升级为「${next.name}」！`, `容量 ${next.capacity} 人，介绍费倍率 ×${next.feeMul}，口碑 +8。`, "good", -next.upgradeCost, 8);
}

export function petCat(state: GameState): ActionResult {
  state.catPetsToday += 1;
  state.catMood = clamp(state.catMood + ri(4, 10), 0, 100);
  const lines = [
    "店猫蹭了蹭你的手，呼噜呼噜。",
    "店猫翻出肚皮，今天心情不错。",
    "店猫叼来一根红线，放在你脚边。",
    "店猫眯着眼，尾巴尖轻轻晃。",
    "店猫跳上柜台，巡视它的江山。",
  ];
  if (state.catPetsToday === 3) {
    state.reputation = clamp(state.reputation + 1, 0, 999);
    log(state, "撸猫撸到店猫开心，路人拍照发朋友圈，口碑 +1", "good");
    return result("cat", "店猫开心啦", `${pick(lines)}路人拍了照发朋友圈，口碑 +1。`, "good", 0, 1);
  }
  return result("cat", "摸摸店猫", pick(lines), "info");
}

const EVENTS: { kind: string; title: string; body: string; choices: { label: string; hint: string }[] }[] = [
  {
    kind: "vip-visit", title: "VIP 客户登门",
    body: "一位打扮讲究的客人推门进来，说想找靠谱对象，出手大方。",
    choices: [
      { label: "亲自接待", hint: "花 60 金币备茶点，口碑 +4，来一位 VIP" },
      { label: "普通接待", hint: "不花钱，口碑 +1" },
    ],
  },
  {
    kind: "rival", title: "隔壁竞对挖人",
    body: "对面新开的婚恋所派人来店门口发传单，想挖走你的客户。",
    choices: [
      { label: "发红包稳住客户", hint: "花 80 金币，全员耐心 +2" },
      { label: "不管它", hint: "口碑 −3" },
    ],
  },
  {
    kind: "festival", title: "七夕活动日",
    body: "街口要办七夕市集，邀请你的小店摆个摊。",
    choices: [
      { label: "摆摊宣传", hint: "花 50 金币，新来 2 位客户" },
      { label: "守店", hint: "口碑 +2" },
    ],
  },
  {
    kind: "auntie", title: "热心阿姨介绍",
    body: "社区张阿姨带来她侄女的资料，说这孩子条件好得很。",
    choices: [
      { label: "收下资料", hint: "新来 1 位女客户" },
      { label: "婉拒", hint: "口碑 +1，阿姨有点失望" },
    ],
  },
  {
    kind: "rain", title: "下雨天",
    body: "窗外下起雨，店里没什么客人，店猫趴在窗边看雨。",
    choices: [
      { label: "煮壶姜茶", hint: "全员信任 +5" },
      { label: "整理档案", hint: "口碑 +2" },
    ],
  },
];

export function resolveEvent(state: GameState, choiceIndex: number): ActionResult {
  const event = state.event;
  if (!event) return result("noop", "没有待处理的小事件", "", "info");
  state.event = null;
  const capacity = (LEVELS[state.level] ?? LEVELS[0])?.capacity ?? 8;
  const addClient = (gender?: Gender, vip = false): string => {
    if (state.clients.length >= capacity) return "店里满员，新客户改天再来。";
    const c = makeClient(state, gender);
    if (vip) { c.vip = true; c.income = Math.max(c.income, ri(80, 150)); }
    state.clients.push(c);
    return `${c.name}（${c.age}岁·${c.job}）进店啦。`;
  };
  switch (event.kind) {
    case "vip-visit":
      if (choiceIndex === 0 && state.coins >= 60) {
        state.coins -= 60;
        state.reputation = clamp(state.reputation + 4, 0, 999);
        const msg = addClient(undefined, true);
        log(state, `亲自接待 VIP：${msg}`, "good");
        return result("event", "VIP 接待妥当", `${msg}口碑 +4。`, "good", -60, 4);
      }
      state.reputation = clamp(state.reputation + 1, 0, 999);
      return result("event", "普通接待", "客人坐了坐就走了，口碑 +1。", "info", 0, 1);
    case "rival":
      if (choiceIndex === 0 && state.coins >= 80) {
        state.coins -= 80;
        for (const c of state.clients) c.patience += 2;
        log(state, "发红包稳住客户，全员耐心 +2", "good");
        return result("event", "客户稳住啦", "红包一发，大家都不走了，耐心 +2。", "good", -80, 0);
      }
      state.reputation = clamp(state.reputation - 3, 0, 999);
      return result("event", "被挖走一点人气", "口碑 −3。", "bad", 0, -3);
    case "festival":
      if (choiceIndex === 0 && state.coins >= 50) {
        state.coins -= 50;
        const m1 = addClient("f");
        const m2 = addClient("m");
        log(state, `七夕摆摊：${m1}${m2}`, "good");
        return result("event", "摆摊大成功", `${m1}${m2}`, "good", -50, 0);
      }
      state.reputation = clamp(state.reputation + 2, 0, 999);
      return result("event", "守店", "口碑 +2。", "info", 0, 2);
    case "auntie":
      if (choiceIndex === 0) {
        const msg = addClient("f");
        log(state, `张阿姨介绍：${msg}`, "good");
        return result("event", "收下资料", msg, "good");
      }
      state.reputation = clamp(state.reputation + 1, 0, 999);
      return result("event", "婉拒了阿姨", "口碑 +1。", "info", 0, 1);
    case "rain":
      if (choiceIndex === 0) {
        for (const c of state.clients) c.trust = clamp(c.trust + 5, 0, 100);
        return result("event", "姜茶暖心", "全员信任 +5。", "good");
      }
      state.reputation = clamp(state.reputation + 2, 0, 999);
      return result("event", "档案整理好了", "口碑 +2。", "info", 0, 2);
    default:
      return result("event", "小事一桩", "", "info");
  }
}

const STREAK_MILESTONES = [
  { days: 3, coins: 60, rep: 2 },
  { days: 7, coins: 150, rep: 4 },
  { days: 14, coins: 320, rep: 6 },
  { days: 30, coins: 800, rep: 10 },
  { days: 60, coins: 1800, rep: 15 },
  { days: 100, coins: 3500, rep: 25 },
];

export function advanceDay(state: GameState, days: number): ActionResult {
  const notes: string[] = [];
  // operating streak: counts once per advance, only if you actually worked
  // today (jumping +30 days cannot farm it)
  if (state.actedToday) {
    state.streak += 1;
    for (const m of STREAK_MILESTONES) {
      if (state.streak >= m.days && !state.milestonesClaimed.includes(m.days)) {
        state.milestonesClaimed.push(m.days);
        state.coins += m.coins;
        state.reputation = clamp(state.reputation + m.rep, 0, 999);
        notes.push(`🔥 连续经营 ${m.days} 天里程碑！奖励 ${m.coins} 金币、口碑 +${m.rep}`);
        log(state, `连续经营 ${m.days} 天里程碑达成，奖励 ${m.coins} 金币、口碑 +${m.rep}`, "good");
      }
    }
  } else if (state.streak > 0) {
    notes.push(`昨天没开工，连续经营中断（曾连营 ${state.streak} 天）`);
    state.streak = 0;
  }
  state.actedToday = false;
  const plan = state.tomorrow;
  for (let d = 0; d < days; d++) {
    state.day += 1;
    state.slots = 4;
    state.catPetsToday = 0;
    state.catMood = clamp(state.catMood - 5, 0, 100);
    // patience decay & leaving
    const leaving = state.clients.filter((c) => c.patience <= 1);
    for (const c of leaving) {
      notes.push(`${c.name}等太久，离开了小店`);
      state.reputation = clamp(state.reputation - 2, 0, 999);
    }
    state.clients = state.clients.filter((c) => c.patience > 1);
    for (const c of state.clients) c.patience -= 1;
    // weekly rent
    if (state.day % 7 === 0) {
      const rent = 40 + state.level * 60;
      const paid = Math.min(state.coins, rent);
      state.coins -= paid;
      notes.push(`周租金 −${paid} 金币`);
    }
    // new arrivals fill toward capacity (keep gender balance-ish);
    // the first day follows yesterday's 明日预告 plan, incl. the VIP tease
    const capacity = (LEVELS[state.level] ?? LEVELS[0])?.capacity ?? 8;
    const planned = d === 0 && plan ? plan.arrivals : null;
    const arrivals = planned ?? (state.clients.length < capacity - 2 ? ri(1, 2) : state.clients.length < capacity ? 1 : 0);
    for (let i = 0; i < arrivals && state.clients.length < capacity; i++) {
      const fCount = state.clients.filter((c) => c.gender === "f").length;
      const mCount = state.clients.length - fCount;
      const gender: Gender = fCount <= mCount ? "f" : "m";
      const c = makeClient(state, Math.random() < 0.75 ? gender : undefined);
      if (d === 0 && plan?.vip && i === 0) {
        c.vip = true;
        c.income = Math.max(c.income, ri(80, 150));
        notes.push(`👑 预告中的 VIP ${c.name}（${c.age}岁·${c.job}）进店`);
      } else {
        notes.push(`${c.name}（${c.age}岁·${c.job}）进店`);
      }
      state.clients.push(c);
    }
    // goal + fortune refresh
    state.goal = null;
    state.goalChoices = goalOptions(state);
    state.fortune = null;
    state.fortuneChoices = fortuneOptions();
    // random event (only surface on the final day of a jump)
    if (d === days - 1 && !state.event && Math.random() < 0.45) {
      const ev = pick(EVENTS);
      state.event = { title: ev.title, body: ev.body, choices: ev.choices, kind: ev.kind };
    }
  }
  const dueCount =
    state.couples.filter((c) => c.status !== "broken" && dueFollowup(state, c.startDay, c.stage)).length +
    state.buddies.filter((b) => b.status !== "drifted" && dueFollowup(state, b.startDay, b.stage)).length;
  if (dueCount > 0) notes.push(`有 ${dueCount} 个回访到期，记得去情侣页领取`);
  state.tomorrow = planTomorrow(state);
  const summary = notes.length ? notes.join("；") + "。" : "平静的一天。";
  log(state, `第 ${state.day} 天：${summary}`);
  return result("advance", `来到第 ${state.day} 天`, summary, "info");
}

export function todoCount(state: GameState): number {
  let n = 0;
  n += state.couples.filter((c) => c.status !== "broken" && dueFollowup(state, c.startDay, c.stage)).length;
  n += state.buddies.filter((b) => b.status !== "drifted" && dueFollowup(state, b.startDay, b.stage)).length;
  n += state.clients.filter((c) => c.patience <= 2).length;
  if (state.event) n += 1;
  if (state.goalChoices) n += 1;
  if (state.fortuneChoices) n += 1;
  // follow-ups due tomorrow also light the dot, so you come back for them
  n += state.couples.filter((c) => c.status !== "broken" && FOLLOWUP_DAYS[c.stage] !== undefined && state.day + 1 - c.startDay === FOLLOWUP_DAYS[c.stage]).length;
  n += state.buddies.filter((b) => b.status !== "drifted" && FOLLOWUP_DAYS[b.stage] !== undefined && state.day + 1 - b.startDay === FOLLOWUP_DAYS[b.stage]).length;
  return n;
}
