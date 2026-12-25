// Core game logic for the pixel matchmaking agency. Pure functions over a
// JSON game state; actions.ts owns persistence.
import { z } from "@hatch/space-sdk";

// ---------- Schemas ----------

export const appearanceSchema = z.object({
  skin: z.string(),
  hair: z.string(),
  hairStyle: z.number().int(),
  shirt: z.string(),
  accessory: z.number().int(),
  outfit: z.number().int().default(0),
  // Body build: 0 regular, 1 slim, 2 sturdy. Default keeps old saves valid.
  build: z.number().int().default(0),
  // Index into the generated portrait pool for this gender/age band
  // (17 young women / 19 young men / 4 mature per gender; f11 is male).
  // -1 = unassigned (legacy save);
  // sanitizeState assigns one, deduped against everyone in the shop,
  // and it then stays with the person into couples/buddy archives.
  portrait: z.number().int().default(-1),
});

export const clientSchema = z.object({
  id: z.string(),
  name: z.string(),
  gender: z.enum(["男", "女"]),
  age: z.number().int(),
  job: z.string(),
  traits: z.array(z.string()),
  hobbies: z.array(z.string()),
  want: z.string(),
  dealbreaker: z.string(),
  quote: z.string(),
  patience: z.number().int(),
  maxPatience: z.number().int(),
  vip: z.boolean(),
  appearance: appearanceSchema,
  // Easter egg: sworn buddy （铁哥们/铁姐们）. Defaults keep old saves valid.
  // Hidden info: revealed 0 = 雷区/真心话 unknown, 1 = 雷区 known, 2 = 真心话 known.
  revealed: z.number().int().default(0),
  trueHeart: z.string().default(""),
  secondGen: z.boolean().default(false),
  origin: z.string().default(""),
  buddyId: z.string().nullable().default(null),
  buddyName: z.string().default(""),
  wingmanBoost: z.boolean().default(false),
  // Multi-dimensional profile (defaults + backfill keep old saves valid).
  height: z.number().int().default(0),
  income: z.number().int().default(0), // 月薪，单位 k
  education: z.string().default(""),
  family: z.string().default(""),
  hometown: z.string().default(""),
  housing: z.string().default(""),
  hasCar: z.boolean().default(false),
  schedule: z.string().default(""),
  spending: z.string().default(""),
  pet: z.string().default(""),
  habits: z.string().default(""),
  marryWhen: z.string().default(""),
  kids: z.string().default(""),
  settle: z.string().default(""),
  reqHeight: z.number().int().default(0),
  reqIncome: z.number().int().default(0),
  reqAgeLo: z.number().int().default(20),
  reqAgeHi: z.number().int().default(60),
  reqLocal: z.boolean().default(false),
  sensitiveTopic: z.string().default("income"),
  favor: z.number().int().default(50), // 客户对介绍所的信任度（不是心动）：愿意听劝、接受安排的程度
  // Chats with this client today: consecutive interrogation the same day
  // costs escalating slots/patience/trust; resets when time advances.
  talksToday: z.number().int().default(0),
  knownTopics: z.array(z.string()).default(() => []),
  commission: z
    .object({
      deadlineDay: z.number().int(),
      bounty: z.number().int(),
      text: z.string(),
      // Negotiation (once per commission): bargain raises the bounty but
      // shortens the deadline and adds a minimum compat score; rush
      // trades a much shorter deadline for a bigger bounty.
      negotiated: z.boolean().default(false),
      rush: z.boolean().default(false),
      minScore: z.number().int().default(0),
    })
    .nullable()
    .default(null),
  // Failure memory: the weakest dimension of the last failed date.
  // The client is more sensitive to the same shortcoming next time
  // (and relieved when a new partner covers it). needsRemedy gates the
  // one-shot apology / treat / priority-rematch compensation.
  lastFailDim: z.string().default(""),
  lastFailDimLabel: z.string().default(""),
  lastFailPartner: z.string().default(""),
  failCount: z.number().int().default(0),
  needsRemedy: z.boolean().default(false),
  // Priority rematch after a failed date / remedy: next romance
  // introduction costs 1 fewer slot and gets +5% success chance.
  rematchBoost: z.boolean().default(false),
});

const personSnapshotSchema = z.object({
  name: z.string(),
  gender: z.enum(["男", "女"]),
  age: z.number().int(),
  job: z.string(),
  appearance: appearanceSchema,
});

export const coupleSchema = z.object({
  id: z.string(),
  a: personSnapshotSchema,
  b: personSnapshotSchema,
  compat: z.number().int(),
  bond: z.number().int().default(50),
  feed: z.array(z.object({ day: z.number().int(), text: z.string() })).default(() => []),
  lastCareDay: z.number().int().default(0),
  matchedDay: z.number().int(),
  stage: z.number().int(), // next follow-up index 0..3 (3 = done)
  status: z.string(),
  history: z.array(
    z.object({
      day: z.number().int(),
      label: z.string(),
      text: z.string(),
      coins: z.number().int(),
      rep: z.number().int(),
    }),
  ),
});

// Easter-egg sworn buddies （铁哥们/铁姐们）: not couples, not counted as
// matchmaking successes; a small side archive that feeds back into the
// main romance line (wingman boost, referrals, best-man red packets).
export const buddySchema = z.object({
  id: z.string(),
  kind: z.enum(["铁哥们", "铁姐们"]),
  a: personSnapshotSchema,
  b: personSnapshotSchema,
  aClientId: z.string(),
  bClientId: z.string(),
  loyalty: z.number().int(),
  swornDay: z.number().int(),
  stage: z.number().int(), // next follow-up index 0..3 (3 = done)
  status: z.string(),
  atRisk: z.boolean().default(false),
  yearDone: z.boolean().default(false),
  aMatched: z.boolean().default(false),
  bMatched: z.boolean().default(false),
  history: z.array(
    z.object({
      day: z.number().int(),
      label: z.string(),
      text: z.string(),
      coins: z.number().int(),
      rep: z.number().int(),
    }),
  ),
});

export const stateSchema = z.object({
  version: z.number().int(),
  coins: z.number().int(),
  reputation: z.number().int(),
  level: z.number().int(),
  day: z.number().int(),
  clients: z.array(clientSchema),
  couples: z.array(coupleSchema),
  buddies: z.array(buddySchema).default(() => []),
  buddyDiscovered: z.boolean().default(false),
  decor: z
    .object({ yiqiHall: z.boolean(), teaCorner: z.boolean() })
    .default(() => ({ yiqiHall: false, teaCorner: false })),
  // Purchased shop renovations （许愿树/姻缘喷泉/月老雕像）: a late-game
  // coin sink that shows up in the scene. Defaults keep old saves valid.
  renovations: z.array(z.string()).default(() => []),
  staff: z.object({ eye: z.boolean(), talk: z.boolean() }).default(() => ({ eye: false, talk: false })),
  // Daily staff assignment (接待/打听/维护情侣/拉客), locked once chosen
  // for the day and cleared when time advances.
  staffAssignment: z
    .object({ eye: z.string().default(""), talk: z.string().default("") })
    .default(() => ({ eye: "", talk: "" })),
  staffAssignmentDay: z.number().int().default(0),
  // Daily goal: chosen each morning from three offers; progress only
  // counts on that day, reward claimed manually, no penalty if missed.
  dailyGoal: z
    .object({
      day: z.number().int(),
      id: z.string(),
      progress: z.number().int().default(0),
      claimed: z.boolean().default(false),
      seen: z.array(z.string()).default(() => []),
    })
    .nullable()
    .default(null),
  // Retention pack (defaults keep old saves valid): opening sign +
  // operating streak, success combo, week/month goals, matchmaker rank,
  // letters/invites collection, regular-customer storylines, staged
  // unlocks and the capped offline cat bonus.
  portraitFixV1: z.boolean().default(false),
  opening: z
    .object({
      day: z.number().int().default(0),
      signId: z.string().default(""),
      streak: z.number().int().default(0),
      bestStreak: z.number().int().default(0),
      lastOpenDay: z.number().int().default(0),
      claimedMilestones: z.array(z.number().int()).default(() => []),
    })
    .default(() => ({ day: 0, signId: "", streak: 0, bestStreak: 0, lastOpenDay: 0, claimedMilestones: [] })),
  combo: z
    .object({
      count: z.number().int().default(0),
      best: z.number().int().default(0),
      lastSuccessDay: z.number().int().default(0),
    })
    .default(() => ({ count: 0, best: 0, lastSuccessDay: 0 })),
  period: z
    .object({
      weekIndex: z.number().int().default(0),
      weekPoints: z.number().int().default(0),
      weekClaimed: z.array(z.number().int()).default(() => []),
      monthIndex: z.number().int().default(0),
      monthPoints: z.number().int().default(0),
      monthClaimed: z.array(z.number().int()).default(() => []),
    })
    .default(() => ({ weekIndex: 0, weekPoints: 0, weekClaimed: [], monthIndex: 0, monthPoints: 0, monthClaimed: [] })),
  rankSeen: z.number().int().default(0),
  pendingPromotion: z.string().default(""),
  letters: z
    .array(
      z.object({
        id: z.string(),
        coupleId: z.string().default(""),
        day: z.number().int(),
        kind: z.string(),
        title: z.string(),
        text: z.string(),
        read: z.boolean().default(false),
      }),
    )
    .default(() => []),
  blessedAnniversaries: z.array(z.string()).default(() => []),
  wallMilestones: z.array(z.number().int()).default(() => []),
  story: z
    .object({
      azhen: z.number().int().default(0),
      cat: z.number().int().default(0),
      regular: z.number().int().default(0),
      decor: z.array(z.string()).default(() => []),
    })
    .default(() => ({ azhen: 0, cat: 0, regular: 0, decor: [] })),
  unlockedSeen: z.array(z.string()).default(() => []),
  pendingUnlocks: z.array(z.string()).default(() => []),
  lastSeenAt: z.number().default(0),
  pendingOffline: z
    .object({ coins: z.number().int(), hours: z.number().int(), gross: z.number().int() })
    .nullable()
    .default(null),
  // Matchmaker active skills: per-skill ready day (cooldown), plus the
  // day-scoped buffs from 金牌话术 (next persuasion) and 月老显灵.
  skillReadyDay: z
    .object({
      eye: z.number().int().default(0),
      talk: z.number().int().default(0),
      thread: z.number().int().default(0),
      soothe: z.number().int().default(0),
    })
    .default(() => ({ eye: 0, talk: 0, thread: 0, soothe: 0 })),
  goldTongueDay: z.number().int().default(0),
  threadBoostDay: z.number().int().default(0),
  adAudience: z.string().default(""),
  adUntilDay: z.number().int().default(0),
  // Foot-traffic credit: walk-ins arrive gradually (~2/week, 3 with ads)
  // instead of the shop instantly refilling every time time advances.
  // Fractional so advancing 1 day seven times equals advancing 7 days.
  arrivalCredit: z.number().default(0),
  eventUntilDay: z.number().int().default(0),
  lastEventDay: z.number().int().default(-999),
  yearSuccesses: z.number().int().default(0),
  titles: z.array(z.string()).default(() => []),
  pendingSecondGen: z
    .array(z.object({ dueDay: z.number().int(), surname: z.string(), parents: z.string() }))
    .default(() => []),
  pendingCoupleEvent: z
    .object({
      coupleId: z.string(),
      title: z.string(),
      text: z.string(),
      choices: z.array(z.string()),
    })
    .nullable()
    .default(null),
  pendingBuddyEvent: z
    .object({
      buddyId: z.string(),
      title: z.string(),
      text: z.string(),
      choices: z.array(z.string()),
    })
    .nullable()
    .default(null),
  log: z.array(
    z.object({
      id: z.string(),
      day: z.number().int(),
      text: z.string(),
      kind: z.enum(["good", "bad", "info", "money"]),
    }),
  ),
  stats: z.object({
    attempts: z.number().int(),
    successes: z.number().int(),
    failures: z.number().int(),
    married: z.number().int(),
    babies: z.number().int(),
    breakups: z.number().int(),
    earned: z.number().int(),
    followups: z.number().int(),
    chats: z.number().int().default(0),
    datesPlanned: z.number().int().default(0),
    quarrelsResolved: z.number().int().default(0),
    eventsHeld: z.number().int().default(0),
    secondGen: z.number().int().default(0),
    buddies: z.number().int().default(0),
    bestWingman: z.number().int().default(0),
    doubleHappiness: z.number().int().default(0),
    donated: z.number().int().default(0),
    commissionsDone: z.number().int().default(0),
    premiumSold: z.number().int().default(0),
    clientsLeft: z.number().int().default(0),
    goalsDone: z.number().int().default(0),
    skillsUsed: z.number().int().default(0),
    negotiations: z.number().int().default(0),
    rescues: z.number().int().default(0),
    remedies: z.number().int().default(0),
    signsDrawn: z.number().int().default(0),
    lettersReceived: z.number().int().default(0),
    blessings: z.number().int().default(0),
    storyChoices: z.number().int().default(0),
    offlineEarned: z.number().int().default(0),
    periodClaims: z.number().int().default(0),
  }),
  triedPairs: z.array(z.string()),
  pendingEvent: z
    .object({
      id: z.string(),
      title: z.string(),
      text: z.string(),
      choices: z.array(z.string()),
    })
    .nullable(),
  // Reception slots left today （上午/下午/傍晚/晚上 +1 per staff member).
  // Talking, introducing and follow-ups spend them; advancing refills.
  slotsLeft: z.number().int().default(4),
  pricing: z.string().default("standard"),
  pendingDateEvent: z
    .object({
      aId: z.string(),
      bId: z.string(),
      planId: z.string(),
      pkg: z.string(),
      topic: z.string(),
      gift: z.string(),
      persuade: z.boolean(),
      // Compat penalty carried through the incident (persuaded pairs date
      // at -8); without this the penalty vanished whenever an incident hit.
      penalty: z.number().int().default(0),
      title: z.string(),
      text: z.string(),
      choices: z.array(z.string()),
      // Three-stage date: 1 opening topic, 2 incident, 3 closing assist,
      // 4 failure rescue (one chance to salvage or rematch).
      stage: z.number().int().default(2),
      modifier: z.number().int().default(0),
      notes: z.array(z.string()).default(() => []),
      choiceHints: z.array(z.string()).default(() => []),
      choiceTones: z.array(z.string()).default(() => []),
      // Upfront agency cost already deducted before a rescue reroll, so
      // salvaging never charges the gift/subsidy twice.
      paidCost: z.number().int().default(0),
      counted: z.boolean().default(false),
      wingmanUsed: z.boolean().default(false),
      rematchUsed: z.boolean().default(false),
    })
    .nullable()
    .default(null),
  hasCat: z.boolean(),
  // Recently shown copy keys ("success:3" etc.) so lines, feed posts,
  // quarrels, date incidents and events don't repeat back-to-back.
  recentLines: z.array(z.string()).default(() => []),
  seq: z.number().int(),
});

export type GameState = z.infer<typeof stateSchema>;
export type Client = z.infer<typeof clientSchema>;
export type Couple = z.infer<typeof coupleSchema>;
export type Buddy = z.infer<typeof buddySchema>;

export const pairSchema = z.object({
  a: z.string(),
  b: z.string(),
  // "romance" = main-line 男/女 pair; "buddy" = same-gender easter egg.
  // For an undiscovered buddy pair, score/reasons are withheld (0 / [])
  // so the panel can only show "？？？".
  kind: z.enum(["romance", "buddy"]),
  score: z.number().int(),
  reasons: z.array(z.string()),
  tried: z.boolean(),
  approx: z.boolean().optional(),
  // Uncertainty interval for the shown score while info is missing;
  // lo === hi === score once everything decisive is known.
  lo: z.number().int().default(0),
  hi: z.number().int().default(0),
  dims: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        score: z.number().int(),
        reasons: z.array(z.string()),
        lo: z.number().int().default(0),
        hi: z.number().int().default(0),
      }),
    )
    .default(() => []),
  blocks: z.array(z.string()).default(() => []),
  payer: z.string().default(""),
  fee: z.number().int().default(0),
});

export const envelopeSchema = z.object({
  state: stateSchema,
  pairs: z.array(pairSchema),
  notice: z
    .object({
      title: z.string(),
      text: z.string(),
      kind: z.enum(["good", "bad", "info", "money"]),
      coins: z.number().int(),
      rep: z.number().int(),
      fx: z.enum(["hearts", "rain", "cups", "tea", "sparkle", "combo", "rank", "letter", "none"]).optional(),
    })
    .nullable(),
  hint: z
    .object({ a: z.string(), b: z.string(), score: z.number().int() })
    .nullable(),
  // Today's three daily-goal offers (server-computed from shop context
  // so the client never offers a goal the server would reject).
  goalOffers: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        icon: z.string(),
        desc: z.string(),
        target: z.number().int(),
        rewardCoins: z.number().int(),
        rewardRep: z.number().int(),
      }),
    )
    .default(() => []),
  // Today's three opening-sign offers (seeded by day, mutually exclusive).
  signOffers: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        icon: z.string(),
        upside: z.string(),
        downside: z.string(),
      }),
    )
    .default(() => []),
  // Honest tomorrow preview: deterministic deadlines plus arrival odds.
  tomorrowPreview: z
    .object({
      day: z.number().int(),
      lines: z.array(z.string()).default(() => []),
      arrivalChance: z.number().int().default(0),
      vipChance: z.number().int().default(0),
    })
    .default(() => ({ day: 2, lines: [], arrivalChance: 0, vipChance: 0 })),
});

export type Envelope = z.infer<typeof envelopeSchema>;

// ---------- Static data ----------

export const LEVELS = [
  { level: 1, name: "街角小店", capacity: 6, rewardMul: 1, cost: 0, repReq: 0, rent: 60 },
  { level: 2, name: "温馨小屋", capacity: 7, rewardMul: 1.25, cost: 400, repReq: 15, rent: 90 },
  { level: 3, name: "红娘工作室", capacity: 8, rewardMul: 1.5, cost: 1000, repReq: 30, rent: 140 },
  { level: 4, name: "金牌介绍所", capacity: 9, rewardMul: 1.8, cost: 2200, repReq: 55, rent: 220 },
  { level: 5, name: "月老殿", capacity: 10, rewardMul: 2.2, cost: 4500, repReq: 90, rent: 350 },
] as const;

export function levelInfo(level: number) {
  return LEVELS[Math.min(Math.max(level, 1), LEVELS.length) - 1] ?? LEVELS[0];
}

export const FOLLOWUP_DAYS = [30, 180, 365];
export const FOLLOWUP_LABELS = ["满月回访", "半年回访", "一年后回访"];

// 约会策划: the player picks a date plan before introducing a romance pair.
export const DATE_PLANS = [
  { id: "cafe", name: "咖啡馆", icon: "☕", cost: 20, feeMul: 1, desc: "稳妥不出错，谁都适用 +4（约会费客户付）" },
  { id: "park", name: "公园野餐", icon: "🧺", cost: 10, feeMul: 0.95, desc: "爱徒步/露营/种花的 +10，夜猫子 -6" },
  { id: "escape", name: "密室逃脱", icon: "🔐", cost: 40, feeMul: 1.15, desc: "活泼/幽默 +12，沉稳/文艺怕吵 -10" },
  { id: "corner", name: "相亲角", icon: "👵", cost: 0, feeMul: 0.9, desc: "免费，家长围观：32岁以上 +8，独立性格 -8" },
] as const;
export type DatePlanId = (typeof DATE_PLANS)[number]["id"];

export function planBonus(planId: string, a: Client, b: Client): number {
  const both = [a, b];
  if (planId === "park") {
    let v = 2;
    if (both.some((c) => c.hobbies.some((h) => ["徒步", "露营", "种花", "跑步"].includes(h)))) v += 8;
    if (both.some((c) => c.traits.includes("夜猫子"))) v -= 6;
    return v;
  }
  if (planId === "escape") {
    let v = 0;
    if (both.some((c) => c.traits.some((t) => ["活泼", "幽默"].includes(t)))) v += 12;
    if (both.some((c) => c.traits.some((t) => ["沉稳", "文艺"].includes(t)))) v -= 10;
    return v;
  }
  if (planId === "corner") {
    let v = 0;
    if (both.some((c) => c.age >= 32)) v += 8;
    if (both.some((c) => c.traits.includes("独立"))) v -= 8;
    return v;
  }
  return 4; // cafe
}

export const STAFF = {
  eye: { name: "眼光型红娘·阿珍", cost: 600, salary: 80, desc: "看人准：雷区不用打听也看得出，月老提示免费，介绍费 +10%，每天多 1 个接待时段" },
  talk: { name: "口才型红娘·大刘", cost: 800, salary: 100, desc: "能说会道：介绍成功率 +5%，回访口碑 +1，每天多 1 个接待时段" },
} as const;

export const AD_AUDIENCES = [
  { id: "young", name: "年轻白领", icon: "💼", desc: "30 天内新客户偏年轻，VIP 更多" },
  { id: "senior", name: "夕阳红专场", icon: "🌇", desc: "30 天内新客户偏年长、耐心足、性格沉稳温柔" },
  { id: "coder", name: "程序员专场", icon: "💻", desc: "30 天内新客户多是程序员/工程师/电竞选手" },
] as const;
export const AD_COST = 150;

export const EVENT_THEMES = [
  { id: "fair", name: "周末相亲大会", icon: "🎪", desc: "立刻迎来 2 位新客户，一周内介绍成功率 +5%" },
  { id: "senior", name: "夕阳红专场", icon: "🌇", desc: "迎来 2 位年长客户，一周内介绍成功率 +5%" },
  { id: "coder", name: "程序员专场", icon: "💻", desc: "迎来 2 位程序员圈客户，一周内介绍成功率 +5%" },
  { id: "qixi", name: "浪漫专场", icon: "🌹", desc: "迎来 2 位浪漫型客户，一周内介绍成功率 +5%" },
] as const;
export const EVENT_COST = 120;

// 店面装修：后期金币的去处。纯装饰 + 一点口碑，买了就摆进场景里。
export const RENOVATIONS = [
  { id: "tree", name: "红线许愿树", icon: "🌳", cost: 2000, rep: 5, desc: "挂满红绳和心愿牌，客户进店先许愿" },
  { id: "fountain", name: "姻缘喷泉", icon: "⛲", cost: 6000, rep: 10, desc: "往喷泉里投硬币许愿，成了街坊打卡点" },
  { id: "statue", name: "月老雕像", icon: "🏮", cost: 15000, rep: 20, desc: "镇店之宝，红线从雕像手里牵向全店" },
] as const;

// ---------- Player agency: daily goals / skills / staff roles ----------
// Daily goal: pick one of three each morning to set the day's direction.
// Modest rewards, no penalty for missing — it steers, it doesn't punish.
export const DAILY_GOALS = [
  { id: "match1", name: "冲业绩", icon: "💘", desc: "今天成功撮合 1 对", target: 1, rewardCoins: 80, rewardRep: 0 },
  { id: "earn300", name: "进账三百", icon: "🪙", desc: "今天撮合到账累计 300 金币（介绍费+赏金）", target: 300, rewardCoins: 0, rewardRep: 3 },
  { id: "chat2", name: "摸清底细", icon: "💬", desc: "今天打听 2 位不同客户的关键信息", target: 2, rewardCoins: 50, rewardRep: 0 },
  { id: "commission1", name: "清委托", icon: "📋", desc: "今天完成 1 单限时委托", target: 1, rewardCoins: 0, rewardRep: 4 },
  { id: "negotiate1", name: "谈判高手", icon: "🤝", desc: "今天谈成 1 次委托谈判（议价或加急）", target: 1, rewardCoins: 40, rewardRep: 0 },
  { id: "rescue1", name: "救急安抚", icon: "🫂", desc: "安抚/补偿 1 位耐心≤7 天或刚失败的客户，或把 TA 撮合成功", target: 1, rewardCoins: 60, rewardRep: 0 },
  { id: "followup1", name: "维护口碑", icon: "💌", desc: "今天处理 1 次回访或关怀 1 对情侣", target: 1, rewardCoins: 60, rewardRep: 0 },
] as const;
export type DailyGoalId = (typeof DAILY_GOALS)[number]["id"];

// Matchmaker active skills: slot cost + cooldown, timed by the player.
export const SKILLS = [
  { id: "eye", name: "火眼金睛", icon: "👁️", slots: 1, coins: 30, cooldown: 4, target: true, desc: "看穿一位客户全部关键信息（收入/家庭/生活/婚恋观/雷区真心话），不耗耐心信任" },
  { id: "talk", name: "金牌话术", icon: "🗣️", slots: 1, coins: 0, cooldown: 3, target: false, desc: "今天下一次劝说成功率 +30%（劝硬性条件不满足的组合时用）" },
  { id: "thread", name: "月老显灵", icon: "🏮", slots: 1, coins: 40, cooldown: 5, target: false, desc: "今天所有恋爱介绍成功率 +8%" },
  { id: "soothe", name: "安抚人心", icon: "🍵", slots: 1, coins: 0, cooldown: 2, target: true, desc: "一位客户耐心 +5 天、信任 +12" },
] as const;
export type SkillId = (typeof SKILLS)[number]["id"];

// Staff daily assignment roles; locked once chosen, cleared tomorrow.
export const STAFF_ROLES = [
  { id: "reception", name: "接待", icon: "🛎️", desc: "今天立刻多 1 个接待时段" },
  { id: "scout", name: "打听", icon: "🔍", desc: "今天聊天打听耐心消耗 -1，敏感话题信任损失减半" },
  { id: "couples", name: "维护情侣", icon: "💌", desc: "今天关怀/劝和羁绊多 +6，回访口碑 +1" },
  { id: "recruit", name: "拉客", icon: "📣", desc: "推进时间时客流进度 +0.5，新客户来得更快" },
] as const;


// ---------- Retention pack: opening sign / streak / combo / periods / rank ----------
// Opening sign: three seeded offers each morning, pick one, the other
// two are gone for the day. Every sign trades one edge for one cost, so
// the right pick depends on today's plan (push matches, earn, chat,
// recruit) instead of being a free daily handout.
export const SIGNS = [
  { id: "redThread", name: "红线签", icon: "🧵", upside: "今日恋爱介绍成功率 +4%", downside: "介绍费 -8%（缘分优先，少赚一点）" },
  { id: "gold", name: "金玉签", icon: "🪙", upside: "今日介绍费 +15%", downside: "介绍成功率 -3%（要价高，客户更挑）" },
  { id: "insight", name: "明镜签", icon: "🪞", upside: "月老提示免费，技能冷却各 -1 天", downside: "介绍成功率 -2%（光研究人，少了点冲劲）" },
  { id: "trust", name: "知心签", icon: "🍵", upside: "聊天耐心消耗 -1，信任涨得更多、掉得更少", downside: "介绍费 -8%（慢工出细活）" },
  { id: "welcome", name: "迎客签", icon: "🚪", upside: "客流进度 +0.5，新客户来得更快", downside: "店里客户耐心各 -1（忙着招呼门口，冷落了屋里；最低留 1 天）" },
  { id: "calm", name: "安心签", icon: "🕯️", upside: "店里客户耐心各 +2 天", downside: "请大家喝茶安抚，你出 20 金币" },
] as const;
export type SignId = (typeof SIGNS)[number]["id"];

export const STREAK_MILESTONES = [
  { at: 3, coins: 60, rep: 0, label: "连营 3 天" },
  { at: 7, coins: 150, rep: 1, label: "连营一周" },
  { at: 14, coins: 300, rep: 2, label: "连营两周" },
  { at: 30, coins: 700, rep: 4, label: "连营一月" },
  { at: 60, coins: 1500, rep: 8, label: "连营两月" },
  { at: 100, coins: 3000, rep: 15, label: "连营百日" },
] as const;

// Week/month goals share one points pool per period: success +3,
// commission +2, follow-up / daily goal / story / blessing +1. Three
// tiers each; claim manually, achieved-but-unclaimed auto-pays when
// the period rolls over so progress never evaporates.
export const WEEK_TIERS = [
  { points: 6, coins: 40, rep: 0 },
  { points: 12, coins: 100, rep: 1 },
  { points: 18, coins: 220, rep: 2 },
] as const;
export const MONTH_TIERS = [
  { points: 24, coins: 200, rep: 1 },
  { points: 48, coins: 500, rep: 3 },
  { points: 72, coins: 1000, rep: 6 },
] as const;

// Matchmaker rank ladder: score = reputation + successes*3 + married*8.
// Passive fee/success edges are small and capped, so rank rewards a
// long career without snowballing the economy.
export const RANKS = [
  { name: "学徒红娘", icon: "🌱", at: 0, feeMul: 1, successAdj: 0 },
  { name: "入门红娘", icon: "🧧", at: 20, feeMul: 1.02, successAdj: 0 },
  { name: "熟手红娘", icon: "🏮", at: 50, feeMul: 1.04, successAdj: 0.01 },
  { name: "金牌红娘", icon: "🥇", at: 100, feeMul: 1.06, successAdj: 0.01 },
  { name: "王牌红娘", icon: "👑", at: 180, feeMul: 1.08, successAdj: 0.02 },
  { name: "月老传人", icon: "🌙", at: 300, feeMul: 1.1, successAdj: 0.02 },
  { name: "红线宗师", icon: "🧵", at: 500, feeMul: 1.12, successAdj: 0.03 },
] as const;

export function rankScore(state: GameState): number {
  return state.reputation + state.stats.successes * 3 + state.stats.married * 8;
}
export function rankOf(state: GameState): (typeof RANKS)[number] & { index: number; score: number } {
  const score = rankScore(state);
  let index = 0;
  RANKS.forEach((r, i) => {
    if (score >= r.at) index = i;
  });
  return { ...(RANKS[index] ?? RANKS[0]), index, score };
}

export function activeSign(state: GameState): (typeof SIGNS)[number] | null {
  if (state.opening.day !== state.day) return null;
  return SIGNS.find((x) => x.id === state.opening.signId) ?? null;
}
export function signFeeMul(state: GameState): number {
  const sign = activeSign(state);
  if (!sign) return 1;
  if (sign.id === "gold") return 1.15;
  if (sign.id === "redThread" || sign.id === "trust") return 0.92;
  return 1;
}
export function signSuccessAdj(state: GameState): number {
  const sign = activeSign(state);
  if (!sign) return 0;
  if (sign.id === "redThread") return 0.04;
  if (sign.id === "gold") return -0.03;
  if (sign.id === "insight") return -0.02;
  return 0;
}
// Combo bonus for the NEXT success at the given new count: capped so a
// hot streak is a treat, not a money printer.
export function comboBonusFor(newCount: number): { coins: number; rep: number } {
  if (newCount < 2) return { coins: 0, rep: 0 };
  return {
    coins: Math.min(60, (newCount - 1) * 15),
    rep: newCount === 3 || newCount % 5 === 0 ? 1 : 0,
  };
}

const SURNAMES = ["林", "陈", "王", "李", "张", "刘", "杨", "黄", "周", "吴", "徐", "孙", "胡", "朱", "高", "罗", "梁", "宋", "郑", "谢", "韩", "唐", "冯", "董", "萧", "程", "曹", "袁", "邓", "许"];
const FEMALE_GIVEN = ["小雨", "子涵", "欣怡", "梦琪", "晓彤", "佳宁", "思远", "可欣", "一诺", "诗涵", "雨桐", "嘉怡", "若曦", "心怡", "婉婷", "雪儿", "月月", "甜甜", "阿珍", "小满", "青青", "桃桃", "圆圆", "朵朵", "安安", "乐乐", "苗苗", "晶晶", "玲玲", "芳芳", "娜娜", "静静", "敏敏", "慧慧", "珊珊", "莉莉", "娟娟", "燕燕", "萍萍", "梅梅", "清欢", "知夏", "晚晴", "星遥", "念慈", "听澜", "南栀"];
const MALE_GIVEN = ["子轩", "浩然", "宇航", "天佑", "俊杰", "明轩", "子豪", "伟强", "建国", "大壮", "阿强", "小明", "志强", "文博", "嘉豪", "天宇", "子睿", "浩宇", "一鸣", "石头", "铁柱", "阿杰", "大海", "小峰", "阿斌", "阿涛", "阿磊", "阿鹏", "阿超", "阿亮", "阿勇", "阿军", "阿华", "阿东", "阿南", "阿西", "阿北", "阿光", "阿辉", "阿波", "景行", "临渊", "既白", "长安", "怀瑾", "望舒", "子瞻", "云舟"];

const JOBS = [
  "程序员", "教师", "护士", "厨师", "设计师", "销售", "公务员", "摄影师",
  "健身教练", "作家", "工程师", "花店老板", "咖啡师", "律师", "兽医",
  "舞者", "外卖员", "主播", "农民", "猫咖店长", "广场舞领队", "宇航员培训生",
  "魔术师", "电竞选手", "中医师", "消防员", "图书管理员", "烘焙师", "建筑师", "心理咨询师", "运动员", "飞行员",
  "宠物美容师", "非遗传承人",
];

const TRAITS = ["温柔", "活泼", "理性", "浪漫", "幽默", "沉稳", "文艺", "直爽", "黏人", "独立", "吃货", "夜猫子"];
const COMPLEMENTS: Record<string, string[]> = {
  温柔: ["直爽", "活泼"],
  活泼: ["沉稳", "温柔"],
  理性: ["浪漫", "活泼"],
  浪漫: ["理性", "文艺"],
  幽默: ["文艺", "沉稳"],
  沉稳: ["活泼", "幽默"],
  文艺: ["幽默", "浪漫"],
  直爽: ["温柔", "沉稳"],
  黏人: ["温柔", "浪漫"],
  独立: ["理性", "沉稳"],
  吃货: ["吃货", "幽默"],
  夜猫子: ["夜猫子", "文艺"],
};

const HOBBIES = [
  "做饭", "徒步", "看电影", "打游戏", "养猫", "健身", "摄影", "跳舞",
  "钓鱼", "烘焙", "追剧", "露营", "弹琴", "跑步", "看书", "种花",
  "下棋", "游泳", "逛夜市", "拼乐高",
];

