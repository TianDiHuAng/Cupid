import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import {
  advanceDay, allPairs, chooseBrand, chooseFortune, chooseGoal, claimBuddyFollowup, claimFollowup,
  cooperateNeighbor, digStory, introduce, newGame, normalizeState, petCat, resolveEvent,
  resolveStoryEvent, talkClient, todoCount, upgrade,
  type ActionResult, type BrandKind, type GameState, type NeighborId, type ViewMode,
} from "./game";

const envelopeSchema = z.object({
  state: z.any(),
  pairs: z.any(),
  todo: z.number(),
  result: z.any().nullable(),
});
type Envelope = z.infer<typeof envelopeSchema>;

async function loadState(ctx: Ctx): Promise<GameState> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.gameSaves).where(eq(schema.gameSaves.id, 1)).limit(1);
  const row = rows[0];
  if (row) {
    try {
      const parsed = JSON.parse(row.state) as GameState;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.clients)) {
        if (normalizeState(parsed)) await saveState(ctx, parsed);
        return parsed;
      }
    } catch { /* fresh game below */ }
  }
  const fresh = newGame();
  await saveState(ctx, fresh);
  return fresh;
}

async function saveState(ctx: Ctx, state: GameState): Promise<void> {
  const db = ctx.db<typeof schema>();
  const payload = JSON.stringify(state);
  const rows = await db.select({ id: schema.gameSaves.id }).from(schema.gameSaves).where(eq(schema.gameSaves.id, 1)).limit(1);
  if (rows[0]) {
    await db.update(schema.gameSaves).set({ state: payload, updatedAt: new Date() }).where(eq(schema.gameSaves.id, 1));
  } else {
    await db.insert(schema.gameSaves).values({ id: 1, state: payload, updatedAt: new Date() });
  }
}

function envelope(state: GameState, result: ActionResult | null): Envelope {
  return { state, pairs: allPairs(state), todo: todoCount(state), result };
}

async function mutate(ctx: Ctx, fn: (state: GameState) => ActionResult): Promise<Envelope> {
  const state = await loadState(ctx);
  const result = fn(state);
  await saveState(ctx, state);
  ctx.invalidateQueries({ queryKey: ["game"] });
  return envelope(state, result);
}

