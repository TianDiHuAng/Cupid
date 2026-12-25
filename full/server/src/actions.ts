import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import {
  ackRetention,
  advanceTime,
  applyOffline,
  blessAnniversary,
  claimPeriodGoal,
  claimStreakMilestone,
  drawSign,
  hearStory,
  resolveKnot,
  resolveCoupleChapter,
  resolveMainline,
  setBrand,
  upgradeNeighbor,
  holdJointEvent,
  hearNeighborStory,
  trainStaff,
  invest,
  withdrawReserve,
  readFinanceReport,
  startChallenge,
  claimChallenge,
  holdAnnualFestival,
  resolveBlockEvent,
  startNewGamePlus,
  processTodos,
  readLetter,
  resolveStory,
  assignStaff,
  chooseDailyGoal,
  claimDailyGoal,
  buyHint,
  buyRenovation,
  careCouple,
  claimAllFollowups,
  claimBuddyFollowup,
  claimFollowup,
  donateFund,
  envelope,
  envelopeSchema,
  hireStaff,
  holdEvent,
  introduce,
  negotiateCommission,
  remedyClient,
  newGame,
  resolveBuddyEvent,
  resolveCoupleEvent,
  resolveDateEvent,
  resolveEvent,
  setPricing,
  runAd,
  useSkill,
  sanitizeState,
  talkClient,
  upgrade,
  type Envelope,
  type GameState,
} from "./game";

async function loadState(ctx: Ctx): Promise<GameState> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.gameSaves).where(eq(schema.gameSaves.id, 1)).limit(1);
  const row = rows[0];
  if (row) {
    let raw: unknown = null;
    try {
      raw = JSON.parse(row.state);
    } catch {
      raw = null;
    }
    // Rescue an older/partial/damaged save instead of wiping it: coerce
    // scalars, drop only records that no longer parse, keep the rest.
    const rescued = sanitizeState(raw);
    if (rescued) {
      if (JSON.stringify(rescued) !== row.state) await saveState(ctx, rescued);
      return rescued;
    }
  }
  const fresh = newGame();
  await saveState(ctx, fresh);
  return fresh;
}

async function saveState(ctx: Ctx, state: GameState): Promise<void> {
  const db = ctx.db<typeof schema>();
  const json = JSON.stringify(state);
  await db
    .insert(schema.gameSaves)
    .values({ id: 1, state: json, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.gameSaves.id, set: { state: json, updatedAt: new Date() } });
}

async function mutate(ctx: Ctx, fn: (state: GameState) => Envelope): Promise<Envelope> {
  const state = await loadState(ctx);
  const result = fn(state);
  await saveState(ctx, result.state);
  ctx.invalidateQueries();
  return result;
}