const QUOTES = [
  "我妈说再不找对象，就把我房间改成麻将室。",
  "要求不高，能陪我吃遍夜市就行。",
  "相亲三次了，红娘你可得给力点。",
  "我有房有车，就差一个愿意一起还贷的人。",
  "别看我这样，我做饭可好吃了。",
  "希望对方别嫌我话多，我这是热情。",
  "单身久了，看楼下遛狗的大爷都眉清目秀。",
  "我带了户口本，诚意满满。",
  "找个能一起躺平看星星的人。",
  "我家猫说我该谈恋爱了，它想有个铲屎官二号。",
  "工资上交，家务全包，就差你点头。",
  "我不抽烟不喝酒，就爱熬夜打游戏。",
  "缘分这事，急不来，但我妈急。",
  "希望他/她笑点低一点，我的冷笑话才有市场。",
  "我已经想好孩子叫什么了，就差另一半。",
  "相亲角的大爷大妈都认识我了，救救我。",
  "我朋友圈都官宣两轮了，我还在第一轮。",
  "找对象这事，我比找工作还认真，简历都改了八版。",
  "希望对方能接受我周末睡到自然醒，人生苦短。",
  "我养的绿植都脱单了（它分盆了），我还没有。",
  "别的不求，能一起去菜市场砍价的就行。",
  "我已经把婚礼歌单都建好了，就差新郎/新娘。",
  "相亲对象问我年薪，我说感情不能用钱衡量，然后他/她走了。",
  "我妈给我织的毛衣都织到孙子那辈了。",
  "单身税我交了，对象什么时候发？",
  "希望找个能陪我把国产剧追完的人，不许剧透。",
  "我把相亲当面试，结果每次都是我被刷。",
  "家里催得紧，我都快把红娘当亲戚走了。",
  "不求大富大贵，能一起把日子过热乎就行。",
  "我周末不是在相亲，就是在去相亲的路上。",
  "希望对方别嫌我朋友多，我的局都带家属名额。",
  "我已经练好了见家长的话术，就差个家长。",
  "找个能陪我早起吃早餐的人，夜宵局我也行。",
  "我妈说我眼光高，我说我只是想找个聊得来的。",
  "单身的快乐我懂完了，现在想懂懂两个人的快乐。",
  "希望他/她喜欢小动物，我家阳台快成动物园了。",
  "我不怕晚，就怕凑合。红娘，咱宁缺毋滥。",
  "相亲资料写得再好，不如见面聊十分钟。",
  "我把择偶标准写成文档了，红娘你帮我把把关，别太离谱就行。",
  "家里说今年再不带人回家，年夜饭就让我坐小孩那桌。",
  "我会修水管会换灯泡，就差一个夸我厉害的人。",
  "相亲相到前同事的表哥，这圈子小得让人害怕。",
  "不求轰轰烈烈，能一起逛超市不吵架就是幸福。",
  "我存了三年的旅行基金，就等一个人陪我花。",
  "我妈已经把我照片发到家族群里征婚了，救命。",
  "希望对方别嫌我追星，我的爱豆和对象可以共存。",
  "我把房贷算得明明白白，就差个一起还的人。",
  "单身久了，火锅都只敢点鸳鸯锅，怕辣的没人分担。",
  "我练了三个月厨艺，红娘你给我个展示的机会。",
  "找个能接受我周末去钓鱼的人，鱼归你，人归我。",
  "我家狗都找到对象了，我还在排队。",
  "希望他/她别介意我话少，我心里话很多，就是嘴笨。",
  "相亲角的阿姨说我面相旺夫/旺妻，红娘你看着办。",
];

// Appearance palettes are curated so random combinations stay handsome:
// healthy skin tones, natural hair colours (fashion tints are rare and
// muted), and a Morandi / cream / dusty outfit palette that never clashes.
const SKINS = ["#ffe7ca", "#ffe4c8", "#ffe4c8", "#f7d3a6", "#f0c491", "#e5ac76", "#dda06e"];
const HAIRS_NATURAL = ["#2e2019", "#2e2019", "#3d2b23", "#4a3220", "#4a3220", "#5d4030", "#7c4f2c", "#9c6a3d"];
const HAIRS_FASHION = ["#8f4438", "#6e4a56", "#7a5a6e", "#9c6a3d"];
// Gendered outfit palettes: hers fashionable (rose, wine, sage, denim,
// camel, cream), his deep and masculine (navy, charcoal, burgundy,
// olive, slate) — never pastel pink on him.
const SHIRTS_F = [
  "#d14d6e", "#e2607f", "#8a3b4d", "#d98d6f", "#e3b959", "#7ba889",
  "#6fae9c", "#7ea6c9", "#9a86c8", "#b08968", "#e5b7c2", "#93b48c",
  "#f0e2cc", "#5d4a56", "#3f5a52", "#2f4356", "#c44a63", "#a85d68",
];
const SHIRTS_M = [
  "#2f4356", "#243447", "#3a3f4a", "#5d2f3a", "#8a3b4d", "#3f5a52",
  "#4a4238", "#6b3a2e", "#54486b", "#37424f", "#8d99ae", "#b08968",
  "#7ea6c9", "#f0e2cc", "#5d4a56",
];

const FORTUNES: { trait: string; text: string }[] = [
  { trait: "温柔", text: "今日宜温柔，温柔的人桃花运旺" },
  { trait: "幽默", text: "今日宜说笑话，幽默的人最受欢迎" },
  { trait: "浪漫", text: "今日宜浪漫，月老在天上撒花瓣" },
  { trait: "活泼", text: "今日宜热闹，活泼的人自带光环" },
  { trait: "沉稳", text: "今日宜靠谱，沉稳的人值得托付" },
  { trait: "文艺", text: "今日宜文艺，诗和远方都在招手" },
  { trait: "吃货", text: "今日宜干饭，吃货的缘分在饭桌上" },
  { trait: "直爽", text: "今日宜直球，直爽的人不绕弯子" },
];

export function fortuneOf(day: number): { trait: string; text: string; crooked: boolean } {
  // Occasional crooked-red-thread day: the easter egg's only public clue.
  if (Math.abs(day) % 11 === 5) {
    return { trait: "", text: "今日红线有点歪……月老自己都说不清歪去哪了（义气契合度 +10）", crooked: true };
  }
  const f = FORTUNES[Math.abs(day) % FORTUNES.length] ?? FORTUNES[0]!;
  return { ...f, crooked: false };
}

export function festivalOf(day: number): { name: string; icon: string } | null {
  const doy = ((day - 1) % 365) + 1;
  if (doy <= 7) return { name: "春节", icon: "🧧" };
  if (doy >= 42 && doy <= 48) return { name: "情人节", icon: "💝" };
  if (doy >= 214 && doy <= 220) return { name: "七夕", icon: "🌌" };
  if (doy >= 255 && doy <= 261) return { name: "中秋", icon: "🌕" };
  if (doy >= 356) return { name: "圣诞", icon: "🎄" };
  return null;
}

// ---------- Helpers ----------

function rand<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)] ?? arr[0]!;
}

function pickN<T>(arr: readonly T[], n: number): T[] {
  const copy = [...arr];
  const out: T[] = [];
  while (out.length < n && copy.length > 0) {
    const idx = Math.floor(Math.random() * copy.length);
    const [item] = copy.splice(idx, 1);
    if (item !== undefined) out.push(item);
  }
  return out;
}

// Pick from a copy pool avoiding the last few shown from that pool
// (recorded in the save), so long sessions don't hear the same line
// twice in a row. Falls back to the full pool when it is tiny.
export function pickFresh<T>(state: GameState, pool: readonly T[], tag: string): T {
  const recent = new Set(
    state.recentLines.filter((k) => k.startsWith(`${tag}:`)).map((k) => Number(k.slice(tag.length + 1))),
  );
  const freshIdx = pool.map((_, i) => i).filter((i) => !recent.has(i));
  const idx = freshIdx.length > 0 ? rand(freshIdx) : Math.floor(Math.random() * pool.length);
  const keep = Math.max(0, Math.min(pool.length - 1, 8));
  state.recentLines = [
    ...state.recentLines.filter((k) => !k.startsWith(`${tag}:`)),
    ...[...recent].slice(-Math.max(0, keep - 1)).map((i) => `${tag}:${i}`),
    `${tag}:${idx}`,
  ].slice(-48);
  return pool[idx] ?? pool[0]!;
}

function nextId(state: GameState, prefix: string): string {
  state.seq += 1;
  return `${prefix}${state.seq}`;
}

export function addLog(state: GameState, text: string, kind: "good" | "bad" | "info" | "money") {
  state.log.unshift({ id: nextId(state, "log"), day: state.day, text, kind });
  state.log = state.log.slice(0, 80);
}


// ---------- Reception slots & patience ----------
// The player has a finite working day: 4 reception slots （上午/下午/
// 傍晚/晚上）, +1 per staff member. Chatting, arranging introductions
// and handling follow-ups spend slots; when they run out the only way
// forward is tomorrow, while every client's patience ticks down,
// commissions expire and rent approaches. That opportunity cost is
// what makes "interrogate everyone about everything" a losing plan.
export function maxSlots(state: GameState): number {
  return 4 + (state.staff.eye ? 1 : 0) + (state.staff.talk ? 1 : 0);
}

export function spendSlots(state: GameState, cost: number, what: string): void {
  if (state.slotsLeft < cost) {
    throw new Error(
      `今天接待时段不够了（还剩 ${state.slotsLeft} 个，${what}需要 ${cost} 个）。推进到明天，时段回满再接待——但客户的耐心也会少一天。`,
    );
  }
  state.slotsLeft -= cost;
}

// Patience hitting zero is a real loss: the client walks out and the
// shop's reputation takes the hit (VIPs hurt more).
export function patienceLeavers(
  state: GameState,
  people: Client[],
): { text: string; repLoss: number } {
  const leavers = people.filter((c) => c.patience <= 0 && state.clients.some((x) => x.id === c.id));
  if (leavers.length === 0) return { text: "", repLoss: 0 };
  let repLoss = 0;
  for (const c of leavers) {
    repLoss += c.vip ? 2 : 1;
    state.stats.clientsLeft += 1;
    addLog(state, `😤 ${c.name} 耐心耗尽，起身离店了，口碑 -${c.vip ? 2 : 1}`, "bad");
  }
  state.clients = state.clients.filter((c) => !leavers.some((x) => x.id === c.id));
  state.reputation = Math.max(0, state.reputation - repLoss);
  return {
    text: ` ${leavers.map((c) => c.name).join("、")} 耐心耗尽离店了，口碑 -${repLoss}。`,
    repLoss,
  };
}

// ---------- Daily goal / staff assignment helpers ----------

export function staffRoleActive(state: GameState, role: string): boolean {
  if (state.staffAssignmentDay !== state.day) return false;
  return (
    (state.staff.eye && state.staffAssignment.eye === role) ||
    (state.staff.talk && state.staffAssignment.talk === role)
  );
}

export function dailyGoalOffers(state: GameState) {
  if (state.dailyGoal && state.dailyGoal.day === state.day) return [];
  const candidates: string[] = ["match1", "earn300", "chat2"];
  if (state.clients.some((c) => c.commission)) candidates.push("commission1");
  if (state.clients.some((c) => c.commission && !c.commission.negotiated)) candidates.push("negotiate1");
  if (state.clients.some((c) => c.patience <= 7 || c.needsRemedy)) candidates.push("rescue1");
  if (state.couples.some((c) => c.stage < 3 && c.status !== "已分手")) candidates.push("followup1");
  // Stable within the day (seeded by day only), urgent commissions first.
  const rng = seededRng(`daily-goal-${state.day}`);
  const shuffled = [...candidates].sort(() => rng() - 0.5);
  const urgentCommission = state.clients.some(
    (c) => c.commission && c.commission.deadlineDay - state.day <= 3,
  );
  const picked: string[] = [];
  if (urgentCommission && candidates.includes("commission1")) picked.push("commission1");
  for (const id of shuffled) {
    if (picked.length >= 3) break;
    if (!picked.includes(id)) picked.push(id);
  }
  return picked
    .map((id) => DAILY_GOALS.find((g) => g.id === id))
    .filter((g): g is (typeof DAILY_GOALS)[number] => !!g)
    .map((g) => ({ ...g }));
}

// Progress only counts on the day the goal was chosen; reaching the
// target unlocks a manual claim (the extra click is the reward beat).
export function bumpGoal(state: GameState, id: string, amount = 1, seenKey?: string): void {
  const goal = state.dailyGoal;
  if (!goal || goal.day !== state.day || goal.id !== id || goal.claimed) return;
  const def = DAILY_GOALS.find((g) => g.id === id);
  if (!def || goal.progress >= def.target) return;
  if (seenKey) {
    if (goal.seen.includes(seenKey)) return;
    goal.seen.push(seenKey);
  }
  goal.progress = Math.min(def.target, goal.progress + amount);
  if (goal.progress >= def.target) {
    addLog(state, `🎯 今日目标「${def.name}」达成，去店里领取奖励`, "good");
  }
}

export function chooseDailyGoal(state: GameState, id: string): Envelope {
  if (state.dailyGoal && state.dailyGoal.day === state.day) {
    throw new Error("今天的主攻目标已经定好了，明天再选新的");
  }
  const offers = dailyGoalOffers(state);
  const def = offers.find((g) => g.id === id);
  if (!def) throw new Error("这个目标今天不在三选一里，换一个");
  state.dailyGoal = { day: state.day, id: def.id, progress: 0, claimed: false, seen: [] };
  addLog(state, `🎯 今日主攻「${def.name}」：${def.desc}`, "info");
  return envelope(state, {
    title: `🎯 今日主攻：${def.name}`,
    text: `${def.desc}。达成奖励${def.rewardCoins ? ` ${def.rewardCoins} 金币` : ""}${def.rewardRep ? ` 口碑 +${def.rewardRep}` : ""}，没达成也不扣任何东西——它只是帮你定个方向。`,
    kind: "info",
    fx: "sparkle",
    coins: 0,
    rep: 0,
  });
}

export function claimDailyGoal(state: GameState): Envelope {
  const goal = state.dailyGoal;
  if (!goal || goal.day !== state.day) throw new Error("今天还没有选主攻目标");
  const def = DAILY_GOALS.find((g) => g.id === goal.id);
  if (!def) throw new Error("这个目标不存在");
  if (goal.claimed) throw new Error("奖励已经领过了");
  if (goal.progress < def.target)
    throw new Error(`还没达成（${goal.progress}/${def.target}），继续加油`);
  goal.claimed = true;
  bumpPeriod(state, 1);
  state.coins += def.rewardCoins;
  state.reputation += def.rewardRep;
  if (def.rewardCoins > 0) state.stats.earned += def.rewardCoins;
  state.stats.goalsDone += 1;
  addLog(state, `🎯 领取今日目标「${def.name}」奖励`, "money");
  return envelope(state, {
    title: `🎯 目标达成：${def.name}`,
    text: `说到做到！奖励到账${def.rewardCoins ? ` ${def.rewardCoins} 金币` : ""}${def.rewardRep ? `，口碑 +${def.rewardRep}` : ""}。明天开店再选新的主攻方向。`,
    kind: "good",
    fx: "sparkle",
    coins: def.rewardCoins,
    rep: def.rewardRep,
  });
}

// ---------- Retention systems ----------

export function signOffersOf(state: GameState) {
  if (state.opening.day === state.day) return [];
  const rng = seededRng(`opening-sign-${state.day}-${state.level}`);
  const pool = [...SIGNS];
  const offers: (typeof SIGNS)[number][] = [];
  while (offers.length < 3 && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    const [picked] = pool.splice(idx, 1);
    if (picked) offers.push(picked);
  }
  return offers.map((x) => ({ ...x }));
}

export function drawSign(state: GameState, signId: string): Envelope {
  if (state.opening.day === state.day) throw new Error("今天的运势签已经抽过了，明天开店再抽新的");
  const offer = signOffersOf(state).find((x) => x.id === signId);
  if (!offer) throw new Error("这张签今天不在三选一里，换一张");
  if (offer.id === "calm" && state.coins < 20) throw new Error("安心签要请大家喝茶，需要 20 金币，金币不够换一张签");
  const gap = state.opening.lastOpenDay > 0 ? state.day - state.opening.lastOpenDay : 0;
  // A skipped stretch pauses the streak instead of wiping it: the count
  // only ever grows by one per drawn day, however far time jumped.
  state.opening.streak += 1;
  state.opening.bestStreak = Math.max(state.opening.bestStreak, state.opening.streak);
  state.opening.day = state.day;
  state.opening.signId = offer.id;
  state.opening.lastOpenDay = state.day;
  state.stats.signsDrawn += 1;
  let immediate = "";
  if (offer.id === "calm") {
    state.coins -= 20;
    for (const c of state.clients) c.patience = Math.min(c.maxPatience + 5, c.patience + 2);
    immediate = "你请店里每位客户喝了杯茶（-20 金币），大家耐心各 +2 天。";
  } else if (offer.id === "welcome") {
    state.arrivalCredit = Math.min(2, state.arrivalCredit + 0.5);
    for (const c of state.clients) c.patience = Math.max(1, c.patience - 1);
    immediate = "门口招牌擦得锃亮，客流进度 +0.5；屋里客户被冷落了一会儿，耐心各 -1（最低留 1 天）。";
  } else if (offer.id === "insight") {
    for (const key of ["eye", "talk", "thread", "soothe"] as const) {
      if (state.skillReadyDay[key] > state.day) state.skillReadyDay[key] -= 1;
    }
    immediate = "你把客户档案翻了一遍：今天月老提示免费，技能冷却各 -1 天。";
  }
  const nextMilestone = STREAK_MILESTONES.find(
    (m) => m.at > state.opening.streak && !state.opening.claimedMilestones.includes(m.at),
  );
  const claimable = STREAK_MILESTONES.find(
    (m) => state.opening.streak >= m.at && !state.opening.claimedMilestones.includes(m.at),
  );
  addLog(state, `🎴 开店抽到「${offer.name}」，连营 ${state.opening.streak} 天`, "info");
  return envelope(state, {
    title: `🎴 今日运势：${offer.icon} ${offer.name}`,
    text:
      `${offer.upside}；代价是${offer.downside}。另外两张签已经收起来了，今天就按这张经营。${immediate}` +
      (gap > 1 ? ` 中间歇了 ${gap - 1} 天没抽签，连营不清零、只是暂停，今天接着算。` : "") +
      (claimable
        ? ` 连营里程碑「${claimable.label}」已达成，去开店仪式区领奖励。`
        : nextMilestone
          ? ` 连营 ${state.opening.streak} 天，再坚持 ${nextMilestone.at - state.opening.streak} 天到「${nextMilestone.label}」。`
          : ` 连营 ${state.opening.streak} 天，里程碑已经拿满了。`),
    kind: "good",
    fx: "sparkle",
    coins: offer.id === "calm" ? -20 : 0,
    rep: 0,
  });
}

export function claimStreakMilestone(state: GameState, at: number): Envelope {
  const def = STREAK_MILESTONES.find((m) => m.at === at);
  if (!def) throw new Error("没有这个连营里程碑");
  if (state.opening.claimedMilestones.includes(at)) throw new Error("这个里程碑奖励已经领过了");
  if (state.opening.streak < at) throw new Error(`连营还差 ${at - state.opening.streak} 天到「${def.label}」`);
  state.opening.claimedMilestones.push(at);
  state.coins += def.coins;
  state.reputation += def.rep;
  state.stats.earned += def.coins;
  addLog(state, `🔥 连营里程碑「${def.label}」奖励到账`, "money");
  return envelope(state, {
    title: `🔥 ${def.label}`,
    text: `天天开店抽签经营，街坊都认得你的招牌了。奖励 ${def.coins} 金币${def.rep ? `，口碑 +${def.rep}` : ""}。断签不清零，歇几天回来接着算。`,
    kind: "good",
    fx: "sparkle",
    coins: def.coins,
    rep: def.rep,
  });
}

// Period goals: syncPeriods auto-pays achieved tiers when a week/month
// rolls over (advanceTime passes notes so the settlement mentions it).
function payPeriodTier(state: GameState, scope: "week" | "month", tierIndex: number): string {
  const tiers = scope === "week" ? WEEK_TIERS : MONTH_TIERS;
  const tier = tiers[tierIndex];
  if (!tier) return "";
  const claimed = scope === "week" ? state.period.weekClaimed : state.period.monthClaimed;
  if (claimed.includes(tierIndex)) return "";
  claimed.push(tierIndex);
  state.coins += tier.coins;
  state.reputation += tier.rep;
  state.stats.earned += tier.coins;
  state.stats.periodClaims += 1;
  const label = scope === "week" ? "周目标" : "月目标";
  addLog(state, `📅 ${label}第 ${tierIndex + 1} 档达成，奖励到账`, "money");
  return `${label}第 ${tierIndex + 1} 档奖励 ${tier.coins} 金币${tier.rep ? `、口碑 +${tier.rep}` : ""}`;
}

export function syncPeriods(state: GameState, notes?: string[]): void {
  const weekIndex = Math.floor((state.day - 1) / 7);
  const monthIndex = Math.floor((state.day - 1) / 30);
  if (state.period.weekIndex < weekIndex) {
    WEEK_TIERS.forEach((tier, i) => {
      if (state.period.weekPoints >= tier.points) {
        const line = payPeriodTier(state, "week", i);
        if (line && notes) notes.push(`${line}（自动到账）`);
      }
    });
    state.period.weekIndex = weekIndex;
    state.period.weekPoints = 0;
    state.period.weekClaimed = [];
  }
  if (state.period.monthIndex < monthIndex) {
    MONTH_TIERS.forEach((tier, i) => {
      if (state.period.monthPoints >= tier.points) {
        const line = payPeriodTier(state, "month", i);
        if (line && notes) notes.push(`${line}（自动到账）`);
      }
    });
    state.period.monthIndex = monthIndex;
    state.period.monthPoints = 0;
    state.period.monthClaimed = [];
  }
}

export function bumpPeriod(state: GameState, points: number): void {
  syncPeriods(state);
  state.period.weekPoints += points;
  state.period.monthPoints += points;
}

export function periodUnlocked(state: GameState, scope: "week" | "month"): boolean {
  return scope === "week" ? state.day >= 4 : state.day >= 15 || state.level >= 2;
}

export function claimPeriodGoal(state: GameState, scope: string, tierIndex: number): Envelope {
  if (scope !== "week" && scope !== "month") throw new Error("没有这个周期目标");
  if (!periodUnlocked(state, scope)) throw new Error(scope === "week" ? "周目标第 4 天解锁，点数先攒着" : "月目标第 15 天或店铺 2 级解锁，点数先攒着");
  syncPeriods(state);
  const tiers = scope === "week" ? WEEK_TIERS : MONTH_TIERS;
  const tier = tiers[tierIndex];
  if (!tier) throw new Error("没有这一档目标");
  const points = scope === "week" ? state.period.weekPoints : state.period.monthPoints;
  const claimed = scope === "week" ? state.period.weekClaimed : state.period.monthClaimed;
  if (claimed.includes(tierIndex)) throw new Error("这一档奖励已经领过了");
  if (points < tier.points) throw new Error(`还差 ${tier.points - points} 点到这一档（撮合成功 +3、委托 +2、回访/今日目标 +1）`);
  const line = payPeriodTier(state, scope, tierIndex);
  return envelope(state, {
    title: `📅 ${scope === "week" ? "周目标" : "月目标"}第 ${tierIndex + 1} 档达成`,
    text: `${line}。${scope === "week" ? "本周" : "本月"}已积 ${points} 点，下一档继续冲；周期结束时达成未领的会自动到账。`,
    kind: "good",
    fx: "sparkle",
    coins: tier.coins,
    rep: tier.rep,
  });
}

// Staged unlocks: new systems appear as the shop grows instead of all
// at once. Old saves get everything their progress earns, summarized
// in one pendingUnlocks notice (seeded by sanitizeState).
export const UNLOCK_DEFS: { id: string; label: string; hint: string }[] = [
  { id: "sign", label: "开店抽签与连营", hint: "每天开店抽一张运势签" },
  { id: "rank", label: "红娘晋升", hint: "口碑与撮合积累晋升称号" },
  { id: "combo", label: "牵线连胜", hint: "撮合成功 1 对或开店第 3 天" },
  { id: "weekGoal", label: "周目标三档", hint: "开店第 4 天" },
  { id: "story", label: "常客剧情线", hint: "开店第 7 天" },
  { id: "album", label: "情侣相册与姻缘墙", hint: "撮合成功第一对情侣" },
  { id: "monthGoal", label: "月目标", hint: "开店第 15 天或店铺 2 级" },
];
export function unlockedIdsOf(state: GameState): string[] {
  const ids = ["sign", "rank"];
  if (state.stats.successes >= 1 || state.day >= 3) ids.push("combo");
  if (state.day >= 4) ids.push("weekGoal");
  if (state.day >= 7) ids.push("story");
  if (state.couples.length >= 1) ids.push("album");
  if (state.day >= 15 || state.level >= 2) ids.push("monthGoal");
  return ids;
}
export function syncUnlocks(state: GameState): void {
  const available = unlockedIdsOf(state);
  const fresh = available.filter((id) => !state.unlockedSeen.includes(id));
  if (fresh.length === 0) return;
  state.unlockedSeen.push(...fresh);
  for (const id of fresh) {
    const def = UNLOCK_DEFS.find((u) => u.id === id);
    if (def && !state.pendingUnlocks.includes(def.label)) state.pendingUnlocks.push(def.label);
  }
}

// Letters / invites collection + the姻缘墙 that fills as they arrive.
export function wallCountOf(state: GameState): number {
  return state.couples.length + state.letters.length;
}
function checkWallMilestones(state: GameState): string {
  const tiers = [
    { at: 5, rep: 2 },
    { at: 15, rep: 5 },
    { at: 30, rep: 10 },
    { at: 60, rep: 20 },
  ];
  const lines: string[] = [];
  for (const tier of tiers) {
    if (wallCountOf(state) >= tier.at && !state.wallMilestones.includes(tier.at)) {
      state.wallMilestones.push(tier.at);
      state.reputation += tier.rep;
      lines.push(`姻缘墙集齐 ${tier.at} 件，街坊都来打卡，口碑 +${tier.rep}`);
      addLog(state, `🧱 姻缘墙集齐 ${tier.at} 件，口碑 +${tier.rep}`, "good");
    }
  }
  return lines.join("；");
}
export function addLetter(
  state: GameState,
  coupleId: string,
  kind: string,
  title: string,
  text: string,
): string {
  if (state.letters.some((l) => l.coupleId === coupleId && l.kind === kind)) return "";
  state.letters.unshift({
    id: nextId(state, "lt"),
    coupleId,
    day: state.day,
    kind,
    title,
    text,
    read: false,
  });
  state.letters = state.letters.slice(0, 80);
  state.stats.lettersReceived += 1;
  addLog(state, `✉️ 收到一封信：「${title}」`, "good");
  return checkWallMilestones(state);
}

export function readLetter(state: GameState, letterId: string): Envelope {
  const letter = state.letters.find((l) => l.id === letterId);
  if (!letter) throw new Error("找不到这封信");
  letter.read = true;
  return envelope(state, {
    title: `✉️ ${letter.title}`,
    text: letter.text,
    kind: "info",
    fx: "letter",
    coins: 0,
    rep: 0,
  });
}

export function anniversaryOf(couple: Couple, day: number): { years: number; dueDay: number; key: string } | null {
  const years = Math.floor((day - couple.matchedDay) / 365);
  if (years < 1) return null;
  const dueDay = couple.matchedDay + years * 365;
  if (day >= dueDay + 30) return null;
  return { years, dueDay, key: `${couple.id}:${years}` };
}

export function blessAnniversary(state: GameState, coupleId: string): Envelope {
  const couple = state.couples.find((c) => c.id === coupleId);
  if (!couple) throw new Error("找不到这对情侣");
  if (couple.status === "已分手") throw new Error("这对已经分开了，纪念日祝福就免了吧");
  const ann = anniversaryOf(couple, state.day);
  if (!ann) throw new Error("还没到他们的周年纪念日（牵线满 365 天起，30 天内可祝福）");
  if (state.blessedAnniversaries.includes(ann.key)) throw new Error("今年的纪念日已经祝福过了");
  if (state.coins < 30) throw new Error("金币不够，纪念日礼物需要 30 金币");
  spendSlots(state, 1, "纪念日祝福");
  state.coins -= 30;
  state.blessedAnniversaries.push(ann.key);
  couple.bond = Math.min(100, couple.bond + 8);
  state.reputation += 1;
  const giftBack = couple.bond >= 70 ? 60 : 35;
  state.coins += giftBack;
  state.stats.earned += giftBack;
  state.stats.blessings += 1;
  bumpPeriod(state, 1);
  const wallLine = addLetter(
    state,
    couple.id,
    `anniversary-${ann.years}`,
    `${couple.a.name} 与 ${couple.b.name} 的${ann.years}周年感谢信`,
    `红娘，还记得我们吗？${ann.years}年前的今天，你把我们介绍给彼此。礼物收到了，谢谢你一直惦记着我们——这份缘分，我们会好好过下去的。`,
  );
  couple.feed.unshift({
    day: state.day,
    text: `${couple.a.name} 发了条动态：「和 ${couple.b.name} 在一起 ${ann.years} 周年，红娘还记得，感动哭了 🎂」`,
  });
  couple.feed = couple.feed.slice(0, 6);
  addLog(state, `🎂 祝福了 ${couple.a.name} ❤ ${couple.b.name} 的 ${ann.years} 周年纪念日`, "good");
  return envelope(state, {
    title: `🎂 ${ann.years}周年纪念日祝福`,
    text:
      `你花 1 时段、30 金币给 ${couple.a.name} 和 ${couple.b.name} 送上纪念日礼物。两人羁绊 +8（现 ${couple.bond}），口碑 +1，还回赠了 ${giftBack} 金币谢礼和一封感谢信（去情侣页相册里看）。` +
      (wallLine ? ` ${wallLine}。` : ""),
    kind: "good",
    fx: "letter",
    coins: giftBack - 30,
    rep: 1,
  });
}

// Tomorrow preview: deterministic deadlines are stated plainly; walk-in
// and VIP odds are shown as probabilities, never as promises.
export function tomorrowPreviewOf(state: GameState) {
  const day = state.day + 1;
  const lines: string[] = [];
  const festival = festivalOf(day);
  if (festival) lines.push(`${festival.icon} 明天是${festival.name}氛围日，介绍成功率 +3%`);
  const dueTomorrow =
    state.couples.filter(
      (c) => c.stage < 3 && c.matchedDay + (FOLLOWUP_DAYS[c.stage] ?? 9999) === day,
    ).length +
    state.buddies.filter(
      (bd) => bd.stage < 3 && bd.swornDay + (FOLLOWUP_DAYS[bd.stage] ?? 9999) === day,
    ).length;
  if (dueTomorrow > 0) lines.push(`💌 明天有 ${dueTomorrow} 对回访到期`);
  const anniversaries = state.couples.filter((c) => {
    if (c.status === "已分手") return false;
    const years = Math.floor((day - c.matchedDay) / 365);
    return years >= 1 && c.matchedDay + years * 365 === day;
  }).length;
  if (anniversaries > 0) lines.push(`🎂 明天有 ${anniversaries} 对情侣周年纪念日，记得祝福`);
  const expiring = state.clients.filter((c) => c.commission && c.commission.deadlineDay === day);
  if (expiring.length > 0)
    lines.push(`📋 ${expiring.map((c) => c.name).join("、")} 的委托明天到期`);
  const leaving = state.clients.filter((c) => c.patience - (c.favor <= 25 ? 2 : 1) <= 0);
  if (leaving.length > 0)
    lines.push(`⏳ ${leaving.map((c) => c.name).join("、")} 明天耐心耗尽，不安排就会离店扣口碑`);
  if (Math.floor(day / 30) > Math.floor(state.day / 30))
    lines.push(`🏠 明天交房租 ${levelInfo(state.level).rent + (state.staff.eye ? 80 : 0) + (state.staff.talk ? 100 : 0)} 金币`);
  if (state.day + 1 - state.lastEventDay === 7) lines.push("🎪 明天活动日冷却结束，可以办活动拉客");
  if (state.adUntilDay === state.day) lines.push("📣 广告明天到期，客流会慢下来");
  const adOn = day <= state.adUntilDay;
  const pricingMul = (PRICING_TIERS.find((x) => x.id === state.pricing) ?? PRICING_TIERS[1]).arrivalMul;
  const creditAfter = Math.min(2, state.arrivalCredit + ((adOn ? 3 : 2) * pricingMul) / 7);
  const vacancies = Math.max(
    0,
    levelInfo(state.level).capacity - (state.clients.length - leaving.length),
  );
  const arrivalChance =
    vacancies === 0 ? 0 : creditAfter >= 1 ? 100 : Math.round(creditAfter * 100);
  if (vacancies > 0 && arrivalChance >= 100) lines.push("🚪 预计明天有新客户推门进店");
  else if (vacancies > 0 && arrivalChance >= 50)
    lines.push(`🚪 明天新客户进店的进度约 ${arrivalChance}%，快了`);
  const vipChance = Math.round(
    Math.min(
      60,
      (0.08 + state.level * 0.02 + Math.min(0.1, state.reputation / 500) + (adOn && state.adAudience === "young" ? 0.08 : 0)) * 100,
    ),
  );
  if (arrivalChance >= 50) lines.push(`✨ 新客户是 VIP 的概率约 ${vipChance}%`);
  const signIcons = (() => {
    const rng = seededRng(`opening-sign-${day}-${state.level}`);
    const pool = [...SIGNS];
    const icons: string[] = [];
    while (icons.length < 3 && pool.length > 0) {
      const [picked] = pool.splice(Math.floor(rng() * pool.length), 1);
      if (picked) icons.push(picked.icon);
    }
    return icons.join(" ");
  })();
  lines.push(`🎴 明天开店三张运势签：${signIcons}（抽哪张明天再定）`);
  return { day, lines, arrivalChance, vipChance };
}