export const Actions = {
  getState: defineAction({
    description: "读取侧边栏婚恋介绍所的当前存档（客户、情侣、金币口碑、今日目标与待办数）。",
    request: z.object({}),
    response: envelopeSchema,
    handler: async (ctx): Promise<Envelope> => envelope(await loadState(ctx), null),
  }),
  setViewMode: defineAction({
    description: "记住玩家上次用的形态：mini 迷你条、side 侧边栏窄版、wide 展开版。",
    request: z.object({ mode: z.enum(["mini", "side", "wide"]) }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> =>
      mutate(ctx, (state) => {
        state.viewMode = args.mode as ViewMode;
        return { kind: "mode", title: "", body: "", tone: "info", coinsDelta: 0, repDelta: 0 };
      }),
  }),
  chooseFortune: defineAction({
    description: "每日运势抽签三选一（红线签成功率+8%/财运签介绍费+25%/人缘签耐心与信任），互斥，明天重抽。",
    request: z.object({ index: z.number().int().min(0).max(2) }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> => mutate(ctx, (s) => chooseFortune(s, args.index)),
  }),
  chooseBrand: defineAction({
    description: "品牌定位三选一取舍：温情小店成功率+4%但介绍费-10%、高端会馆介绍费+25%但租金高新客没耐心、高效红娘每天多1时段但成功率-5%；首次免费，换定位花300金币。",
    request: z.object({ kind: z.enum(["warm", "elite", "swift"]) }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> => mutate(ctx, (s) => chooseBrand(s, args.kind as BrandKind)),
  }),
  cooperateNeighbor: defineAction({
    description: "花金币+1时段与街区邻居（花店/咖啡馆/书店）深化合作升一级（最高3级）：联名加成生效，邻居还会推荐信任更高的客人进店。",
    request: z.object({ neighborId: z.enum(["florist", "cafe", "bookstore"]) }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> => mutate(ctx, (s) => cooperateNeighbor(s, args.neighborId as NeighborId)),
  }),
  chooseGoal: defineAction({
    description: "从三个每日目标里选一个作为今日目标，达成有金币口碑奖励。",
    request: z.object({ index: z.number().int().min(0).max(2) }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> => mutate(ctx, (s) => chooseGoal(s, args.index)),
  }),
  talkClient: defineAction({
    description: "花 1 个时段和一位客户聊天打听，逐步揭示收入、爱好、身高、择偶要求与雷区/真心话。",
    request: z.object({ clientId: z.string().min(1) }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> => mutate(ctx, (s) => talkClient(s, args.clientId)),
  }),
  introduce: defineAction({
    description: "花 1 个时段介绍两位客户约会（可选场子），成功赚介绍费与口碑；同性则按义气契合结拜铁哥们/铁姐们。",
    request: z.object({ aId: z.string().min(1), bId: z.string().min(1), venueId: z.string().min(1) }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> => mutate(ctx, (s) => introduce(s, args.aId, args.bId, args.venueId)),
  }),
  advanceDay: defineAction({
    description: "推进游戏天数（1/7/30 天）：客户耐心消耗、新客进店、周租金、每日目标刷新、随机小事件。",
    request: z.object({ days: z.union([z.literal(1), z.literal(7), z.literal(30)]) }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> => mutate(ctx, (s) => advanceDay(s, args.days)),
  }),
  digStory: defineAction({
    description: "花 1 个时段深挖一位客户的三章小传（来历→心结→愿望，分章解锁有信任门槛），心结解释雷区、愿望影响约会加成，章节收进故事册。",
    request: z.object({ clientId: z.string().min(1) }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> => mutate(ctx, (s) => digStory(s, args.clientId)),
  }),
  resolveStoryEvent: defineAction({
    description: "处理客户心结事件的二选一抉择：用心帮一把花金币涨信任耐心，或陪着聊聊。",
    request: z.object({ choiceIndex: z.number().int().min(0).max(1) }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> => mutate(ctx, (s) => resolveStoryEvent(s, args.choiceIndex)),
  }),
  claimFollowup: defineAction({
    description: "情侣满月/半年/一年回访故事抉择：choiceIndex 0 用心帮忙（花50金币，分手风险大降、红包更厚），1 送祝福不干预；结局收进故事册。",
    request: z.object({ coupleId: z.string().min(1), choiceIndex: z.number().int().min(0).max(1).optional() }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> => mutate(ctx, (s) => claimFollowup(s, args.coupleId, args.choiceIndex ?? 1)),
  }),
  claimBuddyFollowup: defineAction({
    description: "领取铁哥们/铁姐们满月/半年/一年回访奖励。",
    request: z.object({ buddyId: z.string().min(1) }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> => mutate(ctx, (s) => claimBuddyFollowup(s, args.buddyId)),
  }),
  upgrade: defineAction({
    description: "花金币升级店面：容量变大、介绍费倍率提高，从街角小铺一路升到月老殿。",
    request: z.object({}),
    response: envelopeSchema,
    handler: async (ctx): Promise<Envelope> => mutate(ctx, (s) => upgrade(s)),
  }),
  resolveEvent: defineAction({
    description: "处理随机小事件的二选一抉择。",
    request: z.object({ choiceIndex: z.number().int().min(0).max(1) }),
    response: envelopeSchema,
    handler: async (ctx, args): Promise<Envelope> => mutate(ctx, (s) => resolveEvent(s, args.choiceIndex)),
  }),
  petCat: defineAction({
    description: "摸摸店猫，不花时段；每天摸满三次店猫开心，口碑 +1。",
    request: z.object({}),
    response: envelopeSchema,
    handler: async (ctx): Promise<Envelope> => mutate(ctx, (s) => petCat(s)),
  }),
  resetGame: defineAction({
    description: "清空侧边栏版存档，重新开一间小店（不影响完整版）。",
    request: z.object({}),
    response: envelopeSchema,
    handler: async (ctx): Promise<Envelope> => {
      const previous = await loadState(ctx);
      const fresh = newGame();
      fresh.viewMode = previous.viewMode;
      await saveState(ctx, fresh);
      ctx.invalidateQueries({ queryKey: ["game"] });
      return envelope(fresh, { kind: "reset", title: "新店开张", body: "一切从头开始，红线重新牵。", tone: "info", coinsDelta: 0, repDelta: 0 });
    },
  }),
} satisfies ActionsModule;