export const Actions = {
  getState: defineAction({
    description: "读取婚恋介绍所游戏的当前存档（客户、情侣、金币、口碑、等级），没有存档时开新局。",
    request: z.object({}),
    response: envelopeSchema,
    async handler(ctx) {
      const state = await loadState(ctx);
      const before = JSON.stringify(state);
      applyOffline(state, Date.now());
      const env = envelope(state);
      if (JSON.stringify(env.state) !== before) await saveState(ctx, env.state);
      return env;
    },
  }),

  introduce: defineAction({
    description: "把两位客户介绍给彼此（占 2 个接待时段，劝说共 3 个，优先再约省 1 个）：选约会场子、话题卡、礼物和套餐；约会分开场话题、中途插曲、收尾助攻三阶段决策，失败可挽回一次。",
    request: z.object({
      aId: z.string().min(1),
      bId: z.string().min(1),
      planId: z.enum(["cafe", "park", "escape", "corner"]).default("cafe"),
      pkg: z.enum(["standard", "premium", "subsidy"]).default("standard"),
      topic: z.enum(["travel", "family", "work", "future", "food"]).default("food"),
      gift: z.enum(["none", "flower", "book", "tea", "wine"]).default("none"),
      persuade: z.boolean().default(false),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) =>
        introduce(state, args.aId, args.bId, args.planId, {
          pkg: args.pkg,
          topic: args.topic,
          gift: args.gift,
          persuade: args.persuade,
        }),
      );
    },
  }),

  advanceTime: defineAction({
    description: "推进游戏时间（1 天、7 天或 30 天）：接待时段回满、连问代价重置，但所有客户耐心按天减少（归零离店扣口碑）、委托倒计时、交房租，并可能触发随机事件与情侣回访到期。",
    request: z.object({ days: z.union([z.literal(1), z.literal(7), z.literal(30)]) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => advanceTime(state, args.days));
    },
  }),

  claimFollowup: defineAction({
    description: "领取一对情侣到期的回访（占 1 个接待时段；满月、半年或一年后），结算奖励或差评退款。",
    request: z.object({ coupleId: z.string().min(1) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => claimFollowup(state, args.coupleId));
    },
  }),

  claimAllFollowups: defineAction({
    description: "一键领取所有到期的情侣与铁子回访（共占 2 个接待时段），汇总结算金币与口碑；铁子闹别扭事件会留给玩家自己选。",
    request: z.object({}),
    response: envelopeSchema,
    async handler(ctx) {
      return mutate(ctx, (state) => claimAllFollowups(state));
    },
  }),

  claimBuddyFollowup: defineAction({
    description: "领取一对铁哥们/铁姐们彩蛋到期的回访（满月、半年或一年后），结算茶水费、口碑或装饰解锁。",
    request: z.object({ buddyId: z.string().min(1) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => claimBuddyFollowup(state, args.buddyId));
    },
  }),

  resolveBuddyEvent: defineAction({
    description: "处理铁子闹别扭事件的选择：花钱劝和保住义气，或不管冒一年后绝交的风险。",
    request: z.object({ choiceIndex: z.number().int().min(0).max(1) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => resolveBuddyEvent(state, args.choiceIndex));
    },
  }),

  upgradeAgency: defineAction({
    description: "花金币并凭口碑升级介绍所，提升客户容量与介绍费倍率。",
    request: z.object({}),
    response: envelopeSchema,
    async handler(ctx) {
      return mutate(ctx, (state) => upgrade(state));
    },
  }),

  buyHint: defineAction({
    description: "花 25 金币请月老提示当前店里契合度最高的一对客户。",
    request: z.object({}),
    response: envelopeSchema,
    async handler(ctx) {
      return mutate(ctx, (state) => buyHint(state));
    },
  }),

  resolveEvent: defineAction({
    description: "处理一个随机事件的选择，结算金币与口碑变化。",
    request: z.object({ choiceIndex: z.number().int().min(0).max(3) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => resolveEvent(state, args.choiceIndex));
    },
  }),

  talkClient: defineAction({
    description: "和一位客户聊天打听某个话题（占接待时段：收入/家庭/婚恋观/雷区是关键信息、耐心消耗更高，生活是次要信息更便宜）；同一天连问同一客户代价递增（时段、耐心、信任），隔天重置；耐心归零客户会离店扣口碑。",
    request: z.object({
      clientId: z.string().min(1),
      topic: z.enum(["income", "family", "lifestyle", "marriage", "heart"]).default("heart"),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => talkClient(state, args.clientId, args.topic));
    },
  }),

  careCouple: defineAction({
    description: "关怀一对情侣（占 1 个接待时段；送礼 50 金币或安排约会 80 金币），提升羁绊，让一年后结局更稳，两周一次。",
    request: z.object({ coupleId: z.string().min(1), kind: z.enum(["gift", "date"]) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => careCouple(state, args.coupleId, args.kind));
    },
  }),

  resolveCoupleEvent: defineAction({
    description: "处理情侣吵架事件的选择：请吃饭劝和、安排约会，或不管冒羁绊大跌的风险。",
    request: z.object({ choiceIndex: z.number().int().min(0).max(2) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => resolveCoupleEvent(state, args.choiceIndex));
    },
  }),

  hireStaff: defineAction({
    description: "聘请红娘员工：眼光型（看穿雷区、提示免费、介绍费+10%）或口才型（成功率+5%、回访口碑+1），每位员工每天多 1 个接待时段，月薪随房租结算。",
    request: z.object({ kind: z.enum(["eye", "talk"]) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => hireStaff(state, args.kind));
    },
  }),

  runAd: defineAction({
    description: "投放 30 天广告选客群（年轻白领/夕阳红/程序员专场），影响新客户构成并拉满客流。",
    request: z.object({ audience: z.enum(["young", "senior", "coder"]) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => runAd(state, args.audience));
    },
  }),

  holdEvent: defineAction({
    description: "举办活动日（相亲大会/夕阳红/程序员/浪漫专场）：迎来新客户，一周内介绍成功率 +5%，一周一次。",
    request: z.object({ theme: z.enum(["fair", "senior", "coder", "qixi"]) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => holdEvent(state, args.theme));
    },
  }),

  buyRenovation: defineAction({
    description: "花金币给店里添装修（红线许愿树/姻缘喷泉/月老雕像），摆进场景并涨口碑，后期金币的去处。",
    request: z.object({ id: z.enum(["tree", "fountain", "statue"]) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => buyRenovation(state, args.id));
    },
  }),

  donateFund: defineAction({
    description: "向公益牵线基金捐赠金币（1000/5000/20000/50000 四档），涨口碑，累计捐赠解锁善心红娘/街区月老/传奇红娘/红线祖师称号，是后期金币的去处。",
    request: z.object({
      amount: z.union([z.literal(1000), z.literal(5000), z.literal(20000), z.literal(50000)]),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => donateFund(state, args.amount));
    },
  }),

  resolveDateEvent: defineAction({
    description: "处理约会三阶段决策的选择（开场话题/中途插曲/收尾助攻），失败时处理挽回选择（补救局/换人再约/作罢）。",
    request: z.object({ choiceIndex: z.number().int().min(0).max(2) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => resolveDateEvent(state, args.choiceIndex));
    },
  }),

  setPricing: defineAction({
    description: "设置介绍费收费档位（亲民/标准/高端），影响介绍费、客流和客户挑剔程度；约会费始终客户承担。",
    request: z.object({ tier: z.enum(["budget", "standard", "premium"]) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => setPricing(state, args.tier));
    },
  }),

  chooseDailyGoal: defineAction({
    description: "从今日三选一里选定主攻目标（冲业绩/攒口碑/清委托等），达成领奖励，未达成无惩罚。",
    request: z.object({ goalId: z.string().min(1) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => chooseDailyGoal(state, args.goalId));
    },
  }),

  claimDailyGoal: defineAction({
    description: "领取今日主攻目标达成后的奖励（金币或口碑）。",
    request: z.object({}),
    response: envelopeSchema,
    async handler(ctx) {
      return mutate(ctx, (state) => claimDailyGoal(state));
    },
  }),

  useSkill: defineAction({
    description: "使用红娘主动技能（占1时段、有冷却）：火眼金睛看穿一人全部信息、金牌话术劝说+30%、月老显灵今日成功率+8%、安抚人心恢复耐心信任。",
    request: z.object({
      skillId: z.enum(["eye", "talk", "thread", "soothe"]),
      clientId: z.string().optional(),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => useSkill(state, args.skillId, args.clientId));
    },
  }),

  negotiateCommission: defineAction({
    description: "委托谈判（每单一次）：议价涨赏金但期限缩短且要求契合度≥60、加急期限3天赏金+60%、婉拒保口碑避免过期惩罚。",
    request: z.object({
      clientId: z.string().min(1),
      mode: z.enum(["bargain", "rush", "decline"]),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => negotiateCommission(state, args.clientId, args.mode));
    },
  }),

  remedyClient: defineAction({
    description: "介绍失败后补救客户（占1时段）：道歉补偿30金币信任+15、请喝奶茶10金币信任+8、优先换人再约下次省1时段成功率+5%。",
    request: z.object({
      clientId: z.string().min(1),
      mode: z.enum(["apology", "treat", "rematch"]),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => remedyClient(state, args.clientId, args.mode));
    },
  }),

  assignStaff: defineAction({
    description: "给员工派今日岗位（接待多1时段/打听降聊天代价/维护情侣加羁绊口碑/拉客加快客流），一天锁定一次，明天可重排。",
    request: z.object({
      kind: z.enum(["eye", "talk"]),
      role: z.enum(["reception", "scout", "couples", "recruit"]),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => assignStaff(state, args.kind, args.role));
    },
  }),

  drawSign: defineAction({
    description: "开店抽今日运势签（三选一翻牌，互斥加成各有代价），连营天数加一，断签不清零只暂停。",
    request: z.object({
      signId: z.enum(["redThread", "gold", "insight", "trust", "welcome", "calm"]),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => drawSign(state, args.signId));
    },
  }),

  claimStreakMilestone: defineAction({
    description: "领取连营里程碑奖励（3/7/14/30/60/100 天各一次）。",
    request: z.object({ at: z.number().int() }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => claimStreakMilestone(state, args.at));
    },
  }),

  claimPeriodGoal: defineAction({
    description: "领取周目标或月目标某一档奖励（撮合+3点、委托+2点、回访/今日目标+1点）。",
    request: z.object({
      scope: z.enum(["week", "month"]),
      tierIndex: z.number().int().min(0).max(2),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => claimPeriodGoal(state, args.scope, args.tierIndex));
    },
  }),

  readLetter: defineAction({
    description: "打开一封收藏的感谢信或喜帖阅读。",
    request: z.object({ letterId: z.string().min(1) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => readLetter(state, args.letterId));
    },
  }),

  blessAnniversary: defineAction({
    description: "祝福一对情侣的周年纪念日（占1时段、30金币礼物，羁绊+8、口碑+1，对方回赠谢礼与感谢信）。",
    request: z.object({ coupleId: z.string().min(1) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => blessAnniversary(state, args.coupleId));
    },
  }),

  resolveStory: defineAction({
    description: "推进一条常客剧情线（阿珍/店猫/老客户各三阶段），选项各有金币成本与不同收益，可解锁装饰。",
    request: z.object({
      line: z.enum(["azhen", "cat", "regular"]),
      choiceIndex: z.number().int().min(0).max(1),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => resolveStory(state, args.line, args.choiceIndex));
    },
  }),

  processTodos: defineAction({
    description: "一键处理全部机械待办（今日目标、周/月目标、到期回访、未读信、连营里程碑），逐项明示；抽签选目标等决策留给玩家。",
    request: z.object({}),
    response: envelopeSchema,
    async handler(ctx) {
      return mutate(ctx, (state) => processTodos(state));
    },
  }),

  ackRetention: defineAction({
    description: "确认关闭离线收益、晋升或新系统解锁提示。",
    request: z.object({ kind: z.enum(["offline", "promotion", "unlocks"]) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => ackRetention(state, args.kind));
    },
  }),

  hearStory: defineAction({
    description: "听一位客户的小传下一章（占1时段）：心结章解释雷区来历（敏感章信任-3、否则+4，耐心-1），愿望章需信任≥70或撮合成功解锁，解锁后心仪场子/话题有约会加成、劝说更容易。",
    request: z.object({ clientId: z.string().min(1) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => hearStory(state, args.clientId));
    },
  }),

  resolveKnot: defineAction({
    description: "处理一位客户的专属心结事件（前任阴影/家庭催婚/异地抉择/事业低谷/照护父母，需先解锁心结章）：陪解或体谅解锁隐藏加成（介绍成功率+4%）与专属台词，不管则信任耐心受损且成功率-3%。",
    request: z.object({
      clientId: z.string().min(1),
      choiceIndex: z.number().int().min(0).max(2),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => resolveKnot(state, args.clientId, args.choiceIndex));
    },
  }),

  resolveCoupleChapter: defineAction({
    description: "做一对情侣回访前的故事抉择（满月第一次吵架/半年见家长或异地/一年求婚或平淡期等），选择改变羁绊并影响回访结局走向，节点记进相册信件。",
    request: z.object({
      coupleId: z.string().min(1),
      choiceIndex: z.number().int().min(0).max(2),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => resolveCoupleChapter(state, args.coupleId, args.choiceIndex));
    },
  }),

  resolveMainline: defineAction({
    description: "推进店铺主线章节（姻缘墙来历/老街改造/竞对阿珍/店猫庙会/月老庙大典/街区新章），抉择影响口碑、客流与装饰，常客剧情并入主线。",
    request: z.object({ choiceIndex: z.number().int().min(0).max(1) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => resolveMainline(state, args.choiceIndex));
    },
  }),

  setBrand: defineAction({
    description: "定品牌定位（高端精品/亲民走量/故事治愈）：首次免费，切换花装修费、口碑-2、30天冷却，各有客群费率取舍。",
    request: z.object({ brand: z.enum(["premium", "volume", "healing"]) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => setBrand(state, args.brand));
    },
  }),

  upgradeNeighbor: defineAction({
    description: "升级与邻居店（花店/咖啡馆/书店/照相馆）的合作等级（0-3级），解锁联名活动与故事，月维护费随等级涨。",
    request: z.object({ id: z.enum(["flower", "cafe", "book", "photo"]) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => upgradeNeighbor(state, args.id));
    },
  }),

  holdJointEvent: defineAction({
    description: "与邻居办联名活动（占1时段，两周一次）：涨口碑客流、一周成功率+5%，可能推荐客人进店。",
    request: z.object({ id: z.enum(["flower", "cafe", "book", "photo"]) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => holdJointEvent(state, args.id));
    },
  }),

  hearNeighborStory: defineAction({
    description: "听邻居老板讲一段街区故事（占1时段，需合作等级够），涨好感与口碑。",
    request: z.object({ id: z.enum(["flower", "cafe", "book", "photo"]) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => hearNeighborStory(state, args.id));
    },
  }),

  trainStaff: defineAction({
    description: "送员工培训涨经验升级并选专长（阿珍：金牌定价/读心术；大刘：劝说/售后管家）。",
    request: z.object({
      kind: z.enum(["eye", "talk"]),
      spec: z.enum(["fees", "insight", "persuade", "care"]).optional(),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => trainStaff(state, args.kind, args.spec ?? ""));
    },
  }),

  invest: defineAction({
    description: "投资抉择（扩店预备金/员工培训/公益牵线30天结算，或存入储备金防现金流断裂），金额500/2000/5000。",
    request: z.object({
      kind: z.enum(["expand", "training", "charity", "reserve"]),
      amount: z.union([z.literal(500), z.literal(2000), z.literal(5000)]),
    }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => invest(state, args.kind, args.amount));
    },
  }),

  withdrawReserve: defineAction({
    description: "从储备金取回金币到店里现金。",
    request: z.object({ amount: z.number().int().min(1).max(1000000) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => withdrawReserve(state, args.amount));
    },
  }),

  readFinanceReport: defineAction({
    description: "打开一份月度经营报表（到账/支出/净盈亏/撮合数）。",
    request: z.object({ month: z.number().int().min(1) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => readFinanceReport(state, args.month));
    },
  }),

  startChallenge: defineAction({
    description: "接一个限时挑战目标（牵线/结婚/口碑/到账/无人离店），同时只能进行一个。",
    request: z.object({ id: z.string().min(1) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => startChallenge(state, args.id));
    },
  }),

  claimChallenge: defineAction({
    description: "领取已达成挑战的奖励（金币、口碑与称号）。",
    request: z.object({}),
    response: envelopeSchema,
    async handler(ctx) {
      return mutate(ctx, (state) => claimChallenge(state));
    },
  }),

  holdAnnualFestival: defineAction({
    description: "办年度盛典（300金币+2时段）：请回本年情侣，涨口碑、收谢礼、邻居好感大涨。",
    request: z.object({}),
    response: envelopeSchema,
    async handler(ctx) {
      return mutate(ctx, (state) => holdAnnualFestival(state));
    },
  }),

  resolveBlockEvent: defineAction({
    description: "处理街区事件链抉择（修路/夜市/竞对/庙会/猫咪节/申遗），影响口碑客流与邻居好感。",
    request: z.object({ choiceIndex: z.number().int().min(0).max(1) }),
    response: envelopeSchema,
    async handler(ctx, args) {
      return mutate(ctx, (state) => resolveBlockEvent(state, args.choiceIndex));
    },
  }),

  startNewGamePlus: defineAction({
    description: "开启新周目+（经营满一年/结婚3对/月老殿后）：保留图鉴称号信件与小幅加成，重新经营。",
    request: z.object({}),
    response: envelopeSchema,
    async handler(ctx) {
      return mutate(ctx, (state) => startNewGamePlus(state));
    },
  }),

  resetGame: defineAction({
    description: "清空存档，重新开一局婚恋介绍所。",
    request: z.object({}),
    response: envelopeSchema,
    async handler(ctx) {
      const fresh = newGame();
      await saveState(ctx, fresh);
      ctx.invalidateQueries();
      return envelope(fresh, {
        title: "重新开张",
        text: "新店开张，客户已经在门口排队了。祝红娘生意兴隆！",
        kind: "info",
        coins: 0,
        rep: 0,
      });
    },
  }),
} satisfies ActionsModule;