// Regular-customer storylines: three short arcs, three stages each,
// every choice costs something and pays something different.
export type StoryLine = "azhen" | "cat" | "regular";
export const STORY_LINES: { id: StoryLine; name: string; icon: string }[] = [
  { id: "azhen", name: "阿珍的红娘路", icon: "👀" },
  { id: "cat", name: "店猫的领地", icon: "🐱" },
  { id: "regular", name: "老客户的回礼", icon: "💌" },
];
export function storyLockedReason(state: GameState, line: StoryLine): string | null {
  const stage = state.story[line];
  if (stage >= 3) return "这条剧情已经完结";
  if (line === "azhen") {
    if (stage === 0 && state.day < 7) return "开店第 7 天，阿珍会来串门";
    if (stage === 1 && !state.staff.eye && state.stats.successes < 3)
      return "聘请阿珍，或撮合成功 3 对后继续";
    if (stage === 2 && state.level < 3 && state.stats.successes < 8)
      return "店铺升到 3 级，或撮合成功 8 对后继续";
  } else if (line === "cat") {
    if (!state.hasCat) return "先收养店猫（随机事件里会出现）";
    if (stage === 1 && state.day < 30 && state.couples.length < 3)
      return "开店第 30 天，或撮合 3 对情侣后继续";
    if (stage === 2 && state.renovations.length < 1 && state.reputation < 50)
      return "添置一件装修，或口碑达到 50 后继续";
  } else {
    if (stage === 0 && state.stats.successes < 1) return "撮合成功第一对情侣后，老客户会回来";
    if (stage === 1 && state.stats.followups < 3 && state.stats.married + state.stats.babies < 1)
      return "处理 3 次回访，或有情侣结婚/生娃后继续";
    if (stage === 2 && state.stats.secondGen < 1 && state.stats.successes < 10)
      return "二代客户上门，或撮合成功 10 对后继续";
  }
  return null;
}
export function storySceneOf(state: GameState, line: StoryLine) {
  const stage = state.story[line];
  const scenes: Record<string, { title: string; text: string; choices: { label: string; cost: number; desc: string }[] }> = {
    "azhen:0": {
      title: "阿珍来串门",
      text: "隔壁介绍所的阿珍拎着两杯奶茶来串门，眼睛却在你店里的客户身上打转：「你这儿的人……质量不错啊。」",
      choices: [
        { label: "请她喝茶交个朋友", cost: 30, desc: "30金币 · 店里客户信任各 +5，口碑 +1" },
        { label: "请她帮忙看一位客户", cost: 0, desc: "免费 · 耐心最低的客户雷区被看穿，但 TA 信任 -5" },
      ],
    },
    "azhen:1": {
      title: "阿珍想跳槽",
      text: "阿珍悄悄跟你说，隔壁老板克扣工资，她想过来跟你干，又怕新店不稳。",
      choices: [
        { label: "给她排班补贴稳住人心", cost: 80, desc: "80金币 · 今天立刻多 1 个接待时段，口碑 +1" },
        { label: "请她带带你的技能", cost: 50, desc: "50金币 · 全部技能冷却 -1 天" },
      ],
    },
    "azhen:2": {
      title: "师徒牌匾",
      text: "阿珍说想在店里挂一块师徒牌匾：「以后这条街的红线，咱俩一起牵。」",
      choices: [
        { label: "挂牌匾，正式收徒", cost: 150, desc: "150金币 · 解锁装饰「师徒牌匾」，介绍费 +2%，口碑 +5" },
        { label: "办一场红娘茶话会", cost: 100, desc: "100金币 · 店里客户耐心各 +3、信任各 +5" },
      ],
    },
    "cat:0": {
      title: "店猫选地盘",
      text: "店猫在柜台、沙发和门口之间巡视了一圈，最后蹲在门口看着你，像在等你表态。",
      choices: [
        { label: "给它买个猫窝安家", cost: 60, desc: "60金币 · 解锁装饰「店猫小窝」，口碑 +2，客流进度 +0.25" },
        { label: "让它在门口迎客", cost: 0, desc: "免费 · 客流进度 +0.5，但店里客户耐心各 -1（最低留 1 天）" },
      ],
    },
    "cat:1": {
      title: "店猫火了",
      text: "有客户把店猫的照片发到网上，评论区都在问这家介绍所在哪。猫本猫毫不在意，继续睡。",
      choices: [
        { label: "设猫粮基金好好供着", cost: 80, desc: "80金币 · 解锁装饰「猫粮小站」，口碑 +3，离线招客收益更稳" },
        { label: "顺势拍引流小片", cost: 100, desc: "100金币 · 客流进度 +1，口碑 +2" },
      ],
    },
    "cat:2": {
      title: "店猫纪念墙",
      text: "店猫陪这家店走过了很多对情侣。街坊提议，给它在姻缘墙边留个专属位置。",
      choices: [
        { label: "建店猫纪念墙", cost: 200, desc: "200金币 · 解锁装饰「店猫纪念墙」，口碑 +6" },
        { label: "办公益领养日", cost: 150, desc: "150金币 · 口碑 +4，店里客户信任各 +5" },
      ],
    },
    "regular:0": {
      title: "老客户回来了",
      text: "你撮合的第一对情侣路过店里，非要请你喝奶茶，还说要把单身的朋友都介绍过来。",
      choices: [
        { label: "坐下来好好回访", cost: 50, desc: "50金币 · 羁绊最低的情侣羁绊 +8，口碑 +2，收到感谢信" },
        { label: "请他们帮忙转介绍", cost: 0, desc: "免费 · 客流进度 +0.5，但店里客户耐心各 -1（最低留 1 天）" },
      ],
    },
    "regular:1": {
      title: "老客户的喜帖",
      text: "老客户送来喜帖，婚礼上专门给你留了主桌，还说想在店里办一场小型答谢会。",
      choices: [
        { label: "办答谢会挂喜帖墙", cost: 120, desc: "120金币 · 解锁装饰「喜帖墙」，口碑 +4，收到喜帖收藏" },
        { label: "把经验写成红娘笔记", cost: 80, desc: "80金币 · 全部技能冷却 -2 天" },
      ],
    },
    "regular:2": {
      title: "姻缘墙专区",
      text: "这些年撮合的情侣越来越多，姻缘墙快挂不下了。老客户们凑钱想帮你扩建一个专区。",
      choices: [
        { label: "扩建姻缘墙专区", cost: 300, desc: "300金币 · 解锁装饰「姻缘墙专区」，口碑 +8" },
        { label: "把钱捐给公益牵线", cost: 200, desc: "200金币 · 口碑 +6，收到一封联名感谢信" },
      ],
    },
  };
  return scenes[`${line}:${stage}`] ?? null;
}

export function resolveStory(state: GameState, line: string, choiceIndex: number): Envelope {
  if (line !== "azhen" && line !== "cat" && line !== "regular") throw new Error("没有这条剧情线");
  const locked = storyLockedReason(state, line);
  if (locked) throw new Error(locked);
  const scene = storySceneOf(state, line);
  const choice = scene?.choices[choiceIndex];
  if (!scene || !choice) throw new Error("这个选项不存在");
  if (state.coins < choice.cost) throw new Error(`金币不够，这个选择需要 ${choice.cost} 金币`);
  state.coins -= choice.cost;
  const stage = state.story[line];
  state.story[line] = stage + 1;
  state.stats.storyChoices += 1;
  bumpPeriod(state, 1);
  let rep = 0;
  let result = "";
  const allTrust = (v: number) => {
    for (const c of state.clients) c.favor = Math.max(0, Math.min(100, c.favor + v));
  };
  const allPatience = (v: number) => {
    for (const c of state.clients)
      c.patience = v >= 0 ? Math.min(c.maxPatience + 5, c.patience + v) : Math.max(1, c.patience + v);
  };
  const unlockDecor = (id: string, name: string) => {
    if (!state.story.decor.includes(id)) state.story.decor.push(id);
    return `解锁装饰「${name}」，摆进店里场景，每月还会招人喜欢涨口碑。`;
  };
  const key = `${line}:${stage}:${choiceIndex}`;
  if (key === "azhen:0:0") { allTrust(5); rep = 1; result = "阿珍喝着茶跟客户们聊成一片，大家对这家店更信任了。"; }
  else if (key === "azhen:0:1") {
    const target = [...state.clients].sort((x, y) => x.patience - y.patience)[0];
    if (target) {
      target.revealed = Math.max(target.revealed, 1);
      target.favor = Math.max(0, target.favor - 5);
      result = `阿珍一眼看穿 ${target.name} 的雷区是「${target.dealbreaker}」。${target.name} 觉得被看透了，信任 -5。`;
    } else result = "店里没人，阿珍白跑一趟，约好下次再来。";
  }
  else if (key === "azhen:1:0") { state.slotsLeft += 1; rep = 1; result = "补贴到位，阿珍干劲十足，今天立刻多出 1 个接待时段。"; }
  else if (key === "azhen:1:1") {
    for (const k of ["eye", "talk", "thread", "soothe"] as const)
      if (state.skillReadyDay[k] > state.day) state.skillReadyDay[k] = Math.max(state.day, state.skillReadyDay[k] - 1);
    result = "阿珍把看人诀窍倾囊相授，全部技能冷却 -1 天。";
  }
  else if (key === "azhen:2:0") { rep = 5; result = unlockDecor("azhenLedger", "师徒牌匾") + " 以后介绍费 +2%。"; }
  else if (key === "azhen:2:1") { allPatience(3); allTrust(5); result = "茶话会热热闹闹，客户们耐心各 +3、信任各 +5。"; }
  else if (key === "cat:0:0") { rep = 2; state.arrivalCredit = Math.min(2, state.arrivalCredit + 0.25); result = unlockDecor("catCushion", "店猫小窝") + " 猫睡得香，客流进度 +0.25。"; }
  else if (key === "cat:0:1") { state.arrivalCredit = Math.min(2, state.arrivalCredit + 0.5); allPatience(-1); result = "店猫在门口揽客，客流进度 +0.5；屋里客户被冷落，耐心各 -1。"; }
  else if (key === "cat:1:0") { rep = 3; result = unlockDecor("catBowl", "猫粮小站") + " 你不在店里时，它招客也更卖力。"; }
  else if (key === "cat:1:1") { rep = 2; state.arrivalCredit = Math.min(2, state.arrivalCredit + 1); result = "小片火了，客流进度 +1，新客户排着队来登记。"; }
  else if (key === "cat:2:0") { rep = 6; result = unlockDecor("catWall", "店猫纪念墙"); }
  else if (key === "cat:2:1") { rep = 4; allTrust(5); result = "领养日人气爆棚，口碑 +4，客户信任各 +5。"; }
  else if (key === "regular:0:0") {
    rep = 2;
    const couple = [...state.couples].filter((c) => c.status !== "已分手").sort((x, y) => x.bond - y.bond)[0];
    if (couple) {
      couple.bond = Math.min(100, couple.bond + 8);
      addLetter(state, couple.id, "regular-thanks", `${couple.a.name} 与 ${couple.b.name} 的感谢信`,
        "红娘，今天路过店里，想起当初就是你把我们介绍给彼此。谢谢你没有乱点鸳鸯谱，也谢谢你一直惦记着我们。");
      result = `你陪 ${couple.a.name} 和 ${couple.b.name} 聊了聊，他们羁绊 +8，还留下一封感谢信。`;
    } else result = "老客户们聊得很开心，口碑 +2。";
  }
  else if (key === "regular:0:1") { state.arrivalCredit = Math.min(2, state.arrivalCredit + 0.5); allPatience(-1); result = "老客户帮忙转介绍，客流进度 +0.5；屋里客户被冷落，耐心各 -1。"; }
  else if (key === "regular:1:0") {
    rep = 4;
    const couple = state.couples.find((c) => c.status === "已结婚") ?? state.couples[0];
    if (couple)
      addLetter(state, couple.id, "invite-wall", `${couple.a.name} 与 ${couple.b.name} 的喜帖`,
        "谨定良辰，喜结连理。红娘请上座——没有你，就没有我们。喜糖管够，红包也管够。");
    result = unlockDecor("inviteWall", "喜帖墙") + " 喜帖收进收藏，去相册里看。";
  }
  else if (key === "regular:1:1") {
    for (const k of ["eye", "talk", "thread", "soothe"] as const)
      if (state.skillReadyDay[k] > state.day) state.skillReadyDay[k] = Math.max(state.day, state.skillReadyDay[k] - 2);
    result = "红娘笔记写完，全部技能冷却 -2 天。";
  }
  else if (key === "regular:2:0") { rep = 8; result = unlockDecor("legacyWall", "姻缘墙专区"); }
  else if (key === "regular:2:1") {
    rep = 6;
    const couple = state.couples[0];
    if (couple)
      addLetter(state, couple.id, "joint-thanks", "老客户们的联名感谢信",
        "我们凑的钱你捐给了公益牵线，帮更多人找到对象。这份心意，比挂在墙上还亮。——你撮合过的大家");
    result = "老客户们的钱捐给了公益牵线，口碑 +6，还收到一封联名感谢信。";
  }
  state.reputation += rep;
  addLog(state, `📖 剧情「${scene.title}」：${choice.label}`, "good");
  return envelope(state, {
    title: `📖 ${scene.title}`,
    text: `${result}（花了 ${choice.cost} 金币，周期目标 +1 点）这条剧情进度 ${stage + 1}/3。`,
    kind: "good",
    fx: "sparkle",
    coins: -choice.cost,
    rep,
  });
}

// One-click todo processing: only mechanical claims (daily goal, period
// tiers, due follow-ups, unread letters). Decisions — sign, goal pick,
// story choices — stay with the player. Every item is itemized.
export function processTodos(state: GameState): Envelope {
  const lines: string[] = [];
  let coins = 0;
  let rep = 0;
  syncPeriods(state);
  if (state.dailyGoal && state.dailyGoal.day === state.day && !state.dailyGoal.claimed) {
    const def = DAILY_GOALS.find((g) => g.id === state.dailyGoal?.id);
    if (def && state.dailyGoal.progress >= def.target) {
      const env = claimDailyGoal(state);
      coins += env.notice?.coins ?? 0;
      rep += env.notice?.rep ?? 0;
      lines.push(`🎯 今日目标「${def.name}」奖励已领`);
    }
  }
  for (const scope of ["week", "month"] as const) {
    if (!periodUnlocked(state, scope)) continue;
    const tiers = scope === "week" ? WEEK_TIERS : MONTH_TIERS;
    const points = scope === "week" ? state.period.weekPoints : state.period.monthPoints;
    const claimed = scope === "week" ? state.period.weekClaimed : state.period.monthClaimed;
    tiers.forEach((tier, i) => {
      if (points >= tier.points && !claimed.includes(i)) {
        const line = payPeriodTier(state, scope, i);
        coins += tier.coins;
        rep += tier.rep;
        lines.push(`📅 ${line}`);
      }
    });
  }
  const dueTotal =
    state.couples.filter((c) => c.stage < 3 && state.day >= c.matchedDay + (FOLLOWUP_DAYS[c.stage] ?? 9999)).length +
    state.buddies.filter((bd) => bd.stage < 3 && state.day >= bd.swornDay + (FOLLOWUP_DAYS[bd.stage] ?? 9999)).length;
  if (dueTotal > 0) {
    if (state.slotsLeft >= 2 && !state.pendingBuddyEvent) {
      try {
        const env = claimAllFollowups(state);
        coins += env.notice?.coins ?? 0;
        rep += env.notice?.rep ?? 0;
        lines.push(`💌 到期回访已结算（占 2 时段）：${env.notice?.text ?? ""}`);
      } catch {
        lines.push("💌 回访暂时领不了（先处理眼前的事件）");
      }
    } else {
      lines.push(`💌 ${dueTotal} 对回访到期，但时段不够 2 个或有事件待处理，先留着`);
    }
  }
  const unread = state.letters.filter((l) => !l.read);
  if (unread.length > 0) {
    for (const letter of unread) letter.read = true;
    lines.push(`✉️ ${unread.length} 封信已标记已读（去情侣页相册慢慢看）`);
  }
  const streakClaimable = STREAK_MILESTONES.find(
    (m) => state.opening.streak >= m.at && !state.opening.claimedMilestones.includes(m.at),
  );
  if (streakClaimable) {
    const env = claimStreakMilestone(state, streakClaimable.at);
    coins += env.notice?.coins ?? 0;
    rep += env.notice?.rep ?? 0;
    lines.push(`🔥 连营里程碑「${streakClaimable.label}」奖励已领`);
  }
  if (lines.length === 0) throw new Error("现在没有可一键处理的待办（抽签、选目标、剧情选择需要你亲自决定）");
  return envelope(state, {
    title: "⚡ 待办处理完成",
    text: lines.join("；") + "。",
    kind: "good",
    fx: "sparkle",
    coins,
    rep,
  });
}

export function ackRetention(state: GameState, kind: string): Envelope {
  if (kind === "offline") state.pendingOffline = null;
  else if (kind === "promotion") state.pendingPromotion = "";
  else if (kind === "unlocks") state.pendingUnlocks = [];
  else throw new Error("没有这个提示");
  return envelope(state, null);
}

// Offline cat bonus: real elapsed time since the last open, capped hard
// (min 2h away, max 48h counted, max 120 coins) so refreshing or
// leaving the tab open can never farm it.
export function applyOffline(state: GameState, nowMs: number): boolean {
  if (!state.lastSeenAt) {
    state.lastSeenAt = nowMs;
    return true;
  }
  const elapsedHours = (nowMs - state.lastSeenAt) / 3600000;
  state.lastSeenAt = nowMs;
  if (elapsedHours < 2 || !state.hasCat || state.pendingOffline) return true;
  const countedHours = Math.min(48, Math.floor(elapsedHours));
  const bonusCap = state.story.decor.includes("catBowl") ? 150 : 120;
  const gross = Math.min(bonusCap, 10 + countedHours * 2);
  const net = Math.max(0, gross - 10); // cat food for the shift
  if (net <= 0) return true;
  state.coins += net;
  state.stats.earned += net;
  state.stats.offlineEarned += net;
  state.pendingOffline = { coins: net, hours: countedHours, gross };
  addLog(state, `🐱 你不在店里时，店猫招呼了路过的客人，留下 ${net} 金币小费`, "money");
  return true;
}

export function assignStaff(state: GameState, kind: string, role: string): Envelope {
  if (kind !== "eye" && kind !== "talk") throw new Error("没有这位员工");
  if (!state.staff[kind]) throw new Error("这位红娘还没聘请，先去经营页聘请");
  const def = STAFF_ROLES.find((r) => r.id === role);
  if (!def) throw new Error("没有这个岗位");
  if (state.staffAssignmentDay === state.day && state.staffAssignment[kind]) {
    throw new Error("今天已经派过岗了，排兵布阵一天一次，明天再调整");
  }
  if (state.staffAssignmentDay !== state.day) {
    state.staffAssignment = { eye: "", talk: "" };
    state.staffAssignmentDay = state.day;
  }
  state.staffAssignment[kind] = def.id;
  const staffName = kind === "eye" ? "阿珍" : "大刘";
  let extra = "";
  if (def.id === "reception") {
    state.slotsLeft += 1;
    extra = `今天立刻多出 1 个接待时段（现 ${state.slotsLeft} 个）。`;
  }
  addLog(state, `🧭 ${staffName} 今日派去「${def.name}」`, "info");
  return envelope(state, {
    title: `🧭 ${staffName} → ${def.icon}${def.name}`,
    text: `${def.desc}。${extra}派岗今天锁定，明天可以重新排。`,
    kind: "info",
    fx: "sparkle",
    coins: 0,
    rep: 0,
  });
}

export function useSkill(state: GameState, skillId: string, clientId?: string): Envelope {
  const def = SKILLS.find((s) => s.id === skillId);
  if (!def) throw new Error("没有这个技能");
  const readyDay = state.skillReadyDay[def.id];
  if (state.day < readyDay) {
    throw new Error(`「${def.name}」冷却中，还要 ${readyDay - state.day} 天（第 ${readyDay} 天可用）`);
  }
  if (state.coins < def.coins) throw new Error(`金币不够，「${def.name}」需要 ${def.coins} 金币`);
  const target = def.target ? state.clients.find((c) => c.id === clientId) : undefined;
  if (def.target && !target) throw new Error(`先选一位客户，再对 TA 用「${def.name}」`);
  if (def.id === "eye" && target) {
    const unknown = ["income", "family", "lifestyle", "marriage"].filter(
      (t) => !target.knownTopics.includes(t),
    );
    if (unknown.length === 0 && target.revealed >= 2)
      throw new Error(`${target.name} 的底细已经全摸清了，火眼金睛留给别人吧`);
  }
  if (def.id === "soothe" && target && target.patience >= target.maxPatience && target.favor >= 100)
    throw new Error(`${target.name} 状态满格，不用安抚`);
  if (def.id === "talk" && state.goldTongueDay === state.day)
    throw new Error("金牌话术今天已经备好了，去劝说一对硬性条件不满足的组合吧");
  if (def.id === "thread" && state.threadBoostDay === state.day)
    throw new Error("月老今天已经显灵过了，红线正热乎着");
  spendSlots(state, def.slots, `使用技能「${def.name}」`);
  state.coins -= def.coins;
  state.skillReadyDay[def.id] = state.day + def.cooldown;
  state.stats.skillsUsed += 1;
  const costLine = `（时段 -${def.slots}${def.coins ? `，金币 -${def.coins}` : ""}，冷却 ${def.cooldown} 天）`;
  if (def.id === "eye" && target) {
    target.knownTopics = ["income", "family", "lifestyle", "marriage"];
    target.revealed = 2;
    if (!target.trueHeart) target.trueHeart = rand(TRUE_HEARTS).replace("{want}", target.want);
    bumpGoal(state, "chat2", 1, target.id);
    addLog(state, `👁️ 火眼金睛看穿了 ${target.name} 的全部底细`, "info");
    return envelope(state, {
      title: `👁️ 火眼金睛：${target.name}`,
      text: `月薪 ${target.income}k · ${target.housing}${target.hasCar ? " · 有车" : ""}；${target.family}；${target.schedule} · ${target.spending} · ${target.pet} · ${target.habits}；「${target.marryWhen}」· ${target.kids} · ${target.settle}。雷区是「${target.dealbreaker}」，真心话：「${target.trueHeart}」档案全开，配对区间收窄到最窄。${costLine}`,
      kind: "info",
      fx: "sparkle",
      coins: -def.coins,
      rep: 0,
    });
  }
  if (def.id === "soothe" && target) {
    const wasLow = target.patience <= 7 || target.needsRemedy;
    target.patience = Math.min(target.maxPatience, target.patience + 5);
    target.favor = Math.min(100, target.favor + 12);
    if (wasLow) bumpGoal(state, "rescue1");
    addLog(state, `🍵 你安抚了 ${target.name}（耐心 ${target.patience} 天，信任 ${target.favor}）`, "good");
    return envelope(state, {
      title: `🍵 安抚人心：${target.name}`,
      text: `你陪 ${target.name} 喝了杯茶，把安排讲清楚。耐心恢复到 ${target.patience} 天，信任涨到 ${target.favor}。${costLine}`,
      kind: "good",
      fx: "tea",
      coins: 0,
      rep: 0,
    });
  }
  if (def.id === "talk") {
    state.goldTongueDay = state.day;
    addLog(state, "🗣️ 金牌话术备好，今天下一次劝说成功率 +30%", "info");
    return envelope(state, {
      title: "🗣️ 金牌话术",
      text: `你把话术在心里过了一遍。今天下一次劝说（硬性条件不满足的组合）成功率 +30%，用完即止、过夜作废。${costLine}`,
      kind: "info",
      fx: "sparkle",
      coins: 0,
      rep: 0,
    });
  }
  state.threadBoostDay = state.day;
  addLog(state, "🏮 月老显灵，今天介绍成功率 +8%", "info");
  return envelope(state, {
    title: "🏮 月老显灵",
    text: `你给月老上了炷香，店里的红线都泛起光。今天所有恋爱介绍成功率 +8%，过夜作废。${costLine}`,
    kind: "info",
    fx: "sparkle",
    coins: -def.coins,
    rep: 0,
  });
}

// Chat cost tiers: lifestyle is cheap small talk; income / family /
// marriage views / dealbreakers are decisive but cost more patience.
// Consecutive same-day interrogation of one client escalates in slots,
// patience and trust (it feels like a census, not a conversation);
// waiting until tomorrow resets the escalation.
export const KEY_TALK_TOPICS = ["income", "family", "marriage", "heart"];
export function talkCostOf(
  client: Client,
  topic: string,
  state?: GameState,
): { slots: number; patience: number; trust: number; sensitive: boolean; key: boolean } {
  const n = Math.min(client.talksToday, 4);
  const key = KEY_TALK_TOPICS.includes(topic);
  const sensitive = topic === client.sensitiveTopic && topic !== "heart";
  // Staff assigned to 打听 today softens the interrogation cost.
  const scout = state ? staffRoleActive(state, "scout") : false;
  const trustSign = state ? activeSign(state)?.id === "trust" : false;
  const patience = Math.max(0, [0, 1, 3, 5, 7][n]! + (key ? 1 : 0) - (scout ? 1 : 0) - (trustSign ? 1 : 0));
  let trust = sensitive ? -(8 + 4 * n) : [3, 0, -6, -10, -12][n]!;
  if (scout && sensitive) trust = Math.ceil(trust / 2);
  if (trustSign) trust = trust > 0 ? trust + 2 : Math.ceil(trust / 2);
  return { slots: n >= 2 ? 2 : 1, patience, trust, sensitive, key };
}

const TRUE_HEARTS = [
  "其实我嘴上说随便，心里就想要个「{want}」的人，别的都好商量。",
  "跟你说实话，我相亲相怕了，就盼着对方「{want}」，别让我再猜了。",
  "我妈催得紧，但我自己就一个要求：对方得「{want}」。",
  "别看我资料写得热闹，我真正想要的，就是「{want}」这份踏实。",
];

export type ClientOverrides = {
  surname?: string;
  gender?: "男" | "女";
  ageMin?: number;
  ageMax?: number;
  jobPool?: string[];
  traitPool?: string[];
  secondGen?: boolean;
  origin?: string;
  quote?: string;
};

export function portraitPoolSize(age: number, gender: "男" | "女" = "女"): number {
  // f11 is male: young women have 17 portraits, young men 19.
  return age >= 40 ? 4 : gender === "女" ? 17 : 19;
}
function nameHash(name: string): number {
  let h = 2166136261;
  for (const ch of name) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return h >>> 0;
}
// Pick a portrait nobody currently in the shop (same gender + age band)
// is using, starting from the name hash so it is stable and varied.
export function pickPortrait(
  taken: Set<number>,
  age: number,
  name: string,
  gender: "男" | "女" = "女",
): number {
  const size = portraitPoolSize(age, gender);
  const start = nameHash(name) % size;
  for (let i = 0; i < size; i++) {
    const idx = (start + i) % size;
    if (!taken.has(idx)) return idx;
  }
  return start;
}

export function makeClient(state: GameState, forceVip = false, over: ClientOverrides = {}): Client {
  // Active ad audience biases who walks in.
  const adActive = state.day <= state.adUntilDay ? state.adAudience : "";
  if (!over.ageMin && adActive === "young") over = { ...over, ageMin: 22, ageMax: 30 };
  if (!over.ageMin && adActive === "senior")
    over = { ...over, ageMin: 42, ageMax: 62, traitPool: ["沉稳", "温柔", "直爽", "幽默"] };
  if (!over.jobPool && adActive === "coder")
    over = { ...over, jobPool: ["程序员", "工程师", "电竞选手", "设计师"] };
  // Keep the shop roughly balanced so there's always someone to introduce.
  const females = state.clients.filter((c) => c.gender === "女").length;
  const males = state.clients.length - females;
  const gender: "男" | "女" =
    over.gender ??
    (females > males + 1 ? "男" : males > females + 1 ? "女" : Math.random() < 0.5 ? "女" : "男");
  // Avoid reusing a name that's already in the shop or the archives, so
  // search and follow-up text never point at two different people.
  const takenNames = new Set([
    ...state.clients.map((c) => c.name),
    ...state.couples.flatMap((c) => [c.a.name, c.b.name]),
    ...state.buddies.flatMap((bd) => [bd.a.name, bd.b.name]),
  ]);
  let name = "";
  for (let i = 0; i < 40; i++) {
    name = (over.surname ?? rand(SURNAMES)) + rand(gender === "女" ? FEMALE_GIVEN : MALE_GIVEN);
    if (!takenNames.has(name)) break;
  }
  const age =
    (over.ageMin ?? 22) +
    Math.floor(Math.random() * Math.max(1, (over.ageMax ?? 39) - (over.ageMin ?? 22) + 1));
  const traits = over.traitPool
    ? [...new Set([rand(over.traitPool), rand(TRAITS)])].slice(0, 2)
    : pickN(TRAITS, 2);
  while (traits.length < 2) {
    const t = rand(TRAITS);
    if (!traits.includes(t)) traits.push(t);
  }
  const hobbies = pickN(HOBBIES, 2);
  const wantPool = [...TRAITS, ...HOBBIES].filter((w) => !traits.includes(w) && !hobbies.includes(w));
  const want = rand(wantPool);
  const dealPool = TRAITS.filter((t) => !traits.includes(t) && t !== want);
  const recentQuotes = new Set(
    state.recentLines.filter((k) => k.startsWith("quote:")).map((k) => Number(k.slice(6))),
  );
  const quotePool = QUOTES.filter(
    (q, i) => !state.clients.some((c) => c.quote === q) && !recentQuotes.has(i),
  );
  const vip =
    forceVip ||
    Math.random() <
      0.08 + state.level * 0.02 + Math.min(0.1, state.reputation / 500) + (adActive === "young" ? 0.08 : 0);
  // Patience = days the client will wait for you to arrange something.
  // Short enough that parking someone while you interrogate everyone
  // else genuinely risks losing them (and reputation) when it hits 0.
  const maxPatience =
    (vip ? 24 + Math.floor(Math.random() * 12) : 16 + Math.floor(Math.random() * 10)) +
    (adActive === "senior" ? 8 : 0);
  const job = over.jobPool ? rand(over.jobPool) : rand(JOBS);
  const profile = genProfile(gender, age, job, vip);
  // A quarter of clients arrive with a commission: a deadline and a bounty
  // on top of the fee if you match them in time.
  const commission =
    Math.random() < 0.25
      ? {
          deadlineDay: state.day + 10 + Math.floor(Math.random() * 11),
          bounty: Math.min(400, 80 + profile.income * 4 + (vip ? 80 : 0)),
          text: "限时委托：期限内找到合心意的，额外赏金奉上",
          negotiated: false,
          rush: false,
          minScore: 0,
        }
      : null;
  if (commission) commission.text = `限时委托：第 ${commission.deadlineDay} 天前撮合成功，额外赏金 ${commission.bounty} 金币`;
  return {
    id: nextId(state, "c"),
    name,
    gender,
    age,
    job,
    traits,
    hobbies,
    want,
    dealbreaker: rand(dealPool),
    quote: over.quote ?? (() => {
      const q = quotePool.length > 0 ? rand(quotePool) : rand(QUOTES);
      const qi = QUOTES.indexOf(q);
      if (qi >= 0) {
        state.recentLines = [
          ...state.recentLines.filter((k) => !k.startsWith("quote:")),
          ...[...recentQuotes].slice(-9).map((i) => `quote:${i}`),
          `quote:${qi}`,
        ].slice(-48);
      }
      return q;
    })(),
    revealed: 0,
    trueHeart: rand(TRUE_HEARTS).replace("{want}", want),
    secondGen: over.secondGen ?? false,
    origin: over.origin ?? "",
    patience: maxPatience,
    maxPatience,
    vip,
    buddyId: null,
    buddyName: "",
    wingmanBoost: false,
    ...profile,
    favor: 50,
    talksToday: 0,
    knownTopics: [],
    commission,
    lastFailDim: "",
    lastFailDimLabel: "",
    lastFailPartner: "",
    failCount: 0,
    needsRemedy: false,
    rematchBoost: false,
    appearance: (() => {
      // Aesthetic constraints: hairstyles, outfits and accessories are
      // picked from pools that fit the client's gender and age, hair is
      // natural-toned (a muted fashion tint only for the young, rarely),
      // and older clients get elegant silver instead of garish colour.
      // Styles: 0 side-part/pixie, 1 long straight, 2 bun, 3 swept-back,
      // 4 bob, 5 curls, 6 high ponytail, 7 big waves, 8 crew cut,
      // 9 three-seven part (him) / low ponytail (her), 10 french bangs,
      // 11 collarbone length, 12 wool curls, 13 wolf cut, 14 textured
      // crop, 15 half-bun (young her) / elegant low bun (older her).
      // Pools fit gender and age so nobody gets a style that fights
      // their face: no wolf cut on a 60-year-old, no crew cut on her.
      // Young women only get young hair (long straight / waves / high
      // ponytail / collarbone / french bangs / half-up) — no wool curls,
      // low bun or bob that ages them. Men only get short neat cuts.
      const hairStyle =
        gender === "女"
          ? age >= 55
            ? rand([2, 11, 7, 1, 11, 2])
            : age >= 40
              ? rand([11, 7, 1, 11, 2, 7])
              : rand([1, 1, 7, 7, 11, 11, 10, 6, 15, 1, 7, 11])
          : age >= 55
            ? rand([0, 3, 8, 0])
            : age >= 40
              ? rand([0, 3, 9, 0, 3, 8])
              : rand([0, 9, 14, 3, 13, 9, 0, 14, 9, 3]);
      let hair = rand(HAIRS_NATURAL);
      if (age < 30 && Math.random() < 0.04) hair = rand(HAIRS_FASHION);
      if (age >= 55 && Math.random() < 0.75) hair = rand(["#d8d5e2", "#c9c6d4", "#b3b0bf"]);
      else if (age >= 48 && Math.random() < 0.22) hair = rand(["#6b6b73", "#4a3220"]);
      // Outfit: 0 knit, 1 blouse/shirt, 2 blazer, 3 dress (her),
      // 4 qipao-inspired (her) / denim jacket (him), 5 chiffon dress
      // (her) / sweater vest (him). VIPs dress a notch sharper.
      const outfit =
        gender === "女"
          ? vip
            ? rand([3, 3, 4, 5, 2, 3])
            : age >= 55
              ? rand([4, 2, 1, 3, 5])
              : age >= 40
                ? rand([3, 5, 2, 1, 4, 3, 0])
                : rand([3, 3, 5, 5, 0, 1, 2, 4, 3, 0])
          : vip
            ? rand([2, 2, 1, 4])
            : rand([2, 1, 0, 4, 5, 1, 0, 2]);
      // Accessory: 0 none, 1 glasses, 2 bow, 3 hat/cap, 4 brooch, 5 jewellery/watch.
      let accessory =
        gender === "女" ? rand([0, 0, 0, 0, 1, 2, 5, 5, 3]) : rand([0, 0, 0, 1, 1, 4, 5, 3]);
      if (age >= 55 && Math.random() < 0.35) accessory = 1;
      if (age >= 45 && accessory === 2) accessory = rand([0, 5]);
      // No beret/cap squashing a ponytail, bun or big-volume waves.
      if (accessory === 3 && [2, 6, 7, 15].includes(hairStyle)) accessory = gender === "女" ? 5 : 4;
      if (vip && accessory === 0 && Math.random() < 0.6) accessory = gender === "女" ? 5 : 4;
      // Skin and shirt are both from the curated palettes above, so any
      // pairing reads coordinated; build stays in a flattering range.
      return {
        skin: rand(SKINS),
        hair,
        hairStyle,
        shirt: rand(gender === "女" ? SHIRTS_F : SHIRTS_M),
        accessory,
        outfit,
        build: rand([0, 0, 0, 1, 2]),
        portrait: pickPortrait(
          new Set(
            state.clients
              .filter((c) => c.gender === gender && (c.age >= 40) === (age >= 40))
              .map((c) => c.appearance.portrait),
          ),
          age,
          name,
          gender,
        ),
      };
    })(),
  };
}

export function newGame(): GameState {
  const state: GameState = {
    version: 1,
    coins: 300,
    reputation: 10,
    level: 1,
    day: 1,
    clients: [],
    couples: [],
    staff: { eye: false, talk: false },
    staffAssignment: { eye: "", talk: "" },
    staffAssignmentDay: 0,
    dailyGoal: null,
    portraitFixV1: true,
    opening: { day: 0, signId: "", streak: 0, bestStreak: 0, lastOpenDay: 0, claimedMilestones: [] },
    combo: { count: 0, best: 0, lastSuccessDay: 0 },
    period: { weekIndex: 0, weekPoints: 0, weekClaimed: [], monthIndex: 0, monthPoints: 0, monthClaimed: [] },
    rankSeen: 0,
    pendingPromotion: "",
    letters: [],
    blessedAnniversaries: [],
    wallMilestones: [],
    story: { azhen: 0, cat: 0, regular: 0, decor: [] },
    unlockedSeen: ["sign", "rank"],
    pendingUnlocks: [],
    lastSeenAt: 0,
    pendingOffline: null,
    skillReadyDay: { eye: 0, talk: 0, thread: 0, soothe: 0 },
    goldTongueDay: 0,
    threadBoostDay: 0,
    adAudience: "",
    adUntilDay: 0,
    arrivalCredit: 0,
    eventUntilDay: 0,
    lastEventDay: -999,
    yearSuccesses: 0,
    titles: [],
    pendingSecondGen: [],
    pendingCoupleEvent: null,
    buddies: [],
    buddyDiscovered: false,
    decor: { yiqiHall: false, teaCorner: false },
    renovations: [],
    pendingBuddyEvent: null,
    log: [],
    stats: {
      attempts: 0, successes: 0, failures: 0, married: 0, babies: 0, breakups: 0,
      earned: 0, followups: 0, chats: 0, datesPlanned: 0, quarrelsResolved: 0,
      eventsHeld: 0, secondGen: 0, buddies: 0, bestWingman: 0, doubleHappiness: 0, donated: 0, commissionsDone: 0, premiumSold: 0, clientsLeft: 0, goalsDone: 0, skillsUsed: 0, negotiations: 0, rescues: 0, remedies: 0, signsDrawn: 0, lettersReceived: 0, blessings: 0, storyChoices: 0, offlineEarned: 0, periodClaims: 0,
    },
    triedPairs: [],
    pendingEvent: null,
    slotsLeft: 4,
    pricing: "standard",
    pendingDateEvent: null,
    hasCat: false,
    recentLines: [],
    seq: 0,
  };
  for (let i = 0; i < levelInfo(1).capacity; i++) state.clients.push(makeClient(state));
  addLog(state, "婚恋介绍所开张啦！第一批客户已经在店里等着了。", "info");
  return state;
}


// ---------- Multi-dimensional client profiles ----------
// Public: height / education / hometown. Hidden until chatted about:
// income & housing, family background, lifestyle, marriage views.
// Requirements are stated upfront (that's the commission), so the player
// can see hard conditions before wasting a date.

export const EDUCATIONS = ["高中", "大专", "本科", "硕士", "博士"];
export const TALK_TOPICS = [
  { id: "income", name: "聊工作收入", icon: "💼", desc: "月薪、房车情况（关键信息，耐心消耗更高）" },
  { id: "family", name: "聊家庭", icon: "🏠", desc: "独生/多子女、父母情况（关键信息）" },
  { id: "lifestyle", name: "聊生活", icon: "🌙", desc: "作息、消费观、烟酒宠物（次要信息，便宜）" },
  { id: "marriage", name: "聊婚恋观", icon: "💍", desc: "何时结婚、要不要孩子、定居城市（关键信息）" },
  { id: "heart", name: "聊雷区真心话", icon: "💬", desc: "最受不了什么、真正想要什么（关键信息）" },
] as const;
export const TOPIC_CARDS = [
  { id: "travel", name: "聊旅行", icon: "🧳" },
  { id: "family", name: "聊家庭", icon: "🏠" },
  { id: "work", name: "聊工作", icon: "💼" },
  { id: "future", name: "聊未来", icon: "🔮" },
  { id: "food", name: "聊美食", icon: "🍜" },
] as const;
// Gifts are prepared (and paid for) by the agency: a small investment
// decision, not a free +3. Tea used to be strictly dominant.
export const GIFTS = [
  { id: "none", name: "不带礼物", icon: "—", cost: 0 },
  { id: "flower", name: "鲜花", icon: "💐", cost: 15 },
  { id: "book", name: "一本书", icon: "📖", cost: 20 },
  { id: "tea", name: "奶茶", icon: "🧋", cost: 10 },
  { id: "wine", name: "红酒", icon: "🍷", cost: 30 },
] as const;

export function giftCostOf(gift: string): number {
  return GIFTS.find((g) => g.id === gift)?.cost ?? 0;
}
export const PRICING_TIERS = [
  { id: "budget", name: "亲民价", feeMul: 0.8, arrivalMul: 1.35, desc: "介绍费八折，客流 +35%，口碑涨得快" },
  { id: "standard", name: "标准价", feeMul: 1, arrivalMul: 1, desc: "明码标价，客流与收费均衡" },
  { id: "premium", name: "高端价", feeMul: 1.35, arrivalMul: 0.7, desc: "介绍费 +35%，客流 -30%，客户更挑剔但成了口碑 +1" },
] as const;

const HIGH_INCOME_JOBS = ["律师", "飞行员", "建筑师", "心理咨询师", "主播", "电竞选手", "宇航员培训生", "工程师", "程序员", "中医师"];
const MID_INCOME_JOBS = ["教师", "护士", "设计师", "公务员", "摄影师", "销售", "咖啡师", "花店老板", "烘焙师", "图书管理员", "消防员", "兽医", "作家", "宠物美容师", "非遗传承人", "猫咖店长", "健身教练", "运动员", "舞者", "魔术师"];

function seededRng(seedText: string): () => number {
  let h = 2166136261;
  for (const ch of seedText) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

type ProfileFields = Pick<
  Client,
  | "height" | "income" | "education" | "family" | "hometown" | "housing" | "hasCar"
  | "schedule" | "spending" | "pet" | "habits" | "marryWhen" | "kids" | "settle"
  | "reqHeight" | "reqIncome" | "reqAgeLo" | "reqAgeHi" | "reqLocal" | "sensitiveTopic"
>;

function genProfile(
  gender: "男" | "女",
  age: number,
  job: string,
  vip: boolean,
  rng: () => number = Math.random,
): ProfileFields {
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)] ?? arr[0]!;
  const height =
    gender === "男" ? 165 + Math.floor(rng() * 21) : 152 + Math.floor(rng() * 21);
  const base = HIGH_INCOME_JOBS.includes(job) ? 18 : MID_INCOME_JOBS.includes(job) ? 9 : 5;
  const income = Math.max(
    3,
    Math.round((base + rng() * base * 1.1 + Math.max(0, age - 25) * 0.35) * (vip ? 1.7 : 1)),
  );
  const eduRoll = rng();
  const education =
    age >= 50
      ? pick(["高中", "大专", "本科"])
      : eduRoll < 0.08
        ? "高中"
        : eduRoll < 0.28
          ? "大专"
          : eduRoll < 0.72
            ? "本科"
            : eduRoll < 0.93
              ? "硕士"
              : "博士";
  const hometown = rng() < 0.55 ? "本地" : "外地";
  const housing =
    income >= 22 && rng() < 0.75
      ? "有房"
      : hometown === "本地" && rng() < 0.4
        ? "与父母住"
        : "租房";
  return {
    height,
    income,
    education,
    family: pick(["独生子女", "独生子女", "有兄弟姐妹", "有兄弟姐妹", "父母离异", "单亲家庭"]),
    hometown,
    housing,
    hasCar: income >= 14 ? rng() < 0.7 : rng() < 0.25,
    schedule: pick(["早睡早起", "作息规律", "作息规律", "夜猫子"]),
    spending: pick(["节俭持家", "量入为出", "量入为出", "享受生活"]),
    pet: pick(["爱猫", "爱狗", "爱猫爱狗", "不养宠物", "宠物过敏"]),
    habits: pick(["不烟不酒", "不烟不酒", "偶尔小酌", "偶尔小酌", "抽烟"]),
    marryWhen: age >= 34 ? pick(["想尽快结婚", "想尽快结婚", "一两年内"]) : pick(["想尽快结婚", "一两年内", "一两年内", "不着急，先恋爱"]),
    kids: pick(["想要孩子", "想要孩子", "顺其自然", "顺其自然", "不要孩子"]),
    settle: hometown === "本地" ? (rng() < 0.85 ? "本地定居" : "可去外地") : pick(["本地定居", "可去外地", "想回老家"]),
    // Hard conditions should force the player to check profiles, not
    // block over half of all pairs (simulated 53% blocked before).
    reqHeight:
      gender === "女"
        ? rng() < 0.5
          ? 0
          : Math.min(182, Math.max(165, height + 2 + Math.floor(rng() * 7)))
        : rng() < 0.15
          ? 152 + Math.floor(rng() * 8)
          : 0,
    reqIncome: gender === "女" ? pick([0, 0, 0, 0, 8, 10, 12]) : pick([0, 0, 0, 0, 0, 5]),
    reqAgeLo: Math.max(20, age - (gender === "女" ? 7 + Math.floor(rng() * 5) : 11 + Math.floor(rng() * 6))),
    reqAgeHi: age + (gender === "女" ? 10 + Math.floor(rng() * 6) : 7 + Math.floor(rng() * 5)),
    reqLocal: rng() < 0.15,
    sensitiveTopic: pick(["income", "family", "marriage", "income", "family"]),
  };
}

// Old saves: backfill a stable profile derived from id+name so the same
// client keeps the same height/income across loads.
export function backfillProfile(client: Client): Client {
  if (client.height > 0 && client.education) return client;
  const profile = genProfile(
    client.gender,
    client.age,
    client.job,
    client.vip,
    seededRng(`${client.id}|${client.name}`),
  );
  return { ...client, ...profile };
}

export function requirementText(c: Client): string {
  const parts: string[] = [];
  if (c.reqHeight > 0) parts.push(`身高≥${c.reqHeight}`);
  if (c.reqIncome > 0) parts.push(`月薪≥${c.reqIncome}k`);
  parts.push(`${c.reqAgeLo}-${c.reqAgeHi}岁`);
  if (c.reqLocal) parts.push("必须本地定居");
  return parts.join(" · ");
}

// Hard conditions: unmet = the client refuses outright (unless persuaded).
// With reveal=false, hidden profile values (income, settle plans) stay
// hidden in the explanation until the player has chatted about them —
// the requirement itself is public, the other person's numbers are not.
export function hardBlocks(a: Client, b: Client, reveal = true): string[] {
  const blocks: string[] = [];
  const check = (who: Client, other: Client) => {
    if (who.reqHeight > 0 && other.height < who.reqHeight)
      blocks.push(`${who.name}要求身高≥${who.reqHeight}，${other.name}只有${other.height}`);
    if (who.reqIncome > 0 && other.income < who.reqIncome)
      blocks.push(
        reveal || other.knownTopics.includes("income")
          ? `${who.name}要求月薪≥${who.reqIncome}k，${other.name}是${other.income}k`
          : `${who.name}要求月薪≥${who.reqIncome}k，${other.name}的收入还没打听出来`,
      );
    if (other.age < who.reqAgeLo || other.age > who.reqAgeHi)
      blocks.push(`${who.name}只接受${who.reqAgeLo}-${who.reqAgeHi}岁，${other.name}${other.age}岁`);
    if (who.reqLocal && other.settle !== "本地定居")
      blocks.push(
        reveal || other.knownTopics.includes("marriage")
          ? `${who.name}必须本地定居，${other.name}想「${other.settle}」`
          : `${who.name}必须本地定居，${other.name}的定居打算还没打听出来`,
      );
  };
  check(a, b);
  check(b, a);
  return blocks;
}

export type CompatDim = { key: string; label: string; score: number; reasons: string[] };

const clampScore = (v: number) => Math.max(5, Math.min(99, Math.round(v)));

// Six-dimension compatibility: 门当户对 / 三观 / 性格 / 爱好 / 生活方式 / 眼缘.
export function dimsOf(a: Client, b: Client): CompatDim[] {
  const dims: CompatDim[] = [];
  {
    let s = 52;
    const r: string[] = [];
    const ratio = Math.max(a.income, b.income) / Math.max(1, Math.min(a.income, b.income));
    if (ratio <= 1.4) { s += 14; r.push(`收入接近（${a.income}k / ${b.income}k）+14`); }
    else if (ratio <= 2.2) { s += 5; r.push(`收入有差距但可接受 +5`); }
    else { s -= 12; r.push(`收入差距大（${a.income}k / ${b.income}k）-12`); }
    const eduDiff = Math.abs(EDUCATIONS.indexOf(a.education) - EDUCATIONS.indexOf(b.education));
    if (eduDiff === 0) { s += 10; r.push(`学历相当（${a.education}）+10`); }
    else if (eduDiff === 1) { s += 4; r.push("学历接近 +4"); }
    else { s -= 8; r.push(`学历差距大（${a.education} / ${b.education}）-8`); }
    if (a.housing === "有房" && b.housing === "有房") { s += 8; r.push("双方都有房，底气足 +8"); }
    else if (a.housing === "有房" || b.housing === "有房") { s += 4; r.push("一方有房，婚房有着落 +4"); }
    else if (a.housing === "租房" && b.housing === "租房") { s -= 5; r.push("双方都租房，房租压力 -5"); }
    if (a.family === b.family) { s += 4; r.push(`家庭背景相似（${a.family}）+4`); }
    dims.push({ key: "family", label: "门当户对", score: clampScore(s), reasons: r });
  }
  {
    let s = 50;
    const r: string[] = [];
    if (a.marryWhen === b.marryWhen) { s += 14; r.push(`结婚节奏一致（${a.marryWhen}）+14`); }
    else if (
      (a.marryWhen === "想尽快结婚" && b.marryWhen === "不着急，先恋爱") ||
      (b.marryWhen === "想尽快结婚" && a.marryWhen === "不着急，先恋爱")
    ) { s -= 18; r.push("一个催婚一个不急，节奏冲突 -18"); }
    if (a.kids === b.kids) { s += 14; r.push(`生育观一致（${a.kids}）+14`); }
    else if (
      (a.kids === "想要孩子" && b.kids === "不要孩子") ||
      (b.kids === "想要孩子" && a.kids === "不要孩子")
    ) { s -= 24; r.push("一个想要孩子一个丁克，硬冲突 -24"); }
    if (a.settle === b.settle) { s += 12; r.push(`定居想法一致（${a.settle}）+12`); }
    else if (a.settle === "想回老家" || b.settle === "想回老家") { s -= 10; r.push("定居城市谈不拢 -10"); }
    if (a.spending === b.spending) { s += 8; r.push(`消费观合拍（${a.spending}）+8`); }
    else if (
      (a.spending === "节俭持家" && b.spending === "享受生活") ||
      (b.spending === "节俭持家" && a.spending === "享受生活")
    ) { s -= 10; r.push("消费观冲突：节俭 vs 享受 -10"); }
    dims.push({ key: "values", label: "三观", score: clampScore(s), reasons: r });
  }
  {
    let s = 48;
    const r: string[] = [];
    let comp = 0;
    for (const t of a.traits) {
      const list = COMPLEMENTS[t] ?? [];
      if (b.traits.some((bt) => list.includes(bt))) comp += 8;
    }
    comp = Math.min(comp, 16);
    if (comp > 0) { s += comp; r.push(`性格互补 +${comp}`); }
    const shared = a.traits.filter((t) => b.traits.includes(t));
    if (shared.length > 0) { s += 5; r.push(`都${shared[0]}，臭味相投 +5`); }
    if (b.traits.includes(a.want) || b.hobbies.includes(a.want)) { s += 9; r.push(`${a.name}想要的「${a.want}」TA 正好有 +9`); }
    if (a.traits.includes(b.want) || a.hobbies.includes(b.want)) { s += 9; r.push(`${b.name}想要的「${b.want}」TA 正好有 +9`); }
    if (b.traits.includes(a.dealbreaker)) { s -= 26; r.push(`${a.name}最受不了「${a.dealbreaker}」 -26`); }
    if (a.traits.includes(b.dealbreaker)) { s -= 26; r.push(`${b.name}最受不了「${b.dealbreaker}」 -26`); }
    dims.push({ key: "traits", label: "性格", score: clampScore(s), reasons: r });
  }
  {
    let s = 46;
    const r: string[] = [];
    const shared = a.hobbies.filter((h) => b.hobbies.includes(h));
    for (const h of shared) { s += 16; r.push(`都爱${h} +16`); }
    if (shared.length === 0) { s -= 4; r.push("爱好没有交集，要靠培养 -4"); }
    if (a.job === b.job) { s += 6; r.push("同行有共同语言 +6"); }
    dims.push({ key: "hobbies", label: "爱好", score: clampScore(s), reasons: r });
  }
  {
    let s = 52;
    const r: string[] = [];
    if (a.schedule === b.schedule) { s += 12; r.push(`作息一致（${a.schedule}）+12`); }
    else if (
      (a.schedule === "夜猫子" && b.schedule === "早睡早起") ||
      (b.schedule === "夜猫子" && a.schedule === "早睡早起")
    ) { s -= 12; r.push("作息冲突：夜猫子 vs 早睡早起 -12"); }
    const petClash =
      (a.pet === "宠物过敏" && (b.pet.includes("爱猫") || b.pet.includes("爱狗"))) ||
      (b.pet === "宠物过敏" && (a.pet.includes("爱猫") || a.pet.includes("爱狗")));
    if (petClash) { s -= 20; r.push("宠物过敏 vs 爱宠，硬冲突 -20"); }
    else if (a.pet === b.pet && a.pet !== "不养宠物") { s += 8; r.push(`都${a.pet} +8`); }
    if (a.habits === "抽烟" && b.habits === "不烟不酒") { s -= 8; r.push(`${b.name}不烟不酒，介意抽烟 -8`); }
    if (b.habits === "抽烟" && a.habits === "不烟不酒") { s -= 8; r.push(`${a.name}不烟不酒，介意抽烟 -8`); }
    if (a.habits === b.habits) { s += 5; r.push(`烟酒习惯一致（${a.habits}）+5`); }
    dims.push({ key: "lifestyle", label: "生活方式", score: clampScore(s), reasons: r });
  }
  {
    let s = 52;
    const r: string[] = [];
    const male = a.gender === "男" ? a : b;
    const female = a.gender === "女" ? a : b;
    const hDiff = male.height - female.height;
    if (hDiff >= 5 && hDiff <= 18) { s += 14; r.push(`身高差 ${hDiff}cm，站一起很搭 +14`); }
    else if (hDiff >= 0) { s += 5; r.push(`身高接近（${male.height}/${female.height}）+5`); }
    else { s -= 8; r.push(`女方比男方高 ${-hDiff}cm，有点在意 -8`); }
    const ageDiff = Math.abs(a.age - b.age);
    if (ageDiff <= 2) { s += 10; r.push("年龄相仿 +10"); }
    else if (ageDiff <= 5) { s += 5; r.push("年龄差距不大 +5"); }
    else if (ageDiff > 10) { s -= 10; r.push("年龄差有点大 -10"); }
    if (a.appearance.build === b.appearance.build) { s += 4; r.push("体型相称 +4"); }
    dims.push({ key: "looks", label: "眼缘", score: clampScore(s), reasons: r });
  }
  return dims;
}

const DIM_WEIGHTS: Record<string, number> = {
  family: 0.18, values: 0.22, traits: 0.22, hobbies: 0.14, lifestyle: 0.12, looks: 0.12,
};

// Who pays for the date: the clients, not the agency. Decided by income
// and temperament, and always stated in the settlement.
export function payerOf(a: Client, b: Client): string {
  const male = a.gender === "男" ? a : b;
  const female = a.gender === "女" ? a : b;
  if (male.traits.includes("浪漫") || male.income >= female.income * 1.35)
    return `${male.name} 请客`;
  if (female.income >= male.income * 1.6) return `${female.name} 请客`;
  return "两人 AA";
}

export function feeOf(state: GameState, score: number, a: Client, b: Client, planFeeMul: number): number {
  const mul = levelInfo(state.level).rewardMul;
  const vipMul = a.vip || b.vip ? 1.5 : 1;
  const pricing = PRICING_TIERS.find((t) => t.id === state.pricing) ?? PRICING_TIERS[1];
  return Math.round(
    (60 + score * 1.6) *
      mul *
      vipMul *
      planFeeMul *
      (state.staff.eye ? 1.1 : 1) *
      pricing.feeMul *
      signFeeMul(state) *
      rankOf(state).feeMul *
      (state.story.decor.includes("azhenLedger") ? 1.02 : 1),
  );
}

// Topic card + gift choices: right picks resonate, wrong picks step on toes.
export function dateExtras(
  a: Client,
  b: Client,
  topic: string,
  gift: string,
): { bonus: number; notes: string[] } {
  let bonus = 0;
  const notes: string[] = [];
  const both = [a, b];
  if (topic === "travel") {
    if (both.some((c) => c.hobbies.some((h) => ["徒步", "露营", "摄影", "逛夜市"].includes(h)))) {
      bonus += 6; notes.push("聊旅行聊到心坎里 +6");
    } else { bonus -= 2; notes.push("聊旅行没什么共鸣 -2"); }
  } else if (topic === "family") {
    if (both.some((c) => c.family === "父母离异" || c.family === "单亲家庭")) {
      bonus -= 6; notes.push("聊家庭戳到了痛处 -6");
    } else { bonus += 5; notes.push("聊家庭聊出了亲切感 +5"); }
  } else if (topic === "work") {
    if (a.job === b.job || both.some((c) => c.traits.includes("理性"))) {
      bonus += 5; notes.push("聊工作有共同语言 +5");
    } else { bonus -= 3; notes.push("约会聊工作，有点像面试 -3"); }
  } else if (topic === "future") {
    if (a.marryWhen === b.marryWhen && a.settle === b.settle) {
      bonus += 7; notes.push("聊未来越聊越合拍 +7");
    } else { bonus -= 5; notes.push("聊未来发现规划不一致 -5"); }
  } else if (topic === "food") {
    if (both.some((c) => c.traits.includes("吃货") || c.hobbies.some((h) => ["做饭", "烘焙", "逛夜市"].includes(h)))) {
      bonus += 6; notes.push("聊美食聊饿了，约了下顿 +6");
    } else { bonus -= 2; notes.push("只聊吃显得没深度，对方有点走神 -2"); }
  }
  if (gift === "flower") {
    if (both.some((c) => c.traits.includes("浪漫"))) { bonus += 5; notes.push("鲜花送到了浪漫的人心上 +5"); }
    else { bonus += 2; notes.push("鲜花不出错 +2"); }
  } else if (gift === "book") {
    if (both.some((c) => c.traits.includes("文艺") || c.hobbies.includes("看书"))) {
      bonus += 6; notes.push("那本书正好是 TA 想看的 +6");
    } else { bonus -= 2; notes.push("送书对方不爱看，有点尬 -2"); }
  } else if (gift === "tea") {
    bonus += 3; notes.push("奶茶人人爱 +3");
  } else if (gift === "wine") {
    if (both.some((c) => c.habits === "不烟不酒")) { bonus -= 7; notes.push("对方不烟不酒，红酒送错了 -7"); }
    else { bonus += 4; notes.push("红酒助兴 +4"); }
  }
  return { bonus, notes };
}

const DATE_EVENTS = [
  {
    title: "约会小插曲：前任出现了",
    text: "正聊得开心，一方的「前任」恰好路过，还热情地打了招呼，气氛瞬间微妙。",
    choices: ["帮圆场：大方介绍「这是我朋友」", "说实话：坦白就是前任，早就翻篇了", "转移话题：赶紧聊起菜单"],
  },
  {
    title: "约会小插曲：手机响个不停",
    text: "一方的手机接连响起，是工作群在催方案，对方一脸歉意。",
    choices: ["帮圆场：夸 TA 事业心强", "说实话：提醒 TA 约会时专心点", "转移话题：聊起各自的工作趣事"],
  },
  {
    title: "约会小插曲：聊到敏感话题",
    text: "聊着聊着提到了收入和房子，空气安静了两秒。",
    choices: ["帮圆场：把话题带到生活品质上", "说实话：摊开聊，婚恋本来就要谈钱", "转移话题：赶紧夸对方今天的穿搭"],
  },
  {
    title: "约会小插曲：下雨了",
    text: "出门时突然下起雨，只有一把伞，两个人站在屋檐下。",
    choices: ["帮圆场：把伞往对方那边倾", "说实话：提议去便利店再买一把", "转移话题：聊起小时候淋雨的糗事"],
  },
  {
    title: "约会小插曲：菜上错了",
    text: "服务员把邻桌的菜端了上来，其中一方正好对那道菜过敏，场面有点尴尬。",
    choices: ["帮圆场：笑着请服务员换回来", "说实话：直接说明过敏，顺便聊起饮食习惯", "转移话题：夸这家店生意真好"],
  },
  {
    title: "约会小插曲：妈妈来电",
    text: "一方的妈妈打来视频电话，张口就问「相亲怎么样啦」，对方手忙脚乱。",
    choices: ["帮圆场：大方挥手打个招呼", "说实话：让 TA 先接，体谅父母心切", "转移话题：聊起各自爸妈的催婚招数"],
  },
  {
    title: "约会小插曲：认错人了",
    text: "一个陌生人拍了拍其中一方的肩膀喊错了名字，还热情地聊了半天。",
    choices: ["帮圆场：笑着解围，说认错人啦", "说实话：等对方说完再澄清", "转移话题：聊起自己被认错的糗事"],
  },
  {
    title: "约会小插曲：钱包忘带了",
    text: "结账时一方摸遍口袋，钱包和手机都没电了，脸一下子红了。",
    choices: ["帮圆场：另一方先垫上，约好下次请回来", "说实话：坦白窘境，看对方反应", "转移话题：先去前台借充电宝"],
  },
];

// ---------- Compatibility ----------

// Keep the explanation honest: negative reasons (dealbreakers, age gap)
// must never be crowded out of the list by positives, or the score looks
// unexplained. Negatives sort first, then positives fill the rest.
function trimReasons(reasons: string[], limit = 6): string[] {
  if (reasons.length <= limit) return reasons;
  const negative = reasons.filter((r) => / -\d+$/.test(r));
  const positive = reasons.filter((r) => !/ -\d+$/.test(r));
  return [...negative, ...positive].slice(0, Math.max(limit, negative.length));
}

export function compatOf(
  state: GameState,
  a: Client,
  b: Client,
): { score: number; reasons: string[]; dims: CompatDim[] } {
  const dims = dimsOf(a, b);
  let score = dims.reduce((sum, d) => sum + d.score * (DIM_WEIGHTS[d.key] ?? 0.15), 0);
  const reasons: string[] = [];
  // Surface the strongest signal from each dimension, negatives first.
  for (const d of dims) {
    const neg = d.reasons.filter((r) => / -\d+$/.test(r));
    const pos = d.reasons.filter((r) => !/ -\d+$/.test(r));
    reasons.push(...neg.slice(0, 1), ...pos.slice(0, 1));
  }
  const fortune = fortuneOf(state.day);
  if (a.traits.includes(fortune.trait) || b.traits.includes(fortune.trait)) {
    score += 4;
    reasons.push(`今日运势加持「${fortune.trait}」 +4`);
  }
  if ((state.staff.eye || a.revealed >= 1) && (state.staff.eye || b.revealed >= 1)) {
    score += 3;
    reasons.push("两位雷区都摸清了，避开雷区 +3");
  }
  // Failure memory: a client who failed on a dimension last time is
  // more sensitive to the same shortcoming — and relieved when the new
  // partner clearly covers it. This makes rematching a real decision.
  for (const c of [a, b]) {
    if (!c.lastFailDim) continue;
    const dim = dims.find((d) => d.key === c.lastFailDim);
    if (!dim) continue;
    if (dim.score < 55) {
      score -= 4;
      reasons.push(`${c.name}上次栽在「${c.lastFailDimLabel}」，这次同类短板更敏感 -4`);
    } else if (dim.score >= 70) {
      score += 2;
      reasons.push(`${c.name}上次栽在「${c.lastFailDimLabel}」，这次正好补上了 +2`);
    }
  }
  const blocks = hardBlocks(a, b);
  if (blocks.length > 0) reasons.unshift(`⚠️ 硬性条件未满足：${blocks[0]}`);
  score = clampScore(score);
  if (reasons.length === 0) reasons.push("缘分这事，说不清道不明");
  return { score, reasons: trimReasons(reasons, 8), dims };
}

export const BUDDY_THRESHOLD = 70;

// 义气契合度 for the same-gender easter egg. Shared hobbies count double
// (romance +14 -> buddy +28), so in practice a shared hobby is required
// to reach the threshold. Simulated pass rate ~6% per random same-gender
// pair (~12% on a crooked-red-thread day): rare, but findable, and the
// romance line stays dominant.
export function loyaltyOf(state: GameState, a: Client, b: Client): { score: number; reasons: string[] } {
  let score = 30;
  const reasons: string[] = [];

  const sharedHobbies = a.hobbies.filter((h) => b.hobbies.includes(h));
  for (const h of sharedHobbies) {
    score += 28;
    reasons.push(`都爱${h}，能玩到一块去 +28`);
  }

  let complementBonus = 0;
  for (const t of a.traits) {
    const comp = COMPLEMENTS[t] ?? [];
    if (b.traits.some((bt) => comp.includes(bt))) complementBonus += 7;
  }
  complementBonus = Math.min(complementBonus, 14);
  if (complementBonus > 0) {
    score += complementBonus;
    reasons.push(`性格互补，一个捧哏一个逗哏 +${complementBonus}`);
  }

  const sharedTraits = a.traits.filter((t) => b.traits.includes(t));
  if (sharedTraits.length > 0) {
    score += 6;
    reasons.push(`都${sharedTraits[0]}，臭味相投 +6`);
  }

  if (b.traits.includes(a.want) || b.hobbies.includes(a.want)) {
    score += 6;
    reasons.push(`聊得来：${b.name}正好有「${a.want}」 +6`);
  }
  if (a.traits.includes(b.want) || a.hobbies.includes(b.want)) {
    score += 6;
    reasons.push(`聊得来：${a.name}正好有「${b.want}」 +6`);
  }

  const ageDiff = Math.abs(a.age - b.age);
  if (ageDiff <= 2) {
    score += 6;
    reasons.push("同龄人，代沟不存在 +6");
  } else if (ageDiff <= 5) {
    score += 3;
    reasons.push("年龄相仿 +3");
  } else if (ageDiff > 10) {
    score -= 8;
    reasons.push("年龄差有点大，聊不到一块 -8");
  }

  if (b.traits.includes(a.dealbreaker)) {
    score -= 16;
    reasons.push(`${a.name}最受不了「${a.dealbreaker}」 -16`);
  }
  if (a.traits.includes(b.dealbreaker)) {
    score -= 16;
    reasons.push(`${b.name}最受不了「${b.dealbreaker}」 -16`);
  }

  if (a.job === b.job) {
    score += 5;
    reasons.push("同行，吐槽老板有共同语言 +5");
  }

  if (fortuneOf(state.day).crooked) {
    score += 10;
    reasons.push("今日红线有点歪 +10");
  }

  score = Math.max(5, Math.min(99, score));
  if (reasons.length === 0) reasons.push("义气这事，也得看缘分");
  return { score, reasons: trimReasons(reasons) };
}

export function pairKey(a: string, b: string): string {
  return [a, b].sort().join("|");
}

export function allPairs(state: GameState): z.infer<typeof pairSchema>[] {
  const out: z.infer<typeof pairSchema>[] = [];
  for (let i = 0; i < state.clients.length; i++) {
    for (let j = i + 1; j < state.clients.length; j++) {
      const a = state.clients[i]!;
      const b = state.clients[j]!;
      const tried = state.triedPairs.includes(pairKey(a.id, b.id));
      if (a.gender === b.gender) {
        // Easter egg: hide the loyalty score until first discovered.
        if (!state.buddyDiscovered) {
          out.push({ a: a.id, b: b.id, kind: "buddy", score: 0, lo: 0, hi: 0, reasons: [], tried, dims: [], blocks: [], payer: "", fee: 0 });
        } else {
          const { score, reasons } = loyaltyOf(state, a, b);
          out.push({ a: a.id, b: b.id, kind: "buddy", score, lo: score, hi: score, reasons, tried, dims: [], blocks: [], payer: "", fee: 0 });
        }
      } else {
        const { score, reasons, dims } = compatOf(state, a, b);
        // Hidden info must not leak through the explanation: income,
        // family background, lifestyle and marriage views only appear in
        // reasons once BOTH clients have been chatted with about that
        // topic (dealbreakers: revealed, or 阿珍 on staff). Until then
        // the dimension score is rounded and the reason says what to ask.
        const topicKnown = (topic: string) =>
          a.knownTopics.includes(topic) && b.knownTopics.includes(topic);
        const TOPIC_LABELS: Record<string, string> = {
          income: "聊工作收入",
          family: "聊家庭",
          lifestyle: "聊生活",
          marriage: "聊婚恋观",
        };
        const reasonTopic = (r: string): string | null =>
          r.includes("最受不了")
            ? "heart"
            : /收入|有房|租房|婚房/.test(r)
              ? "income"
              : r.includes("家庭背景")
                ? "family"
                : /结婚节奏|催婚|生育观|丁克|定居/.test(r)
                  ? "marriage"
                  : /消费观|作息|宠物|过敏|烟酒|抽烟/.test(r)
                    ? "lifestyle"
                    : null;
        const maskReason = (r: string): string => {
          const topic = reasonTopic(r);
          if (!topic) return r;
          if (topic === "heart") {
            if (state.staff.eye) return r;
            const owner = r.startsWith(a.name) ? a : b;
            return owner.revealed >= 1 ? r : `${owner.name}似乎有个雷区，还没打听出来`;
          }
          return topicKnown(topic)
            ? r
            : `「${TOPIC_LABELS[topic]}」还没打听清楚，这一维只是大概`;
        };
        const dedupe = (list: string[]) => [...new Set(list)];
        const blocks = hardBlocks(a, b, false);
        const masked = dedupe(
          reasons.map((r) =>
            r.startsWith("⚠️") ? `⚠️ 硬性条件未满足：${blocks[0] ?? ""}` : maskReason(r),
          ),
        ).sort(
          (x, y) =>
            Number(x.includes("还没打听")) - Number(y.includes("还没打听")) ||
            Number(y.startsWith("⚠️")) - Number(x.startsWith("⚠️")),
        );
        const DIM_TOPICS: Record<string, string[]> = {
          family: ["income", "family"],
          values: ["marriage", "lifestyle"],
          traits: ["heart"],
          hobbies: [],
          lifestyle: ["lifestyle"],
          looks: [],
        };
        // Uncertainty intervals: while decisive info is missing the
        // player sees an estimate inside a wide interval, not the true
        // score with a "~" on it. The estimate is deterministically
        // off by an amount that shrinks as topics are chatted about,
        // so selective chatting genuinely sharpens the judgement and
        // blind ranking can pick the wrong pair.
        const topicFrac = (topics: string[]): number => {
          if (topics.length === 0) return 1;
          let known = 0;
          for (const t of topics) {
            for (const c of [a, b]) {
              if (t === "heart" ? state.staff.eye || c.revealed >= 1 : c.knownTopics.includes(t)) known += 1;
            }
          }
          return known / (topics.length * 2);
        };
        const estimate = (
          trueScore: number,
          frac: number,
          seedKey: string,
        ): { score: number; lo: number; hi: number } => {
          if (frac >= 1) return { score: trueScore, lo: trueScore, hi: trueScore };
          const half = Math.max(4, Math.round((1 - frac) * 14));
          const noise = (seededRng(seedKey)() * 2 - 1) * Math.max(0, half - 3) * 0.9;
          const center = Math.max(5, Math.min(95, Math.round((trueScore + noise) / 5) * 5));
          return {
            score: center,
            lo: Math.max(5, center - half),
            hi: Math.min(95, center + half),
          };
        };
        const dimKnown = (key: string) => topicFrac(DIM_TOPICS[key] ?? []) >= 1;
        const maskedDims = dims.map((d) => {
          const est = estimate(d.score, topicFrac(DIM_TOPICS[d.key] ?? []), `${a.id}|${b.id}|${d.key}`);
          return {
            ...d,
            score: est.score,
            lo: est.lo,
            hi: est.hi,
            // Real reasons first; the "go chat" placeholder last, so the
            // one-line subtitle under each dimension stays informative.
            reasons: dedupe(d.reasons.map(maskReason)).sort(
              (x, y) => Number(x.includes("还没打听")) - Number(y.includes("还没打听")),
            ),
          };
        });
        const approx = dims.some((d) => !dimKnown(d.key));
        const overallEst = estimate(
          score,
          topicFrac(["income", "family", "lifestyle", "marriage", "heart"]),
          `${a.id}|${b.id}|overall`,
        );
        const shownScore = overallEst.score;
        out.push({
          a: a.id,
          b: b.id,
          kind: "romance",
          score: shownScore,
          lo: overallEst.lo,
          hi: overallEst.hi,
          reasons: masked,
          tried,
          approx,
          dims: maskedDims,
          blocks,
          // Who pays depends on relative income; don't reveal that
          // comparison before the player has asked about income.
          payer: topicKnown("income") ? payerOf(a, b) : "谁请客还没商量好",
          fee: feeOf(state, score, a, b, 1),
        });
      }
    }
  }
  return out;
}

export function envelope(
  state: GameState,
  notice: Envelope["notice"] = null,
  hint: Envelope["hint"] = null,
): Envelope {
  // Prune tried pairs whose clients have left the shop, so the save
  // doesn't grow forever over years of play.
  const inShop = new Set(state.clients.map((c) => c.id));
  state.triedPairs = state.triedPairs.filter((key) => {
    const [x, y] = key.split("|");
    return !!x && !!y && inShop.has(x) && inShop.has(y);
  });
  syncPeriods(state);
  syncUnlocks(state);
  const rank = rankOf(state);
  if (rank.index > state.rankSeen) {
    state.rankSeen = rank.index;
    state.pendingPromotion = rank.name;
    addLog(state, `🎖️ 红娘晋升为「${rank.name}」`, "good");
  }
  return {
    state,
    pairs: allPairs(state),
    notice,
    hint,
    goalOffers: dailyGoalOffers(state),
    signOffers: signOffersOf(state),
    tomorrowPreview: tomorrowPreviewOf(state),
  };
}

// ---------- Commission negotiation & failure remedy ----------

export function negotiateCommission(state: GameState, clientId: string, mode: string): Envelope {
  const client = state.clients.find((c) => c.id === clientId);
  if (!client) throw new Error("找不到这位客户");
  const commission = client.commission;
  if (!commission) throw new Error(`${client.name} 没有限时委托`);
  if (mode === "decline") {
    // Refusing politely preserves reputation/trust versus letting the
    // commission expire (which costs favor -10 and patience -5).
    client.commission = null;
    client.favor = Math.max(0, client.favor - 2);
    addLog(state, `📋 你婉拒了 ${client.name} 的限时委托，保住了口碑`, "info");
    return envelope(state, {
      title: "婉拒委托",
      text: `你跟 ${client.name} 把话说开：限时赶工容易乱点鸳鸯谱，不如慢慢挑合适的。委托取消，信任只 -2，也不用怕过期扣耐心了。`,
      kind: "info",
      coins: 0,
      rep: 0,
    });
  }
  if (commission.negotiated) throw new Error("这单委托已经谈过了，一口价说定就不再改");
  spendSlots(state, 1, "委托谈判");
  commission.negotiated = true;
  state.stats.negotiations += 1;
  if (mode === "rush") {
    const oldBounty = commission.bounty;
    commission.rush = true;
    commission.deadlineDay = Math.min(commission.deadlineDay, state.day + 3);
    commission.bounty = Math.round(commission.bounty * 1.6);
    commission.text = `加急委托：第 ${commission.deadlineDay} 天前撮合成功，赏金 ${commission.bounty} 金币`;
    client.favor = Math.min(100, client.favor + 4);
    bumpGoal(state, "negotiate1");
    addLog(state, `⏩ ${client.name} 的委托改加急：赏金 ${oldBounty}→${commission.bounty}，期限到第 ${commission.deadlineDay} 天`, "money");
    return envelope(state, {
      title: "⏩ 加急委托谈成",
      text: `${client.name} 一听你优先安排，信任 +4。期限缩到第 ${commission.deadlineDay} 天（还剩 ${commission.deadlineDay - state.day} 天），赏金从 ${oldBounty} 涨到 ${commission.bounty} 金币。过期照样信任大跌，抓紧。`,
      kind: "good",
      fx: "sparkle",
      coins: 0,
      rep: 0,
    });
  }
  if (mode !== "bargain") throw new Error("没有这种谈判方式");
  // Bargaining success floats with the client's trust and shop reputation.
  const chance = Math.min(
    0.85,
    0.42 + client.favor / 260 + Math.min(state.reputation, 60) / 600,
  );
  if (Math.random() < chance) {
    const oldBounty = commission.bounty;
    commission.bounty = Math.min(commission.bounty + 160, Math.round(commission.bounty * 1.4));
    commission.deadlineDay = Math.max(state.day + 2, commission.deadlineDay - 3);
    commission.minScore = 60;
    commission.text = `议价委托：第 ${commission.deadlineDay} 天前撮合且契合度≥60，赏金 ${commission.bounty} 金币`;
    bumpGoal(state, "negotiate1");
    addLog(state, `🤝 和 ${client.name} 议价成功：赏金 ${oldBounty}→${commission.bounty}，期限缩短、要求契合度≥60`, "money");
    return envelope(state, {
      title: "🤝 议价成功",
      text: `${client.name} 点头了：赏金 ${oldBounty} → ${commission.bounty} 金币。代价是期限提前到第 ${commission.deadlineDay} 天，而且撮合契合度要 ≥60 才付赏金——钱多，要求也高。`,
      kind: "good",
      fx: "sparkle",
      coins: 0,
      rep: 0,
    });
  }
  client.favor = Math.max(0, client.favor - 6);
  commission.deadlineDay = Math.max(state.day + 1, commission.deadlineDay - 1);
  commission.text = `限时委托：第 ${commission.deadlineDay} 天前撮合成功，额外赏金 ${commission.bounty} 金币`;
  addLog(state, `🤷 和 ${client.name} 议价没谈成，信任 -6`, "bad");
  return envelope(state, {
    title: "议价没谈成",
    text: `${client.name} 摇头：「赏金就这么多，还催我呢。」信任 -6，期限还被催早了一天（第 ${commission.deadlineDay} 天）。信任和口碑越高，议价越容易成。`,
    kind: "bad",
    fx: "rain",
    coins: 0,
    rep: 0,
  });
}

export function remedyClient(state: GameState, clientId: string, mode: string): Envelope {
  const client = state.clients.find((c) => c.id === clientId);
  if (!client) throw new Error("找不到这位客户");
  if (!client.needsRemedy) throw new Error(`${client.name} 现在不需要补救`);
  const cost = mode === "apology" ? 30 : mode === "treat" ? 10 : 0;
  if (mode !== "apology" && mode !== "treat" && mode !== "rematch")
    throw new Error("没有这种补救方式");
  if (state.coins < cost) throw new Error(`金币不够，需要 ${cost} 金币`);
  spendSlots(state, 1, "失败补救");
  state.coins -= cost;
  client.needsRemedy = false;
  state.stats.remedies += 1;
  bumpGoal(state, "rescue1");
  if (mode === "apology") {
    client.favor = Math.min(100, client.favor + 15);
    client.patience = Math.min(client.maxPatience, client.patience + 3);
    addLog(state, `🙏 你向 ${client.name} 道歉补偿，信任恢复到 ${client.favor}`, "good");
    return envelope(state, {
      title: `🙏 道歉补偿：${client.name}`,
      text: `你坦诚复盘了上次失败（栽在「${client.lastFailDimLabel}」），还自掏 30 金币补偿。${client.name} 气消了：信任 +15（现 ${client.favor}），耐心 +3 天。下次避开同类短板，TA 会更敏感。`,
      kind: "good",
      fx: "tea",
      coins: -cost,
      rep: 0,
    });
  }
  if (mode === "treat") {
    client.favor = Math.min(100, client.favor + 8);
    client.patience = Math.min(client.maxPatience, client.patience + 2);
    addLog(state, `🧋 你请 ${client.name} 喝了杯奶茶，信任恢复到 ${client.favor}`, "good");
    return envelope(state, {
      title: `🧋 请喝奶茶：${client.name}`,
      text: `一杯奶茶把话聊开了。信任 +8（现 ${client.favor}），耐心 +2 天。上次栽在「${client.lastFailDimLabel}」，下次挑人避开这个短板。`,
      kind: "good",
      fx: "tea",
      coins: -cost,
      rep: 0,
    });
  }
  client.favor = Math.min(100, client.favor + 5);
  client.rematchBoost = true;
  addLog(state, `🔁 ${client.name} 获得优先换人再约（下次介绍省 1 时段、成功率 +5%）`, "good");
  return envelope(state, {
    title: `🔁 优先换人再约：${client.name}`,
    text: `你当场承诺优先给 ${client.name} 换一位更合适的，信任 +5。下一次给 TA 介绍恋爱对象时少占 1 个时段、成功率 +5%，而且避开「${client.lastFailDimLabel}」短板还有记忆加成。去选人吧。`,
    kind: "good",
    fx: "sparkle",
    coins: 0,
    rep: 0,
  });
}

// ---------- Matchmaking ----------

const SUCCESS_LINES = [
  "两人聊到打烊还不肯走，微信当场加上了！",
  "一见面就看对眼了，红线当场系上！",
  "聊了十分钟就约好周末去爬山，这事成了！",
  "对方家长都打电话来道谢了！",
  "眼神拉丝，空气都是甜的，成了！",
  "两人发现居然是同一个小区的，缘分绕了一圈又回来！",
  "聊起共同爱好眼睛都亮了，当场约了下一次见面！",
  "一个说「我请客」，一个说「下次我请」，这就有下次了！",
  "两人对视三秒，同时笑出声，红线自己就系上了！",
  "聊到小时候的糗事笑成一团，店员都忍不住跟着笑！",
  "临走时一步三回头，这眼神，稳了！",
  "共同好友居然有十几个，绕了一大圈还是你！",
  "两人把菜单从头聊到尾，服务员都替他们着急点菜！",
  "一个讲冷笑话，一个笑得拍桌子，这频率对上了！",
  "聊起未来想住的城市，答案居然一模一样！",
  "临走交换了歌单，说下次一起去看演唱会！",
  "两人对养猫还是养狗达成共识：都养！",
  "一个说「你慢点吃」，一个把最后一块肉夹了过去！",
  "聊到打烊音乐响起才反应过来，时间过得太快！",
  "对方说「下次带你去我常去的那家店」，这就约上了！",
];
const FAIL_LINES = [
  "聊了五分钟就冷场了，各回各家。",
  "一方嫌对方太能聊，另一方嫌对方不说话。",
  "饭吃到一半，一个说 AA，一个想全包，谈崩了。",
  "见面发现是前同事，当年还吵过架……",
  "聊得挺好，就是没眼缘，缘分未到。",
  "一个想去旅行，一个只想宅家，聊着聊着就散了。",
  "对方全程在看手机，另一方把奶茶喝完就走了。",
  "聊到彩礼和房贷，气氛一下子就严肃了，没谈拢。",
  "一个爱早起跑步，一个能睡到中午，作息先谈崩了。",
  "聊得挺投机，可惜一方下个月就要去外地工作了。",
  "对方带来的朋友比本人还能聊，主角反而成了背景板。",
  "一个想养猫，一个猫毛过敏，缘分卡在了物种上。",
  "一个想生三个孩子，一个坚决丁克，聊到这儿就停了。",
  "一方全程在炫耀收入，另一方礼貌地把茶喝完了。",
  "两人作息差了八小时，像住在两个时区。",
  "聊起前任就停不下来，新人成了听众。",
  "一个想回老家，一个只想留大城市，地图先谈崩了。",
  "对方迟到了四十分钟，还理直气壮，印象分清零。",
  "一个无辣不欢，一个沾辣就哭，饭桌先投降了。",
  "聊得挺好，可惜一方说家里已经安排了另一个。",
];

export type IntroduceOpts = {
  pkg?: string; // standard | premium | subsidy
  topic?: string;
  gift?: string;
  persuade?: boolean;
};

export function introduce(
  state: GameState,
  aId: string,
  bId: string,
  planId: string = "cafe",
  opts: IntroduceOpts = {},
): Envelope {
  const a = state.clients.find((c) => c.id === aId);
  const b = state.clients.find((c) => c.id === bId);
  if (!a || !b || a.id === b.id) throw new Error("请先选好两位客户");
  if (state.triedPairs.includes(pairKey(a.id, b.id))) {
    throw new Error("这两人已经介绍过了，换一对试试");
  }
  if (state.pendingDateEvent) throw new Error("上一场约会还没处理完，先看看发生了什么");
  // Main line is 男/女 romance. Same-gender goes to the easter egg.
  if (a.gender === b.gender) return introduceBuddy(state, a, b);

  const plan = DATE_PLANS.find((d) => d.id === planId) ?? DATE_PLANS[0];
  const pkg = opts.pkg ?? "standard";
  const upfront = (pkg === "subsidy" ? plan.cost : 0) + giftCostOf(opts.gift ?? "none");
  if (state.coins < upfront)
    throw new Error(
      `金币不够，这场约会你要先出 ${upfront} 金币（${pkg === "subsidy" ? `补贴约会费 ${plan.cost}` : ""}${pkg === "subsidy" && giftCostOf(opts.gift ?? "none") > 0 ? " + " : ""}${giftCostOf(opts.gift ?? "none") > 0 ? `礼物 ${giftCostOf(opts.gift ?? "none")}` : ""}）`,
    );

  // Hard conditions: the client refuses outright unless persuaded.
  // Arranging a date takes 2 reception slots; persuading takes 1 more.
  const blocks = hardBlocks(a, b, false);
  const rematchDiscount =
    (a.rematchBoost || b.rematchBoost) && (blocks.length === 0 || opts.persuade) ? 1 : 0;
  const slotCost = Math.max(
    1,
    (blocks.length > 0 ? (opts.persuade ? 3 : 1) : 2) - rematchDiscount,
  );
  spendSlots(state, slotCost, "安排介绍");
  if (blocks.length > 0 && !opts.persuade) {
    a.patience -= 1;
    b.patience -= 1;
    a.favor = Math.max(0, a.favor - 3);
    b.favor = Math.max(0, b.favor - 3);
    const left = patienceLeavers(state, [a, b]);
    addLog(state, `🚫 ${a.name} 与 ${b.name} 因硬性条件被拒：${blocks[0]}`, "bad");
    return envelope(state, {
      title: "被拒绝了",
      text: `${blocks.join("；")}。对方直接拒绝了这次见面（白跑一趟：时段 -1，耐心各 -1，信任各 -3）。你可以花 3 个时段「劝说试试」，或者换一位更符合要求的。${left.text}`,
      kind: "bad",
      fx: "rain",
      coins: 0,
      rep: -left.repLoss,
    });
  }
  let persuadePenalty = 0;
  if (blocks.length > 0 && opts.persuade) {
    a.patience -= 3;
    b.patience -= 3;
    const goldTongue = state.goldTongueDay === state.day;
    if (goldTongue) state.goldTongueDay = 0;
    const persuadeChance = Math.min(
      0.95,
      0.42 + (state.staff.talk ? 0.25 : 0) + (a.favor + b.favor) / 600 + (goldTongue ? 0.3 : 0),
    );
    if (Math.random() >= persuadeChance) {
      a.favor = Math.max(0, a.favor - 6);
      b.favor = Math.max(0, b.favor - 6);
      const left = patienceLeavers(state, [a, b]);
      addLog(state, `🚫 劝说失败：${blocks[0]}`, "bad");
      return envelope(state, {
        title: "劝不动",
        text: `你磨破了嘴皮子，对方还是摇头：「${blocks[0]}，这是底线。」（时段 -${slotCost}，耐心各 -3，信任各 -6）换人吧，强扭的瓜不甜。${left.text}`,
        kind: "bad",
        fx: "rain",
        coins: 0,
        rep: -left.repLoss,
      });
    }
    // Persuading someone whose patience is nearly gone can lose them
    // before the date even happens.
    const persuadedLeft = patienceLeavers(state, [a, b]);
    if (persuadedLeft.text) {
      return envelope(state, {
        title: "劝过头了",
        text: `你磨破了嘴皮子，人是劝动了，可耐心也磨没了。${persuadedLeft.text}这场见面只能取消（时段 -${slotCost}）。`,
        kind: "bad",
        fx: "rain",
        coins: 0,
        rep: -persuadedLeft.repLoss,
      });
    }
    persuadePenalty = 8;
    addLog(state, `🗣️ 劝说成功，${a.name} 与 ${b.name} 勉强答应见一面`, "info");
  }

  // Three-stage date: opening topic -> incident -> closing assist,
  // each a player decision with hints judged from known information.
  const rematchUsed = a.rematchBoost || b.rematchBoost;
  if (a.rematchBoost) a.rematchBoost = false;
  else if (b.rematchBoost) b.rematchBoost = false;
  state.pendingDateEvent = dateStageOpening(a, b, plan.id, pkg, opts, persuadePenalty, rematchUsed);
  return envelope(state, null);
}

type PendingDate = NonNullable<GameState["pendingDateEvent"]>;

function dateStageOpening(
  a: Client,
  b: Client,
  planId: string,
  pkg: string,
  opts: IntroduceOpts,
  penalty: number,
  rematchUsed: boolean,
): PendingDate {
  const plan = DATE_PLANS.find((d) => d.id === planId) ?? DATE_PLANS[0];
  const topic = opts.topic ?? "food";
  const topicName = TOPIC_CARDS.find((t) => t.id === topic)?.name ?? "聊美食";
  const shared = a.hobbies.filter((h) => b.hobbies.includes(h));
  const marriageKnown = a.knownTopics.includes("marriage") && b.knownTopics.includes("marriage");
  const aligned = a.marryWhen === b.marryWhen && a.settle === b.settle;
  const topicBonus = dateExtras(a, b, topic, "none").bonus;
  const topicKnown =
    topic === "family"
      ? a.knownTopics.includes("family") && b.knownTopics.includes("family")
      : topic === "future"
        ? marriageKnown
        : true;
  return {
    aId: a.id,
    bId: b.id,
    planId: plan.id,
    pkg,
    topic,
    gift: opts.gift ?? "none",
    persuade: !!opts.persuade,
    penalty,
    stage: 1,
    modifier: 0,
    notes: [],
    paidCost: 0,
    counted: false,
    wingmanUsed: false,
    rematchUsed,
    title: "约会第一阶段：开场话题",
    text: `${a.name} 和 ${b.name} 在${plan.icon}${plan.name}见面了。你在旁边盯场，开场怎么聊？选对了气氛升温，选错了踩雷。`,
    choices: [
      `顺着话题卡开场：${topicName}`,
      shared.length > 0 ? `聊共同爱好：都爱${shared[0]}` : "聊各自的爱好，找共同点",
      "聊未来规划：结婚节奏与定居",
    ],
    choiceHints: [
      topicKnown
        ? topicBonus >= 0
          ? `🟢 这话题对他们胃口（${topicBonus >= 0 ? "+" : ""}${topicBonus}）`
          : `🔴 这话题容易踩雷（${topicBonus}）`
        : "🟡 没打听过相关信息，赌一把",
      shared.length > 0 ? "🟢 共同爱好是最稳的开场（+7）" : "🔴 爱好没交集，容易冷场（-3）",
      marriageKnown
        ? aligned
          ? "🟢 已打听：规划一致，越聊越合拍（+8）"
          : "🔴 已打听：规划对不上，聊这个会僵（-7）"
        : "🟡 没打听过婚恋观，赌一把（合拍+8 / 不合-7）",
    ],
    choiceTones: [
      topicKnown ? (topicBonus >= 0 ? "good" : "bad") : "warn",
      shared.length > 0 ? "good" : "bad",
      marriageKnown ? (aligned ? "good" : "bad") : "warn",
    ],
  };
}

function dateStageIncident(state: GameState, pending: PendingDate, a: Client, b: Client): PendingDate {
  const ev = pickFresh(state, DATE_EVENTS, "dateEvent");
  const honest =
    a.traits.some((t) => ["直爽", "理性"].includes(t)) ||
    b.traits.some((t) => ["直爽", "理性"].includes(t));
  return {
    ...pending,
    stage: 2,
    title: `约会第二阶段：${ev.title.replace("约会小插曲：", "")}`,
    text: `${ev.text} 你作为红娘在旁边盯场，怎么处理？`,
    choices: ev.choices,
    choiceHints: [
      "🟢 稳妥圆场，气氛缓和（+5）",
      honest ? "🟢 有人直爽/理性，坦诚加分（+10）" : "🔴 没人吃直球这一套，实话容易僵（-8）",
      "🟡 转移话题，有惊无险（+2）",
    ],
    choiceTones: ["good", honest ? "good" : "bad", "warn"],
  };
}

function dateStageClosing(state: GameState, pending: PendingDate, a: Client, b: Client): PendingDate {
  const bold = [a, b].some((c) => c.traits.some((t) => ["浪漫", "直爽"].includes(t)));
  const shy = [a, b].some((c) => c.traits.some((t) => ["沉稳", "独立"].includes(t)));
  return {
    ...pending,
    stage: 3,
    title: "约会第三阶段：收尾助攻",
    text: `约会接近尾声，${a.name} 和 ${b.name} ${pending.modifier >= 0 ? "聊得不错" : "气氛有点微妙"}。最后推一把，怎么收尾？`,
    choices: [
      "帮他们约好下一次见面",
      "助攻买单加码（你出 30 金币）",
      "直球表白助攻：推他们说心里话",
    ],
    choiceHints: [
      pending.modifier >= 0 ? "🟢 气氛正好，顺势约下次（+6）" : "🟡 气氛一般，约下次有点勉强（+2）",
      state.coins >= 30 ? "🟢 你买单加码，印象拉满（+9）" : "🔴 金币不够 30，买不了单",
      bold ? "🟢 有人浪漫/直爽，直球正中下怀（+10）" : shy ? "🔴 有人沉稳/独立，直球会吓跑（-8）" : "🟡 中规中矩，直球效果一般（+2）",
    ],
    choiceTones: [pending.modifier >= 0 ? "good" : "warn", state.coins >= 30 ? "good" : "bad", bold ? "good" : shy ? "bad" : "warn"],
  };
}

export function resolveDateEvent(state: GameState, choiceIndex: number): Envelope {
  const pending = state.pendingDateEvent;
  if (!pending) throw new Error("没有进行中的约会事件");
  const a = state.clients.find((c) => c.id === pending.aId);
  const b = state.clients.find((c) => c.id === pending.bId);
  if (!a || !b) {
    state.pendingDateEvent = null;
    throw new Error("约会的两位已经不在店里了");
  }
  const stage = pending.stage ?? 2;
  if (choiceIndex < 0 || choiceIndex > 2) throw new Error("这个选项不存在");

  if (stage === 1) {
    let effect = 0;
    let note = "";
    if (choiceIndex === 0) {
      const extras = dateExtras(a, b, pending.topic, "none");
      effect = extras.bonus;
      note = extras.notes[0] ?? "开场聊得还行。";
    } else if (choiceIndex === 1) {
      const shared = a.hobbies.filter((h) => b.hobbies.includes(h));
      effect = shared.length > 0 ? 7 : -3;
      note = shared.length > 0 ? `聊起都爱${shared[0]}，眼睛都亮了 +7。` : "爱好没交集，开场有点冷 -3。";
    } else {
      const aligned = a.marryWhen === b.marryWhen && a.settle === b.settle;
      effect = aligned ? 8 : -7;
      note = aligned ? "聊未来越聊越合拍 +8。" : "聊未来发现规划不一致 -7。";
    }
    const next = { ...pending, modifier: pending.modifier + effect, notes: [...pending.notes, note] };
    state.pendingDateEvent = dateStageIncident(state, next, a, b);
    return envelope(state, null);
  }

  if (stage === 2) {
    let effect = 0;
    let note = "";
    if (choiceIndex === 0) {
      effect = 5;
      note = "你机智圆场，气氛缓和下来 +5。";
    } else if (choiceIndex === 1) {
      const honest =
        a.traits.some((t) => ["直爽", "理性"].includes(t)) ||
        b.traits.some((t) => ["直爽", "理性"].includes(t));
      effect = honest ? 10 : -8;
      note = honest
        ? "坦诚反而赢得了好印象，对方觉得 TA 真实可靠 +10。"
        : "实话说得太直，气氛有点僵 -8。";
    } else {
      effect = 2;
      note = "话题成功转移，有惊无险 +2。";
    }
    const next = { ...pending, modifier: pending.modifier + effect, notes: [...pending.notes, note] };
    state.pendingDateEvent = dateStageClosing(state, next, a, b);
    return envelope(state, null);
  }

  if (stage === 3) {
    let effect = 0;
    let note = "";
    let paidCost = pending.paidCost;
    if (choiceIndex === 0) {
      effect = pending.modifier >= 0 ? 6 : 2;
      note = `你帮他们约好了下一次见面 +${effect}。`;
    } else if (choiceIndex === 1) {
      if (state.coins < 30) throw new Error("金币不够 30，买不了单，换个收尾方式");
      state.coins -= 30;
      paidCost += 30;
      effect = 9;
      note = "你助攻买单加码，两人印象拉满 +9（你出 30 金币）。";
    } else {
      const bold = [a, b].some((c) => c.traits.some((t) => ["浪漫", "直爽"].includes(t)));
      const shy = [a, b].some((c) => c.traits.some((t) => ["沉稳", "独立"].includes(t)));
      effect = bold ? 10 : shy ? -8 : 2;
      note = bold
        ? "直球表白助攻正中下怀 +10。"
        : shy
          ? "直球太猛，把人吓退了半步 -8。"
          : "直球助攻效果一般 +2。";
    }
    state.pendingDateEvent = null;
    return settleIntroduce(
      state,
      a,
      b,
      pending.planId,
      { pkg: pending.pkg, topic: pending.topic, gift: pending.gift, persuade: pending.persuade },
      pending.modifier + effect - (pending.penalty ?? 0),
      [...pending.notes, note].join(" "),
      { paidCost, counted: false, wingmanUsed: false, rematchUsed: pending.rematchUsed, allowRescue: true },
    );
  }

  // Stage 4: the date just failed — one rescue chance.
  if (choiceIndex === 0) {
    if (state.slotsLeft < 1) throw new Error("今天时段用完了，补救不了，只能换人再约或作罢");
    if (state.coins < 50) throw new Error("金币不够 50，补救不了，只能换人再约或作罢");
    spendSlots(state, 1, "约会补救");
    state.coins -= 50;
    state.stats.rescues += 1;
    state.pendingDateEvent = null;
    return settleIntroduce(
      state,
      a,
      b,
      pending.planId,
      { pkg: pending.pkg, topic: pending.topic, gift: pending.gift, persuade: pending.persuade },
      pending.modifier + 12,
      `${pending.notes.join(" ")} 你花 1 时段和 50 金币补救局，重新把气氛拉回来 +12。`,
      {
        paidCost: pending.paidCost + 50,
        counted: true,
        wingmanUsed: pending.wingmanUsed,
        rematchUsed: pending.rematchUsed,
        allowRescue: false,
      },
    );
  }
  state.pendingDateEvent = null;
  return settleIntroduce(
    state,
    a,
    b,
    pending.planId,
    { pkg: pending.pkg, topic: pending.topic, gift: pending.gift, persuade: pending.persuade },
    pending.modifier,
    pending.notes.join(" "),
    {
      paidCost: pending.paidCost,
      counted: true,
      wingmanUsed: pending.wingmanUsed,
      rematchUsed: pending.rematchUsed,
      allowRescue: false,
      forceFail: true,
      softFail: choiceIndex === 1,
    },
  );
}

type SettleCtx = {
  paidCost?: number;
  counted?: boolean;
  wingmanUsed?: boolean;
  rematchUsed?: boolean;
  allowRescue?: boolean;
  forceFail?: boolean;
  softFail?: boolean;
};

function settleIntroduce(
  state: GameState,
  a: Client,
  b: Client,
  planId: string,
  opts: IntroduceOpts,
  modifier: number,
  eventNote: string,
  ctx: SettleCtx = {},
): Envelope {
  const plan = DATE_PLANS.find((d) => d.id === planId) ?? DATE_PLANS[0];
  const pkg = opts.pkg ?? "standard";
  const topic = opts.topic ?? "food";
  const gift = opts.gift ?? "none";
  const payer = payerOf(a, b);
  // The date itself is paid by the clients. The agency only earns the
  // introduction fee — unless the player chooses to subsidise, prepares
  // a gift, or sells the premium package (clients pay, agency keeps a
  // planning cut). Premium only lands when the clients can comfortably
  // afford it; pushing it on low-income clients backfires.
  const premiumBalk =
    pkg === "premium" && Math.min(a.income, b.income) < 8 && !a.vip && !b.vip;
  const giftCost = giftCostOf(gift);
  // ctx.paidCost carries money already deducted in earlier date stages
  // (closing-assist buyout, rescue fee); the upfront gift/subsidy is
  // charged exactly once, on the first settlement attempt.
  let playerCost = ctx.paidCost ?? 0;
  if (!ctx.counted) {
    const upfront = Math.min((pkg === "subsidy" ? plan.cost : 0) + giftCost, state.coins);
    state.coins -= upfront;
    playerCost += upfront;
    if (pkg === "subsidy") {
      a.favor = Math.min(100, a.favor + 5);
      b.favor = Math.min(100, b.favor + 5);
    }
    if (premiumBalk) {
      a.favor = Math.max(0, a.favor - 4);
      b.favor = Math.max(0, b.favor - 4);
    }
    state.stats.datesPlanned += 1;
    state.stats.attempts += 1;
    if (!state.triedPairs.includes(pairKey(a.id, b.id))) state.triedPairs.push(pairKey(a.id, b.id));
  }
  const { score, dims } = compatOf(state, a, b);
  const bonus = planBonus(plan.id, a, b);
  // Topic effect was decided in stage 1; only the gift settles here.
  const extras = dateExtras(a, b, "none", gift);
  const wingman = ctx.counted ? !!ctx.wingmanUsed : a.wingmanBoost || b.wingmanBoost;
  if (!ctx.counted) {
    if (a.wingmanBoost) a.wingmanBoost = false;
    else if (b.wingmanBoost) b.wingmanBoost = false;
  }
  const atmosphere = state.day <= state.eventUntilDay ? 0.05 : 0;
  const talkBoost = state.staff.talk ? 0.05 : 0;
  const festival = festivalOf(state.day);
  const festivalBoost = festival ? 0.03 : 0;
  const pkgBoost = pkg === "premium" ? (premiumBalk ? -0.04 : 0.06) : pkg === "subsidy" ? 0.05 : 0;
  const pricingPicky = state.pricing === "premium" ? -0.03 : 0;
  // Trust in the agency shows on the date: clients who trust you
  // cooperate with the arrangement; interrogated, distrustful ones
  // arrive guarded.
  const avgTrust = (a.favor + b.favor) / 2;
  const trustAdj = avgTrust >= 70 ? 0.03 : avgTrust <= 25 ? -0.05 : 0;
  const effective = score + bonus + extras.bonus + modifier;
  const threadBoost = state.threadBoostDay === state.day ? 0.08 : 0;
  const chance = Math.min(
    0.98,
    Math.max(
      0.03,
      0.08 + (effective / 100) * 0.85 + (wingman ? 0.1 : 0) + atmosphere + talkBoost + festivalBoost + pkgBoost + pricingPicky + trustAdj + threadBoost + (ctx.rematchUsed ? 0.05 : 0) + signSuccessAdj(state) + rankOf(state).successAdj,
    ),
  );
  const success = !ctx.forceFail && Math.random() < chance;
  const payLine =
    (pkg === "premium"
      ? premiumBalk
        ? `约会费 ${plan.cost} 由客户承担（${payer}）；高端套餐被嫌贵，只收了策划定金，两位信任 -4`
        : `约会费 ${plan.cost} + 高端策划套餐 120 由客户承担（${payer}），介绍所抽成策划费`
      : pkg === "subsidy"
        ? `你自掏腰包补贴了约会费 ${plan.cost} 金币，两位客户对你的信任 +5`
        : `约会费 ${plan.cost} 金币由客户承担（${payer}），介绍所只收介绍费`) +
    (giftCost > 0 ? `；你备的礼物花了 ${giftCost} 金币` : "");
  const extraNotes = [...extras.notes, ...(eventNote ? [eventNote] : [])];

  if (success) {
    let coins = feeOf(state, score, a, b, plan.feeMul);
    let rep = score >= 85 ? 4 : score >= 70 ? 3 : 2;
    if (state.pricing === "premium" || state.pricing === "budget") rep += 1;
    if (pkg === "premium") {
      coins += premiumBalk ? 30 : 80;
      if (!premiumBalk) rep += 1;
      state.stats.premiumSold += 1;
    }
    const extraLines: string[] = [];
    if (wingman) extraLines.push("铁子在旁边当僚机，助攻拉满！");
    if (festival) extraLines.push(`${festival.icon} ${festival.name}氛围加持，成功率 +3%。`);
    // Commission bounties for matching before the deadline (negotiated
    // commissions may also require a minimum compat score).
    for (const person of [a, b]) {
      if (person.commission && state.day <= person.commission.deadlineDay) {
        if (score >= (person.commission.minScore ?? 0)) {
          coins += person.commission.bounty;
          state.stats.commissionsDone += 1;
          bumpPeriod(state, 2);
          bumpGoal(state, "commission1");
          extraLines.push(`📋 ${person.name} 的限时委托完成，赏金 +${person.commission.bounty} 金币！`);
          addLog(state, `📋 完成 ${person.name} 的委托，赏金 +${person.commission.bounty} 金币`, "money");
        } else {
          extraLines.push(`📋 ${person.name} 的委托要求契合度≥${person.commission.minScore}，这次 ${score} 没够着，赏金没了。`);
        }
      }
    }
    // Best-man / maid-of-honour red packets from sworn buddies.
    for (const person of [a, b]) {
      const buddy = state.buddies.find(
        (bd) =>
          (bd.aClientId === person.id && !bd.aMatched) ||
          (bd.bClientId === person.id && !bd.bMatched),
      );
      if (!buddy) continue;
      if (buddy.aClientId === person.id) buddy.aMatched = true;
      else buddy.bMatched = true;
      const role = person.gender === "男" ? "伴郎" : "伴娘";
      const buddyName = buddy.aClientId === person.id ? buddy.b.name : buddy.a.name;
      coins += 60;
      rep += 1;
      state.stats.bestWingman += 1;
      extraLines.push(`${buddyName} 自告奋勇当${role}，额外塞了 60 金币红包！`);
      buddy.history.push({
        day: state.day,
        label: `当${role}了`,
        text: `${person.name} 牵线成功，${buddyName} 当场报名当${role}，红包已经备好。`,
        coins: 60,
        rep: 1,
      });
      addLog(state, `🍻 ${buddyName} 给 ${person.name} 当${role}，红包 +60 金币`, "money");
      if (buddy.aMatched && buddy.bMatched) {
        coins += 150;
        rep += 3;
        state.stats.doubleHappiness += 1;
        extraLines.push("双喜临门！这对铁子先后都找到对象了，额外奖励 150 金币！");
        buddy.history.push({
          day: state.day,
          label: "双喜临门",
          text: `${buddy.a.name} 和 ${buddy.b.name} 先后都牵线成功，互相给对方当${buddy.kind === "铁哥们" ? "伴郎" : "伴娘"}。`,
          coins: 150,
          rep: 3,
        });
        addLog(state, `🎊 双喜临门：${buddy.a.name} 与 ${buddy.b.name} 先后都成啦，+150 金币`, "money");
      }
    }
    bumpGoal(state, "match1");
    bumpGoal(state, "earn300", coins);
    if (a.patience <= 7 || b.patience <= 7) bumpGoal(state, "rescue1");
    bumpPeriod(state, 3);
    state.combo.count += 1;
    state.combo.best = Math.max(state.combo.best, state.combo.count);
    state.combo.lastSuccessDay = state.day;
    const comboBonus = comboBonusFor(state.combo.count);
    if (comboBonus.coins > 0) {
      coins += comboBonus.coins;
      rep += comboBonus.rep;
      extraLines.push(
        `🔥 牵线 ${state.combo.count} 连胜！连胜奖励 +${comboBonus.coins} 金币${comboBonus.rep ? `、口碑 +${comboBonus.rep}` : ""}（封顶 60 金币，下一场失败连胜清零）`,
      );
    } else if (state.combo.count === 1) {
      extraLines.push("🔥 连胜开始：下一对再成就是 2 连胜，奖励 +15 金币，失败清零。");
    }
    state.coins += coins;
    state.reputation += rep;
    state.stats.successes += 1;
    state.yearSuccesses += 1;
    state.stats.earned += coins;
    a.favor = Math.min(100, a.favor + 10);
    b.favor = Math.min(100, b.favor + 10);
    state.clients = state.clients.filter((c) => c.id !== a.id && c.id !== b.id);
    const weakest = [...dims].sort((x, y) => x.score - y.score)[0];
    const strongest = [...dims].sort((x, y) => y.score - x.score)[0];
    const successLine = pickFresh(state, SUCCESS_LINES, "success");
    state.couples.unshift({
      id: nextId(state, "cp"),
      a: { name: a.name, gender: a.gender, age: a.age, job: a.job, appearance: a.appearance },
      b: { name: b.name, gender: b.gender, age: b.age, job: b.job, appearance: b.appearance },
      compat: score,
      bond: Math.max(20, Math.min(95, score)),
      feed: [
        {
          day: state.day,
          text: `${a.name} 发了条动态：「在${plan.name}认识的 TA，聊到不想回家 💘」`,
        },
      ],
      lastCareDay: 0,
      matchedDay: state.day,
      stage: 0,
      status: "热恋中",
      history: [{ day: state.day, label: "牵线成功", text: successLine, coins, rep }],
    });
    const wallLine = checkWallMilestones(state);
    if (wallLine) extraLines.push(`🧱 合影贴上姻缘墙。${wallLine}。`);
    else extraLines.push("📸 合影卡已收进情侣相册，姻缘墙又满了一格。");
    addLog(state, `🎉 ${a.name} ❤ ${b.name} 牵线成功（契合度 ${score}），介绍费 +${coins} 金币`, "money");
    maybeEvent(state, 0.12);
    return envelope(state, {
      title: state.combo.count >= 2 ? `🔥 ${state.combo.count} 连胜 · 牵线成功！` : "牵线成功！",
      text: `${a.name} 和 ${b.name} 在${plan.icon}${plan.name}见面，${successLine} 契合度 ${score}（最合拍：${strongest?.label} ${strongest?.score}；最需磨合：${weakest?.label} ${weakest?.score}）。${payLine}，介绍费 +${coins} 金币。${extraNotes.length ? extraNotes.join(" ") + " " : ""}一个月后记得回访他们。${extraLines.length > 0 ? " " + extraLines.join(" ") : ""}`,
      kind: "good",
      fx: state.combo.count >= 2 ? "combo" : "hearts",
      coins: coins - playerCost,
      rep,
    });
  }

  // One rescue chance before the failure lands: salvage the date, or
  // soften it into a priority rematch. Free options always exist.
  if (ctx.allowRescue) {
    const weakestDim = [...dims].sort((x, y) => x.score - y.score)[0];
    state.pendingDateEvent = {
      aId: a.id,
      bId: b.id,
      planId: plan.id,
      pkg,
      topic,
      gift,
      persuade: !!opts.persuade,
      penalty: 0,
      stage: 4,
      modifier,
      notes: extraNotes,
      paidCost: playerCost,
      counted: true,
      wingmanUsed: wingman,
      rematchUsed: !!ctx.rematchUsed,
      title: "约会要凉了：挽回一次？",
      text: `${a.name} 和 ${b.name} 聊着聊着冷场了，短板在「${weakestDim?.label}」。红娘还有一次挽回机会，怎么选？`,
      choices: [
        "花 1 时段 + 50 金币补救局（气氛 +12，再赌一次）",
        "换人再约：优先给耐心更低的一位换更合适的（失败代价减半）",
        "就此作罢，接受失败",
      ],
      choiceHints: [
        state.slotsLeft >= 1 && state.coins >= 50
          ? "🟡 花钱花时段再赌一次，成了全拿"
          : "🔴 时段或金币不够，补救不了",
        "🟢 止损：耐心/信任只扣三分之一，还得优先再约加成",
        "⚪ 正常失败：耐心各 -3、信任各 -5",
      ],
      choiceTones: [state.slotsLeft >= 1 && state.coins >= 50 ? "warn" : "bad", "good", "warn"],
    };
    return envelope(state, null);
  }
  state.stats.failures += 1;
  const brokenCombo = state.combo.count;
  state.combo.count = 0;
  const soft = !!ctx.softFail;
  const repLoss = !soft && score < 40 ? 1 : 0;
  state.reputation = Math.max(0, state.reputation - repLoss);
  a.patience -= soft ? 1 : 3;
  b.patience -= soft ? 1 : 3;
  a.favor = Math.max(0, a.favor - (soft ? 2 : 5));
  b.favor = Math.max(0, b.favor - (soft ? 2 : 5));
  // Failure memory: both remember the weakest dimension and partner.
  const failDim = [...dims].sort((x, y) => x.score - y.score)[0];
  for (const [person, partner] of [[a, b], [b, a]] as const) {
    person.lastFailDim = failDim?.key ?? "";
    person.lastFailDimLabel = failDim?.label ?? "";
    person.lastFailPartner = partner.name;
    person.failCount += 1;
    person.needsRemedy = true;
  }
  let rematchName = "";
  if (soft) {
    const priority = a.patience <= b.patience ? a : b;
    priority.rematchBoost = true;
    rematchName = priority.name;
  }
  const failLeft = patienceLeavers(state, [a, b]);
  // Premium package still earns a planning fee even when it fails.
  let planningFee = 0;
  if (pkg === "premium") {
    planningFee = premiumBalk ? 10 : 30;
    state.coins += planningFee;
    state.stats.premiumSold += 1;
  }
  const weakest = [...dims].sort((x, y) => x.score - y.score)[0];
  const weakestReason = weakest?.reasons.find((r) => / -\d+$/.test(r)) ?? weakest?.reasons[0] ?? "";
  addLog(state, `💔 ${a.name} 和 ${b.name} 没看对眼（契合度 ${score}，短板：${weakest?.label}）`, "bad");
  return envelope(state, {
    title: "没成……",
    text: `${a.name} 和 ${b.name} 在${plan.icon}${plan.name}见面，${pickFresh(state, FAIL_LINES, "fail")} 复盘：六维里「${weakest?.label}」最低（${weakest?.score}）${weakestReason ? `——${weakestReason}` : ""}。${payLine}${planningFee ? `，策划费到账 +${planningFee} 金币` : ""}。${extraNotes.length ? extraNotes.join(" ") + " " : ""}${soft ? `你及时止损换人再约：两人耐心各 -1、信任各 -2，${rematchName} 获得优先再约（下次介绍省 1 时段、成功率 +5%）。` : "失败让两人耐心各 -3、信任各 -5。"}${repLoss ? "口碑 -1。" : ""}两人记住了这次栽在「${weakest?.label}」，下次同类短板更敏感——可以在客户卡上道歉补偿或优先换人。${brokenCombo >= 2 ? `🔥 ${brokenCombo} 连胜就此中断，连胜奖励清零，下一对重新攒。` : brokenCombo === 1 ? "连胜还没热起来就断了，下一对重新开始。" : ""}${failLeft.text}${failLeft.text ? "" : "两人还在店里，换个更合拍的对象再试试。"}`,
    kind: "bad",
    fx: "rain",
    coins: planningFee - playerCost,
    rep: -repLoss - failLeft.repLoss,
  });
}

// ---------- Easter egg: sworn buddies ----------

function introduceBuddy(state: GameState, a: Client, b: Client): Envelope {
  const kind = a.gender === "男" ? "铁哥们" : "铁姐们";
  const icon = a.gender === "男" ? "🍺" : "🧋";
  // Each person swears at most once; no penalty, pair not consumed.
  if (a.buddyId || b.buddyId) {
    const who = a.buddyId ? a : b;
    return envelope(state, {
      title: "已经有铁子了",
      text: `${who.name} 已经和 ${who.buddyName} 结拜过了，义气这事讲究从一而终。还是给 TA 介绍个对象吧，正事要紧。`,
      kind: "info",
      coins: 0,
      rep: 0,
    });
  }

  spendSlots(state, 1, "让他们聊聊");
  const { score } = loyaltyOf(state, a, b);

  if (score < BUDDY_THRESHOLD) {
    // Near miss: a crooked-red-thread day (+10) could still tip this pair
    // over the threshold, so don't burn the combination forever. Pairs
    // that couldn't pass even then are consumed as usual.
    const crooked = fortuneOf(state.day).crooked;
    const nearMiss = !crooked && score + 10 >= BUDDY_THRESHOLD;
    if (!nearMiss) state.triedPairs.push(pairKey(a.id, b.id));
    const elder = a.gender === "男" ? "二舅" : "二姨";
    addLog(state, `🤷 ${a.name} 和 ${b.name} 聊了十分钟，没聊到一块去`, "info");
    return envelope(state, {
      title: "没聊到一块去",
      text:
        `${a.name} 和 ${b.name} 聊了十分钟，互相觉得对方像自己${elder}。月老在旁边嘀咕：「这红线……好像牵歪了。」不扣口碑，两人还在店里。` +
        (nearMiss ? " 不过两人好像就差一点气氛——听说红线歪的那天，义气会更旺，到时候再让他们聊聊。" : ""),
      kind: "info",
      coins: 0,
      rep: 0,
    });
  }
  state.triedPairs.push(pairKey(a.id, b.id));

  const firstTime = !state.buddyDiscovered;
  state.buddyDiscovered = true;
  const legendary = score >= 90;
  const coins = legendary ? 50 : 30;
  const rep = legendary ? 4 : 2;
  state.coins += coins;
  state.reputation += rep;
  state.stats.buddies += 1;
  state.stats.earned += coins;

  const buddy: Buddy = {
    id: nextId(state, "bd"),
    kind,
    a: { name: a.name, gender: a.gender, age: a.age, job: a.job, appearance: a.appearance },
    b: { name: b.name, gender: b.gender, age: b.age, job: b.job, appearance: b.appearance },
    aClientId: a.id,
    bClientId: b.id,
    loyalty: score,
    swornDay: state.day,
    stage: 0,
    status: "刚结拜",
    atRisk: false,
    yearDone: false,
    aMatched: false,
    bMatched: false,
    history: [
      {
        day: state.day,
        label: "当场结拜",
        text: legendary
          ? "月老你先别走，这线牵得比爱情还准。"
          : `红线牵歪了，爱心啪地裂开，变成两杯${a.gender === "男" ? "啤酒" : "奶茶"}碰在一起。`,
        coins,
        rep,
      },
    ],
  };
  state.buddies.unshift(buddy);
  // Both stay in the shop and keep dating; each gains a wingman boost.
  a.buddyId = buddy.id;
  a.buddyName = b.name;
  a.wingmanBoost = true;
  b.buddyId = buddy.id;
  b.buddyName = a.name;
  b.wingmanBoost = true;

  addLog(state, `${icon} 缘分跑偏：${a.name} 与 ${b.name} 结拜为${kind}（义气契合度 ${score}），茶水费 +${coins} 金币`, "good");
  return envelope(state, {
    title: `${icon} 红线牵歪了：${kind}！`,
    text:
      `${a.name} 和 ${b.name} 越聊越投机，像素爱心升起来，啪地裂开，变成两杯${a.gender === "男" ? "啤酒" : "奶茶"}碰杯——当场结拜，义气契合度 ${score}！` +
      (legendary ? " 其中一人拉住月老：「月老你先别走，这线牵得比爱情还准。」" : "") +
      (firstTime ? "（彩蛋解锁：以后选同性组合会明示义气契合度，铁子档案在情侣页角落。）" : "") +
      ` 两人不离店，照常相亲，还各得僚机加成：下一次恋爱介绍成功率 +10%。结拜不算撮合业绩，只收 ${coins} 金币茶水费。`,
    kind: "good",
    fx: a.gender === "男" ? "cups" : "tea",
    coins,
    rep,
  });
}

// ---------- Couple feed / quarrels ----------

const FEED_POSTS = [
  "{a} 发了条动态：「和 {b} 一起逛了夜市，TA 把最后一串烤肠让给了我 🍢」",
  "{b} 发了条动态：「{a} 今天加班，我去楼下等 TA，顺便买了热奶茶 🧋」",
  "{a} 发了条动态：「和 {b} 吵了一架，吵完一起吃了火锅，和好了 🍲」",
  "{b} 发了条动态：「{a} 学会了我最爱的那道菜，红娘你功德无量 👩‍🍳」",
  "{a} 发了条动态：「周末和 {b} 去爬山，照片九宫格发不完 📸」",
  "{b} 发了条动态：「{a} 把我介绍给了 TA 的猫，猫批准了 🐱」",
  "{a} 发了条动态：「和 {b} 一起拼完了那幅一千片的拼图 🧩」",
  "{b} 发了条动态：「{a} 记得我所有的小习惯，这种感觉真好 💗」",
  "{a} 发了条动态：「和 {b} 去菜市场，TA 砍价的样子帅呆了 🥬」",
  "{b} 发了条动态：「{a} 半夜给我煮了碗面，荷包蛋是心形的 🍳」",
  "{a} 发了条动态：「和 {b} 一起给阳台的花换了盆，日子慢慢过 🌷」",
  "{b} 发了条动态：「{a} 把伞全倾向我这边，自己淋湿了半边肩 ☔」",
  "{a} 发了条动态：「和 {b} 一起回了趟介绍所，红娘比我们还激动 🏮」",
  "{b} 发了条动态：「{a} 把我的照片设成了壁纸，嘴硬说只是顺手 📱」",
  "{a} 发了条动态：「和 {b} 吵架后冷战两小时，最后是奶茶先低的头 🧋」",
  "{b} 发了条动态：「{a} 学会了做我家乡的菜，味道居然有八分像 🍲」",
  "{a} 发了条动态：「和 {b} 去看了场电影，TA 哭得比我还凶 🎬」",
  "{b} 发了条动态：「{a} 把我的生日记在手机日历里，还提前订了蛋糕 🎂」",
  "{a} 发了条动态：「和 {b} 一起晨跑，TA 跑两步就喊累，笑死我了 🏃」",
  "{b} 发了条动态：「{a} 修好了我家的水龙头，工具箱比人还帅 🔧」",
  "{a} 发了条动态：「和 {b} 回了趟老家，爸妈塞了满满一后备箱土特产 🧺」",
  "{b} 发了条动态：「{a} 把最后一口奶茶留给了我，这就是爱吧 🧋」",
  "{a} 发了条动态：「和 {b} 一起学跳舞，踩了 TA 好几脚，TA 还夸我进步了 💃」",
  "{b} 发了条动态：「{a} 陪我加班到深夜，点了两份夜宵，幸福感拉满 🌙」",
];

const QUARRELS = [
  "因为「谁洗碗」吵了起来，一个说轮流，一个说你洗得不干净",
  "因为前任点赞了朋友圈，醋坛子翻了",
  "因为假期去谁家过年，僵持不下",
  "因为打游戏太晚，一个气得睡了沙发",
  "因为消费观念不同，一个想存钱一个想旅行",
  "因为谁先道歉的问题，两个人比起了耐力",
  "因为纪念日忘了，一个委屈得不行",
  "因为猫睡中间还是睡脚边，吵出了学术氛围",
  "因为装修风格吵了起来，一个要奶油风，一个要工业风",
  "因为谁的父母先来住一阵，两个人都不肯让步",
  "因为健身卡到底办不办，吵出了人生规划的高度",
  "因为手机相册里一张旧合影，解释了半天越描越黑",
  "因为外卖点谁爱吃的那家，两个人僵持了半小时",
  "因为空调开几度，一个裹被子一个喊热",
  "因为游戏皮肤买不买，一个说浪费一个说快乐无价",
  "因为谁的爸妈先来住，电话里都快吵起来了",
  "因为周末回谁家吃饭，两边都答应了，分身乏术",
  "因为一只流浪猫收不收养，吵完又一起去买猫粮",
];

function tickCouples(state: GameState, step: number, notes: string[]) {
  for (const couple of state.couples) {
    if (couple.stage >= 3 || couple.status === "已分手") continue;
    // Feed posts keep couples alive between follow-ups.
    if (Math.random() < step * 0.03) {
      const text = pickFresh(state, FEED_POSTS, "feed")
        .replace("{a}", couple.a.name)
        .replace("{b}", couple.b.name);
      couple.feed.unshift({ day: state.day, text });
      couple.feed = couple.feed.slice(0, 6);
      couple.bond = Math.min(100, couple.bond + 1);
    }
    // Quarrels the player can mediate; bond drives follow-up outcomes.
    if (
      !state.pendingCoupleEvent &&
      state.day - couple.matchedDay >= 14 &&
      Math.random() < step * (couple.bond < 55 ? 0.012 : 0.005)
    ) {
      const reason = pickFresh(state, QUARRELS, "quarrel");
      couple.bond = Math.max(0, couple.bond - 8);
      state.pendingCoupleEvent = {
        coupleId: couple.id,
        title: "💢 情侣吵架了",
        text: `${couple.a.name} 和 ${couple.b.name} ${reason}。两人都跑来找你这个红娘评理，羁绊正在掉（当前 ${couple.bond}）。`,
        choices: ["请吃一顿，好好劝和（60金币，羁绊+15）", "安排一次浪漫约会（100金币，羁绊+22）", "不管，床头吵架床尾和（羁绊-15）"],
      };
      notes.push(`${couple.a.name} 和 ${couple.b.name} 吵架了，等你劝和`);
      addLog(state, `💢 ${couple.a.name} ❤ ${couple.b.name} 吵架了，等你处理`, "bad");
    }
  }
}

// ---------- Time ----------

export function advanceTime(state: GameState, days: number): Envelope {
  if (state.pendingDateEvent) throw new Error("约会还在进行中，先处理完小插曲再推进时间");
  const notes: string[] = [];
  let left = 0;
  let arrived = 0;
  let rentPaid = 0;
  const startDay = state.day;
  // Staff assigned to 拉客 today pull walk-ins faster; assignments then
  // clear so tomorrow's roster is a fresh decision.
  if (staffRoleActive(state, "recruit")) {
    state.arrivalCredit = Math.min(2, state.arrivalCredit + 0.5);
    notes.push("员工拉客见效，客流进度 +0.5");
  }
  if (state.staffAssignmentDay === state.day) {
    state.staffAssignment = { eye: "", talk: "" };
    state.staffAssignmentDay = 0;
  }
  if (state.dailyGoal && state.dailyGoal.day === state.day) {
    const def = DAILY_GOALS.find((g) => g.id === state.dailyGoal?.id);
    if (def && !state.dailyGoal.claimed) {
      if (state.dailyGoal.progress >= def.target) {
        // Achieved but unclaimed: pay it out instead of letting the
        // reward evaporate overnight.
        state.dailyGoal.claimed = true;
        bumpPeriod(state, 1);
        state.coins += def.rewardCoins;
        state.reputation += def.rewardRep;
        if (def.rewardCoins > 0) state.stats.earned += def.rewardCoins;
        state.stats.goalsDone += 1;
        notes.push(
          `今日目标「${def.name}」达成，奖励自动到账${def.rewardCoins ? ` ${def.rewardCoins} 金币` : ""}${def.rewardRep ? ` 口碑 +${def.rewardRep}` : ""}`,
        );
      } else {
        notes.push(`今日目标「${def.name}」没达成，不扣任何东西，明天再选`);
      }
    }
  }
  const startCoins = state.coins;
  const startRep = state.reputation;

  // Simulate in weekly chunks so the shop keeps turning over.
  let remaining = days;
  while (remaining > 0) {
    const step = Math.min(7, remaining);
    remaining -= step;
    const prevDay = state.day;
    state.day += step;
    // 店猫招财：每周 +1 口碑，按跨过的周数算，推进粒度不影响收益。
    if (state.hasCat) {
      state.reputation += Math.floor(state.day / 7) - Math.floor(prevDay / 7);
    }

    const before = state.clients.length;
    // Patience decays 1/day while waiting; clients who no longer trust
    // the agency (favor <= 25) burn through it twice as fast. Hitting
    // zero always costs reputation — no lucky escapes.
    const decayOf = (c: Client) => step + (c.favor <= 25 ? step : 0);
    const leaving = state.clients.filter((c) => c.patience - decayOf(c) <= 0);
    for (const c of leaving) {
      const loss = c.vip ? 2 : 1;
      state.reputation = Math.max(0, state.reputation - loss);
      state.stats.clientsLeft += 1;
      addLog(
        state,
        c.vip
          ? `😤 VIP 客户 ${c.name} 耐心耗尽，气呼呼地走了，口碑 -2`
          : `😞 ${c.name} 耐心耗尽离开了，还留了个差评，口碑 -1`,
        "bad",
      );
    }
    state.clients = state.clients.filter((c) => c.patience - decayOf(c) > 0);
    for (const c of state.clients) c.patience -= decayOf(c);
    left += before - state.clients.length;

    const capacity = levelInfo(state.level).capacity;
    const adOn = state.day <= state.adUntilDay;
    // Walk-ins trickle in (~2/week, 3/week while an ad runs) rather than
    // instantly refilling every vacancy: matching a pair and advancing a
    // day used to print money. Credit is fractional and capped at 2, so
    // the arrival rate is the same however the player slices up time.
    const pricingMul =
      (PRICING_TIERS.find((x) => x.id === state.pricing) ?? PRICING_TIERS[1]).arrivalMul;
    state.arrivalCredit = Math.min(
      2,
      state.arrivalCredit + (step * (adOn ? 3 : 2) * pricingMul) / 7,
    );
    let target = state.reputation >= 8 || adOn ? capacity : Math.max(3, capacity - 2);
    // Reserve a seat for second-generation clients who are due: without
    // this the shop refills to full first and they can never get in.
    const dueKids = state.pendingSecondGen.filter((p) => state.day >= p.dueDay).length;
    if (dueKids > 0) target = Math.max(3, target - Math.min(dueKids, 2));
    while (state.clients.length < target && state.arrivalCredit >= 1 - 1e-9) {
      state.arrivalCredit = Math.max(0, state.arrivalCredit - 1);
      state.clients.push(makeClient(state));
      arrived += 1;
    }
    tickCouples(state, step, notes);
  }

  // Rent every 30 days crossed.
  const rentPeriods = Math.floor(state.day / 30) - Math.floor(startDay / 30);
  if (rentPeriods > 0) {
    const salary =
      (state.staff.eye ? STAFF.eye.salary : 0) + (state.staff.talk ? STAFF.talk.salary : 0);
    rentPaid = rentPeriods * (levelInfo(state.level).rent + salary);
    if (salary > 0) notes.push(`员工工资 -${rentPeriods * salary} 金币`);
    state.coins -= rentPaid;
    if (state.coins < 0) {
      state.coins = 0;
      state.reputation = Math.max(0, state.reputation - 3);
      notes.push("房租都交不起了，房东脸色很难看，口碑 -3！");
      addLog(state, `🏠 交不起房租，口碑 -3`, "bad");
    } else {
      addLog(state, `🏠 交房租 -${rentPaid} 金币`, "money");
    }
  }

  // Unlocked buddy decor （义气堂 / 姐妹下午茶角） quietly builds reputation.
  const decorCount =
    (state.decor.yiqiHall ? 1 : 0) +
    (state.decor.teaCorner ? 1 : 0) +
    Math.min(3, state.story.decor.length);
  if (rentPeriods > 0 && decorCount > 0) {
    state.reputation += rentPeriods * decorCount;
    notes.push(`店里装饰招人喜欢，口碑 +${rentPeriods * decorCount}`);
  }

  // Rival agency across the street tries to poach clients monthly.
  if (rentPeriods > 0 && Math.random() < 0.35) {
    if (state.reputation >= 40) {
      state.reputation += 1;
      notes.push("隔壁介绍所想挖你的客户，被你的口碑劝退了，口碑 +1");
      addLog(state, "🛡️ 隔壁介绍所挖人失败，你的口碑太稳了", "good");
    } else {
      const idx = state.clients.findIndex((c) => !c.vip && !c.buddyId && !c.secondGen);
      if (idx >= 0) {
        const [poached] = state.clients.splice(idx, 1);
        if (poached) {
          notes.push(`隔壁介绍所挖走了 ${poached.name}！口碑高了他们就不敢了`);
          addLog(state, `😤 隔壁介绍所挖走了客户 ${poached.name}`, "bad");
        }
      }
    }
  }

  // Second-generation clients: babies grow up and come matchmaking.
  for (const pending of [...state.pendingSecondGen]) {
    if (state.day < pending.dueDay) continue;
    // A second-generation client is a story beat: the shop squeezes them
    // in even at capacity (the refill target keeps numbers in check after).
    if (state.clients.length >= levelInfo(state.level).capacity + 2) continue;
    state.pendingSecondGen = state.pendingSecondGen.filter((x) => x !== pending);
    const child = makeClient(state, false, {
      surname: pending.surname,
      ageMin: 22,
      ageMax: 27,
      secondGen: true,
      origin: pending.parents,
      quote: `我爸妈（${pending.parents}）就是在这儿认识的，红娘阿姨/叔叔，轮到我了！`,
    });
    state.clients.push(child);
    state.stats.secondGen += 1;
    arrived += 1;
    notes.push(`二代客户 ${child.name} 上门了——TA 爸妈就是你撮合的！`);
    addLog(state, `👶➡️💘 二代客户 ${child.name} 来相亲了（父母：${pending.parents}）`, "good");
  }

  // Annual 金牌红娘评选 at each year boundary.
  const yearsCrossed = Math.floor((state.day - 1) / 365) - Math.floor((startDay - 1) / 365);
  if (yearsCrossed > 0) {
    const yearNo = Math.floor((startDay - 1) / 365) + 1;
    const wins = state.yearSuccesses;
    let awardCoins = 0;
    let awardRep = 0;
    let title = "";
    if (wins >= 20) { awardCoins = 1000; awardRep = 10; title = `第${yearNo}年·年度金牌红娘`; }
    else if (wins >= 12) { awardCoins = 500; awardRep = 6; title = `第${yearNo}年·街区人气红娘`; }
    else if (wins >= 6) { awardCoins = 200; awardRep = 3; title = `第${yearNo}年·新锐红娘`; }
    if (title) {
      state.coins += awardCoins;
      state.stats.earned += awardCoins;
      state.reputation += awardRep;
      state.titles.unshift(title);
      notes.push(`年度评选：本年撮合 ${wins} 对，荣获「${title}」，奖金 ${awardCoins} 金币、口碑 +${awardRep}`);
      addLog(state, `🏆 荣获「${title}」（本年撮合 ${wins} 对），奖金 +${awardCoins} 金币`, "money");
    } else {
      notes.push(`年度评选：本年撮合 ${wins} 对，没够着奖项，明年加油`);
    }
    state.yearSuccesses = 0;
  }

  // Expired commissions: the client is disappointed.
  for (const c of [...state.clients]) {
    if (c.commission && state.day > c.commission.deadlineDay) {
      notes.push(`${c.name} 的限时委托过期了，信任大跌`);
      addLog(state, `📋 ${c.name} 的委托过期（赏金 ${c.commission.bounty} 没了），信任 -10`, "bad");
      c.favor = Math.max(0, c.favor - 10);
      c.patience -= 5;
      c.commission = null;
      const expiredLeft = patienceLeavers(state, [c]);
      if (expiredLeft.text) notes.push(expiredLeft.text.trim());
    }
  }

  // A new day: reception slots refill and same-day interrogation
  // escalation resets. Unused slots do not carry over.
  state.slotsLeft = maxSlots(state);
  for (const c of state.clients) c.talksToday = 0;
  syncPeriods(state, notes);
  if (state.combo.count > 0 && state.day - state.combo.lastSuccessDay > 14) {
    notes.push(`🔥 ${state.combo.count} 连胜放凉了（14 天没撮合成功），连胜清零`);
    state.combo.count = 0;
  }
  if (state.opening.day !== state.day) {
    notes.push(`🎴 新的一天开店，先抽今日运势签（连营 ${state.opening.streak} 天，断签不清零）`);
  }

  const dueCount = state.couples.filter(
    (c) => c.stage < 3 && state.day >= c.matchedDay + (FOLLOWUP_DAYS[c.stage] ?? 9999),
  ).length;
  const dueBuddyCount = state.buddies.filter(
    (bd) => bd.stage < 3 && state.day >= bd.swornDay + (FOLLOWUP_DAYS[bd.stage] ?? 9999),
  ).length;

  if (left > 0) notes.push(`${left} 位客户耐心耗尽离店，口碑受损`);
  notes.push(`接待时段回满（${maxSlots(state)} 个）`);
  if (arrived > 0) notes.push(`${arrived} 位新客户进店`);
  if (rentPaid > 0) notes.push(`房租 -${rentPaid} 金币`);
  if (state.hasCat) notes.push("店猫招财，口碑慢慢涨");
  if (dueCount > 0) notes.push(`有 ${dueCount} 对情侣到了回访时间，去「情侣档案」看看`);
  if (dueBuddyCount > 0) notes.push(`有 ${dueBuddyCount} 对铁子到了回访时间，在情侣页角落的「铁子档案」`);
  addLog(state, `⏰ 时间推进 ${days} 天（第 ${state.day} 天）`, "info");

  maybeEvent(state, days >= 7 ? 0.45 : 0.08);

  return envelope(state, {
    title: `第 ${state.day} 天`,
    text:
      (notes.length > 0 ? notes.join("；") + "。" : "平平无奇的一天，店里岁月静好。") +
      ` 🔭 明日预告：${tomorrowPreviewOf(state).lines.slice(0, 3).join("；")}。`,
    kind: dueCount > 0 || dueBuddyCount > 0 ? "good" : "info",
    fx: dueCount > 0 || dueBuddyCount > 0 ? "sparkle" : "none",
    // Report the real net change (rent, awards, cat/decor reputation…),
    // not just the rent line.
    coins: state.coins - startCoins,
    rep: state.reputation - startRep,
  });
}

// ---------- Follow-ups ----------

type Outcome = { status: string; text: string; coins: number; rep: number; done?: boolean; married?: boolean; baby?: boolean; breakup?: boolean };

function rollOutcome(couple: Couple): Outcome {
  // Bond (raised by care/quarrel mediation, lowered by neglect) shifts odds.
  const c = Math.max(5, Math.min(110, couple.compat + (couple.bond - 50) * 0.5));
  const roll = Math.random() * 100;
  const names = `${couple.a.name} 和 ${couple.b.name}`;
  const stage = couple.stage;

  if (stage === 0) {
    const breakupAt = Math.max(2, 30 - c * 0.3);
    if (roll < breakupAt) {
      return { status: "已分手", text: `${names} 吵了一架就分了，还回来抱怨你乱点鸳鸯谱。`, coins: -40, rep: -2, done: true, breakup: true };
    }
    if (roll < breakupAt + 25) {
      return { status: "磨合中", text: `${names} 小吵不断，但吵完就和好，还给你带了杯奶茶。`, coins: 30, rep: 1 };
    }
    return { status: "热恋中", text: `${names} 天天腻在一起，朋友圈全是合照，还给你送了锦旗！`, coins: 80, rep: 3 };
  }

  if (stage === 1) {
    const breakupAt = Math.max(2, 26 - c * 0.26);
    if (roll < breakupAt) {
      return { status: "已分手", text: `${names} 半年没撑过去，体面分手，说以后还来找你介绍。`, coins: -30, rep: -1, done: true, breakup: true };
    }
    if (roll < breakupAt + 35) {
      return { status: "见家长了", text: `${names} 已经见过双方家长，家长塞给你一个大红包！`, coins: 200, rep: 4 };
    }
    return { status: "稳定交往", text: `${names} 一起租了房，还养了只猫，日子过得有滋有味。`, coins: 120, rep: 3 };
  }

  // One year later — the big one.
  const breakupAt = Math.max(1, 22 - c * 0.22);
  if (roll < breakupAt) {
    return { status: "已分手", text: `一年后，${names} 还是分开了，要求退一半介绍费，还给了差评……`, coins: -150, rep: -4, done: true, breakup: true };
  }
  if (roll < breakupAt + 18 + c * 0.25) {
    return { status: "已结婚", text: `一年后，${names} 结婚了！婚礼上专门感谢你这个红娘，喜糖红包管够！`, coins: 600, rep: 8, married: true };
  }
  if (roll < breakupAt + 30 + c * 0.25) {
    return { status: "迎来宝宝", text: `一年后，${names} 抱着宝宝来店里道谢，说孩子的小名就叫「红线」！`, coins: 500, rep: 7, baby: true };
  }
  return { status: "长长久久", text: `一年后，${names} 感情依旧好，约好明年请你喝喜酒，先送上一份谢礼。`, coins: 300, rep: 5 };
}

export function claimFollowup(state: GameState, coupleId: string, free = false): Envelope {
  const couple = state.couples.find((c) => c.id === coupleId);
  if (!couple) throw new Error("找不到这对情侣");
  if (couple.stage >= 3) throw new Error("这对情侣已经回访完了");
  const dueDay = couple.matchedDay + (FOLLOWUP_DAYS[couple.stage] ?? 9999);
  if (state.day < dueDay) throw new Error(`还没到回访时间（第 ${dueDay} 天）`);
  if (!free) spendSlots(state, 1, "处理回访");

  const label = FOLLOWUP_LABELS[couple.stage] ?? "回访";
  const outcome = rollOutcome(couple);
  if (state.staff.talk && !outcome.breakup) outcome.rep += 1;
  if (staffRoleActive(state, "couples") && !outcome.breakup) outcome.rep += 1;
  bumpGoal(state, "followup1");
  bumpPeriod(state, 1);
  const rawCoins = outcome.coins > 0 ? Math.round(outcome.coins * levelInfo(state.level).rewardMul) : outcome.coins;
  // Refunds can't take more than the till actually holds; report the real amount.
  const coins = Math.max(rawCoins, -state.coins);
  state.coins = Math.max(0, state.coins + coins);
  state.reputation = Math.max(0, state.reputation + outcome.rep);
  if (coins > 0) state.stats.earned += coins;
  if (outcome.married) state.stats.married += 1;
  if (outcome.baby) {
    state.stats.babies += 1;
    // The baby grows up (half a year of game time, so the story beat
    // lands in year two rather than year three) and comes matchmaking.
    state.pendingSecondGen.push({
      dueDay: state.day + 180,
      surname: (couple.a.gender === "男" ? couple.a : couple.b).name.slice(0, 1),
      parents: `${couple.a.name} 与 ${couple.b.name}`,
    });
  }
  couple.bond = Math.max(0, Math.min(100, couple.bond + (outcome.breakup ? -30 : 5)));
  if (outcome.breakup) state.stats.breakups += 1;
  state.stats.followups += 1;

  couple.status = outcome.status;
  couple.history.push({ day: state.day, label, text: outcome.text, coins, rep: outcome.rep });
  couple.stage = outcome.done ? 3 : couple.stage + 1;
  // A quarrel mediation for a couple whose story just ended (breakup or
  // the one-year finale) is moot; don't pop it up afterwards.
  if (couple.stage >= 3 && state.pendingCoupleEvent?.coupleId === couple.id) {
    state.pendingCoupleEvent = null;
  }

  let letterLine = "";
  if (!outcome.breakup) {
    letterLine = addLetter(
      state,
      couple.id,
      outcome.married ? "invite" : outcome.baby ? "baby-thanks" : `thanks-${couple.stage}`,
      outcome.married
        ? `${couple.a.name} 与 ${couple.b.name} 的喜帖`
        : outcome.baby
          ? `${couple.a.name} 与 ${couple.b.name} 的宝宝感谢信`
          : `${couple.a.name} 与 ${couple.b.name} 的感谢信`,
      outcome.married
        ? "谨定良辰，喜结连理。红娘请上座——没有你，就没有我们。喜糖管够，红包也管够。"
        : outcome.baby
          ? "宝宝的小名叫「红线」。等 TA 长大，也来找你介绍对象——这缘分，传下去。"
          : `红娘，${label}收到你的惦记了。我们过得很好，谢谢你当初没有乱点鸳鸯谱。`,
    );
  }
  addLog(
    state,
    `${outcome.breakup ? "💔" : "💌"} ${label}：${couple.a.name} ❤ ${couple.b.name} ${outcome.status}（${coins >= 0 ? "+" : ""}${coins} 金币）`,
    outcome.breakup ? "bad" : "money",
  );

  return envelope(state, {
    title: `${label}：${outcome.status}`,
    text:
      outcome.text +
      (outcome.breakup ? "" : " ✉️ 一封信收进情侣相册，去翻翻吧。") +
      (letterLine ? ` ${letterLine}。` : ""),
    kind: outcome.breakup ? "bad" : "good",
    fx: outcome.breakup ? "rain" : outcome.married || outcome.baby ? "letter" : "sparkle",
    coins,
    rep: outcome.rep,
  });
}

// Claim every due follow-up (couples first, then buddies) in one go.
// Long-overdue couples settle stage by stage until caught up. Stops at a
// buddy quarrel so the player still makes that choice themselves.
export function claimAllFollowups(state: GameState): Envelope {
  // Batch follow-ups take 2 slots total (an afternoon of phone calls),
  // however many are due; individual claims take 1 each.
  const hasDueCouple = state.couples.some(
    (c) => c.stage < 3 && state.day >= c.matchedDay + (FOLLOWUP_DAYS[c.stage] ?? 9999),
  );
  const hasDueBuddy =
    !state.pendingBuddyEvent &&
    state.buddies.some(
      (bd) => bd.stage < 3 && state.day >= bd.swornDay + (FOLLOWUP_DAYS[bd.stage] ?? 9999),
    );
  if (!hasDueCouple && !hasDueBuddy) {
    throw new Error(
      state.pendingBuddyEvent ? "先处理眼前的铁子事件，再领取回访" : "现在没有到期的回访",
    );
  }
  spendSlots(state, 2, "一键领取回访");
  const lines: string[] = [];
  let totalCoins = 0;
  let totalRep = 0;
  let count = 0;
  let anyBig = false;
  let anyBad = false;
  let buddyWaiting = false;
  let stopForBuddyEvent = false;

  for (let guard = 0; guard < (state.couples.length + state.buddies.length) * 3 + 5; guard++) {
    if (stopForBuddyEvent) break;
    const dueCouple = state.couples.find(
      (c) => c.stage < 3 && state.day >= c.matchedDay + (FOLLOWUP_DAYS[c.stage] ?? 9999),
    );
    if (dueCouple) {
      const env = claimFollowup(state, dueCouple.id, true);
      const n = env.notice;
      if (n) {
        totalCoins += n.coins;
        totalRep += n.rep;
        count += 1;
        if (dueCouple.status === "已结婚" || dueCouple.status === "迎来宝宝") anyBig = true;
        if (dueCouple.status === "已分手") anyBad = true;
        lines.push(`${dueCouple.a.name} ❤ ${dueCouple.b.name}：${dueCouple.status}`);
      }
      continue;
    }
    if (!state.pendingBuddyEvent) {
      const dueBuddy = state.buddies.find(
        (bd) => bd.stage < 3 && state.day >= bd.swornDay + (FOLLOWUP_DAYS[bd.stage] ?? 9999),
      );
      if (dueBuddy) {
        const env = claimBuddyFollowup(state, dueBuddy.id, true);
        // The half-year quarrel choice belongs to the player: stop here
        // instead of settling everything else around it.
        if (state.pendingBuddyEvent) stopForBuddyEvent = true;
        const n = env.notice;
        if (n) {
          totalCoins += n.coins;
          totalRep += n.rep;
          count += 1;
          if (dueBuddy.status === "一起创业" || dueBuddy.status === "比爱情长久") anyBig = true;
          if (dueBuddy.status === "已绝交") anyBad = true;
          lines.push(
            `${dueBuddy.a.name} ${dueBuddy.kind === "铁哥们" ? "🍺" : "🧋"} ${dueBuddy.b.name}：${dueBuddy.status}`,
          );
        }
        continue;
      }
    } else if (
      state.buddies.some(
        (bd) => bd.stage < 3 && state.day >= bd.swornDay + (FOLLOWUP_DAYS[bd.stage] ?? 9999),
      )
    ) {
      buddyWaiting = true;
    }
    break;
  }

  if (count === 0) {
    throw new Error(
      state.pendingBuddyEvent ? "先处理眼前的铁子事件，再领取回访" : "现在没有到期的回访",
    );
  }
  const shown = lines.slice(0, 10).join("；");
  const more = lines.length > 10 ? `……等共 ${count} 次回访` : "";
  addLog(state, `💌 一键领取了 ${count} 次到期回访（${totalCoins >= 0 ? "+" : ""}${totalCoins} 金币）`, "money");
  return envelope(state, {
    title: `回访结算完成（${count} 次）`,
    text:
      shown +
      more +
      "。" +
      (buddyWaiting || state.pendingBuddyEvent ? " 有对铁子闹别扭等你劝和，处理完再领剩下的。" : ""),
    kind: anyBad && totalRep < 0 ? "bad" : "good",
    fx: anyBig ? "hearts" : anyBad && totalRep < 0 ? "rain" : "sparkle",
    coins: totalCoins,
    rep: totalRep,
  });
}

// ---------- Buddy follow-ups (easter egg) ----------

export function claimBuddyFollowup(state: GameState, buddyId: string, free = false): Envelope {
  const buddy = state.buddies.find((bd) => bd.id === buddyId);
  if (!buddy) throw new Error("找不到这对铁子");
  if (buddy.stage >= 3) throw new Error("这对铁子已经回访完了");
  if (state.pendingBuddyEvent) throw new Error("先处理眼前的铁子事件");
  const dueDay = buddy.swornDay + (FOLLOWUP_DAYS[buddy.stage] ?? 9999);
  if (state.day < dueDay) throw new Error(`还没到回访时间（第 ${dueDay} 天）`);
  if (!free) spendSlots(state, 1, "处理回访");
  bumpPeriod(state, 1);

  const label = FOLLOWUP_LABELS[buddy.stage] ?? "回访";
  const names = `${buddy.a.name} 和 ${buddy.b.name}`;
  const icon = buddy.kind === "铁哥们" ? "🍺" : "🧋";
  let text = "";
  let coins = 0;
  let rep = 0;
  let kind: "good" | "bad" | "info" | "money" = "good";

  if (buddy.stage === 0) {
    // One month: gaming / milk-tea buddies; sometimes a referral.
    buddy.status = buddy.kind === "铁哥们" ? "天天开黑" : "天天拼奶茶";
    rep = 2;
    if (Math.random() < 0.25) {
      if (state.clients.length < levelInfo(state.level).capacity) {
        const referral = makeClient(state);
        state.clients.push(referral);
        text = `${names} ${buddy.kind === "铁哥们" ? "天天开黑" : "天天拼奶茶"}，还把朋友 ${referral.name} 介绍来店里相亲——人脉这不就来了！`;
      } else {
        rep = 4;
        text = `${names} 到处跟人夸你的店，说红娘牵线虽歪、看人却准，口碑传开了。`;
      }
    } else {
      coins = 20;
      text = `${names} ${buddy.kind === "铁哥们" ? "天天开黑上分" : "天天拼奶茶探店"}，路过店里非要请你喝一杯，茶水费收下。`;
    }
    buddy.stage = 1;
  } else if (buddy.stage === 1) {
    if (Math.random() < 0.5) {
      buddy.status = "合伙摆摊";
      coins = 120;
      rep = 2;
      text = `${names} 合伙摆了个小摊，居然赚了钱，非要分你一份，说是「媒人红包的兄弟版」。`;
      buddy.stage = 2;
    } else {
      // A real choice: mediate now, or risk a falling-out by the year mark.
      buddy.status = "闹别扭了";
      buddy.stage = 2;
      state.pendingBuddyEvent = {
        buddyId: buddy.id,
        title: `${icon} 铁子闹别扭`,
        text: `${names} 因为借钱的事闹别扭了，一个说「铁子之间谈钱伤感情」，一个说「不谈钱更伤感情」。两人都跑来找你评理。`,
        choices: ["请吃一顿，好好劝和（30金币）", "不管，铁子的事自己解决"],
      };
      buddy.history.push({ day: state.day, label, text: `${names} 因为借钱闹别扭，来找你评理。`, coins: 0, rep: 0 });
      addLog(state, `${icon} ${label}：${names} 闹别扭了，等你劝和`, "info");
      return envelope(state, {
        title: `${label}：闹别扭了`,
        text: `${names} 因为借钱的事吵起来了。劝和要花点小钱，不管的话，一年后大概率绝交吃差评。`,
        kind: "info",
        coins: 0,
        rep: 0,
      });
    }
  } else {
    // One year later.
    buddy.stage = 3;
    if (buddy.atRisk && Math.random() < 0.7) {
      buddy.status = "已绝交";
      coins = -30;
      rep = -3;
      kind = "bad";
      text = `一年后，${names} 还是因为那笔钱绝交了，还在网上吐槽你「只管牵线不管售后」。差评收下……`;
    } else if (Math.random() < 0.15) {
      buddy.status = "一起创业";
      buddy.yearDone = true;
      coins = 500;
      rep = 6;
      text = `一年后，${names} 一起创业居然做成了！分红一大笔，非说你是「义气天使投资人」。`;
      unlockDecor(state, buddy);
    } else {
      buddy.status = "比爱情长久";
      buddy.yearDone = true;
      coins = 100;
      rep = 5;
      const banner = buddy.kind === "铁哥们" ? "月老牵错线，牵出真兄弟" : "月老牵错线，牵出真姐妹";
      const decorName = buddy.kind === "铁哥们" ? "义气堂牌匾" : "姐妹下午茶角";
      const already = buddy.kind === "铁哥们" ? state.decor.yiqiHall : state.decor.teaCorner;
      text =
        `结拜一周年，${names} 送来锦旗：「${banner}」。` +
        (already
          ? "店里已经有同款装饰了，这面锦旗挂在旁边，排面拉满。"
          : `还帮你把店里一角布置成了「${decorName}」，以后每月都招人喜欢、涨口碑。`);
      if (already) rep += 2;
      unlockDecor(state, buddy);
    }
  }

  coins = Math.max(coins, -state.coins);
  state.coins = Math.max(0, state.coins + coins);
  state.reputation = Math.max(0, state.reputation + rep);
  if (coins > 0) state.stats.earned += coins;
  buddy.history.push({ day: state.day, label, text, coins, rep });
  addLog(
    state,
    `${icon} ${label}：${buddy.a.name} 与 ${buddy.b.name} ${buddy.status}（${coins >= 0 ? "+" : ""}${coins} 金币）`,
    kind === "bad" ? "bad" : "money",
  );
  return envelope(state, {
    title: `${label}：${buddy.status}`,
    text,
    kind,
    fx: kind === "bad" ? "rain" : buddy.kind === "铁哥们" ? "cups" : "tea",
    coins,
    rep,
  });
}

function unlockDecor(state: GameState, buddy: Buddy) {
  if (buddy.kind === "铁哥们") state.decor.yiqiHall = true;
  else state.decor.teaCorner = true;
}

export function resolveBuddyEvent(state: GameState, choiceIndex: number): Envelope {
  const pending = state.pendingBuddyEvent;
  if (!pending) throw new Error("现在没有待处理的铁子事件");
  const buddy = state.buddies.find((bd) => bd.id === pending.buddyId);
  if (!buddy) {
    state.pendingBuddyEvent = null;
    throw new Error("找不到这对铁子");
  }
  if (choiceIndex === 0 && state.coins < 30)
    throw new Error("金币不够，请吃一顿劝和需要 30 金币（也可以选不管）");
  state.pendingBuddyEvent = null;
  const names = `${buddy.a.name} 和 ${buddy.b.name}`;

  if (choiceIndex === 0) {
    const cost = 30;
    state.coins -= cost;
    state.reputation += 2;
    buddy.atRisk = false;
    buddy.status = "和好如初";
    const text = `你请 ${names} 吃了一顿，把话说开了。两人当场碰杯：「钱算什么，铁子最重要。」义气保住了。`;
    buddy.history.push({ day: state.day, label: "劝和成功", text, coins: -cost, rep: 2 });
    addLog(state, `🍻 你劝和了 ${names}，义气保住`, "good");
    return envelope(state, { title: "劝和成功", text, kind: "good", fx: buddy.kind === "铁哥们" ? "cups" : "tea", coins: -cost, rep: 2 });
  }

  buddy.atRisk = true;
  buddy.status = "冷战中";
  const text = `你摆摆手没管。${names} 各自气呼呼地走了，冷战开始。一年回访时，可别怪我没提醒你……`;
  buddy.history.push({ day: state.day, label: "没管他们", text, coins: 0, rep: 0 });
  addLog(state, `🧊 ${names} 冷战中，你选择不管`, "bad");
  return envelope(state, { title: "冷战开始", text, kind: "bad", fx: "rain", coins: 0, rep: 0 });
}

// ---------- Upgrade / hint / events ----------

export function upgrade(state: GameState): Envelope {
  const next = LEVELS[state.level]; // level is 1-based; LEVELS[level] is next
  if (!next) throw new Error("已经是最高级的月老殿了");
  if (state.coins < next.cost) throw new Error(`金币不够，升级需要 ${next.cost} 金币`);
  if (state.reputation < next.repReq) throw new Error(`口碑不够，升级需要口碑 ${next.repReq}`);
  state.coins -= next.cost;
  state.level = next.level;
  while (state.clients.length < next.capacity) state.clients.push(makeClient(state));
  addLog(state, `🏮 介绍所升级为「${next.name}」！`, "good");
  return envelope(state, {
    title: `升级成功：${next.name}`,
    fx: "sparkle",
    text: `店面焕然一新！可接待客户 ${next.capacity} 位，介绍费倍率 x${next.rewardMul}，VIP 客户也更愿意来了。`,
    kind: "good",
    coins: -next.cost,
    rep: 0,
  });
}

export function buyHint(state: GameState): Envelope {
  const cost = state.staff.eye || activeSign(state)?.id === "insight" ? 0 : 25;
  if (state.coins < cost) throw new Error(`金币不够，月老提示需要 ${cost} 金币`);
  // 月老只牵男女红线：hint never recommends a same-gender pair. Rank by
  // the true score (that's what you're paying for) but only quote the
  // rounded figure while a dealbreaker is still hidden.
  const ranked: { a: Client; b: Client; score: number; shown: number; approx: boolean }[] = [];
  for (let i = 0; i < state.clients.length; i++) {
    for (let j = i + 1; j < state.clients.length; j++) {
      const x = state.clients[i]!;
      const y = state.clients[j]!;
      if (x.gender === y.gender) continue;
      if (state.triedPairs.includes(pairKey(x.id, y.id))) continue;
      const { score: rawScore } = compatOf(state, x, y);
      const score = rawScore - (hardBlocks(x, y).length > 0 ? 35 : 0);
      const approx =
        x.knownTopics.length < 4 ||
        y.knownTopics.length < 4 ||
        (!state.staff.eye && (x.revealed < 1 || y.revealed < 1));
      ranked.push({
        a: x,
        b: y,
        score,
        shown: approx ? Math.max(5, Math.min(95, Math.round(score / 5) * 5)) : score,
        approx,
      });
    }
  }
  if (ranked.length === 0) throw new Error("店里没有可介绍的新组合了");
  ranked.sort((x, y) => y.score - x.score);
  const best = ranked[0]!;
  state.coins -= cost;
  const a = best.a;
  const b = best.b;
  addLog(state, `🔮 月老提示：${a.name} ❤ ${b.name}（契合度${best.approx ? "约" : ""} ${best.shown}）`, "info");
  return envelope(
    state,
    {
      title: "月老托梦",
      text:
        (state.staff.eye ? "阿珍一眼看穿：" : activeSign(state)?.id === "insight" ? "明镜签照得透亮，月老说：" : "月老眯着眼说：") +
        (best.score >= 55
          ? `「${a.name} 和 ${b.name}，红线都快打结了，契合度${best.approx ? "约" : ""} ${best.shown}，还不快介绍！」`
          : `「眼下最合拍的是 ${a.name} 和 ${b.name}，契合度${best.approx ? "约" : ""}也只有 ${best.shown}。缘分未到，硬凑容易砸口碑，不如推进时间等新客户。」`),
      kind: "info",
      coins: -cost,
      rep: 0,
    },
    { a: best.a.id, b: best.b.id, score: best.shown },
  );
}

type EventDef = {
  id: string;
  title: string;
  text: string;
  choices: { label: string; coins: number; rep: number; result: string; cat?: boolean; vipClient?: boolean; poach?: boolean }[];
};

const EVENTS: EventDef[] = [
  {
    id: "cat",
    title: "一只猫闯进店里",
    text: "一只橘猫大摇大摆走进来，跳上柜台打了个哈欠，客户们都被萌化了。",
    choices: [
      { label: "收养它当店猫", coins: -30, rep: 3, result: "橘猫成了镇店之宝，客户都说这里有家的感觉。店猫会持续带来口碑！", cat: true },
      { label: "请它出去", coins: 0, rep: -1, result: "猫走了，客户们有点失落。猫在门口回头看了你一眼，意味深长。" },
    ],
  },
  {
    id: "ex",
    title: "前任来砸场子",
    text: "一位客户的前任冲进店里大喊：「他/她还没放下我！」全店客户都在吃瓜。",
    choices: [
      { label: "请喝茶，好好劝", coins: -20, rep: 3, result: "你一番开导，前任哭着说也要来登记找对象。口碑大涨！" },
      { label: "叫保安", coins: 0, rep: -2, result: "场面一度混乱，有客户默默退出了会员群。" },
    ],
  },
  {
    id: "tv",
    title: "电视台来采访",
    text: "本地电视台想拍一期《金牌红娘》，问你愿不愿意上镜。",
    choices: [
      { label: "盛装出镜", coins: 0, rep: 6, result: "节目播出后店里电话被打爆，你成了街坊眼中的月老本老！" },
      { label: "低调拒绝", coins: 50, rep: 0, result: "电视台给了你一笔误工费，你继续闷声发财。" },
    ],
  },
  {
    id: "rich",
    title: "土豪客户上门",
    text: "一位戴金链子的大哥说：「给我介绍个靠谱的，成了重重有赏！」",
    choices: [
      { label: "热情接待", coins: 0, rep: 1, result: "大哥成了 VIP 客户，介绍成功奖励翻倍的那种。", vipClient: true },
      { label: "先收咨询费", coins: 80, rep: -1, result: "大哥爽快付了钱，但嘟囔了一句「这红娘有点现实」。" },
    ],
  },
  {
    id: "fortune",
    title: "庙里求签",
    text: "路过月老庙，你顺手求了一签，签文写着「红线千里，贵人自来」。",
    choices: [
      { label: "捐点香火钱", coins: -50, rep: 4, result: "当天下午就来了好几位优质客户，灵验！" },
      { label: "心诚则灵", coins: 0, rep: 1, result: "你双手合十拜了拜，感觉今天手气不错。" },
    ],
  },
  {
    id: "gossip",
    title: "广场舞大妈情报站",
    text: "大妈们带来小道消息：隔壁介绍所最近在挖你的客户。",
    choices: [
      { label: "请大妈们喝奶茶", coins: -40, rep: 4, result: "大妈们成了你的义务宣传员，隔壁店气得牙痒痒。" },
      { label: "不予理会", coins: 0, rep: -2, result: "果然有客户被挖走了……下次还是请奶茶吧。", poach: true },
    ],
  },
  {
    id: "wedding",
    title: "收到喜帖",
    text: "一对你撮合的情侣寄来喜帖，邀请你坐主桌。",
    choices: [
      { label: "包个大红包去", coins: -100, rep: 6, result: "婚礼上你被请上台讲话，新客户当场登记了好几个！" },
      { label: "寄份小礼物", coins: -20, rep: 2, result: "新人回了你一盒喜糖，甜到心里。" },
      { label: "人不到，心意到", coins: 0, rep: 0, result: "你发了条长长的祝福，新人回了个大大的爱心。" },
    ],
  },
  {
    id: "banner",
    title: "锦旗送上门",
    text: "一对你撮合的情侣抱着锦旗来店里，上面写着「月老下凡，红线神准」，非要挂在最显眼的地方。",
    choices: [
      { label: "隆重挂上墙", coins: 0, rep: 4, result: "锦旗一挂，进店的客户信心倍增，登记表都快写满了。" },
      { label: "谦虚收下", coins: 30, rep: 1, result: "你把锦旗收进柜子，他们又塞了个红包才走。" },
    ],
  },
  {
    id: "blindbox",
    title: "相亲盲盒活动",
    text: "年轻人提议搞个「缘分盲盒」：蒙眼抽签配对聊天，街坊都在起哄。",
    choices: [
      { label: "搞起来！", coins: -40, rep: 5, result: "活动爆火，蒙眼聊天的几对居然真聊出了火花，口碑大涨！" },
      { label: "太胡闹了", coins: 0, rep: -1, result: "年轻人失望地散了，隔壁介绍所倒是搞了起来……" },
    ],
  },
  {
    id: "mom",
    title: "热心阿姨带队",
    text: "一位阿姨带着三个单身子女来登记：「红娘，咱全家就指望你了！」",
    choices: [
      { label: "全家接待", coins: 60, rep: 2, result: "阿姨当场交了全家的介绍费，还成了你的义务宣传员。" },
      { label: "一个一个来", coins: 20, rep: 1, result: "你耐心登记，阿姨直夸你靠谱，说下次带邻居来。" },
    ],
  },
  {
    id: "power",
    title: "突然停电",
    text: "店里突然停电，客户们在昏暗中面面相觑，气氛一下子暧昧起来。",
    choices: [
      { label: "点上蜡烛", coins: -10, rep: 3, result: "烛光下聊天的几对眼神都不一样了，停电停出了缘分。" },
      { label: "提前关门", coins: 0, rep: -1, result: "客户们摸黑散了，有人嘟囔「这店不靠谱」。" },
    ],
  },
  {
    id: "rain",
    title: "暴雨天",
    text: "外面下起暴雨，店里几位客户被困住了，气氛微妙地暧昧起来。",
    choices: [
      { label: "煮姜茶，组局聊天", coins: -15, rep: 3, result: "雨停时已经有两对互加了微信，你深藏功与名。" },
      { label: "提前打烊", coins: 0, rep: -1, result: "客户们淋着雨走了，缘分也被雨冲淡了。" },
    ],
  },
  {
    id: "templefair",
    title: "月老庙会",
    text: "月老庙办庙会，街坊都去挂红绳。庙祝问你要不要在庙门口摆个咨询摊。",
    choices: [
      { label: "摆摊牵线", coins: -60, rep: 6, result: "摊子前排起长队，你的红绳挂了满满一树，名声传遍整条街！" },
      { label: "去挂根红绳", coins: -10, rep: 2, result: "你给店里的客户们都求了个好兆头，回来干劲十足。" },
      { label: "店里忙，走不开", coins: 0, rep: 0, result: "你守着店面，庙会的热闹声远远传来，也挺好。" },
    ],
  },
  {
    id: "petday",
    title: "宠物相亲日",
    text: "有客户提议：人相亲，宠物也相亲。猫猫狗狗的社交局，搞不搞？",
    choices: [
      { label: "搞起来", coins: -30, rep: 5, result: "宠物们玩成一团，主人们聊得更欢，两个主人当场互加了微信。" },
      { label: "只办茶话会", coins: 0, rep: 1, result: "大家晒了一下午自家毛孩子，气氛温馨，就是没牵成线。" },
    ],
  },
  {
    id: "codernight",
    title: "程序员之夜",
    text: "附近科技园的程序员们想包场搞个「脱单代码之夜」，问你接不接。",
    choices: [
      { label: "接！布置场地", coins: -80, rep: 6, result: "代码和心跳一起加速，当晚就有三对聊到了打烊，口碑在园区传开了。" },
      { label: "收个场地费", coins: 60, rep: 1, result: "你收了场地费，他们自己玩得也挺开心。" },
      { label: "婉拒，怕熬夜", coins: 0, rep: -1, result: "程序员们转头去了隔壁介绍所，你有点后悔。" },
    ],
  },
  {
    id: "market",
    title: "菜市场偶遇",
    text: "你在菜市场撞见两位客户在同一个摊位挑西瓜，摊主大妈冲你挤眼睛：「红娘，这俩有戏！」",
    choices: [
      { label: "顺水推舟搭个话", coins: 0, rep: 3, result: "你假装挑瓜聊起家常，两人顺势约了周末一起买菜做饭。" },
      { label: "装没看见", coins: 0, rep: 0, result: "你抱着西瓜溜了，心里默默给他们记了一笔缘分。" },
    ],
  },
  {
    id: "karaoke",
    title: "客户想办歌友会",
    text: "几位客户提议在店里办个 K 歌之夜，说唱歌最能看出一个人靠不靠谱。",
    choices: [
      { label: "办！租套音响", coins: -50, rep: 5, result: "情歌对唱唱出好几对火花，邻居都来围观，口碑大涨。" },
      { label: "清唱也行", coins: 0, rep: 1, result: "没有伴奏大家也唱得开心，就是有点费嗓子。" },
    ],
  },
  {
    id: "lostdog",
    title: "走失的小狗",
    text: "一只小狗蹲在店门口不肯走，脖子上有牌子。客户们都围过来看。",
    choices: [
      { label: "帮它找主人", coins: -10, rep: 4, result: "主人赶来千恩万谢，还当场登记了会员，说这店有爱心。" },
      { label: "贴张寻主启事", coins: 0, rep: 1, result: "启事贴出去没多久，主人就找来了，皆大欢喜。" },
    ],
  },
  {
    id: "groupbuy",
    title: "奶茶团购",
    text: "隔壁奶茶店搞团购，客户们起哄让你请全店喝奶茶，说甜的能招桃花。",
    choices: [
      { label: "请！全店都有", coins: -45, rep: 4, result: "人手一杯奶茶，气氛甜得冒泡，有人当场互加了微信。" },
      { label: "AA 拼单", coins: 0, rep: 1, result: "拼单拼出了话题，谁喝几分糖都聊得热火朝天。" },
    ],
  },
];

function maybeEvent(state: GameState, chance: number) {
  // One decision at a time: never queue a random event behind a quarrel
  // the player still has to mediate.
  if (state.pendingEvent || state.pendingCoupleEvent || state.pendingBuddyEvent) return;
  if (Math.random() >= chance) return;
  const pool = EVENTS.filter(
    (e) =>
      !(e.id === "cat" && state.hasCat) &&
      // No couples yet, no wedding invitations or thank-you banners.
      !((e.id === "wedding" || e.id === "banner") && state.couples.length === 0),
  );
  // The shop cat is a beloved feature; weight its arrival so most
  // players meet it within the first year instead of maybe never.
  const catDef = pool.find((e) => e.id === "cat");
  if (catDef) pool.push(catDef, catDef);
  // Avoid repeating the last few random events (cat weighting kept).
  const recentEvents = new Set(
    state.recentLines.filter((k) => k.startsWith("event:")).map((k) => k.slice(6)),
  );
  const freshPool = pool.filter((e) => !recentEvents.has(e.id));
  const def = rand(freshPool.length > 0 ? freshPool : pool);
  state.recentLines = [
    ...state.recentLines.filter((k) => !k.startsWith("event:")),
    ...[...recentEvents].slice(-5),
    `event:${def.id}`,
  ].slice(-48);
  state.pendingEvent = {
    id: def.id,
    title: def.title,
    text: def.text,
    // Show the coin cost/gain on the button itself; no blind choices.
    choices: def.choices.map((c) =>
      c.coins === 0 ? c.label : `${c.label}（${c.coins > 0 ? "+" : ""}${c.coins}金币）`,
    ),
  };
}

export function resolveEvent(state: GameState, choiceIndex: number): Envelope {
  const pending = state.pendingEvent;
  if (!pending) throw new Error("现在没有待处理的事件");
  const def = EVENTS.find((e) => e.id === pending.id);
  const choice = def?.choices[choiceIndex];
  if (!def || !choice) throw new Error("这个选项不存在");
  // Paid choices must actually be paid for (every event keeps a free
  // option, so this can never soft-lock the modal).
  if (choice.coins < 0 && state.coins < -choice.coins)
    throw new Error(`金币不够，这个选项需要 ${-choice.coins} 金币（可以选不花钱的那个）`);
  state.pendingEvent = null;
  const actualCoins = choice.coins;
  state.coins = Math.max(0, state.coins + actualCoins);
  if (actualCoins > 0) state.stats.earned += actualCoins;
  state.reputation = Math.max(0, state.reputation + choice.rep);
  if (choice.cat) state.hasCat = true;
  let resultText = choice.result;
  let extraRep = 0;
  if (choice.vipClient) {
    const capacity = levelInfo(state.level).capacity;
    if (state.clients.length < capacity) {
      // The text says 大哥, so the VIP who walks in is the 大哥.
      state.clients.push(makeClient(state, true, { gender: "男", ageMin: 30, ageMax: 45 }));
    } else {
      // Shop is full: nobody gets silently shown the door for the VIP.
      state.reputation += 2;
      extraRep = 2;
      resultText += " 店里正坐满，大哥先登记排队，临走还夸你生意好，口碑 +2。";
    }
  }
  if (choice.poach) {
    const idx = state.clients.findIndex((c) => !c.vip && !c.buddyId && !c.secondGen);
    if (idx >= 0) {
      const [poached] = state.clients.splice(idx, 1);
      if (poached) {
        resultText += ` ${poached.name} 已经去隔壁登记了。`;
        addLog(state, `😤 隔壁介绍所挖走了客户 ${poached.name}`, "bad");
      }
    }
  }
  addLog(state, `🎲 ${def.title}：${choice.label}`, choice.rep >= 0 ? "info" : "bad");
  return envelope(state, {
    title: def.title,
    text: resultText,
    kind: choice.rep < 0 ? "bad" : "good",
    fx: choice.rep < 0 ? "rain" : "sparkle",
    coins: actualCoins,
    rep: choice.rep + extraRep,
  });
}

// ---------- Hidden info: chat with a client ----------

export function talkClient(state: GameState, clientId: string, topic: string = "heart"): Envelope {
  const client = state.clients.find((c) => c.id === clientId);
  if (!client) throw new Error("找不到这位客户");
  const topicDef = TALK_TOPICS.find((x) => x.id === topic) ?? TALK_TOPICS[4];
  if (topic !== "heart" && client.knownTopics.includes(topic))
    throw new Error(`${client.name} 的「${topicDef.name}」已经打听过了`);
  if (topic === "heart" && client.revealed >= 2)
    throw new Error(`${client.name} 已经跟你掏心掏肺了，没什么可打听的了`);
  // Cost is quoted on the button before the player commits: slots from
  // the player's day, patience from the client's willingness to wait,
  // trust if the topic is sensitive or the questions keep coming.
  const cost = talkCostOf(client, topic, state);
  spendSlots(state, cost.slots, "聊天打听");
  const nthToday = client.talksToday + 1;
  client.talksToday += 1;
  client.patience -= cost.patience;
  client.favor = Math.max(0, Math.min(100, client.favor + cost.trust));
  state.stats.chats += 1;
  if (cost.key) bumpGoal(state, "chat2", 1, client.id);
  const trustLine =
    cost.trust > 0
      ? `你认真听完 TA 的想法，${client.name} 觉得你靠谱，信任 +${cost.trust}。`
      : cost.sensitive
        ? `这话题正戳中 ${client.name} 的敏感处，脸色微变，对介绍所的信任 ${cost.trust}。`
        : cost.trust === 0
          ? `同一天连问第 ${nthToday} 个话题，${client.name} 配合着答了，但没刚才热络，信任不变。`
          : `查户口似的连问第 ${nthToday} 个话题，${client.name} 明显不耐烦了，信任 ${cost.trust}。`;
  const costLine =
    `（时段 -${cost.slots}，今天还剩 ${state.slotsLeft} 个；耐心 -${cost.patience}，还剩 ${Math.max(0, client.patience)} 天` +
    `${nthToday >= 2 ? "；同一天连问代价递增，明天再聊重置" : ""}）`;
  // Interrogating someone whose patience is nearly gone loses them on
  // the spot — the info arrives as they walk out the door.
  const left = patienceLeavers(state, [client]);
  const leftLine = left.text ? `${left.text}刚打听到的信息也用不上了。` : "";

  if (topic === "heart") {
    client.revealed = state.staff.eye && client.revealed === 0 ? 2 : client.revealed + 1;
    if (client.revealed === 1) {
      addLog(state, `💬 你和 ${client.name} 聊了聊，打听出了 TA 的雷区`, "info");
      return envelope(state, {
        title: `和${client.name}聊了聊`,
        text: `聊着聊着，${client.name} 小声说：「我最受不了「${client.dealbreaker}」的人，碰上这种我扭头就走。」雷区打听出来了，配对判断更准了。${trustLine}${costLine}${leftLine}`,
        kind: left.text ? "bad" : "info",
        coins: 0,
        rep: -left.repLoss,
      });
    }
    if (!client.trueHeart) {
      client.trueHeart = rand(TRUE_HEARTS).replace("{want}", client.want);
    }
    addLog(state, `💬 ${client.name} 跟你说了真心话`, "info");
    return envelope(state, {
      title: `${client.name}的真心话`,
      text: `${state.staff.eye ? `阿珍早就看穿了 TA 的雷区（${client.dealbreaker}），这一聊直接聊到了心里。` : ""}${client.name} 压低声音：「${client.trueHeart}」两位都聊透的客户，介绍时有「知己知彼」加成。${trustLine}${costLine}${leftLine}`,
      kind: left.text ? "bad" : "info",
      coins: 0,
      rep: -left.repLoss,
    });
  }

  client.knownTopics.push(topic);
  const reveals: Record<string, string> = {
    income: `月薪 ${client.income}k，${client.housing}${client.hasCar ? "，有车" : "，没车"}。`,
    family: `${client.family}，${client.hometown}人，父母${client.family === "独生子女" ? "就指望 TA 了" : "还算开明"}。`,
    lifestyle: `${client.schedule}，消费观「${client.spending}」，${client.pet}，${client.habits}。`,
    marriage: `「${client.marryWhen}」，${client.kids}，打算${client.settle}。`,
  };
  addLog(state, `💬 打听了 ${client.name} 的「${topicDef.name}」`, "info");
  return envelope(state, {
    title: `${topicDef.icon} ${client.name} · ${topicDef.name}`,
    text: `打听清楚了：${reveals[topic] ?? ""}档案已更新，配对区间收窄了。${trustLine}${costLine}${leftLine}`,
    kind: left.text ? "bad" : "info",
    coins: 0,
    rep: -left.repLoss,
  });
}

export function setPricing(state: GameState, tier: string): Envelope {
  const def = PRICING_TIERS.find((x) => x.id === tier);
  if (!def) throw new Error("没有这个收费档位");
  if (state.pricing === tier) throw new Error(`已经是「${def.name}」了`);
  state.pricing = tier;
  addLog(state, `🏷️ 收费策略改为「${def.name}」：${def.desc}`, "info");
  return envelope(state, {
    title: `收费策略：${def.name}`,
    text: `${def.desc}。约会费始终由客户承担，介绍所只收介绍费。`,
    kind: "info",
    coins: 0,
    rep: 0,
  });
}

// ---------- Couple care / quarrel mediation ----------

export function careCouple(state: GameState, coupleId: string, kind: string): Envelope {
  const couple = state.couples.find((c) => c.id === coupleId);
  if (!couple) throw new Error("找不到这对情侣");
  if (couple.stage >= 3 || couple.status === "已分手") throw new Error("这对情侣已经不需要关怀了");
  if (couple.bond >= 100) throw new Error("这对羁绊已经满格了，不用再花钱关怀啦");
  if (couple.lastCareDay > 0 && state.day - couple.lastCareDay < 14) throw new Error("刚关怀过不久，过两周再说吧");
  const isDate = kind === "date";
  const cost = isDate ? 80 : 50;
  if (state.coins < cost) throw new Error(`金币不够，需要 ${cost} 金币`);
  spendSlots(state, 1, "关怀情侣");
  state.coins -= cost;
  couple.lastCareDay = state.day;
  const gain = (isDate ? 14 : 9) + (staffRoleActive(state, "couples") ? 6 : 0);
  bumpGoal(state, "followup1");
  couple.bond = Math.min(100, couple.bond + gain);
  const text = isDate
    ? `你给 ${couple.a.name} 和 ${couple.b.name} 安排了一次烛光晚餐，两人发动态秀了一脸。羁绊 +${gain}（现 ${couple.bond}），一年后结局更稳了。`
    : `你给 ${couple.a.name} 和 ${couple.b.name} 寄了份小礼物，附言「红娘惦记你们」。羁绊 +${gain}（现 ${couple.bond}）。`;
  couple.feed.unshift({ day: state.day, text: isDate ? `${couple.b.name} 发了条动态：「红娘请的烛光晚餐，浪漫哭了 🕯️」` : `${couple.a.name} 发了条动态：「收到红娘的礼物，被惦记的感觉真好 🎁」` });
  couple.feed = couple.feed.slice(0, 6);
  addLog(state, `${isDate ? "🕯️" : "🎁"} 你关怀了 ${couple.a.name} ❤ ${couple.b.name}，羁绊 ${couple.bond}`, "good");
  return envelope(state, { title: isDate ? "安排约会" : "送上礼物", text, kind: "good", fx: "hearts", coins: -cost, rep: 0 });
}

export function resolveCoupleEvent(state: GameState, choiceIndex: number): Envelope {
  const pending = state.pendingCoupleEvent;
  if (!pending) throw new Error("现在没有待处理的情侣事件");
  const couple = state.couples.find((c) => c.id === pending.coupleId);
  if (!couple || couple.status === "已分手" || couple.stage >= 3) {
    state.pendingCoupleEvent = null;
    return envelope(state, {
      title: "已经用不上了",
      text: "这对情侣的情况已经变了，劝和的事就先放一放吧。",
      kind: "info",
      coins: 0,
      rep: 0,
    });
  }
  const cost = choiceIndex === 0 ? 60 : choiceIndex === 1 ? 100 : 0;
  if (state.coins < cost) throw new Error(`金币不够，需要 ${cost} 金币（也可以选不管）`);
  state.pendingCoupleEvent = null;
  const names = `${couple.a.name} 和 ${couple.b.name}`;
  if (choiceIndex === 2) {
    couple.bond = Math.max(0, couple.bond - 15);
    const text = `你摆摆手没管。${names} 冷战了好几天，羁绊掉到 ${couple.bond}。回访时可别怪我没提醒你……`;
    couple.feed.unshift({ day: state.day, text: `${couple.a.name} 发了条动态：「……」` });
    couple.feed = couple.feed.slice(0, 6);
    addLog(state, `🧊 ${names} 冷战中，你选择不管`, "bad");
    return envelope(state, { title: "冷战开始", text, kind: "bad", coins: 0, rep: 0, fx: "rain" });
  }
  const isDate = choiceIndex === 1;
  state.coins -= cost;
  const gain = (isDate ? 22 : 15) + (staffRoleActive(state, "couples") ? 6 : 0);
  couple.bond = Math.min(100, couple.bond + gain);
  state.reputation += 1;
  state.stats.quarrelsResolved += 1;
  const text = isDate
    ? `你给 ${names} 安排了一次浪漫约会，气氛到位，两人当场和好，还反过来给你塞了喜糖。羁绊 +${gain}（现 ${couple.bond}）。`
    : `你请 ${names} 吃了一顿，把话说开了。两人碰杯：「吵归吵，日子还得过。」羁绊 +${gain}（现 ${couple.bond}）。`;
  couple.feed.unshift({ day: state.day, text: `${couple.b.name} 发了条动态：「和好了，谢谢红娘 💗」` });
  couple.feed = couple.feed.slice(0, 6);
  addLog(state, `💗 你劝和了 ${names}，羁绊 ${couple.bond}`, "good");
  return envelope(state, { title: "劝和成功", text, kind: "good", coins: -cost, rep: 1, fx: "hearts" });
}

// ---------- Business: staff / ads / event days ----------

export function hireStaff(state: GameState, kind: string): Envelope {
  if (kind !== "eye" && kind !== "talk") throw new Error("没有这个岗位");
  if (state.staff[kind]) throw new Error("这位红娘已经在店里了");
  const def = STAFF[kind];
  if (state.coins < def.cost) throw new Error(`金币不够，聘请需要 ${def.cost} 金币`);
  state.coins -= def.cost;
  state.staff[kind] = true;
  state.slotsLeft = Math.min(maxSlots(state), state.slotsLeft + 1);
  addLog(state, `🧑‍🤝‍🧑 聘请了${def.name}（月薪 ${def.salary} 金币）`, "good");
  return envelope(state, {
    title: `欢迎${def.name}`,
    fx: "sparkle",
    text: `${def.desc}。月薪 ${def.salary} 金币，随房租一起结算。今天就多出 1 个接待时段。`,
    kind: "good",
    coins: -def.cost,
    rep: 0,
  });
}

export function runAd(state: GameState, audience: string): Envelope {
  const def = AD_AUDIENCES.find((x) => x.id === audience);
  if (!def) throw new Error("没有这个投放客群");
  if (state.day <= state.adUntilDay && state.adAudience === def.id)
    throw new Error(`「${def.name}」广告还在投放中（到第 ${state.adUntilDay} 天），不用重复花钱`);
  if (state.coins < AD_COST) throw new Error(`金币不够，投广告需要 ${AD_COST} 金币`);
  state.coins -= AD_COST;
  state.adAudience = def.id;
  state.adUntilDay = state.day + 29; // 30 days including today
  addLog(state, `📣 投放了「${def.name}」广告，持续 30 天`, "info");
  return envelope(state, {
    title: `广告上线：${def.name}`,
    text: `${def.icon} ${def.desc}。广告期间新客户来得更快（约每周 3 位）。`,
    kind: "info",
    coins: -AD_COST,
    rep: 0,
  });
}

export function holdEvent(state: GameState, theme: string): Envelope {
  const def = EVENT_THEMES.find((x) => x.id === theme);
  if (!def) throw new Error("没有这个活动");
  if (state.day - state.lastEventDay < 7) throw new Error("活动刚办过，一周后再办吧");
  if (state.coins < EVENT_COST) throw new Error(`金币不够，办活动需要 ${EVENT_COST} 金币`);
  state.coins -= EVENT_COST;
  state.lastEventDay = state.day;
  state.eventUntilDay = state.day + 6; // a week including today
  state.stats.eventsHeld += 1;
  const over: ClientOverrides =
    theme === "senior"
      ? { ageMin: 42, ageMax: 62, traitPool: ["沉稳", "温柔", "直爽"] }
      : theme === "coder"
        ? { jobPool: ["程序员", "工程师", "电竞选手", "设计师"] }
        : theme === "qixi"
          ? { traitPool: ["浪漫", "文艺", "温柔"] }
          : {};
  const capacity = levelInfo(state.level).capacity;
  const arrived: string[] = [];
  while (arrived.length < 2 && state.clients.length < capacity) {
    const c = makeClient(state, false, over);
    state.clients.push(c);
    arrived.push(c.name);
  }
  let rep = 0;
  if (arrived.length < 2) {
    rep = 3;
    state.reputation += rep;
  }
  addLog(state, `${def.icon} 举办了「${def.name}」${arrived.length ? `，${arrived.join("、")} 进店` : "，店里爆满口碑大涨"}`, "good");
  return envelope(state, {
    title: `${def.icon} ${def.name}`,
    fx: "sparkle",
    text:
      (arrived.length > 0
        ? `活动现场热闹非凡，${arrived.join(" 和 ")} 当场登记进店。${rep > 0 ? "店里快坐满了，口碑也涨了一截。" : ""}`
        : "店里挤满了人，登记都排不上队，口碑大涨！") +
      " 接下来一周店里氛围拉满，介绍成功率 +5%。",
    kind: "good",
    coins: -EVENT_COST,
    rep,
  });
}

export function buyRenovation(state: GameState, id: string): Envelope {
  const def = RENOVATIONS.find((r) => r.id === id);
  if (!def) throw new Error("没有这个装修项目");
  if (state.renovations.includes(def.id)) throw new Error(`「${def.name}」已经摆在店里了`);
  if (state.coins < def.cost) throw new Error(`金币不够，${def.name}需要 ${def.cost} 金币`);
  state.coins -= def.cost;
  state.reputation += def.rep;
  state.renovations.push(def.id);
  addLog(state, `${def.icon} 店里添了「${def.name}」，口碑 +${def.rep}`, "good");
  return envelope(state, {
    title: `${def.icon} ${def.name}落成`,
    fx: "sparkle",
    text: `${def.desc}。街坊都来看热闹，口碑 +${def.rep}。去店里场景看看新摆设吧。`,
    kind: "good",
    coins: -def.cost,
    rep: def.rep,
  });
}

// ---------- 公益牵线基金：late-game coin sink with prestige titles ----------

export const DONATION_TIERS = [
  { amount: 1000, rep: 2, label: "添香火" },
  { amount: 5000, rep: 6, label: "办公益相亲角" },
  { amount: 20000, rep: 15, label: "建月老文化角" },
  { amount: 50000, rep: 30, label: "建月老文化馆" },
] as const;

export const DONATION_TITLES: { at: number; title: string }[] = [
  { at: 10000, title: "善心红娘" },
  { at: 50000, title: "街区月老" },
  { at: 150000, title: "传奇红娘" },
  { at: 400000, title: "红线祖师" },
];

export function donateFund(state: GameState, amount: number): Envelope {
  const tier = DONATION_TIERS.find((t) => t.amount === amount);
  if (!tier) throw new Error("没有这个捐赠档位");
  if (state.coins < tier.amount) throw new Error(`金币不够，捐赠需要 ${tier.amount} 金币`);
  state.coins -= tier.amount;
  state.reputation += tier.rep;
  state.stats.donated += tier.amount;
  const newTitles = DONATION_TITLES.filter(
    (t) => state.stats.donated >= t.at && !state.titles.includes(t.title),
  );
  for (const t of newTitles) state.titles.unshift(t.title);
  addLog(
    state,
    `🪔 向公益牵线基金捐了 ${tier.amount} 金币（累计 ${state.stats.donated}），口碑 +${tier.rep}`,
    "good",
  );
  return envelope(state, {
    title: `🪔 ${tier.label}`,
    fx: "sparkle",
    text:
      `你捐出 ${tier.amount} 金币${tier.label === "添香火" ? "给月老庙添香火" : tier.label}，帮条件困难的单身青年免费牵线。街坊都夸你有格局，口碑 +${tier.rep}。累计捐赠 ${state.stats.donated} 金币。` +
      (newTitles.length > 0
        ? ` 街坊送来新称号：「${newTitles.map((t) => t.title).join("」「")}」！`
        : ""),
    kind: "good",
    coins: -tier.amount,
    rep: tier.rep,
  });
}

// ---------- Save rescue ----------
// A damaged or ancient save should degrade gracefully, never wipe the
// player's shop: coerce scalars, drop only the individual records that
// no longer parse, clear pending modals that point at nothing, and make
// sure the id sequence can never reissue an id that's already in use.

const pendingChoiceSchema = z.object({
  title: z.string(),
  text: z.string(),
  choices: z.array(z.string()).min(1),
});

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function parseList<T>(raw: unknown, schema: z.ZodType<T>): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (const item of raw) {
    const parsed = schema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

export function sanitizeState(raw: unknown): GameState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const fresh = newGame();
  const statsRaw = (obj.stats && typeof obj.stats === "object" ? obj.stats : {}) as Record<string, unknown>;
  const staffRaw = (obj.staff && typeof obj.staff === "object" ? obj.staff : {}) as Record<string, unknown>;
  const decorRaw = (obj.decor && typeof obj.decor === "object" ? obj.decor : {}) as Record<string, unknown>;
  const assignmentRaw = (obj.staffAssignment && typeof obj.staffAssignment === "object" ? obj.staffAssignment : {}) as Record<string, unknown>;
  const skillRaw = (obj.skillReadyDay && typeof obj.skillReadyDay === "object" ? obj.skillReadyDay : {}) as Record<string, unknown>;
  const goalParsed = z
    .object({
      day: z.number().int(),
      id: z.string(),
      progress: z.number().int().default(0),
      claimed: z.boolean().default(false),
      seen: z.array(z.string()).default(() => []),
    })
    .nullable()
    .safeParse(obj.dailyGoal ?? null);

  const clients = dedupeById(parseList(obj.clients, clientSchema)).map((rawClient) => {
    const c = backfillProfile(rawClient);
    const maxPatience = clampInt(c.maxPatience, 30, 1, 365);
    return {
      ...c,
      favor: clampInt(c.favor, 50, 0, 100),
      talksToday: clampInt(c.talksToday, 0, 0, 10),
      age: clampInt(c.age, 28, 16, 95),
      revealed: clampInt(c.revealed, 0, 0, 2),
      maxPatience,
      patience: clampInt(c.patience, maxPatience, 1, maxPatience + 5),
    };
  });
  const couples = dedupeById(parseList(obj.couples, coupleSchema)).map((c) => ({
    ...c,
    compat: clampInt(c.compat, 50, 0, 100),
    bond: clampInt(c.bond, 50, 0, 100),
    stage: clampInt(c.stage, 0, 0, 3),
    feed: c.feed.slice(0, 6),
  }));
  const buddies = dedupeById(parseList(obj.buddies, buddySchema)).map((bd) => ({
    ...bd,
    loyalty: clampInt(bd.loyalty, 70, 0, 100),
    stage: clampInt(bd.stage, 0, 0, 3),
  }));
  // Portrait assignment for legacy saves (and duplicate repair): every
  // client gets a pool index nobody else in the shop shares; archives
  // keep theirs, with buddy pairs checked against each other.
  {
    // f11 self-heal (once, gated by portraitFixV1): f11 is a male
    // portrait that sat at index 10 of the young-female pool. Women
    // above it shift down one to keep their exact face; the woman who
    // had f11 gets a fresh female portrait from the dedupe below.
    if (obj.portraitFixV1 !== true) {
      const remapFemale = (person: { gender: string; age: number; appearance: { portrait: number } }) => {
        if (person.gender !== "女" || person.age >= 40) return;
        if (person.appearance.portrait > 10) person.appearance = { ...person.appearance, portrait: person.appearance.portrait - 1 };
        else if (person.appearance.portrait === 10) person.appearance = { ...person.appearance, portrait: -1 };
      };
      clients.forEach(remapFemale);
      for (const pair of [...couples, ...buddies]) {
        remapFemale(pair.a);
        remapFemale(pair.b);
      }
    }
    const takenByBucket = new Map<string, Set<number>>();
    for (const c of clients) {
      const bucket = `${c.gender}:${c.age >= 40 ? "mature" : "young"}`;
      const taken = takenByBucket.get(bucket) ?? new Set<number>();
      takenByBucket.set(bucket, taken);
      const size = portraitPoolSize(c.age, c.gender);
      if (c.appearance.portrait < 0 || c.appearance.portrait >= size || taken.has(c.appearance.portrait)) {
        c.appearance = { ...c.appearance, portrait: pickPortrait(taken, c.age, c.name, c.gender) };
      }
      taken.add(c.appearance.portrait);
    }
    for (const pair of [...couples, ...buddies]) {
      for (const person of [pair.a, pair.b]) {
        const size = portraitPoolSize(person.age, person.gender);
        if (person.appearance.portrait < 0 || person.appearance.portrait >= size) {
          person.appearance = {
            ...person.appearance,
            portrait: nameHash(person.name) % size,
          };
        }
      }
      if (
        pair.a.gender === pair.b.gender &&
        (pair.a.age >= 40) === (pair.b.age >= 40) &&
        pair.a.appearance.portrait === pair.b.appearance.portrait
      ) {
        pair.b.appearance = {
          ...pair.b.appearance,
          portrait: pickPortrait(
            new Set([pair.a.appearance.portrait]),
            pair.b.age,
            pair.b.name,
            pair.b.gender,
          ),
        };
      }
    }
  }
  const log = dedupeById(
    parseList(
      obj.log,
      z.object({
        id: z.string(),
        day: z.number().int(),
        text: z.string(),
        kind: z.enum(["good", "bad", "info", "money"]),
      }),
    ),
  ).slice(0, 80);

  const level = clampInt(obj.level, 1, 1, LEVELS.length);
  const capacity = levelInfo(level).capacity;
  // Saves from before foot-traffic credit existed get a couple of walk-ins
  // queued so the update itself never leaves the shop feeling stalled.
  const arrivalCredit =
    typeof obj.arrivalCredit === "number" && Number.isFinite(obj.arrivalCredit)
      ? Math.min(2, Math.max(0, obj.arrivalCredit))
      : Math.min(2, Math.max(0, capacity - clients.length));

  const pendingCouple = pendingChoiceSchema
    .extend({ coupleId: z.string() })
    .safeParse(obj.pendingCoupleEvent);
  const pendingBuddy = pendingChoiceSchema
    .extend({ buddyId: z.string() })
    .safeParse(obj.pendingBuddyEvent);
  const pendingEventRaw = pendingChoiceSchema
    .extend({ id: z.string() })
    .safeParse(obj.pendingEvent);
  const pendingEventDef = pendingEventRaw.success
    ? EVENTS.find((e) => e.id === pendingEventRaw.data.id)
    : undefined;

  const openingRaw = (obj.opening && typeof obj.opening === "object" ? obj.opening : {}) as Record<string, unknown>;
  const comboRaw = (obj.combo && typeof obj.combo === "object" ? obj.combo : {}) as Record<string, unknown>;
  const periodRaw = (obj.period && typeof obj.period === "object" ? obj.period : {}) as Record<string, unknown>;
  const storyRaw = (obj.story && typeof obj.story === "object" ? obj.story : {}) as Record<string, unknown>;
  const letters = dedupeById(
    parseList(
      obj.letters,
      z.object({
        id: z.string(),
        coupleId: z.string().default(""),
        day: z.number().int(),
        kind: z.string(),
        title: z.string(),
        text: z.string(),
        read: z.boolean().default(false),
      }),
    ),
  ).slice(0, 80);
  const pendingOfflineParsed = z
    .object({ coins: z.number().int(), hours: z.number().int(), gross: z.number().int() })
    .nullable()
    .safeParse(obj.pendingOffline ?? null);
  const day = clampInt(obj.day, 1, 1, Number.MAX_SAFE_INTEGER);

  const idSuffixes = [...clients, ...couples, ...buddies, ...log, ...letters].map((item) => {
    const match = /(\d+)$/.exec(item.id);
    return match ? Number(match[1]) : 0;
  });

  const state: GameState = {
    version: 1,
    coins: clampInt(obj.coins, fresh.coins, 0, Number.MAX_SAFE_INTEGER),
    reputation: clampInt(obj.reputation, fresh.reputation, 0, Number.MAX_SAFE_INTEGER),
    level,
    day,
    clients,
    couples,
    buddies,
    buddyDiscovered: obj.buddyDiscovered === true || buddies.length > 0,
    decor: { yiqiHall: decorRaw.yiqiHall === true, teaCorner: decorRaw.teaCorner === true },
    renovations: [...new Set(parseList(obj.renovations, z.string()))].filter((id) =>
      RENOVATIONS.some((r) => r.id === id),
    ),
    staff: { eye: staffRaw.eye === true, talk: staffRaw.talk === true },
    staffAssignment: {
      eye: STAFF_ROLES.some((r) => r.id === assignmentRaw.eye) ? (assignmentRaw.eye as string) : "",
      talk: STAFF_ROLES.some((r) => r.id === assignmentRaw.talk) ? (assignmentRaw.talk as string) : "",
    },
    staffAssignmentDay: clampInt(obj.staffAssignmentDay, 0, 0, Number.MAX_SAFE_INTEGER),
    dailyGoal:
      goalParsed.success && goalParsed.data && DAILY_GOALS.some((g) => g.id === goalParsed.data?.id)
        ? {
            ...goalParsed.data,
            progress: clampInt(goalParsed.data.progress, 0, 0, 100000),
            seen: goalParsed.data.seen.slice(0, 20),
          }
        : null,
    portraitFixV1: true,
    opening: {
      day: clampInt(openingRaw.day, 0, 0, Number.MAX_SAFE_INTEGER),
      signId: SIGNS.some((x) => x.id === openingRaw.signId) ? (openingRaw.signId as string) : "",
      streak: clampInt(openingRaw.streak, 0, 0, 100000),
      bestStreak: clampInt(openingRaw.bestStreak, 0, 0, 100000),
      lastOpenDay: clampInt(openingRaw.lastOpenDay, 0, 0, Number.MAX_SAFE_INTEGER),
      claimedMilestones: [...new Set(parseList(openingRaw.claimedMilestones, z.number().int()))].filter((at) =>
        STREAK_MILESTONES.some((m) => m.at === at),
      ),
    },
    combo: {
      count: clampInt(comboRaw.count, 0, 0, 100000),
      best: clampInt(comboRaw.best, 0, 0, 100000),
      lastSuccessDay: clampInt(comboRaw.lastSuccessDay, 0, 0, Number.MAX_SAFE_INTEGER),
    },
    period: {
      weekIndex: clampInt(periodRaw.weekIndex, Math.floor((day - 1) / 7), 0, Number.MAX_SAFE_INTEGER),
      weekPoints: clampInt(periodRaw.weekPoints, 0, 0, 100000),
      weekClaimed: [...new Set(parseList(periodRaw.weekClaimed, z.number().int()))].filter((i) => i >= 0 && i < WEEK_TIERS.length),
      monthIndex: clampInt(periodRaw.monthIndex, Math.floor((day - 1) / 30), 0, Number.MAX_SAFE_INTEGER),
      monthPoints: clampInt(periodRaw.monthPoints, 0, 0, 100000),
      monthClaimed: [...new Set(parseList(periodRaw.monthClaimed, z.number().int()))].filter((i) => i >= 0 && i < MONTH_TIERS.length),
    },
    rankSeen: clampInt(obj.rankSeen, 0, 0, RANKS.length - 1),
    pendingPromotion: typeof obj.pendingPromotion === "string" ? obj.pendingPromotion : "",
    letters,
    blessedAnniversaries: [...new Set(parseList(obj.blessedAnniversaries, z.string()))].slice(-200),
    wallMilestones: [...new Set(parseList(obj.wallMilestones, z.number().int()))].filter((at) => [5, 15, 30, 60].includes(at)),
    story: {
      azhen: clampInt(storyRaw.azhen, 0, 0, 3),
      cat: clampInt(storyRaw.cat, 0, 0, 3),
      regular: clampInt(storyRaw.regular, 0, 0, 3),
      decor: [...new Set(parseList(storyRaw.decor, z.string()))].filter((id) =>
        ["azhenLedger", "catCushion", "catBowl", "catWall", "inviteWall", "legacyWall"].includes(id),
      ),
    },
    unlockedSeen: [...new Set(parseList(obj.unlockedSeen, z.string()))].filter((id) =>
      UNLOCK_DEFS.some((u) => u.id === id),
    ),
    pendingUnlocks: [...new Set(parseList(obj.pendingUnlocks, z.string()))].slice(0, 10),
    lastSeenAt:
      typeof obj.lastSeenAt === "number" && Number.isFinite(obj.lastSeenAt) && obj.lastSeenAt > 0
        ? obj.lastSeenAt
        : 0,
    pendingOffline:
      pendingOfflineParsed.success && pendingOfflineParsed.data
        ? {
            coins: clampInt(pendingOfflineParsed.data.coins, 0, 0, 150),
            hours: clampInt(pendingOfflineParsed.data.hours, 0, 0, 48),
            gross: clampInt(pendingOfflineParsed.data.gross, 0, 0, 160),
          }
        : null,
    skillReadyDay: {
      eye: clampInt(skillRaw.eye, 0, 0, Number.MAX_SAFE_INTEGER),
      talk: clampInt(skillRaw.talk, 0, 0, Number.MAX_SAFE_INTEGER),
      thread: clampInt(skillRaw.thread, 0, 0, Number.MAX_SAFE_INTEGER),
      soothe: clampInt(skillRaw.soothe, 0, 0, Number.MAX_SAFE_INTEGER),
    },
    goldTongueDay: clampInt(obj.goldTongueDay, 0, 0, Number.MAX_SAFE_INTEGER),
    threadBoostDay: clampInt(obj.threadBoostDay, 0, 0, Number.MAX_SAFE_INTEGER),
    adAudience: AD_AUDIENCES.some((a) => a.id === obj.adAudience) ? (obj.adAudience as string) : "",
    adUntilDay: clampInt(obj.adUntilDay, 0, 0, Number.MAX_SAFE_INTEGER),
    arrivalCredit,
    eventUntilDay: clampInt(obj.eventUntilDay, 0, 0, Number.MAX_SAFE_INTEGER),
    lastEventDay: clampInt(obj.lastEventDay, -999, -999, Number.MAX_SAFE_INTEGER),
    yearSuccesses: clampInt(obj.yearSuccesses, 0, 0, Number.MAX_SAFE_INTEGER),
    titles: [...new Set(parseList(obj.titles, z.string()))],
    pendingSecondGen: parseList(
      obj.pendingSecondGen,
      z.object({ dueDay: z.number().int(), surname: z.string(), parents: z.string() }),
    ),
    pendingCoupleEvent:
      pendingCouple.success && couples.some((c) => c.id === pendingCouple.data.coupleId)
        ? pendingCouple.data
        : null,
    pendingBuddyEvent:
      pendingBuddy.success && buddies.some((bd) => bd.id === pendingBuddy.data.buddyId)
        ? pendingBuddy.data
        : null,
    log,
    stats: {
      attempts: clampInt(statsRaw.attempts, 0, 0, Number.MAX_SAFE_INTEGER),
      successes: clampInt(statsRaw.successes, 0, 0, Number.MAX_SAFE_INTEGER),
      failures: clampInt(statsRaw.failures, 0, 0, Number.MAX_SAFE_INTEGER),
      married: clampInt(statsRaw.married, 0, 0, Number.MAX_SAFE_INTEGER),
      babies: clampInt(statsRaw.babies, 0, 0, Number.MAX_SAFE_INTEGER),
      breakups: clampInt(statsRaw.breakups, 0, 0, Number.MAX_SAFE_INTEGER),
      earned: clampInt(statsRaw.earned, 0, 0, Number.MAX_SAFE_INTEGER),
      followups: clampInt(statsRaw.followups, 0, 0, Number.MAX_SAFE_INTEGER),
      chats: clampInt(statsRaw.chats, 0, 0, Number.MAX_SAFE_INTEGER),
      datesPlanned: clampInt(statsRaw.datesPlanned, 0, 0, Number.MAX_SAFE_INTEGER),
      quarrelsResolved: clampInt(statsRaw.quarrelsResolved, 0, 0, Number.MAX_SAFE_INTEGER),
      eventsHeld: clampInt(statsRaw.eventsHeld, 0, 0, Number.MAX_SAFE_INTEGER),
      secondGen: clampInt(statsRaw.secondGen, 0, 0, Number.MAX_SAFE_INTEGER),
      buddies: clampInt(statsRaw.buddies, 0, 0, Number.MAX_SAFE_INTEGER),
      bestWingman: clampInt(statsRaw.bestWingman, 0, 0, Number.MAX_SAFE_INTEGER),
      doubleHappiness: clampInt(statsRaw.doubleHappiness, 0, 0, Number.MAX_SAFE_INTEGER),
      donated: clampInt(statsRaw.donated, 0, 0, Number.MAX_SAFE_INTEGER),
      commissionsDone: clampInt(statsRaw.commissionsDone, 0, 0, Number.MAX_SAFE_INTEGER),
      premiumSold: clampInt(statsRaw.premiumSold, 0, 0, Number.MAX_SAFE_INTEGER),
      clientsLeft: clampInt(statsRaw.clientsLeft, 0, 0, Number.MAX_SAFE_INTEGER),
      goalsDone: clampInt(statsRaw.goalsDone, 0, 0, Number.MAX_SAFE_INTEGER),
      skillsUsed: clampInt(statsRaw.skillsUsed, 0, 0, Number.MAX_SAFE_INTEGER),
      negotiations: clampInt(statsRaw.negotiations, 0, 0, Number.MAX_SAFE_INTEGER),
      rescues: clampInt(statsRaw.rescues, 0, 0, Number.MAX_SAFE_INTEGER),
      remedies: clampInt(statsRaw.remedies, 0, 0, Number.MAX_SAFE_INTEGER),
      signsDrawn: clampInt(statsRaw.signsDrawn, 0, 0, Number.MAX_SAFE_INTEGER),
      lettersReceived: clampInt(statsRaw.lettersReceived, 0, 0, Number.MAX_SAFE_INTEGER),
      blessings: clampInt(statsRaw.blessings, 0, 0, Number.MAX_SAFE_INTEGER),
      storyChoices: clampInt(statsRaw.storyChoices, 0, 0, Number.MAX_SAFE_INTEGER),
      offlineEarned: clampInt(statsRaw.offlineEarned, 0, 0, Number.MAX_SAFE_INTEGER),
      periodClaims: clampInt(statsRaw.periodClaims, 0, 0, Number.MAX_SAFE_INTEGER),
    },
    triedPairs: [...new Set(parseList(obj.triedPairs, z.string()))],
    // Rebuild the choice labels from the definition so a stale save can
    // never show prices that don't match what resolving will charge.
    pendingEvent: pendingEventDef
      ? {
          id: pendingEventDef.id,
          title: pendingEventDef.title,
          text: pendingEventDef.text,
          choices: pendingEventDef.choices.map((c) =>
            c.coins === 0 ? c.label : `${c.label}（${c.coins > 0 ? "+" : ""}${c.coins}金币）`,
          ),
        }
      : null,
    // Old saves start today with a full set of reception slots.
    slotsLeft: clampInt(
      obj.slotsLeft,
      4 + (staffRaw.eye === true ? 1 : 0) + (staffRaw.talk === true ? 1 : 0),
      0,
      4 + (staffRaw.eye === true ? 2 : 0) + (staffRaw.talk === true ? 2 : 0),
    ),
    pricing: PRICING_TIERS.some((x) => x.id === obj.pricing) ? (obj.pricing as string) : "standard",
    pendingDateEvent: (() => {
      const parsed = z
        .object({
          aId: z.string(),
          bId: z.string(),
          planId: z.string(),
          pkg: z.string(),
          topic: z.string(),
          gift: z.string(),
          persuade: z.boolean(),
          penalty: z.number().int().default(0),
          title: z.string(),
          text: z.string(),
          choices: z.array(z.string()).min(1),
          stage: z.number().int().default(2),
          modifier: z.number().int().default(0),
          notes: z.array(z.string()).default(() => []),
          choiceHints: z.array(z.string()).default(() => []),
          choiceTones: z.array(z.string()).default(() => []),
          paidCost: z.number().int().default(0),
          counted: z.boolean().default(false),
          wingmanUsed: z.boolean().default(false),
          rematchUsed: z.boolean().default(false),
        })
        .safeParse(obj.pendingDateEvent);
      return parsed.success &&
        clients.some((c) => c.id === parsed.data.aId) &&
        clients.some((c) => c.id === parsed.data.bId)
        ? parsed.data
        : null;
    })(),
    hasCat: obj.hasCat === true,
    recentLines: parseList(obj.recentLines, z.string()).slice(-48),
    seq: Math.max(clampInt(obj.seq, 0, 0, Number.MAX_SAFE_INTEGER), ...idSuffixes),
  };
  // Old saves unlock everything their progress already earns, with one
  // summary notice; rank likewise starts at the earned title with a
  // single promotion演出 instead of replaying the whole ladder.
  if (!Array.isArray(obj.unlockedSeen)) {
    const available = unlockedIdsOf(state);
    state.unlockedSeen = available;
    state.pendingUnlocks = available
      .filter((id) => id !== "sign" && id !== "rank")
      .map((id) => UNLOCK_DEFS.find((u) => u.id === id)?.label ?? id);
  }
  if (typeof obj.rankSeen !== "number") {
    const rank = rankOf(state);
    state.rankSeen = rank.index;
    if (rank.index > 0) state.pendingPromotion = rank.name;
  }
  const parsed = stateSchema.safeParse(state);
  return parsed.success ? parsed.data : null;
}
