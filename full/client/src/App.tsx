import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { OneScreen } from "@hatch/space-sdk/client";
import { api, type ApiResponse } from "./api";
import { PixelAvatar } from "./avatar";

type Envelope = ApiResponse<typeof api, "getState">;
type GameState = Envelope["state"];
type Client = GameState["clients"][number];
type Couple = GameState["couples"][number];
type Buddy = GameState["buddies"][number];
type Notice = NonNullable<Envelope["notice"]>;

// Late-game balances run to six figures; group digits so they stay readable.
const fmt = (n: number) => n.toLocaleString("zh-CN");

// Mirrors server/src/game.ts static tables (display only).
const LEVELS = [
  { level: 1, name: "街角小店", capacity: 6, rewardMul: 1, cost: 0, repReq: 0, rent: 60 },
  { level: 2, name: "温馨小屋", capacity: 7, rewardMul: 1.25, cost: 400, repReq: 15, rent: 90 },
  { level: 3, name: "红娘工作室", capacity: 8, rewardMul: 1.5, cost: 1000, repReq: 30, rent: 140 },
  { level: 4, name: "金牌介绍所", capacity: 9, rewardMul: 1.8, cost: 2200, repReq: 55, rent: 220 },
  { level: 5, name: "月老殿", capacity: 10, rewardMul: 2.2, cost: 4500, repReq: 90, rent: 350 },
];
const FOLLOWUP_DAYS = [30, 180, 365];
const FOLLOWUP_LABELS = ["满月回访", "半年回访", "一年后回访"];
const FORTUNES = [
  "今日宜温柔，温柔的人桃花运旺",
  "今日宜说笑话，幽默的人最受欢迎",
  "今日宜浪漫，月老在天上撒花瓣",
  "今日宜热闹，活泼的人自带光环",
  "今日宜靠谱，沉稳的人值得托付",
  "今日宜文艺，诗和远方都在招手",
  "今日宜干饭，吃货的缘分在饭桌上",
  "今日宜直球，直爽的人不绕弯子",
];
// Mirrors server fortuneOf: occasional crooked-red-thread day.
function fortuneText(day: number): string {
  if (Math.abs(day) % 11 === 5) return "今日红线有点歪……月老自己都说不清歪去哪了（义气契合度 +10）";
  return FORTUNES[Math.abs(day) % FORTUNES.length] ?? FORTUNES[0]!;
}
// Mirrors server FORTUNES trait order; null on a crooked-red-thread day.
const FORTUNE_TRAITS = ["温柔", "幽默", "浪漫", "活泼", "沉稳", "文艺", "吃货", "直爽"];
function fortuneTrait(day: number): string | null {
  if (Math.abs(day) % 11 === 5) return null;
  return FORTUNE_TRAITS[Math.abs(day) % FORTUNE_TRAITS.length] ?? null;
}

// Tiny WebAudio synth for UI feedback (no audio files). Only ever called
// from click-driven effects, so autoplay policies are satisfied.
let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
function tone(freq: number, start: number, dur: number, type: OscillatorType = "triangle", vol = 0.04) {
  if (!audioCtx || !masterGain) return;
  const t0 = audioCtx.currentTime + start;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  // Short attack ramp so notes don't click; gentle exponential decay.
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(masterGain);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}
function playSound(kind: "select" | "hearts" | "rain" | "cups" | "tea" | "sparkle" | "coin" | "bell") {
  try {
    if (!audioCtx) {
      audioCtx = new AudioContext();
      // Master chain with a gentle compressor so stacked notes never clip.
      const comp = audioCtx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 6;
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.9;
      masterGain.connect(comp).connect(audioCtx.destination);
    }
    if (audioCtx.state === "suspended") void audioCtx.resume();
    if (kind === "select") tone(660, 0, 0.07);
    else if (kind === "hearts") [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.16, "triangle", 0.07));
    else if (kind === "rain") [392, 330, 262].forEach((f, i) => tone(f, i * 0.13, 0.2, "triangle", 0.06));
    else if (kind === "cups") { tone(1568, 0, 0.12, "sine", 0.08); tone(2093, 0.12, 0.18, "sine", 0.08); }
    else if (kind === "tea") { tone(1047, 0, 0.12, "sine", 0.06); tone(1319, 0.12, 0.18, "sine", 0.06); }
    else if (kind === "coin") { tone(988, 0, 0.08); tone(1319, 0.08, 0.22); }
    else if (kind === "bell") { tone(1568, 0, 0.28, "sine", 0.045); tone(1175, 0.13, 0.38, "sine", 0.04); }
    else [784, 988, 1175].forEach((f, i) => tone(f, i * 0.07, 0.14, "triangle", 0.06));
  } catch {
    // Sound is decoration; never break the game for it.
  }
}
const BUDDY_THRESHOLD = 70;

// Mirrors server DATE_PLANS / STAFF / ads / events (display + preview math).
const DATE_PLANS = [
  { id: "cafe", name: "咖啡馆", icon: "☕", cost: 20, feeMul: 1, desc: "稳妥 +4" },
  { id: "park", name: "公园野餐", icon: "🧺", cost: 10, feeMul: 0.95, desc: "爱户外 +10 · 夜猫子 -6" },
  { id: "escape", name: "密室逃脱", icon: "🔐", cost: 40, feeMul: 1.15, desc: "活泼/幽默 +12 · 沉稳/文艺 -10" },
  { id: "corner", name: "相亲角", icon: "👵", cost: 0, feeMul: 0.9, desc: "32岁+家长满意 +8 · 独立 -8" },
] as const;
type PlanId = (typeof DATE_PLANS)[number]["id"];

function planBonus(planId: string, a: Client, b: Client): number {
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
  return 4;
}

// Hints for the topic/gift/package choices, judged ONLY from public
// info (traits, hobbies, job) and topics the player has actually
// chatted about — unknown areas are flagged as a gamble, not leaked.
function dateChoiceHints(
  topic: string,
  gift: string,
  pkg: string,
  a: Client,
  b: Client,
): { text: string; tone: "good" | "warn" | "ok" }[] {
  const both = [a, b];
  const known = (t: string) => both.every((c) => c.knownTopics.includes(t));
  const hints: { text: string; tone: "good" | "warn" | "ok" }[] = [];
  if (topic === "travel") {
    hints.push(
      both.some((c) => c.hobbies.some((h) => ["徒步", "露营", "摄影", "逛夜市"].includes(h)))
        ? { text: "💬 聊旅行：有人爱户外，能聊到一块 +6", tone: "good" }
        : { text: "💬 聊旅行：没人爱户外，容易冷场 -2", tone: "warn" },
    );
  } else if (topic === "family") {
    hints.push(
      !known("family")
        ? { text: "💬 聊家庭：没打听过家庭背景，万一戳到痛处 -6", tone: "warn" }
        : both.some((c) => c.family === "父母离异" || c.family === "单亲家庭")
          ? { text: "💬 聊家庭：有人家庭敏感，聊这个会戳痛处 -6", tone: "warn" }
          : { text: "💬 聊家庭：两家氛围都好，聊出亲切感 +5", tone: "good" },
    );
  } else if (topic === "work") {
    hints.push(
      a.job === b.job || both.some((c) => c.traits.includes("理性"))
        ? { text: "💬 聊工作：有共同语言 +5", tone: "good" }
        : { text: "💬 聊工作：像面试，容易尬 -3", tone: "warn" },
    );
  } else if (topic === "future") {
    hints.push(
      !known("marriage")
        ? { text: "💬 聊未来：没打听过婚恋观，规划不一致会 -5", tone: "warn" }
        : a.marryWhen === b.marryWhen && a.settle === b.settle
          ? { text: "💬 聊未来：结婚节奏和定居都一致，越聊越合拍 +7", tone: "good" }
          : { text: "💬 聊未来：两人的规划对不上，聊这个会 -5", tone: "warn" },
    );
  } else if (topic === "food") {
    hints.push(
      both.some((c) => c.traits.includes("吃货") || c.hobbies.some((h) => ["做饭", "烘焙", "逛夜市"].includes(h)))
        ? { text: "💬 聊美食：有人是吃货/爱下厨，聊饿了约下顿 +6", tone: "good" }
        : { text: "💬 聊美食：没人特别爱吃，只聊吃显得没深度 -2", tone: "warn" },
    );
  }
  if (gift === "flower") {
    hints.push(
      both.some((c) => c.traits.includes("浪漫"))
        ? { text: "🎁 鲜花（你出15）：有人浪漫，送到心上 +5", tone: "good" }
        : { text: "🎁 鲜花（你出15）：不出错 +2", tone: "ok" },
    );
  } else if (gift === "book") {
    hints.push(
      both.some((c) => c.traits.includes("文艺") || c.hobbies.includes("看书"))
        ? { text: "🎁 一本书（你出20）：正好有人爱看 +6", tone: "good" }
        : { text: "🎁 一本书（你出20）：没人爱看书，有点尬 -2", tone: "warn" },
    );
  } else if (gift === "tea") {
    hints.push({ text: "🎁 奶茶（你出10）：人人爱，稳妥 +3", tone: "ok" });
  } else if (gift === "wine") {
    hints.push(
      !known("lifestyle")
        ? { text: "🎁 红酒（你出30）：没打听过烟酒习惯，对方不喝酒会 -7", tone: "warn" }
        : both.some((c) => c.habits === "不烟不酒")
          ? { text: "🎁 红酒（你出30）：有人不烟不酒，送错了 -7", tone: "warn" }
          : { text: "🎁 红酒（你出30）：都能小酌，助兴 +4", tone: "good" },
    );
  }
  if (pkg === "premium") {
    hints.push(
      !known("income")
        ? { text: "👑 高端套餐：没打听过收入，低收入客户会嫌贵翻车", tone: "warn" }
        : Math.min(a.income, b.income) < 8 && !a.vip && !b.vip
          ? { text: "👑 高端套餐：有人月薪不到 8k，大概率嫌贵（成功率-4%、信任-4）", tone: "warn" }
          : { text: "👑 高端套餐：两人收入撑得起，放心卖", tone: "good" },
    );
  }
  return hints;
}

const TOPIC_CARDS = [
  { id: "travel" as const, name: "聊旅行", icon: "🧳" },
  { id: "family" as const, name: "聊家庭", icon: "🏠" },
  { id: "work" as const, name: "聊工作", icon: "💼" },
  { id: "future" as const, name: "聊未来", icon: "🔮" },
  { id: "food" as const, name: "聊美食", icon: "🍜" },
];
const GIFT_INFO = [
  { id: "none" as const, name: "不带礼物", icon: "—", cost: 0 },
  { id: "flower" as const, name: "鲜花", icon: "💐", cost: 15 },
  { id: "book" as const, name: "一本书", icon: "📖", cost: 20 },
  { id: "tea" as const, name: "奶茶", icon: "🧋", cost: 10 },
  { id: "wine" as const, name: "红酒", icon: "🍷", cost: 30 },
];
const PACKAGE_INFO = [
  { id: "standard" as const, name: "标准介绍", icon: "💌", desc: "约会费客户付，介绍所只收介绍费" },
  { id: "premium" as const, name: "高端策划套餐", icon: "👑", desc: "客户多付120，你抽成80，成功率+6%口碑+1；低收入客户会嫌贵" },
  { id: "subsidy" as const, name: "自掏腰包补贴", icon: "🎁", desc: "你付约会费，成功率+5%，两人信任+5" },
];
const PRICING_INFO = [
  { id: "budget" as const, name: "亲民价", feeMul: 0.8, arrivalMul: 1.35, desc: "介绍费八折，客流 +35%" },
  { id: "standard" as const, name: "标准价", feeMul: 1, arrivalMul: 1, desc: "明码标价，均衡" },
  { id: "premium" as const, name: "高端价", feeMul: 1.35, arrivalMul: 0.7, desc: "介绍费 +35%，客流 -30%，客户更挑剔" },
];
const TALK_TOPIC_INFO = [
  { id: "income" as const, name: "收入", icon: "💼", tier: "关键" },
  { id: "family" as const, name: "家庭", icon: "🏠", tier: "关键" },
  { id: "lifestyle" as const, name: "生活", icon: "🌙", tier: "次要" },
  { id: "marriage" as const, name: "婚恋观", icon: "💍", tier: "关键" },
  { id: "heart" as const, name: "雷区真心话", icon: "💬", tier: "关键" },
];
type TalkTopic = (typeof TALK_TOPIC_INFO)[number]["id"];

// Mirrors server talkCostOf: same-day consecutive interrogation of one
// client escalates in slots and patience; key topics cost more
// patience than cheap small talk. (Trust cost is not shown in advance:
// which topic is sensitive is itself hidden information.)
function talkCost(client: Client, topic: TalkTopic, scout = false, trustSign = false): { slots: number; patience: number } {
  const n = Math.min(client.talksToday, 4);
  const key = topic !== "lifestyle";
  return {
    slots: n >= 2 ? 2 : 1,
    patience: Math.max(0, [0, 1, 3, 5, 7][n]! + (key ? 1 : 0) - (scout ? 1 : 0) - (trustSign ? 1 : 0)),
  };
}

// Mirrors server DAILY_GOALS / SKILLS / STAFF_ROLES (display only;
// goal offers themselves come from the server envelope).
const DAILY_GOAL_INFO: Record<string, { name: string; icon: string; desc: string; target: number; rewardCoins: number; rewardRep: number }> = {
  match1: { name: "冲业绩", icon: "💘", desc: "今天成功撮合 1 对", target: 1, rewardCoins: 80, rewardRep: 0 },
  earn300: { name: "进账三百", icon: "🪙", desc: "今天撮合到账累计 300 金币", target: 300, rewardCoins: 0, rewardRep: 3 },
  chat2: { name: "摸清底细", icon: "💬", desc: "今天打听 2 位不同客户的关键信息", target: 2, rewardCoins: 50, rewardRep: 0 },
  commission1: { name: "清委托", icon: "📋", desc: "今天完成 1 单限时委托", target: 1, rewardCoins: 0, rewardRep: 4 },
  negotiate1: { name: "谈判高手", icon: "🤝", desc: "今天谈成 1 次委托谈判", target: 1, rewardCoins: 40, rewardRep: 0 },
  rescue1: { name: "救急安抚", icon: "🫂", desc: "安抚/补偿 1 位耐心≤7 天或刚失败的客户，或把 TA 撮合成功", target: 1, rewardCoins: 60, rewardRep: 0 },
  followup1: { name: "维护口碑", icon: "💌", desc: "今天处理 1 次回访或关怀 1 对情侣", target: 1, rewardCoins: 60, rewardRep: 0 },
};
const SKILL_INFO = [
  { id: "eye" as const, name: "火眼金睛", icon: "👁️", coins: 30, cooldown: 4, target: true, desc: "看穿一位客户全部关键信息，不耗耐心信任" },
  { id: "talk" as const, name: "金牌话术", icon: "🗣️", coins: 0, cooldown: 3, target: false, desc: "今天下一次劝说成功率 +30%" },
  { id: "thread" as const, name: "月老显灵", icon: "🏮", coins: 40, cooldown: 5, target: false, desc: "今天所有恋爱介绍成功率 +8%" },
  { id: "soothe" as const, name: "安抚人心", icon: "🍵", coins: 0, cooldown: 2, target: true, desc: "一位客户耐心 +5 天、信任 +12" },
];
const STAFF_ROLE_INFO = [
  { id: "reception" as const, name: "接待", icon: "🛎️", desc: "今天立刻多 1 个接待时段" },
  { id: "scout" as const, name: "打听", icon: "🔍", desc: "今天聊天耐心消耗 -1，敏感话题信任损失减半" },
  { id: "couples" as const, name: "维护情侣", icon: "💌", desc: "今天关怀/劝和羁绊多 +6，回访口碑 +1" },
  { id: "recruit" as const, name: "拉客", icon: "📣", desc: "推进时间时客流进度 +0.5" },
];
function staffRoleActive(state: GameState, role: string): boolean {
  if (state.staffAssignmentDay !== state.day) return false;
  return (
    (state.staff.eye && state.staffAssignment.eye === role) ||
    (state.staff.talk && state.staffAssignment.talk === role)
  );
}

// ---------- Retention pack mirrors (display only; server decides) ----------
const SIGN_INFO: Record<string, { name: string; icon: string; upside: string; downside: string }> = {
  redThread: { name: "红线签", icon: "🧵", upside: "今日恋爱介绍成功率 +4%", downside: "介绍费 -8%" },
  gold: { name: "金玉签", icon: "🪙", upside: "今日介绍费 +15%", downside: "介绍成功率 -3%" },
  insight: { name: "明镜签", icon: "🪞", upside: "月老提示免费，技能冷却各 -1 天", downside: "介绍成功率 -2%" },
  trust: { name: "知心签", icon: "🍵", upside: "聊天耐心消耗 -1，信任涨多掉少", downside: "介绍费 -8%" },
  welcome: { name: "迎客签", icon: "🚪", upside: "客流进度 +0.5", downside: "店里客户耐心各 -1（最低留 1 天）" },
  calm: { name: "安心签", icon: "🕯️", upside: "店里客户耐心各 +2 天", downside: "请茶安抚，你出 20 金币" },
};
function activeSignOf(state: GameState) {
  if (state.opening.day !== state.day) return null;
  return SIGN_INFO[state.opening.signId] ? { id: state.opening.signId, ...SIGN_INFO[state.opening.signId]! } : null;
}
const STREAK_MILESTONES = [
  { at: 3, coins: 60, rep: 0, label: "连营 3 天" },
  { at: 7, coins: 150, rep: 1, label: "连营一周" },
  { at: 14, coins: 300, rep: 2, label: "连营两周" },
  { at: 30, coins: 700, rep: 4, label: "连营一月" },
  { at: 60, coins: 1500, rep: 8, label: "连营两月" },
  { at: 100, coins: 3000, rep: 15, label: "连营百日" },
];
const WEEK_TIERS = [
  { points: 6, coins: 40, rep: 0 },
  { points: 12, coins: 100, rep: 1 },
  { points: 18, coins: 220, rep: 2 },
];
const MONTH_TIERS = [
  { points: 24, coins: 200, rep: 1 },
  { points: 48, coins: 500, rep: 3 },
  { points: 72, coins: 1000, rep: 6 },
];
const RANKS = [
  { name: "学徒红娘", icon: "🌱", at: 0, feeMul: 1, successAdj: 0 },
  { name: "入门红娘", icon: "🧧", at: 20, feeMul: 1.02, successAdj: 0 },
  { name: "熟手红娘", icon: "🏮", at: 50, feeMul: 1.04, successAdj: 0.01 },
  { name: "金牌红娘", icon: "🥇", at: 100, feeMul: 1.06, successAdj: 0.01 },
  { name: "王牌红娘", icon: "👑", at: 180, feeMul: 1.08, successAdj: 0.02 },
  { name: "月老传人", icon: "🌙", at: 300, feeMul: 1.1, successAdj: 0.02 },
  { name: "红线宗师", icon: "🧵", at: 500, feeMul: 1.12, successAdj: 0.03 },
];
function rankOf(state: GameState) {
  const score = state.reputation + state.stats.successes * 3 + state.stats.married * 8;
  let index = 0;
  RANKS.forEach((r, i) => {
    if (score >= r.at) index = i;
  });
  return { ...RANKS[index]!, index, score, next: RANKS[index + 1] ?? null };
}
function comboBonusFor(newCount: number): { coins: number; rep: number } {
  if (newCount < 2) return { coins: 0, rep: 0 };
  return { coins: Math.min(60, (newCount - 1) * 15), rep: newCount === 3 || newCount % 5 === 0 ? 1 : 0 };
}
const UNLOCK_INFO = [
  { id: "sign", label: "开店抽签与连营", hint: "每天开店抽一张运势签" },
  { id: "rank", label: "红娘晋升", hint: "口碑与撮合积累晋升称号" },
  { id: "combo", label: "牵线连胜", hint: "撮合成功 1 对或开店第 3 天" },
  { id: "weekGoal", label: "周目标三档", hint: "开店第 4 天" },
  { id: "story", label: "常客剧情线", hint: "开店第 7 天" },
  { id: "album", label: "情侣相册与姻缘墙", hint: "撮合成功第一对情侣" },
  { id: "monthGoal", label: "月目标", hint: "开店第 15 天或店铺 2 级" },
];
const STORY_DECOR_INFO: Record<string, string> = {
  azhenLedger: "👀 师徒牌匾",
  catCushion: "🐱 店猫小窝",
  catBowl: "🥣 猫粮小站",
  catWall: "🧱 店猫纪念墙",
  inviteWall: "💌 喜帖墙",
  legacyWall: "🧱 姻缘墙专区",
};
type StoryLine = "azhen" | "cat" | "regular";
const STORY_SCENES: Record<string, { title: string; text: string; choices: { label: string; cost: number; desc: string }[] }> = {
  "azhen:0": { title: "阿珍来串门", text: "隔壁介绍所的阿珍拎着两杯奶茶来串门，眼睛却在你店里的客户身上打转：「你这儿的人……质量不错啊。」", choices: [
    { label: "请她喝茶交个朋友", cost: 30, desc: "30金币 · 店里客户信任各 +5，口碑 +1" },
    { label: "请她帮忙看一位客户", cost: 0, desc: "免费 · 耐心最低的客户雷区被看穿，但 TA 信任 -5" },
  ] },
  "azhen:1": { title: "阿珍想跳槽", text: "阿珍悄悄跟你说，隔壁老板克扣工资，她想过来跟你干，又怕新店不稳。", choices: [
    { label: "给她排班补贴稳住人心", cost: 80, desc: "80金币 · 今天立刻多 1 个接待时段，口碑 +1" },
    { label: "请她带带你的技能", cost: 50, desc: "50金币 · 全部技能冷却 -1 天" },
  ] },
  "azhen:2": { title: "师徒牌匾", text: "阿珍说想在店里挂一块师徒牌匾：「以后这条街的红线，咱俩一起牵。」", choices: [
    { label: "挂牌匾，正式收徒", cost: 150, desc: "150金币 · 解锁装饰「师徒牌匾」，介绍费 +2%，口碑 +5" },
    { label: "办一场红娘茶话会", cost: 100, desc: "100金币 · 店里客户耐心各 +3、信任各 +5" },
  ] },
  "cat:0": { title: "店猫选地盘", text: "店猫在柜台、沙发和门口之间巡视了一圈，最后蹲在门口看着你，像在等你表态。", choices: [
    { label: "给它买个猫窝安家", cost: 60, desc: "60金币 · 解锁装饰「店猫小窝」，口碑 +2，客流进度 +0.25" },
    { label: "让它在门口迎客", cost: 0, desc: "免费 · 客流进度 +0.5，但店里客户耐心各 -1（最低留 1 天）" },
  ] },
  "cat:1": { title: "店猫火了", text: "有客户把店猫的照片发到网上，评论区都在问这家介绍所在哪。猫本猫毫不在意，继续睡。", choices: [
    { label: "设猫粮基金好好供着", cost: 80, desc: "80金币 · 解锁装饰「猫粮小站」，口碑 +3，离线招客更卖力" },
    { label: "顺势拍引流小片", cost: 100, desc: "100金币 · 客流进度 +1，口碑 +2" },
  ] },
  "cat:2": { title: "店猫纪念墙", text: "店猫陪这家店走过了很多对情侣。街坊提议，给它在姻缘墙边留个专属位置。", choices: [
    { label: "建店猫纪念墙", cost: 200, desc: "200金币 · 解锁装饰「店猫纪念墙」，口碑 +6" },
    { label: "办公益领养日", cost: 150, desc: "150金币 · 口碑 +4，店里客户信任各 +5" },
  ] },
  "regular:0": { title: "老客户回来了", text: "你撮合的第一对情侣路过店里，非要请你喝奶茶，还说要把单身的朋友都介绍过来。", choices: [
    { label: "坐下来好好回访", cost: 50, desc: "50金币 · 羁绊最低的情侣羁绊 +8，口碑 +2，收到感谢信" },
    { label: "请他们帮忙转介绍", cost: 0, desc: "免费 · 客流进度 +0.5，但店里客户耐心各 -1（最低留 1 天）" },
  ] },
  "regular:1": { title: "老客户的喜帖", text: "老客户送来喜帖，婚礼上专门给你留了主桌，还说想在店里办一场小型答谢会。", choices: [
    { label: "办答谢会挂喜帖墙", cost: 120, desc: "120金币 · 解锁装饰「喜帖墙」，口碑 +4，收到喜帖收藏" },
    { label: "把经验写成红娘笔记", cost: 80, desc: "80金币 · 全部技能冷却 -2 天" },
  ] },
  "regular:2": { title: "姻缘墙专区", text: "这些年撮合的情侣越来越多，姻缘墙快挂不下了。老客户们凑钱想帮你扩建一个专区。", choices: [
    { label: "扩建姻缘墙专区", cost: 300, desc: "300金币 · 解锁装饰「姻缘墙专区」，口碑 +8" },
    { label: "把钱捐给公益牵线", cost: 200, desc: "200金币 · 口碑 +6，收到一封联名感谢信" },
  ] },
};
function storyLockedReason(state: GameState, line: StoryLine): string | null {
  const stage = state.story[line];
  if (stage >= 3) return "这条剧情已经完结";
  if (line === "azhen") {
    if (stage === 0 && state.day < 7) return "开店第 7 天，阿珍会来串门";
    if (stage === 1 && !state.staff.eye && state.stats.successes < 3) return "聘请阿珍，或撮合成功 3 对后继续";
    if (stage === 2 && state.level < 3 && state.stats.successes < 8) return "店铺升到 3 级，或撮合成功 8 对后继续";
  } else if (line === "cat") {
    if (!state.hasCat) return "先收养店猫（随机事件里会出现）";
    if (stage === 1 && state.day < 30 && state.couples.length < 3) return "开店第 30 天，或撮合 3 对情侣后继续";
    if (stage === 2 && state.renovations.length < 1 && state.reputation < 50) return "添置一件装修，或口碑达到 50 后继续";
  } else {
    if (stage === 0 && state.stats.successes < 1) return "撮合成功第一对情侣后，老客户会回来";
    if (stage === 1 && state.stats.followups < 3 && state.stats.married + state.stats.babies < 1) return "处理 3 次回访，或有情侣结婚/生娃后继续";
    if (stage === 2 && state.stats.secondGen < 1 && state.stats.successes < 10) return "二代客户上门，或撮合成功 10 对后继续";
  }
  return null;
}
function anniversaryInfo(couple: Couple, day: number) {
  const years = Math.floor((day - couple.matchedDay) / 365);
  if (years < 1) return null;
  const dueDay = couple.matchedDay + years * 365;
  if (day >= dueDay + 30) return null;
  return { years, dueDay, key: `${couple.id}:${years}` };
}

function maxSlotsOf(state: GameState): number {
  return 4 + (state.staff.eye ? 1 : 0) + (state.staff.talk ? 1 : 0);
}
const SLOT_PERIODS = ["上午", "下午", "傍晚", "晚上", "夜里加班", "夜里加班"];

function requirementText(c: Client): string {
  const parts: string[] = [];
  if (c.reqHeight > 0) parts.push(`身高≥${c.reqHeight}`);
  if (c.reqIncome > 0) parts.push(`月薪≥${c.reqIncome}k`);
  parts.push(`${c.reqAgeLo}-${c.reqAgeHi}岁`);
  if (c.reqLocal) parts.push("必须本地定居");
  return parts.join(" · ");
}

const STAFF_INFO = [
  { kind: "eye" as const, name: "眼光型红娘 · 阿珍", icon: "👀", cost: 600, salary: 80, desc: "看人准：雷区不用打听也看得出，月老提示免费，介绍费 +10%，每天多 1 个接待时段" },
  { kind: "talk" as const, name: "口才型红娘 · 大刘", icon: "🗣️", cost: 800, salary: 100, desc: "能说会道：介绍成功率 +5%，回访口碑 +1，每天多 1 个接待时段" },
];
const AD_INFO = [
  { id: "young" as const, name: "年轻白领", icon: "💼", desc: "新客户偏年轻，VIP 更多" },
  { id: "senior" as const, name: "夕阳红专场", icon: "🌇", desc: "新客户偏年长、耐心足" },
  { id: "coder" as const, name: "程序员专场", icon: "💻", desc: "新客户多是程序员/工程师" },
];
const EVENT_INFO = [
  { id: "fair" as const, name: "周末相亲大会", icon: "🎪" },
  { id: "senior" as const, name: "夕阳红专场", icon: "🌇" },
  { id: "coder" as const, name: "程序员专场", icon: "💻" },
  { id: "qixi" as const, name: "浪漫专场", icon: "🌹" },
];

// Mirrors server RENOVATIONS (display only).
const RENOVATION_INFO = [
  { id: "tree" as const, name: "红线许愿树", icon: "🌳", cost: 2000, rep: 5, desc: "挂满红绳和心愿牌，客户进店先许愿" },
  { id: "fountain" as const, name: "姻缘喷泉", icon: "⛲", cost: 6000, rep: 10, desc: "往喷泉里投硬币许愿，成了街坊打卡点" },
  { id: "statue" as const, name: "月老雕像", icon: "🏮", cost: 15000, rep: 20, desc: "镇店之宝，红线从雕像手里牵向全店" },
];

const JOB_PROPS: Record<string, string> = {
  程序员: "💻", 教师: "📚", 护士: "🩺", 厨师: "🍳", 设计师: "🎨", 销售: "📣",
  公务员: "🗂️", 摄影师: "📷", 健身教练: "🏋️", 作家: "✒️", 工程师: "🔧",
  花店老板: "💐", 咖啡师: "☕", 律师: "⚖️", 兽医: "🐾", 舞者: "🩰",
  外卖员: "🛵", 主播: "🎤", 农民: "🌾", 猫咖店长: "🐱", 广场舞领队: "💃",
  宇航员培训生: "🚀", 魔术师: "🎩", 电竞选手: "🎮", 中医师: "🌿", 消防员: "🧯",
  图书管理员: "📖", 烘焙师: "🧁", 建筑师: "📐", 心理咨询师: "🛋️",
  运动员: "🏅", 飞行员: "✈️", 宠物美容师: "🐩", 非遗传承人: "🏺",
};

function seasonOf(day: number): { name: string; icon: string; particle: string; sky: string } {
  const month = Math.min(12, Math.floor(((day - 1) % 365) / 30) + 1);
  if (month <= 3) return { name: "春", icon: "🌸", particle: "🌸", sky: "#ffe3ec" };
  if (month <= 6) return { name: "夏", icon: "🌻", particle: "💧", sky: "#bde8ff" };
  if (month <= 9) return { name: "秋", icon: "🍁", particle: "🍂", sky: "#ffe8c4" };
  return { name: "冬", icon: "❄️", particle: "❄️", sky: "#e3ecff" };
}

function festivalOf(day: number): { name: string; icon: string } | null {
  const doy = ((day - 1) % 365) + 1;
  if (doy <= 7) return { name: "春节", icon: "🧧" };
  if (doy >= 42 && doy <= 48) return { name: "情人节", icon: "💝" };
  if (doy >= 214 && doy <= 220) return { name: "七夕", icon: "🌌" };
  if (doy >= 255 && doy <= 261) return { name: "中秋", icon: "🌕" };
  if (doy >= 356) return { name: "圣诞", icon: "🎄" };
  return null;
}

function timeOfDay(day: number): { name: string; icon: string; tint: string; key: "dawn" | "noon" | "dusk" | "night" } {
  const opts = [
    { name: "清晨", icon: "🌅", tint: "rgba(255,196,110,0.10)", key: "dawn" as const },
    { name: "午后", icon: "☀️", tint: "rgba(255,255,255,0)", key: "noon" as const },
    { name: "黄昏", icon: "🌇", tint: "rgba(214,110,140,0.12)", key: "dusk" as const },
    { name: "夜晚", icon: "🌙", tint: "rgba(43,40,102,0.2)", key: "night" as const },
  ];
  return opts[Math.abs(day) % 4] ?? opts[1]!;
}

function levelInfo(level: number) {
  return LEVELS[Math.min(Math.max(level, 1), LEVELS.length) - 1] ?? LEVELS[0]!;
}

function dateLabel(day: number): string {
  const year = Math.floor((day - 1) / 365) + 1;
  const dayOfYear = ((day - 1) % 365) + 1;
  const month = Math.min(12, Math.floor((dayOfYear - 1) / 30) + 1);
  const season = ["春", "春", "春", "夏", "夏", "夏", "秋", "秋", "秋", "冬", "冬", "冬"][month - 1] ?? "春";
  return `第${year}年${month}月 · ${season}季 · 开店第${day}天`;
}

// ---------- Pixel helpers (cat + scene) ----------

function R({ x, y, w, h, fill, opacity, className }: { x: number; y: number; w: number; h: number; fill: string; opacity?: number; className?: string }) {
  return <rect x={x} y={y} width={w} height={h} fill={fill} opacity={opacity} className={className} />;
}

function PixelCat({ size = 40 }: { size?: number }) {
  const orange = "#f59e42";
  const orangeDark = "#c77414";
  const cream = "#fff3e0";
  const ink = "#3a2430";
  return (
    <svg viewBox="0 0 20 14" width={size} height={(size * 14) / 20} aria-hidden="true" className="drop-shadow-[0_2px_3px_rgba(90,50,70,0.18)]">
      {/* tail with stripes, behind body */}
      <R x={16} y={6} w={3} h={2} fill={orange} />
      <R x={18} y={3} w={2} h={4} fill={orange} />
      <R x={18} y={3} w={2} h={1} fill={orangeDark} />
      <R x={17} y={6} w={1} h={2} fill={orangeDark} />
      {/* ears with inner pink */}
      <R x={3} y={0} w={3} h={3} fill={orange} />
      <R x={13} y={0} w={3} h={3} fill={orange} />
      <R x={4} y={1} w={1} h={2} fill="#ffc2d4" />
      <R x={14} y={1} w={1} h={2} fill="#ffc2d4" />
      <R x={3} y={0} w={1} h={1} fill={orangeDark} />
      <R x={15} y={0} w={1} h={1} fill={orangeDark} />
      {/* head with tabby stripes and cheek shading */}
      <R x={3} y={2} w={13} h={7} fill={orange} />
      <R x={3} y={2} w={2} h={7} fill="#ffb35c" />
      <R x={14} y={2} w={2} h={7} fill={orangeDark} opacity={0.55} />
      <R x={6} y={2} w={1} h={3} fill={orangeDark} />
      <R x={9} y={2} w={1} h={3} fill={orangeDark} />
      <R x={12} y={2} w={1} h={3} fill={orangeDark} />
      <R x={3} y={6} w={1} h={1} fill={orangeDark} />
      <R x={15} y={6} w={1} h={1} fill={orangeDark} />
      {/* muzzle, nose, mouth */}
      <R x={7} y={6} w={6} h={3} fill={cream} />
      <R x={9} y={6} w={2} h={1} fill="#ff5d8f" />
      <R x={9} y={7} w={1} h={1} fill={ink} opacity={0.6} />
      <R x={8} y={8} w={1} h={1} fill={ink} opacity={0.6} />
      <R x={11} y={8} w={1} h={1} fill={ink} opacity={0.6} />
      {/* eyes with highlights */}
      <R x={6} y={5} w={2} h={2} fill={ink} />
      <R x={12} y={5} w={2} h={2} fill={ink} />
      <R x={6} y={5} w={1} h={1} fill="#ffffff" />
      <R x={12} y={5} w={1} h={1} fill="#ffffff" />
      {/* whiskers */}
      <R x={1} y={6} w={3} h={1} fill={ink} opacity={0.45} />
      <R x={15} y={6} w={3} h={1} fill={ink} opacity={0.45} />
      <R x={1} y={8} w={3} h={1} fill={ink} opacity={0.3} />
      <R x={15} y={8} w={3} h={1} fill={ink} opacity={0.3} />
      {/* body, chest, collar bell, paws with toe lines */}
      <R x={4} y={9} w={12} h={3} fill={orange} />
      <R x={4} y={9} w={2} h={3} fill="#ffb35c" />
      <R x={14} y={9} w={2} h={3} fill={orangeDark} opacity={0.55} />
      <R x={7} y={9} w={5} h={3} fill={cream} />
      <R x={8} y={9} w={3} h={1} fill="#d6336c" />
      <R x={9} y={10} w={2} h={2} fill="#ffb703" />
      <R x={9} y={10} w={1} h={1} fill="#ffe9a8" />
      <R x={4} y={12} w={4} h={2} fill={cream} />
      <R x={12} y={12} w={4} h={2} fill={cream} />
      <R x={6} y={12} w={1} h={2} fill={orangeDark} opacity={0.6} />
      <R x={14} y={12} w={1} h={2} fill={orangeDark} opacity={0.6} />
      {/* fur strokes, green iris gradient, bell glint, paw pads */}
      {[4.4, 7.4, 10.4, 13.4].map((fx) => (
        <R key={fx} x={fx} y={2.35} w={0.34} h={1.7} fill={orangeDark} opacity={0.42} />
      ))}
      <R x={3.35} y={7.6} w={1.5} h={0.34} fill="#ffb35c" opacity={0.8} />
      <R x={14.2} y={7.6} w={1.5} h={0.34} fill={orangeDark} opacity={0.5} />
      {[6, 12].map((ex) => (
        <g key={ex}>
          <R x={ex + 0.55} y={5.35} w={0.9} h={1.3} fill="#2e7d4f" opacity={0.88} />
          <R x={ex + 0.82} y={5.5} w={0.36} h={1} fill={ink} />
          <R x={ex + 0.62} y={5.42} w={0.3} h={0.3} fill="#ffffff" />
        </g>
      ))}
      <R x={9.25} y={10.2} w={0.42} h={0.42} fill="#ffffff" opacity={0.9} />
      <R x={9.82} y={11.25} w={0.36} h={0.36} fill="#8a5a00" opacity={0.75} />
      {[5.1, 6.25, 13.1, 14.25].map((px) => (
        <ellipse key={px} cx={px} cy={13.25} rx={0.42} ry={0.3} fill="#ff9eb5" opacity={0.72} />
      ))}
    </svg>
  );
}


// Pixel scene objects (replacing emoji so furniture matches sprite density).
function PixelPlant({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 18" width={size} height={(size * 18) / 16} aria-hidden="true" className="drop-shadow-[0_2px_3px_rgba(90,50,70,0.18)]">
      <R x={7} y={8} w={2} h={5} fill="#2e7d4f" />
      <R x={2} y={3} w={5} h={3} fill="#3fae6a" />
      <R x={3} y={2} w={3} h={2} fill="#57c785" />
      <R x={9} y={2} w={5} h={3} fill="#2e7d4f" />
      <R x={10} y={1} w={3} h={2} fill="#3fae6a" />
      <R x={5} y={5} w={6} h={4} fill="#35965e" />
      <R x={6} y={5} w={2} h={2} fill="#6fd598" />
      <R x={4} y={6} w={1} h={1} fill="#ff9eb5" />
      <R x={11} y={4} w={1} h={1} fill="#ffb703" />
      <R x={4} y={12} w={8} h={2} fill="#c96f4a" />
      <R x={4} y={12} w={8} h={1} fill="#e08a5f" />
      <R x={5} y={14} w={6} h={3} fill="#b85c38" />
      <R x={5} y={14} w={2} h={3} fill="#d97c52" />
      <R x={9} y={14} w={2} h={3} fill="#9c4a2c" />
      <R x={6} y={15} w={4} h={1} fill="#ffffff" opacity={0.5} />
      {/* leaf veins, petal flowers, glazed pot pattern */}
      {[[4.2, 3.6, -24], [7.6, 6.4, 12], [11.2, 3.4, 24], [9.6, 7.2, -14]].map(([lx = 0, ly = 0, rot = 0], i) => (
        <rect key={i} x={lx} y={ly} width={0.3} height={2.1} fill="#d8f3e8" opacity={0.62} transform={`rotate(${rot} ${lx} ${ly})`} />
      ))}
      {[[4, 6], [11, 4]].map(([fx = 0, fy = 0]) => (
        <g key={`${fx}-${fy}`}>
          <circle cx={fx + 0.5} cy={fy - 0.35} r={0.42} fill="#ffc2d4" />
          <circle cx={fx + 0.05} cy={fy + 0.35} r={0.42} fill="#ff9eb5" />
          <circle cx={fx + 0.95} cy={fy + 0.35} r={0.42} fill="#ff9eb5" />
          <circle cx={fx + 0.5} cy={fy + 0.3} r={0.3} fill="#ffd166" />
        </g>
      ))}
      {[6.2, 7.7, 9.2].map((px) => (
        <R key={px} x={px} y={15.75} w={0.55} h={0.55} fill="#ffe3ec" opacity={0.66} />
      ))}
      <R x={5.3} y={14.25} w={1.4} h={0.34} fill="#ffffff" opacity={0.5} />
    </svg>
  );
}

function PixelWishTree({ size = 52 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 24" width={size} height={(size * 24) / 20} aria-hidden="true" className="drop-shadow-[0_2px_3px_rgba(90,50,70,0.18)]">
      {/* canopy layers */}
      <R x={5} y={1} w={10} h={4} fill="#ff9eb5" />
      <R x={3} y={4} w={14} h={5} fill="#ff7fa5" />
      <R x={4} y={8} w={12} h={4} fill="#f75c8a" />
      <R x={6} y={2} w={4} h={2} fill="#ffc2d4" />
      <R x={12} y={5} w={3} h={2} fill="#ffc2d4" opacity={0.8} />
      <R x={5} y={9} w={3} h={2} fill="#d6336c" opacity={0.55} />
      {/* blossom dots */}
      {[[6, 4], [10, 3], [14, 6], [8, 7], [12, 9], [5, 10]].map(([x = 0, y = 0]) => (
        <R key={`${x}-${y}`} x={x} y={y} w={1} h={1} fill="#ffffff" opacity={0.9} />
      ))}
      {/* trunk + branches */}
      <R x={8} y={10} w={2} h={4} fill="#7a4a2b" />
      <R x={11} y={9} w={2} h={3} fill="#8a5a33" />
      <R x={9} y={13} w={2} h={6} fill="#7a4a2b" />
      <R x={9} y={13} w={1} h={6} fill="#96603a" />
      <R x={10} y={15} w={1} h={3} fill="#5d3820" />
      {/* hanging wish tags on red strings */}
      {[[4, 11], [15, 10], [7, 13]].map(([x = 0, y = 0]) => (
        <g key={`${x}-${y}`}>
          <R x={x} y={y} w={1} h={2} fill="#d6336c" />
          <R x={x - 1} y={y + 2} w={3} h={3} fill="#e63950" />
          <R x={x} y={y + 3} w={1} h={1} fill="#ffd166" />
        </g>
      ))}
      {/* planter + fallen petals */}
      <R x={6} y={19} w={8} h={2} fill="#a9713f" />
      <R x={6} y={19} w={8} h={1} fill="#c98d54" />
      <R x={7} y={21} w={6} h={2} fill="#8a5a33" />
      <R x={3} y={22} w={2} h={1} fill="#ff9eb5" />
      <R x={15} y={22} w={2} h={1} fill="#ff9eb5" />
      {/* petal clusters with centres, bark knots, wish-tag calligraphy */}
      {[[6.5, 4.5], [10.5, 3.5], [14.5, 6.5], [8.5, 7.5], [12.5, 9.5]].map(([fx = 0, fy = 0]) => (
        <g key={`${fx}-${fy}`}>
          <circle cx={fx - 0.45} cy={fy} r={0.52} fill="#ffc2d4" opacity={0.95} />
          <circle cx={fx + 0.45} cy={fy} r={0.52} fill="#ffb3c8" opacity={0.95} />
          <circle cx={fx} cy={fy - 0.42} r={0.52} fill="#ffe3ec" />
          <circle cx={fx} cy={fy + 0.12} r={0.3} fill="#ffd166" />
        </g>
      ))}
      <ellipse cx={9.75} cy={15.6} rx={0.42} ry={0.62} fill="#5d3820" opacity={0.72} />
      <R x={9.35} y={17.4} w={0.3} h={1.5} fill="#96603a" opacity={0.8} />
      {[[4, 13.7], [15, 12.7], [7, 15.7]].map(([tx = 0, ty = 0]) => (
        <R key={`${tx}-${ty}`} x={tx - 0.55} y={ty} w={1.1} h={0.3} fill="#ffe9a8" opacity={0.9} />
      ))}
      {[4.6, 8.2, 12.6, 15.8].map((px, i) => (
        <ellipse key={px} cx={px} cy={22.55 + (i % 2) * 0.35} rx={0.62} ry={0.3} fill="#ffc2d4" opacity={0.82} />
      ))}
    </svg>
  );
}

function PixelFountain({ size = 56 }: { size?: number }) {
  return (
    <svg viewBox="0 0 22 20" width={size} height={(size * 20) / 22} aria-hidden="true" className="drop-shadow-[0_2px_3px_rgba(90,50,70,0.18)]">
      {/* water arcs */}
      <R x={10} y={0} w={2} h={2} fill="#aee3ff" />
      <R x={7} y={1} w={2} h={1} fill="#aee3ff" />
      <R x={13} y={1} w={2} h={1} fill="#aee3ff" />
      <R x={5} y={3} w={2} h={2} fill="#7fcdf5" />
      <R x={15} y={3} w={2} h={2} fill="#7fcdf5" />
      <R x={4} y={6} w={1} h={3} fill="#7fcdf5" opacity={0.8} />
      <R x={17} y={6} w={1} h={3} fill="#7fcdf5" opacity={0.8} />
      {/* top bowl + stem */}
      <R x={8} y={3} w={6} h={2} fill="#cfd8e3" />
      <R x={8} y={3} w={6} h={1} fill="#eef4fb" />
      <R x={10} y={5} w={2} h={5} fill="#aebccb" />
      <R x={10} y={5} w={1} h={5} fill="#d7e2ee" />
      {/* basin with water, rim highlight, stone shading */}
      <R x={2} y={10} w={18} h={2} fill="#cfd8e3" />
      <R x={3} y={10} w={16} h={1} fill="#8fd8ff" />
      <R x={5} y={10} w={3} h={1} fill="#ffffff" opacity={0.8} />
      <R x={14} y={10} w={2} h={1} fill="#ffffff" opacity={0.6} />
      <R x={3} y={12} w={16} h={4} fill="#aebccb" />
      <R x={3} y={12} w={4} h={4} fill="#c3d2e2" />
      <R x={16} y={12} w={3} h={4} fill="#8fa2b5" />
      <R x={6} y={14} w={2} h={1} fill="#8fa2b5" />
      <R x={13} y={13} w={2} h={1} fill="#8fa2b5" />
      {/* heart coin + base */}
      <R x={10} y={13} w={2} h={2} fill="#ff5d8f" />
      <R x={5} y={16} w={12} h={2} fill="#8fa2b5" />
      <R x={5} y={16} w={12} h={1} fill="#aebccb" />
      <R x={8} y={18} w={6} h={1} fill="#77879a" />
      {/* droplet sparkle, basin ripples, stone veining */}
      {[[6.4, 2.2], [10.6, 0.7], [14.8, 2.4], [4.7, 5.2], [16.8, 5.4]].map(([dx = 0, dy = 0]) => (
        <g key={`${dx}-${dy}`} fill="#ffffff">
          <R x={dx} y={dy} w={0.3} h={0.95} fill="#ffffff" opacity={0.92} />
          <R x={dx - 0.33} y={dy + 0.33} w={0.95} h={0.3} fill="#ffffff" opacity={0.92} />
        </g>
      ))}
      <ellipse cx={7.4} cy={10.55} rx={1.7} ry={0.3} fill="none" stroke="#ffffff" strokeWidth={0.3} opacity={0.72} />
      <ellipse cx={14.8} cy={10.55} rx={1.35} ry={0.26} fill="none" stroke="#ffffff" strokeWidth={0.28} opacity={0.6} />
      {[[4.6, 13.4], [8.2, 14.7], [14.6, 14.2], [17.2, 13.1]].map(([sx = 0, sy = 0]) => (
        <R key={`${sx}-${sy}`} x={sx} y={sy} w={1.25} h={0.3} fill="#77879a" opacity={0.5} />
      ))}
      <R x={10.35} y={13.3} w={0.42} h={0.42} fill="#ffffff" opacity={0.82} />
    </svg>
  );
}

function PixelStatue({ size = 44 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 24" width={size} height={(size * 24) / 16} aria-hidden="true" className="drop-shadow-[0_2px_3px_rgba(90,50,70,0.18)]">
      {/* halo + head + beard */}
      <R x={4} y={0} w={8} h={1} fill="#ffd166" opacity={0.85} />
      <R x={5} y={1} w={6} h={5} fill="#e8c39e" />
      <R x={5} y={1} w={6} h={2} fill="#f4f4f4" />
      <R x={6} y={4} w={1} h={1} fill="#3a2430" />
      <R x={9} y={4} w={1} h={1} fill="#3a2430" />
      <R x={5} y={5} w={6} h={3} fill="#f4f4f4" />
      <R x={7} y={7} w={2} h={2} fill="#e2e2e2" />
      {/* red robe with gold trim + sash */}
      <R x={4} y={8} w={8} h={9} fill="#c2183a" />
      <R x={4} y={8} w={2} h={9} fill="#e63950" />
      <R x={10} y={8} w={2} h={9} fill="#8e1230" />
      <R x={7} y={8} w={2} h={9} fill="#ffd166" />
      <R x={4} y={12} w={8} h={1} fill="#ffd166" opacity={0.8} />
      {/* staff with red thread + book */}
      <R x={13} y={4} w={1} h={14} fill="#7a4a2b" />
      <R x={12} y={3} w={3} h={2} fill="#ff5d8f" />
      <R x={1} y={11} w={3} h={4} fill="#fff6d9" />
      <R x={1} y={11} w={3} h={1} fill="#d6336c" />
      <R x={2} y={13} w={1} h={1} fill="#c94f6d" />
      {/* stone pedestal */}
      <R x={3} y={17} w={10} h={2} fill="#aebccb" />
      <R x={3} y={17} w={10} h={1} fill="#d7e2ee" />
      <R x={4} y={19} w={8} h={4} fill="#8fa2b5" />
      <R x={4} y={19} w={2} h={4} fill="#aebccb" />
      <R x={7} y={20} w={2} h={2} fill="#e63950" />
      {/* beard strands, robe brocade, book text, pedestal carving */}
      {[5.7, 7.1, 8.5, 9.9].map((bx) => (
        <R key={bx} x={bx} y={5.45} w={0.3} h={2.15} fill="#c9c9c9" opacity={0.72} />
      ))}
      {[[5.1, 10.2], [9.9, 10.6], [5.4, 14.4], [9.7, 15]].map(([rx = 0, ry = 0]) => (
        <g key={`${rx}-${ry}`} fill="#ffd166" opacity={0.72}>
          <R x={rx} y={ry} w={0.72} h={0.3} fill="#ffd166" />
          <R x={rx + 0.21} y={ry - 0.21} w={0.3} h={0.72} fill="#ffd166" />
        </g>
      ))}
      {[12.35, 13.25].map((ly) => (
        <R key={ly} x={1.55} y={ly} w={1.9} h={0.3} fill="#c9a0b4" opacity={0.82} />
      ))}
      <R x={12.35} y={3.3} w={0.42} h={0.42} fill="#ffffff" opacity={0.85} />
      <ellipse cx={8} cy={21} rx={1.55} ry={1.15} fill="none" stroke="#d7e2ee" strokeWidth={0.34} opacity={0.72} />
    </svg>
  );
}

function PixelTeapot({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 14 10" width={size} height={(size * 10) / 14} aria-hidden="true" className="drop-shadow-[0_2px_3px_rgba(90,50,70,0.18)]">
      <R x={6} y={0} w={2} h={1} fill="#d6336c" />
      <R x={4} y={1} w={6} h={1} fill="#ff8fae" />
      <R x={3} y={2} w={8} h={5} fill="#ff5d8f" />
      <R x={3} y={2} w={2} h={5} fill="#ff9eb5" />
      <R x={9} y={2} w={2} h={5} fill="#d6336c" />
      <R x={6} y={4} w={2} h={2} fill="#ffffff" opacity={0.85} />
      <R x={1} y={3} w={2} h={2} fill="#d6336c" />
      <R x={11} y={2} w={2} h={4} fill="#d6336c" />
      <R x={4} y={7} w={6} h={1} fill="#b02a57" />
      <R x={2} y={8} w={10} h={1} fill="#a9713f" />
      {/* porcelain glaze: floral sprig, rim light, spout shine */}
      <circle cx={5.35} cy={4.55} r={0.52} fill="#ffc2d4" />
      <circle cx={6.45} cy={4.55} r={0.52} fill="#ffc2d4" />
      <circle cx={5.9} cy={4.05} r={0.52} fill="#ffe3ec" />
      <circle cx={5.9} cy={4.62} r={0.32} fill="#ffd166" />
      <R x={7.65} y={5.45} w={1.15} h={0.3} fill="#7fb8a4" opacity={0.85} />
      <R x={3.45} y={2.45} w={1.25} h={0.34} fill="#ffffff" opacity={0.72} />
      <R x={1.35} y={3.3} w={0.65} h={0.3} fill="#ffffff" opacity={0.55} />
      <R x={11.35} y={2.45} w={0.34} h={2.7} fill="#ffffff" opacity={0.42} />
    </svg>
  );
}

function Heart({ size = 16, color = "#e75480" }: { size?: number; color?: string }) {
  return (
    <svg viewBox="0 0 24 22" width={size} height={(size * 22) / 24} aria-hidden className="inline-block drop-shadow-[0_2px_3px_rgba(196,61,104,0.35)]">
      <path
        d="M12 20.4C7.2 16.7 2.6 13.2 2.6 8.7 2.6 5.6 5 3.4 7.9 3.4c1.7 0 3.2.8 4.1 2.1.9-1.3 2.4-2.1 4.1-2.1 2.9 0 5.3 2.2 5.3 5.3 0 4.5-4.6 8-9.4 11.7Z"
        fill={color}
      />
      {/* painted shading: warm shade low-right, glossy lobes */}
      <path d="M12 20.4C15.8 17.4 19.6 14.4 20.9 11.2c-.4 4-4.7 7.1-8.9 9.2Z" fill="#50303f" opacity={0.16} />
      <ellipse cx={7.4} cy={7.2} rx={2.5} ry={1.55} fill="#ffffff" opacity={0.62} transform="rotate(-24 7.4 7.2)" />
      <ellipse cx={16.2} cy={6.7} rx={1.55} ry={1} fill="#ffffff" opacity={0.34} transform="rotate(20 16.2 6.7)" />
    </svg>
  );
}

// Out-of-focus blossom branch framing a scene corner (depth cue).
function ForegroundBranch({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 120 92"
      className="foreground-branch h-full w-full"
      style={flip ? { transform: "scaleX(-1)" } : undefined}
      aria-hidden
    >
      <path d="M-4 88 C26 72 44 52 58 28 C66 14 78 4 96 -4" fill="none" stroke="#6b4a3a" strokeWidth={5} strokeLinecap="round" opacity={0.72} />
      <path d="M30 64 C44 62 56 54 66 42" fill="none" stroke="#6b4a3a" strokeWidth={3.4} strokeLinecap="round" opacity={0.62} />
      <path d="M48 44 C58 46 68 42 78 34" fill="none" stroke="#6b4a3a" strokeWidth={2.8} strokeLinecap="round" opacity={0.55} />
      {[
        [22, 72, 13], [40, 56, 16], [58, 38, 14], [74, 22, 12], [66, 48, 10],
        [84, 36, 9], [50, 66, 9], [92, 12, 10], [34, 80, 9],
      ].map(([cx = 0, cy = 0, r = 8], i) => (
        <g key={i}>
          <circle cx={cx} cy={cy} r={r} fill={i % 3 === 0 ? "#f3b8c9" : i % 3 === 1 ? "#f7ccd9" : "#e79bb2"} opacity={0.78} />
          <circle cx={cx - r * 0.32} cy={cy - r * 0.3} r={r * 0.42} fill="#fff0f5" opacity={0.75} />
          <circle cx={cx + r * 0.18} cy={cy + r * 0.12} r={r * 0.2} fill="#d9a441" opacity={0.65} />
        </g>
      ))}
      {[[16, 58], [70, 58], [88, 24]].map(([cx = 0, cy = 0], i) => (
        <path
          key={`leaf-${i}`}
          d={`M${cx} ${cy} q14 -10 24 -4 q-8 12 -24 4Z`}
          fill="#8bac94"
          opacity={0.62}
        />
      ))}
    </svg>
  );
}

// ---------- Scene ----------

const WALLS = ["#f7dde4", "#f6e3cf", "#dfe9dc", "#e4def2", "#f6e8c8"];
// Per-level interior palette: wainscot, sofa, rug — the shop visibly
// gets plusher as it levels up.
const LEVEL_ACCENTS = [
  { wainscot: "#ecc3cd", sofa: "#df93a6", sofaDark: "#c4748c", rug: "#f7dde4", rugRing: "#b95c78" },
  { wainscot: "#eccfae", sofa: "#d9a468", sofaDark: "#ba8448", rug: "#f6e8d2", rugRing: "#c48a4a" },
  { wainscot: "#c2d6ba", sofa: "#82ab8a", sofaDark: "#64896d", rug: "#e4efe0", rugRing: "#6d9477" },
  { wainscot: "#cdc2e8", sofa: "#9788c4", sofaDark: "#7a6cae", rug: "#e9e4f6", rugRing: "#8574b8" },
  { wainscot: "#e6cb8e", sofa: "#b84a42", sofaDark: "#963832", rug: "#f6e8c8", rugRing: "#a83e36" },
];
// Shop-front door palette per level: plain warm pine at the street
// corner, vermilion-and-gold by the time it's the 月老殿.
const DOOR_STYLES = [
  { frame: "#8a5a33", leaf: "linear-gradient(180deg,#c98d54,#a9713f 55%,#96603a)", panel: "#8a5a33", trim: "#e8c39e", plaque: "linear-gradient(180deg,#a9713f,#7a4a2b)", plaqueText: "#ffe9c4", sign: "姻缘小店" },
  { frame: "#6f4a3a", leaf: "linear-gradient(180deg,#b07a5e,#96604a 55%,#7d4f3c)", panel: "#6f4a3a", trim: "#f2c9d4", plaque: "linear-gradient(180deg,#c94f6d,#a03a56)", plaqueText: "#ffe9f1", sign: "温馨小屋" },
  { frame: "#4e6b5e", leaf: "linear-gradient(180deg,#7fa893,#5f8a74 55%,#4e7562)", panel: "#466354", trim: "#ffd166", plaque: "linear-gradient(180deg,#4e7562,#3a5a4b)", plaqueText: "#ffe9a8", sign: "红娘工作室" },
  { frame: "#7a1f1f", leaf: "linear-gradient(180deg,#c0392b,#a52a2a 55%,#8e2121)", panel: "#7a1f1f", trim: "#ffd166", plaque: "linear-gradient(180deg,#d64545,#962020)", plaqueText: "#ffe9a8", sign: "金牌介绍所" },
  { frame: "#6d1414", leaf: "linear-gradient(180deg,#d64545,#b02a2a 55%,#8e1b1b)", panel: "#7a1f1f", trim: "#ffd166", plaque: "linear-gradient(180deg,#e75454,#a52a2a)", plaqueText: "#fff3c4", sign: "月老殿" },
];
const ACTIVITIES = ["☕", "📱", "🍰", "💬", "🍵", "📖", "🎧", "💤", "🌸", "🧋"];
// Places clients stroll to on purpose (window, banner wall, plant corner…).
const POIS: { x: number; y: number; act: string }[] = [
  { x: 19, y: 30, act: "🌸" },
  { x: 76, y: 38, act: "🚩" },
  { x: 16, y: 14, act: "🌿" },
  { x: 68, y: 12, act: "☕" },
  { x: 44, y: 42, act: "📖" },
];
const CAT_ID = "__cat__";
const TABLE_SPOTS: [number, number][] = [
  [36, 18],
  [56, 18],
];

// --- Wander engine -------------------------------------------------------
// Each client (and the cat) is an agent with its own stroll/idle rhythm:
// amble slowly to a nearby spot with inertia, pause to do something, repeat.
// Agents live at module scope so switching tabs doesn't reset everyone, and
// clients who arrive mid-session walk in through the door. Positions are
// written straight to the DOM from a rAF loop — no React re-render per frame.
type Agent = {
  id: string;
  x: number; // left, %
  y: number; // bottom, px
  vx: number; // px/s
  vy: number;
  tx: number; // target left, %
  ty: number; // target bottom, px
  mode: "idle" | "walk";
  timer: number; // seconds left idling (or waiting at the door)
  speed: number; // personal stroll speed, px/s
  facing: 1 | -1;
  phase: number; // walk-cycle phase
  seed: number;
  homeX: number;
  activity: string;
  bubbleOn: boolean;
  bubbleTimer: number;
  shownBubble: string;
  hop: number; // seconds of hop left
  burst: number; // cat zoomies timer
  sit: boolean;
  atTable: boolean;
  forcedBubble: string | null;
  forcedTimer: number;
  entering: boolean; // walking in through the shop door
  leaving: boolean; // walking out through the shop door (ghost render)
  bellRung: boolean;
  doorPause: number; // seconds paused in the doorway (the visible beat)
  doorPaused: boolean; // doorway pause already taken
  turnTimer: number; // sustained-direction timer before flipping facing
  pendingFacing: 1 | -1;
};

const sceneAgents = new Map<string, Agent>();
let sceneBooted = false;

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const pickOf = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)] ?? arr[0]!;

function makeAgent(id: string, homeX: number, entering: boolean, delay: number): Agent {
  const isCat = id === CAT_ID;
  return {
    id,
    // New arrivals start off-stage left, behind the door, and push it open.
    x: entering ? -8 - delay * 2.5 : homeX + rand(-3, 3),
    y: entering ? 8 : rand(5, 34),
    vx: 0,
    vy: 0,
    tx: homeX,
    ty: entering ? 8 : rand(5, 30),
    mode: "idle",
    timer: entering ? delay : rand(0.5, 4),
    speed: isCat ? rand(15, 22) : rand(20, 30),
    facing: Math.random() < 0.5 ? 1 : -1,
    phase: rand(0, Math.PI * 2),
    seed: rand(0, Math.PI * 2),
    homeX,
    activity: isCat ? "💤" : pickOf(ACTIVITIES),
    bubbleOn: false,
    bubbleTimer: rand(0.4, 2.4),
    shownBubble: "",
    hop: 0,
    burst: 0,
    sit: false,
    atTable: false,
    forcedBubble: null,
    forcedTimer: 0,
    entering,
    leaving: false,
    bellRung: false,
    doorPause: 0,
    doorPaused: false,
    turnTimer: 0,
    pendingFacing: 1,
  };
}

// Last-seen snapshot per client, so someone who just left the roster
// (matched, or patience ran out) can still be rendered walking out.
const lastClientSnap = new Map<string, Client>();
let pendingGhosts: Client[] = [];

function syncAgents(clients: Client[], hasCat: boolean, reduced: boolean): void {
  const wanted = new Set(clients.map((c) => c.id));
  if (hasCat) wanted.add(CAT_ID);
  const departed = [...sceneAgents.keys()].filter(
    (id) => !wanted.has(id) && id !== CAT_ID && !sceneAgents.get(id)?.leaving,
  );
  // One or two departures walk out through the door as ghosts; a mass
  // departure is a reset / fresh save, so just clear them.
  const ghostly = !reduced && sceneBooted && departed.length > 0 && departed.length <= 2;
  for (const id of [...sceneAgents.keys()]) {
    if (wanted.has(id)) continue;
    const a = sceneAgents.get(id);
    const snap = lastClientSnap.get(id);
    if (ghostly && a && snap && id !== CAT_ID) {
      a.leaving = true;
      a.entering = false;
      a.atTable = false;
      a.mode = "idle";
      a.timer = 1.1; // a beat to say goodbye, then head for the door
      a.bellRung = false;
      a.doorPause = 0;
      a.doorPaused = false;
      a.forcedBubble = "👋";
      a.forcedTimer = 1.6;
      pendingGhosts.push(snap);
    } else {
      sceneAgents.delete(id);
    }
  }
  for (const c of clients) lastClientSnap.set(c.id, c);
  const firstBoot = !sceneBooted;
  sceneBooted = true;
  let entering = 0;
  clients.forEach((c, i) => {
    if (sceneAgents.has(c.id)) return;
    let homeX: number;
    if (firstBoot) {
      const n = Math.max(clients.length, 1);
      homeX = 15 + (68 / n) * (i + 0.5);
    } else {
      // New arrival: claim the least crowded stretch of shop.
      const homes = [17, 27, 37, 47, 57, 67, 76];
      const taken = [...sceneAgents.values()].map((a) => a.homeX);
      homeX = homes.reduce((best, h) => {
        const gap = Math.min(...taken.map((t) => Math.abs(t - h)), 99);
        const bestGap = Math.min(...taken.map((t) => Math.abs(t - best)), 99);
        return gap > bestGap ? h : best;
      }, homes[0]!);
    }
    sceneAgents.set(c.id, makeAgent(c.id, homeX, !firstBoot && !reduced, entering * 1.7));
    entering += 1;
  });
  if (hasCat && !sceneAgents.has(CAT_ID)) {
    sceneAgents.set(CAT_ID, makeAgent(CAT_ID, 50, false, 0));
  }
}

function idleDuration(a: Agent): number {
  if (a.id === CAT_ID) return rand(3.5, 9);
  if (a.sit) return rand(6, 11);
  // Sometimes just a breath mid-stroll, sometimes settle into an activity.
  return Math.random() < 0.2 ? rand(1.0, 2.2) : rand(3.4, 8.5);
}

function chooseTarget(a: Agent, maxX: number, pairAtTable: boolean, level: number, minDx = 8): void {
  a.sit = false;
  const others = [...sceneAgents.values()].filter((o) => o.id !== a.id);
  const clearOfOthers = (x: number, y: number) =>
    others.every((o) => Math.abs(o.tx - x) > minDx || Math.abs(o.ty - y) > 22);
  const outOfTable = (x: number, y: number) =>
    !pairAtTable || x < 27 || x > 67 || y > 40;

  let best: { x: number; y: number; act?: string; sit?: boolean } | null = null;
  for (let tries = 0; tries < 7; tries++) {
    let cand: { x: number; y: number; act?: string; sit?: boolean };
    const roll = Math.random();
    if (a.id === CAT_ID) {
      // The cat mostly pads around, occasionally shadows a client.
      const host = others.length && roll < 0.25 ? pickOf(others) : null;
      cand = host
        ? { x: host.x + rand(-9, 9), y: Math.max(3, host.y - rand(0, 8)) }
        : { x: rand(2, maxX), y: rand(3, 32) };
    } else if (roll < 0.16) {
      const poi = pickOf(POIS);
      cand = { x: poi.x + rand(-3, 3), y: poi.y + rand(-3, 3), act: poi.act };
    } else if (roll < 0.26 && level >= 3) {
      cand = { x: rand(78, 84), y: 25, act: "☕", sit: true }; // sofa corner
    } else {
      cand = {
        x: a.homeX + rand(-17, 17),
        y: 4 + Math.pow(Math.random(), 1.35) * 36,
      };
    }
    cand.x = Math.min(Math.max(cand.x, 11), maxX); // keep the doorway clear
    cand.y = Math.min(Math.max(cand.y, 3), 46);
    if (!outOfTable(cand.x, cand.y)) {
      cand.x = cand.x < 47 ? rand(4, 22) : rand(70, maxX);
    }
    best = cand;
    if (clearOfOthers(cand.x, cand.y)) break;
  }
  if (!best) return;
  a.tx = best.x;
  a.ty = best.y;
  a.sit = !!best.sit;
  if (best.act) a.activity = best.act;
}

function Scene({
  state,
  selected,
  hintIds,
  onPick,
  soundOn,
}: {
  state: GameState;
  selected: string[];
  hintIds: string[];
  onPick: (id: string) => void;
  soundOn: boolean;
}) {
  const lvl = levelInfo(state.level);
  const season = seasonOf(state.day);
  const festival = festivalOf(state.day);
  const tod = timeOfDay(state.day);
  const banners = state.stats.married + state.stats.babies;
  const [reduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useMemo(() => syncAgents(state.clients, state.hasCat, reduced), [state.clients, state.hasCat, reduced]);
  // Departed clients still walking out through the door.
  const [ghosts, setGhosts] = useState<Client[]>([]);
  useEffect(() => {
    if (pendingGhosts.length === 0) return;
    const fresh = pendingGhosts;
    pendingGhosts = [];
    setGhosts((g) => [...g.filter((c) => !fresh.some((f) => f.id === c.id)), ...fresh]);
  }, [state.clients]);

  const wrapRef = useRef<HTMLDivElement>(null);
  const elRefs = useRef(new Map<string, HTMLElement>());
  const flipRefs = useRef(new Map<string, HTMLElement>());
  const bobRefs = useRef(new Map<string, HTMLElement>());
  const bubbleRefs = useRef(new Map<string, HTMLElement>());
  const shadowRefs = useRef(new Map<string, HTMLElement>());
  const threadPathRef = useRef<SVGPathElement>(null);
  const threadGlowRef = useRef<SVGPathElement>(null);
  const threadCoreRef = useRef<SVGPathElement>(null);
  const threadDotARef = useRef<SVGCircleElement>(null);
  const threadDotBRef = useRef<SVGCircleElement>(null);
  const doorLeafRef = useRef<HTMLDivElement>(null);
  const doorLightRef = useRef<HTMLDivElement>(null);
  const doorBellRef = useRef<HTMLSpanElement>(null);
  const doorSignRef = useRef<HTMLSpanElement>(null);
  const doorOpenRef = useRef(0);
  const bellSwingRef = useRef(0);
  const refInto =
    (map: Map<string, HTMLElement>, id: string) =>
    (el: HTMLElement | null): void => {
      if (el) map.set(id, el);
      else map.delete(id);
    };

  const liveRef = useRef({ selected, clients: state.clients, level: state.level, soundOn });
  useEffect(() => {
    liveRef.current = { selected, clients: state.clients, level: state.level, soundOn };
  });

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const width = wrapRef.current?.clientWidth ?? 0;
      // A frame measured while the scene is unmounting / hidden has
      // width 0; dividing by it turned idle agents' positions NaN
      // and stacked them at the right edge forever. Skip those
      // frames, and heal any agent already poisoned that way.
      if (width < 40) {
        raf = requestAnimationFrame(step);
        return;
      }
      for (const a of sceneAgents.values()) {
        if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) {
          a.x = a.homeX;
          a.y = 10;
          a.tx = a.homeX;
          a.ty = 10;
          a.vx = 0;
          a.vy = 0;
          a.mode = "idle";
          a.timer = rand(0.4, 2);
        }
        if (!Number.isFinite(a.vx)) a.vx = 0;
        if (!Number.isFinite(a.vy)) a.vy = 0;
      }
      const maxX = Math.max(58, 100 - (64 / width) * 100);
      const live = liveRef.current;
      const pairAtTable = live.selected.length === 2;
      const patienceOf = new Map(live.clients.map((c) => [c.id, c.patience]));

      // Soft separation: nobody stands inside anybody else. The selected
      // pair keeps their table spots; bystanders (and the cat) give way.
      // Spacing in % must scale with the scene width: 6.5% is 66px on a
      // desktop but only 25px on a phone, where avatars are ~48px wide
      // and name plates would stack on top of each other.
      const minDx = Math.min(15, Math.max(7, (56 / width) * 100));
      const agents = [...sceneAgents.values()];
      for (let i = 0; i < agents.length; i++) {
        for (let j = i + 1; j < agents.length; j++) {
          const a = agents[i]!;
          const b = agents[j]!;
          if (a.entering || a.leaving || b.entering || b.leaving) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          if (Math.abs(dx) >= minDx || Math.abs(dy) >= 30) continue;
          const push = (minDx - Math.abs(dx)) * 0.09;
          const dir = dx >= 0 ? 1 : -1;
          const aSeated = pairAtTable && live.selected.includes(a.id);
          const bSeated = pairAtTable && live.selected.includes(b.id);
          if (!aSeated) a.x = Math.min(Math.max(a.x - dir * push * (bSeated ? 2 : 1), 9), maxX);
          if (!bSeated) b.x = Math.min(Math.max(b.x + dir * push * (aSeated ? 2 : 1), 9), maxX);
        }
      }

      for (const a of sceneAgents.values()) {
        const isCat = a.id === CAT_ID;
        const selIdx = live.selected.indexOf(a.id);
        const isSel = selIdx >= 0 && pairAtTable;

        if (a.hop > 0) a.hop = Math.max(0, a.hop - dt);
        if (a.burst > 0) a.burst = Math.max(0, a.burst - dt);
        if (a.forcedTimer > 0) {
          a.forcedTimer -= dt;
          if (a.forcedTimer <= 0) a.forcedBubble = null;
        }

        // --- decide where to be ---
        const doorClearX = (72 / width) * 100; // just inside the door leaf
        if (a.leaving) {
          if (a.timer > 0) {
            a.timer -= dt;
            a.mode = "idle";
          } else if (!a.doorPaused && a.x < doorClearX - 1) {
            // Pause in the doorway, wave, then step out — the beat that
            // makes the door opening actually visible.
            a.doorPaused = true;
            a.doorPause = 1.0;
            a.forcedBubble = "👋";
            a.forcedTimer = 1.3;
            a.mode = "idle";
          } else if (a.doorPause > 0) {
            a.doorPause -= dt;
            a.mode = "idle";
          } else {
            a.tx = -10;
            a.ty = 8;
            a.mode = "walk";
          }
        } else if (a.entering) {
          if (a.timer > 0) {
            a.timer -= dt; // waiting outside for their turn at the door
            a.mode = "idle";
          } else if (!a.doorPaused && a.x > -1.5) {
            // Just pushed the door open: stop in the doorway, look
            // around the shop, then walk in.
            a.doorPaused = true;
            a.doorPause = 1.1;
            a.forcedBubble = "👀";
            a.forcedTimer = 1.3;
            a.mode = "idle";
          } else if (a.doorPause > 0) {
            a.doorPause -= dt;
            a.mode = "idle";
          } else {
            a.tx = doorClearX + 7 + Math.abs(Math.sin(a.seed)) * 4;
            a.ty = 8;
            a.mode = "walk";
          }
        } else if (isSel) {
          const spot = TABLE_SPOTS[selIdx] ?? TABLE_SPOTS[0]!;
          // Route via the front lane (y≈8) so nobody cuts through the
          // date table, sofa or fountain to reach their seat.
          const crossesTable = (a.x - 46.5) * (spot[0] - 46.5) < 0;
          if (crossesTable && a.y > 11) {
            a.tx = a.x;
            a.ty = 8;
          } else if (Math.abs(a.x - spot[0]) > 9 && a.y > 15) {
            a.tx = spot[0];
            a.ty = 9;
          } else {
            a.tx = spot[0];
            a.ty = spot[1];
          }
          a.atTable = true;
          a.sit = false;
          a.mode = "walk";
        } else if (a.atTable) {
          // Just deselected: linger a beat, then drift back into the shop.
          a.atTable = false;
          a.mode = "idle";
          a.timer = rand(0.3, 0.9);
        } else if (
          !isCat &&
          pairAtTable &&
          ((a.tx > 27 && a.tx < 67 && a.ty < 40) ||
            (a.mode === "walk" && a.x > 32 && a.x < 62 && a.y < 28))
        ) {
          // Bystanders give the couple at the table some privacy.
          a.tx = a.x < 47 ? rand(4, 20) : rand(70, maxX);
          a.ty = rand(6, 32);
          a.sit = false;
          a.mode = "walk";
        } else if (a.mode === "idle") {
          const crowdingTable =
            pairAtTable && !isCat && a.x > 27 && a.x < 67 && a.y < 40;
          a.timer -= dt;
          if (crowdingTable || a.timer <= 0) {
            chooseTarget(a, maxX, pairAtTable, live.level, minDx);
            a.mode = "walk";
            a.bubbleOn = false;
          }
        }

        // --- move with inertia, easing into the stop ---
        const dxPx = ((a.tx - a.x) / 100) * width;
        const dyPx = a.ty - a.y;
        const dist = Math.hypot(dxPx, dyPx);
        let dvx = 0;
        let dvy = 0;
        if (a.mode === "walk" && dist > 0.5) {
          const pace = a.speed * (isSel ? 1.32 : 1) * (a.burst > 0 ? 2.0 : 1) * (a.entering || a.leaving ? 1.05 : 1);
          const approach = Math.min(1, Math.max(0.2, dist / 64));
          dvx = (dxPx / dist) * pace * approach;
          dvy = (dyPx / dist) * pace * approach * 0.55; // depth moves slower
        }
        const k = 1 - Math.exp(-dt * 2.6);
        a.vx += (dvx - a.vx) * k;
        a.vy += (dvy - a.vy) * k;
        a.x = Math.min(Math.max(a.x + ((a.vx * dt) / width) * 100, a.entering || a.leaving ? -11 : 8), maxX);
        a.y = Math.min(Math.max(a.y + a.vy * dt, 2), 48);
        const speedNow = Math.hypot(a.vx, a.vy);
        const walking = speedNow > 5;
        // Facing flips only after the new direction is sustained a
        // beat, so turns read as a person turning, not a sprite snap.
        const wantFacing: 1 | -1 | 0 = a.vx > 7 ? 1 : a.vx < -7 ? -1 : 0;
        if (wantFacing !== 0 && wantFacing !== a.facing) {
          if (a.pendingFacing !== wantFacing) {
            a.pendingFacing = wantFacing;
            a.turnTimer = 0;
          }
          a.turnTimer += dt;
          if (a.turnTimer > 0.14) {
            a.facing = wantFacing;
            a.turnTimer = 0;
          }
        } else {
          a.turnTimer = 0;
        }
        if (walking) a.phase += dt * 6.3 * Math.min(1.5, Math.max(0.4, speedNow / 28));

        if (a.mode === "walk" && dist < 4 && speedNow < 16 && !isSel && !a.leaving) {
          if (a.entering) a.entering = false; // they're in — door can close
          a.mode = "idle";
          a.timer = idleDuration(a);
          a.bubbleTimer = rand(0.3, 1.1);
          a.bubbleOn = false;
          if (!isCat && Math.random() < 0.55) a.activity = pickOf(ACTIVITIES);
          if (isCat) a.activity = Math.random() < 0.45 ? "💤" : "🐾";
        }
        const settledAtTable = isSel && dist < 5 && speedNow < 10;
        if (settledAtTable) { a.facing = selIdx === 0 ? 1 : -1; a.pendingFacing = a.facing; }

        // --- activity bubble rhythm (only while idling) ---
        if (!isSel && !a.entering && !a.leaving && a.mode === "idle" && !a.forcedBubble) {
          a.bubbleTimer -= dt;
          if (a.bubbleTimer <= 0) {
            a.bubbleOn = !a.bubbleOn;
            if (a.bubbleOn) {
              a.bubbleTimer = rand(2, 2.9);
              const lowPatience = (patienceOf.get(a.id) ?? 99) <= 5;
              if (lowPatience && Math.random() < 0.65) a.activity = "⏳";
              else if (Math.random() < 0.4) a.activity = isCat ? a.activity : pickOf(ACTIVITIES);
              if (Math.random() < 0.22) a.facing = a.facing === 1 ? -1 : 1; // look around
            } else {
              a.bubbleTimer = rand(1.6, 4.6);
            }
          }
        } else if (a.mode === "walk") {
          a.bubbleOn = false;
        }

        // --- paint ---
        const el = elRefs.current.get(a.id);
        if (!el) continue;
        el.style.left = `${a.x}%`;
        el.style.bottom = `${a.y}px`;
        el.style.zIndex = String(isSel ? 40 : 20 - Math.round(a.y / 6));

        const flip = flipRefs.current.get(a.id);
        if (flip && flip.dataset.f !== String(a.facing)) {
          flip.dataset.f = String(a.facing);
          flip.style.transform = `scaleX(${a.facing})`;
        }

        const bobEl = bobRefs.current.get(a.id);
        if (bobEl) {
          const walkingFlag = walking && !isCat ? "1" : "0";
          if (bobEl.dataset.walking !== walkingFlag) bobEl.dataset.walking = walkingFlag;
          const depth = 1 - ((a.y - 2) / 50) * 0.13;
          const hopY = a.hop > 0 ? Math.sin((1 - a.hop / 0.45) * Math.PI) * 8 : 0;
          let bobY: number;
          let sway: number;
          let squash = 1;
          if (walking) {
            bobY = -Math.abs(Math.sin(a.phase)) * (isCat ? 1.4 : 2.4);
            sway = Math.sin(a.phase) * (isCat ? 1 : 2.1);
          } else if (settledAtTable) {
            bobY = Math.sin(t * 2.1 + a.seed) * 0.8;
            sway = a.facing * 1.6 + Math.sin(t * 1.4 + a.seed) * 0.5;
          } else {
            bobY = Math.sin(t * 1.7 + a.seed) * 0.7; // breathing
            sway = Math.sin(t * 0.9 + a.seed) * 0.6;
            if (a.sit || (isCat && a.activity === "💤")) {
              bobY += isCat ? 2 : 6;
              squash = 0.94;
            }
          }
          bobEl.style.transform =
            `translateY(${(bobY - hopY).toFixed(2)}px) rotate(${sway.toFixed(2)}deg) ` +
            `scale(${depth.toFixed(3)}, ${(depth * squash).toFixed(3)})`;
          const shadow = shadowRefs.current.get(a.id);
          if (shadow) {
            const lift = Math.min(1, (Math.abs(bobY) + hopY) / 8);
            shadow.style.transform = `scaleX(${(1 - lift * 0.25).toFixed(3)})`;
            shadow.style.opacity = String(0.85 - lift * 0.35);
          }
        }

        const bubble = bubbleRefs.current.get(a.id);
        if (bubble) {
          const text = a.forcedBubble ?? a.activity;
          const show = !!a.forcedBubble || (a.bubbleOn && a.mode === "idle" && !isSel);
          if (show && a.shownBubble !== text) {
            a.shownBubble = text;
            bubble.textContent = text;
            bubble.style.animation = "none";
            void bubble.offsetWidth; // restart the pop
            bubble.style.animation = "";
          }
          if (!show) a.shownBubble = "";
          bubble.style.opacity = show ? "1" : "0";
        }
      }

      // --- the shop door: swings open for arrivals/departures, bell
      // rings as they cross the threshold, street light spills in ---
      const doorClearNow = (72 / width) * 100;
      let doorTarget = 0;
      const finishedGhosts: string[] = [];
      for (const a of sceneAgents.values()) {
        // Door starts opening just before they reach it and stays open
        // through the doorway pause, then closes slowly behind them.
        if (a.entering && a.timer <= 0.7 && a.x < doorClearNow + 10) doorTarget = 1;
        if (a.leaving && a.timer <= 0 && a.x < doorClearNow + 11) doorTarget = 1;
        const crossing =
          (a.entering && !a.bellRung && a.x > -3) ||
          (a.leaving && !a.bellRung && a.timer <= 0 && a.x < doorClearNow - 1);
        if (crossing) {
          a.bellRung = true;
          bellSwingRef.current = 1;
          if (live.soundOn && audioCtx) playSound("bell");
        }
        if (a.leaving && a.x <= -9.5) finishedGhosts.push(a.id);
      }
      if (finishedGhosts.length > 0) {
        for (const id of finishedGhosts) {
          sceneAgents.delete(id);
          lastClientSnap.delete(id);
        }
        setGhosts((g) => g.filter((c) => !finishedGhosts.includes(c.id)));
      }
      const openRate = doorTarget > doorOpenRef.current ? 3.0 : 1.35;
      const openK = 1 - Math.exp(-dt * openRate);
      doorOpenRef.current += (doorTarget - doorOpenRef.current) * openK;
      const open = doorOpenRef.current;
      if (wrapRef.current) {
        const doorState = open > 0.55 ? "open" : open > 0.08 ? "moving" : "closed";
        if (wrapRef.current.dataset.doorState !== doorState) {
          wrapRef.current.dataset.doorState = doorState;
        }
      }
      if (doorLeafRef.current) {
        doorLeafRef.current.style.transform = `rotateY(${(-76 * open).toFixed(1)}deg)`;
      }
      if (doorLightRef.current) {
        doorLightRef.current.style.opacity = String(open * 0.92);
        doorLightRef.current.style.transform = `scaleX(${(0.55 + open * 0.45).toFixed(3)})`;
      }
      bellSwingRef.current *= Math.exp(-dt * 2.2);
      if (doorBellRef.current) {
        const swing = Math.sin(t * 16) * 16 * bellSwingRef.current;
        doorBellRef.current.style.transform = `rotate(${swing.toFixed(1)}deg)`;
      }
      if (doorSignRef.current) {
        const sway = Math.sin(t * 5.2) * 7 * open + Math.sin(t * 1.3) * 1.2;
        doorSignRef.current.style.transform = `rotate(${sway.toFixed(1)}deg)`;
      }

      // The red thread tracks the selected pair wherever they actually
      // are, sagging a little between them like a real string.
      if (pairAtTable && threadPathRef.current) {
        const aa = sceneAgents.get(live.selected[0] ?? "");
        const ab = sceneAgents.get(live.selected[1] ?? "");
        if (aa && ab) {
          const height = wrapRef.current?.clientHeight ?? 224;
          const pt = (ag: Agent) => ({
            x: ag.x + (27 / width) * 100,
            y: 100 - ((ag.y + 68) / height) * 100,
          });
          const p1 = pt(aa);
          const p2 = pt(ab);
          const mx = (p1.x + p2.x) / 2 + Math.sin(t * 1.15) * 1.1;
          const my = Math.max(p1.y, p2.y) + 7 + Math.sin(t * 1.6) * 1.5;
          const d = `M${p1.x.toFixed(1)},${p1.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
          threadPathRef.current.setAttribute("d", d);
          threadGlowRef.current?.setAttribute("d", d);
          threadCoreRef.current?.setAttribute("d", d);
          threadDotARef.current?.setAttribute("cx", p1.x.toFixed(1));
          threadDotARef.current?.setAttribute("cy", p1.y.toFixed(1));
          threadDotBRef.current?.setAttribute("cx", p2.x.toFixed(1));
          threadDotBRef.current?.setAttribute("cy", p2.y.toFixed(1));
        }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  const catAgent = sceneAgents.get(CAT_ID);
  const catPokesRef = useRef(0);
  const pokeCat = () => {
    const a = sceneAgents.get(CAT_ID);
    if (!a) return;
    catPokesRef.current += 1;
    const el = elRefs.current.get(CAT_ID);
    if (el) el.dataset.pokes = String(catPokesRef.current);
    a.forcedBubble = pickOf(["喵~", "喵！", "呼噜呼噜", "🐾", "喵呜~"]);
    a.forcedTimer = 1.9;
    a.hop = 0.45;
    a.sit = false;
    if (soundOn && audioCtx) playSound("sparkle");
    try { navigator.vibrate?.(15); } catch { /* no vibrate support */ }
    if (Math.random() < 0.35) {
      // Zoomies: bolt to the far side of the shop, giving the couple
      // at the date table a wide berth.
      a.burst = 1.6;
      a.tx = a.x < 42 ? rand(70, 84) : rand(12, 20);
      a.ty = selected.length === 2 ? rand(3, 8) : rand(4, 26);
      a.mode = "walk";
      a.timer = 0;
    }
  };

  const accent = LEVEL_ACCENTS[state.level - 1] ?? LEVEL_ACCENTS[0]!;
  const doorStyle = DOOR_STYLES[state.level - 1] ?? DOOR_STYLES[0]!;
  const isNight = tod.name === "夜晚";
  const isDusk = tod.name === "黄昏";
  const skyBg = isNight
    ? "linear-gradient(180deg,#171238 0%,#2b2150 42%,#4a3570 78%,#6a4a7d 100%)"
    : isDusk
      ? "linear-gradient(180deg,#5d4a8c 0%,#a85a8c 34%,#e07a7a 62%,#ffb36b 88%,#ffd9a0 100%)"
      : tod.name === "清晨"
        ? "linear-gradient(180deg,#7fb6d9 0%,#c9d9e2 34%,#f7d9a8 72%,#ffe9c4 100%)"
        : `linear-gradient(180deg,#79b8dc 0%,#a8d2e8 38%,${season.sky} 78%,#fff6e3 100%)`;

  return (
    <section
      id="shop-scene"
      aria-label="介绍所场景"
      data-time={tod.key}
      data-season={season.name}
      className="art-scene px-panel relative overflow-hidden scroll-mt-2"
    >
      <div
        ref={wrapRef}
        data-door-state="closed"
        className="relative h-72 sm:h-80"
        style={{
          background: [
            "radial-gradient(rgba(171,104,122,0.11) 1.2px, transparent 1.4px)",
            "radial-gradient(rgba(255,255,255,0.36) 0.8px, transparent 0.95px)",
            "repeating-linear-gradient(45deg, rgba(171,104,122,0.045) 0 1.25px, transparent 1.25px 24px)",
            "repeating-linear-gradient(-45deg, rgba(171,104,122,0.045) 0 1.25px, transparent 1.25px 24px)",
            "repeating-linear-gradient(90deg, rgba(255,255,255,0.22) 0 12px, rgba(171,104,122,0.04) 12px 24px)",
            `linear-gradient(180deg, rgba(255,255,255,0.55), rgba(255,255,255,0) 34%, rgba(120,60,40,0.12) 100%)`,
            WALLS[state.level - 1],
          ].join(","),
          backgroundSize: "22px 22px, 11px 11px, auto, auto, auto, auto, auto",
        }}
      >
        {/* crown molding + ceiling beams + picture rail */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-2.5 border-b-2 border-[var(--ink)]/25 bg-white/50" aria-hidden />
        {[26, 52, 78].map((x) => (
          <span key={x} className="pointer-events-none absolute top-0 z-[2] hidden h-3.5 w-24 -translate-x-1/2 border-x-2 border-b-2 border-[var(--ink)]/35 sm:block" style={{ left: `${x}%`, background: "linear-gradient(180deg,#a9713f,#7a4a2b)" }} aria-hidden />
        ))}
        <div className="pointer-events-none absolute inset-x-0 top-[4.35rem] z-[1] h-[3px] bg-[var(--ink)]/15 shadow-[0_2px_0_rgba(255,255,255,0.5)]" aria-hidden />
        {/* wainscot panelling above the floor */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-11 z-[1] h-14 border-t-[3px] border-[var(--ink)]/45"
          style={{
            background: [
              "repeating-linear-gradient(90deg, rgba(61,39,51,0.20) 0 2px, rgba(255,255,255,0.34) 2px 3.5px, transparent 3.5px 38px), repeating-linear-gradient(0deg, rgba(255,255,255,0.13) 0 1px, transparent 1px 5px)",
              `linear-gradient(180deg, rgba(255,255,255,0.5), rgba(0,0,0,0.08))`,
              accent.wainscot,
            ].join(","),
          }}
          aria-hidden
        />
        {/* fine damask grain + lamp light pools on the wall */}
        <div className="fine-grain pointer-events-none absolute inset-0 z-[1] opacity-70" aria-hidden />
        <div
          className="pointer-events-none absolute inset-0 z-[1]"
          style={{
            background:
              "radial-gradient(ellipse 30% 42% at 31% 18%, rgba(255,226,170,0.34), transparent 72%), radial-gradient(ellipse 30% 42% at 66% 18%, rgba(255,226,170,0.30), transparent 72%), radial-gradient(ellipse 42% 52% at 88% 42%, rgba(255,183,197,0.20), transparent 74%)",
            opacity: isNight ? 1 : isDusk ? 0.82 : 0.55,
            transition: "opacity 0.9s ease",
          }}
          aria-hidden
        />
        {/* day/night tint */}
        <div
          className="pointer-events-none absolute inset-0 z-[6]"
          style={{ background: tod.tint, transition: "background 0.9s ease" }}
          aria-hidden
        />
        {/* soft vignette so the room edges fall off like a lit interior */}
        <div
          className="pointer-events-none absolute inset-0 z-[6]"
          style={{ boxShadow: "inset 0 0 54px rgba(90,40,60,0.28), inset 0 -18px 30px rgba(90,50,30,0.18)" }}
          aria-hidden
        />
        {/* warm pool of light on the floor after dark */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-28"
          style={{
            background:
              "radial-gradient(ellipse 72% 100% at 50% 112%, rgba(255,201,60,0.6), rgba(255,201,60,0) 70%)",
            opacity: isNight ? 0.85 : isDusk ? 0.55 : 0.14,
            transition: "opacity 0.9s ease",
          }}
          aria-hidden
        />
        <div
          className="pointer-events-none absolute inset-0 z-[5]"
          style={{
            background: isNight
              ? "radial-gradient(ellipse 52% 42% at 50% 34%, rgba(255,201,60,0.18), transparent 70%)"
              : "radial-gradient(ellipse 58% 48% at 44% 28%, rgba(255,246,200,0.26), transparent 70%)",
          }}
          aria-hidden
        />
        {/* sun shaft slanting in from the window */}
        <div
          className="light-shaft pointer-events-none absolute left-[20%] top-14 z-[4] h-44 w-56 sm:left-[14%]"
          style={{ opacity: isNight ? 0 : isDusk ? 0.45 : 0.7, transition: "opacity 0.9s ease" }}
          aria-hidden
        />
        {/* volumetric beams: feathered shafts the dust drifts in */}
        <div
          className="volumetric-beam pointer-events-none absolute left-[16%] top-12 z-[4] h-52 w-72 sm:left-[10%]"
          style={{ opacity: isNight ? 0 : isDusk ? 0.5 : 0.65, transition: "opacity 0.9s ease" }}
          aria-hidden
        />
        <div
          className="volumetric-beam-2 pointer-events-none absolute left-[24%] top-12 z-[4] h-52 w-60 sm:left-[18%]"
          style={{ opacity: isNight ? 0 : isDusk ? 0.4 : 0.6, transition: "opacity 0.9s ease" }}
          aria-hidden
        />
        {/* moonlight shaft after dark, cool against the warm lamps */}
        <div
          className="volumetric-beam pointer-events-none absolute left-[16%] top-12 z-[4] h-52 w-64 sm:left-[10%]"
          style={{
            opacity: isNight ? 0.34 : 0,
            transition: "opacity 0.9s ease",
            background: "linear-gradient(115deg, rgba(190,205,255,0.55), rgba(190,205,255,0.1) 62%, rgba(190,205,255,0))",
          }}
          aria-hidden
        />
        {/* cloud shadow breathing across the room */}
        <div className="cloud-shadow pointer-events-none absolute -inset-x-10 inset-y-0 z-[8]" aria-hidden />
        {/* seasonal cast + colour wash over the room (not the people) */}
        <div className="scene-season pointer-events-none absolute inset-0 z-[7]" aria-hidden />
        <div className="scene-wash pointer-events-none absolute inset-0 z-[7]" aria-hidden />
        {/* ambient occlusion: corners and contact lines fall off */}
        <div className="ambient-ao pointer-events-none absolute inset-0 z-[9]" aria-hidden />
        {/* focus pools: doorway and date-table rug catch the light */}
        <div className="focus-pool pointer-events-none absolute bottom-0 left-2 z-[3] h-20 w-36" style={{ opacity: isNight ? 0.5 : 0.75 }} aria-hidden />
        <div className="focus-pool pointer-events-none absolute bottom-0 left-1/2 z-[3] h-16 w-80 max-w-[86%] -translate-x-1/2" style={{ opacity: selected.length === 2 ? 0.95 : 0.55, transition: "opacity 0.6s ease" }} aria-hidden />
        {/* golden dust motes */}
        <div className="pointer-events-none absolute inset-0 z-[7]" aria-hidden>
          {[
            [18, 58], [30, 40], [44, 66], [57, 36], [68, 60],
            [79, 44], [88, 66], [24, 78], [52, 82], [74, 80],
          ].map(([x, y], i) => (
            <span
              key={i}
              className="dust-mote"
              style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 0.85}s`, opacity: isNight ? undefined : 0.75 }}
            />
          ))}
        </div>
        {/* string lights sagging along the top of the wall */}
        <div className="pointer-events-none absolute inset-x-3 top-2.5 z-[3]" aria-hidden>
          <svg className="absolute inset-x-0 top-0 h-5 w-full" viewBox="0 0 100 10" preserveAspectRatio="none">
            <path d="M0,1 Q25,9 50,2 Q75,9 100,1" fill="none" stroke="rgba(58,36,48,0.55)" strokeWidth={0.7} vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="flex justify-between">
            {Array.from({ length: 15 }).map((_, i) => (
              <span
                key={i}
                className={`string-light ${isNight || isDusk ? "string-light-glow" : ""}`}
                style={{
                  background: ["#e79bb2", "#e8c37a", "#93bfa8", "#93b4cc"][i % 4],
                  transform: `translateY(${Math.sin((i / 14) * Math.PI * 2) * 4 + 4}px)`,
                  opacity: tod.name === "午后" ? 0.6 : 1,
                  transition: "opacity 0.9s ease",
                }}
              />
            ))}
          </div>
        </div>
        {/* paper lanterns hanging either side of the sign */}
        {([18, 90] as const).map((x, i) => (
          <div key={x} className="pointer-events-none absolute top-0 z-[8]" style={{ left: `${x}%` }} aria-hidden>
            <span className="mx-auto block h-4 w-[2px] bg-[var(--ink)]/60" />
            <div className={`lantern ${isNight || isDusk ? "lantern-glow lamp-breathe" : ""}`} style={{ animationDelay: `${i * 1.4}s`, ["--lamp-o" as string]: 0.96 }} >
              <span className="font-pixel absolute inset-0 flex items-center justify-center text-[11px] font-bold text-[#ffe9a8]" style={{ textShadow: "0 1px 0 rgba(120,10,35,0.8)" }}>
                喜
              </span>
            </div>
            <span
              className="mx-auto mt-1.5 block h-4 w-[9px]"
              style={{ background: "repeating-linear-gradient(90deg,#e0a100 0 2px,transparent 2px 4px)" }}
            />
          </div>
        ))}
        {/* pendant lamps over the seating area */}
        {([31, 66] as const).map((x) => (
          <div key={x} className="pointer-events-none absolute top-0 z-[3] hidden sm:block" style={{ left: `${x}%` }} aria-hidden>
            <span className="mx-auto block h-7 w-[2px] bg-[var(--ink)]/55" />
            <span
              className="block h-5 w-12 border-[2.5px] border-[var(--ink)]"
              style={{
                clipPath: "polygon(28% 0, 72% 0, 100% 100%, 0 100%)",
                background: "linear-gradient(180deg,#ffd166,#e88ca0)",
              }}
            />
            <span
              className="lamp-cone mx-auto block h-16 w-24"
              style={{ opacity: isNight ? 0.95 : isDusk ? 0.65 : 0.28, transition: "opacity 0.9s ease" }}
            />
          </div>
        ))}

        {/* arched window: sky, sun/moon, clouds, rooftops, curtains */}
        <div
          className="absolute left-[21%] top-14 z-[2] h-[5.5rem] w-20 sm:left-[13%] sm:top-12 sm:h-32 sm:w-36"
          title={`${season.name}季 · ${tod.name}`}
          aria-hidden
        >
          <div
            className="relative h-full w-full overflow-hidden border-4 border-[#7a4a2b] shadow-[inset_0_0_0_2px_rgba(255,233,168,0.65),3px_3px_0_rgba(58,36,48,0.55)]"
            style={{ borderRadius: "52px 52px 4px 4px", background: skyBg, transition: "background 0.9s ease" }}
          >
            {/* sun / moon */}
            {isNight ? (
              <>
                <span className="absolute right-4 top-3 block h-6 w-6 rounded-full bg-[#ffe9a8] shadow-[0_0_12px_4px_rgba(255,233,168,0.65)]" />
                <span className="absolute right-2.5 top-2 block h-5 w-5 rounded-full" style={{ background: "#2b2150" }} />
                {[[14, 12], [30, 22], [52, 10], [20, 34], [64, 28]].map(([sx, sy], i) => (
                  <span key={i} className="anim-twinkle absolute block h-[3px] w-[3px] bg-white" style={{ left: sx, top: sy, animationDelay: `${i * 0.4}s` }} />
                ))}
              </>
            ) : (
              <span
                className="absolute right-4 top-3 block h-7 w-7 rounded-full border-2 border-[#e0a100]"
                style={{
                  background: isDusk ? "radial-gradient(circle,#ffd9a0,#ff8c5a)" : "radial-gradient(circle,#fff3c4,#ffd166)",
                  boxShadow: isDusk ? "0 0 16px 6px rgba(255,140,90,0.7)" : "0 0 16px 6px rgba(255,209,102,0.75)",
                }}
              />
            )}
            {/* clouds */}
            {!isNight && (
              <span className="window-cloud absolute inset-x-0 top-0 block" aria-hidden>
                <span className="absolute left-2 top-4 block h-3.5 w-12 rounded-full bg-white/85 shadow-[0_3px_6px_rgba(120,140,170,0.25)]" />
                <span className="absolute left-5 top-2.5 block h-3.5 w-7 rounded-full bg-white/85" />
                <span className="absolute left-9 top-9 block h-3 w-9 rounded-full bg-white/55" />
                <span className="absolute left-14 top-6 block h-2.5 w-8 rounded-full bg-white/45" />
              </span>
            )}
            {/* far hills, a paler layer behind the rooftops */}
            <svg className="absolute inset-x-0 bottom-4 h-12 w-full" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden>
              <path
                d="M0,34 L0,24 C16,14 30,20 46,15 C62,10 78,18 100,12 L100,34 Z"
                fill={isNight ? "#352a63" : isDusk ? "#8c5a7d" : "#a8bfd0"}
                opacity={0.55}
              />
            </svg>
            {/* distant rooftops + tree silhouette */}
            <svg className="absolute inset-x-0 bottom-0 h-12 w-full" viewBox="0 0 100 34" preserveAspectRatio="none">
              <path
                d="M0,34 L0,22 L14,22 L20,14 L34,14 L40,20 L52,20 L58,11 L72,11 L78,18 L90,18 L96,23 L100,23 L100,34 Z"
                fill={isNight ? "#241b45" : isDusk ? "#6a3a5e" : "#8a6d8f"}
                opacity={0.92}
              />
              {isNight &&
                [[10, 26], [28, 20], [46, 25], [65, 17], [84, 24]].map(([wx, wy], i) => (
                  <rect key={i} x={wx} y={wy} width={3.4} height={4} fill="#ffd166" opacity={0.95} />
                ))}
            </svg>
            {!isNight && (
              <>
                <span className="absolute left-3 top-2 text-[9px] leading-none text-[#3a5a7a]/80" aria-hidden>〰〰</span>
                <span className="absolute left-10 top-5 text-[8px] leading-none text-[#3a5a7a]/60" aria-hidden>〰</span>
              </>
            )}
            {/* street lamp + shop awning across the road */}
            <span className="absolute bottom-3 right-2 flex flex-col items-center" aria-hidden>
              <span
                className="block h-2.5 w-2.5 rounded-full border border-[#7a4a2b]"
                style={{
                  background: isNight || isDusk ? "#ffe9a8" : "#fff6d9",
                  boxShadow: isNight || isDusk ? "0 0 10px 4px rgba(255,209,102,0.8)" : undefined,
                }}
              />
              <span className="block h-7 w-[3px] bg-[#4a3a4a]" />
            </span>
            <span
              className="absolute bottom-5 left-6 block h-2 w-10 border border-[#7a4a2b]/70"
              style={{ background: "repeating-linear-gradient(90deg,#e75480 0 5px,#fff3e6 5px 10px)", transform: "skewX(-12deg)" }}
              aria-hidden
            />
            <span className="absolute bottom-1 left-1.5 text-base leading-none" style={{ filter: isNight ? "brightness(0.55)" : undefined }}>
              {season.name === "春" ? "🌸" : season.name === "夏" ? "🌳" : season.name === "秋" ? "🍁" : "🌲"}
            </span>
            {/* street life passing by: a stroller and the odd car */}
            <span className="street-walker absolute bottom-1 left-0 text-[13px] leading-none" style={{ filter: isNight ? "brightness(0.55)" : undefined }} aria-hidden>🚶</span>
            <span className="street-car absolute bottom-0 left-0 text-[15px] leading-none" style={{ filter: isNight ? "brightness(0.7)" : undefined }} aria-hidden>🚗</span>
            {/* mullions */}
            <span className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 bg-[#7a4a2b]/85" />
            <span className="absolute inset-x-0 top-[58%] h-[3px] bg-[#7a4a2b]/85" />
            {/* glass sheen + refraction layer */}
            <span className="absolute -left-4 top-0 h-full w-9 rotate-12 bg-white/18" />
            <span className="fine-glass pointer-events-none absolute inset-0" aria-hidden />
            <span className="pointer-events-none absolute bottom-1 right-2 h-5 w-8 rounded-full bg-white/14 blur-[2px]" aria-hidden />
          </div>
          {/* striped shop awning over the window + lace valance */}
          <span
            className="fine-fabric absolute -top-3 left-1/2 z-[3] block h-4 w-[118%] -translate-x-1/2 border-2 border-[var(--ink)]/70 shadow-[2px_2px_0_rgba(58,36,48,0.45)]"
            style={{
              clipPath: "polygon(4% 0, 96% 0, 100% 100%, 0 100%)",
              background: "repeating-linear-gradient(90deg,#e75480 0 10px,#fff6ee 10px 20px)",
            }}
            aria-hidden
          />
          <span
            className="absolute inset-x-1 top-0 z-[2] block h-3.5"
            style={{
              background: "radial-gradient(circle at 6px -2px, transparent 7px, rgba(255,250,240,0.95) 7.5px)",
              backgroundSize: "12px 12px",
            }}
            aria-hidden
          />
          {/* curtains with tiebacks */}
          {([0, 1] as const).map((side) => (
            <span
              key={side}
              className="fine-fabric absolute top-0 h-[86%] w-4 border-2 border-[var(--ink)]/70"
              style={{
                [side === 0 ? "left" : "right"]: -5,
                borderRadius: side === 0 ? "14px 3px 10px 4px" : "3px 14px 4px 10px",
                background:
                  "repeating-linear-gradient(90deg, rgba(58,36,48,0.28) 0 2px, rgba(255,255,255,0.20) 2px 4px, transparent 4px 7px), linear-gradient(180deg,#e75480,#c94f6d)",
                clipPath:
                  side === 0
                    ? "polygon(0 0, 100% 0, 55% 62%, 88% 100%, 0 100%)"
                    : "polygon(0 0, 100% 0, 100% 100%, 12% 100%, 45% 62%)",
              }}
            />
          ))}
          {/* sill with flower pots */}
          <div className="absolute -bottom-2 left-1/2 flex -translate-x-1/2 items-end gap-2">
            <PixelPlant size={22} />
            <span className="block h-1.5 w-24 border-2 border-[var(--ink)]/60 bg-[#a9713f]" />
            <span className="text-sm leading-none">🌷</span>
          </div>
          <span className="absolute -right-2 -top-2 border-2 border-[var(--ink)] bg-white/92 px-1 text-[10px] font-bold leading-tight shadow-[2px_2px_0_rgba(58,36,48,0.8)]">
            {tod.icon} {season.icon}
          </span>
        </div>
        {/* season particles drifting past the window */}
        <div className="pointer-events-none absolute left-[23%] top-16 z-[3] sm:left-[15%]" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="anim-drift absolute text-[11px]"
              style={{ left: i * 22, animationDelay: `${i * 1.35}s` }}
            >
              {season.particle}
            </span>
          ))}
        </div>

        {/* 姻缘墙 corkboard with pinned couple cards (wide screens) */}
        <div className="absolute left-[45%] top-[5.6rem] z-[2] hidden w-48 lg:block" aria-hidden>
          <div
            className="relative border-4 border-[#8a5a2b] p-1.5 shadow-[3px_3px_0_rgba(58,36,48,0.55),inset_0_0_0_2px_rgba(255,233,168,0.5)]"
            style={{
              background:
                "radial-gradient(rgba(90,50,25,0.35) 1.2px, transparent 1.3px), linear-gradient(180deg,#d9a066,#c98d4e)",
              backgroundSize: "9px 9px, auto",
            }}
          >
            <div className="flex justify-between px-1" aria-hidden>
              {Array.from({ length: 9 }).map((_, i) => (
                <span key={i} className="block h-1.5 w-1.5 rounded-full border border-[var(--ink)]/50" style={{ background: ["#ff5d8f", "#ffb703", "#3ec6a7"][i % 3], boxShadow: isNight || isDusk ? "0 0 6px 2px rgba(255,201,60,0.8)" : undefined, transform: `translateY(${Math.sin((i / 8) * Math.PI) * 3}px)` }} />
              ))}
            </div>
            <p className="font-pixel mt-0.5 text-center text-[10px] font-bold tracking-[0.3em] text-[#5b3a1e]">姻 缘 墙</p>
            <svg className="pointer-events-none absolute inset-x-2 top-6 h-16 w-[calc(100%-1rem)]" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
              <path d="M8,6 L34,16 L58,5 L84,15 L92,30 L64,34 L38,27 L12,34" fill="none" stroke="#d6336c" strokeWidth={1.4} strokeDasharray="3 2" opacity={0.75} />
            </svg>
            <div className="mt-1 grid grid-cols-4 gap-1">
              {["💑", "💌", "🌹", "💍", "🧧", "💗", "📸", "🎎"].map((e, i) => (
                <span
                  key={e}
                  className="relative block border-2 border-[var(--ink)]/60 bg-[#fffaf0] py-0.5 text-center text-[13px] leading-none shadow-[1.5px_1.5px_0_rgba(58,36,48,0.5)]"
                  style={{ transform: `rotate(${i % 2 ? 3 : -3}deg)` }}
                >
                  <span className="absolute -top-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full border border-[var(--ink)]/60 bg-[#e63950]" />
                  {e}
                  <span className="mx-auto mt-0.5 block h-[2px] w-4 bg-[#c9a0b4]" />
                  <span className="mx-auto mt-[2px] block h-[2px] w-3 bg-[#e3c3d2]" />
                </span>
              ))}
            </div>
          </div>
        </div>
        {/* mini 姻缘墙 for phones (the full corkboard is lg-only) */}
        <div className="absolute left-[45%] top-[6.4rem] z-[2] w-20 sm:hidden" aria-hidden>
          <div
            className="border-[3px] border-[#8a5a2b] p-1 shadow-[2px_2px_0_rgba(58,36,48,0.55)]"
            style={{
              background:
                "radial-gradient(rgba(90,50,25,0.35) 1.2px, transparent 1.3px), linear-gradient(180deg,#d9a066,#c98d4e)",
              backgroundSize: "8px 8px, auto",
            }}
          >
            <p className="font-pixel text-center text-[8px] font-bold tracking-[0.25em] text-[#5b3a1e]">姻缘墙</p>
            <div className="mt-0.5 grid grid-cols-4 gap-0.5">
              {["💑", "💌", "🌹", "💍"].map((e, i) => (
                <span
                  key={e}
                  className="relative block border border-[var(--ink)]/60 bg-[#fffaf0] py-0.5 text-center text-[10px] leading-none"
                  style={{ transform: `rotate(${i % 2 ? 3 : -3}deg)` }}
                >
                  <span className="absolute -top-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-[#e63950]" />
                  {e}
                </span>
              ))}
            </div>
          </div>
        </div>
        {/* gallery wall: couple photos, clock, shelf (right side) */}
        <div className="absolute right-2 top-[4.6rem] z-[2] w-[7.5rem] sm:right-[4%] sm:top-12 sm:w-32" aria-hidden>
          <div className="flex items-start justify-end gap-1.5">
            <span className="relative block border-[3px] border-[#8a5a2b] bg-gradient-to-b from-[#fff6d9] to-[#ffe3ec] px-1.5 py-1 text-base leading-none shadow-[2px_2px_0_rgba(58,36,48,0.6)]" title="成婚客户合影">
              💑
              <span className="fine-glass pointer-events-none absolute inset-0" aria-hidden />
              <span className="absolute bottom-0.5 left-1 block h-1.5 w-1.5 rounded-full bg-[#4a90d9]/70" />
              <span className="absolute bottom-0.5 right-1 block h-1.5 w-1.5 rounded-full bg-[#ff5d8f]/70" />
              <span className="absolute -bottom-1.5 left-1/2 block h-1 w-6 -translate-x-1/2 bg-[#c9a0b4]" />
            </span>
            <span className="relative mt-2 block border-[3px] border-[#8a5a2b] bg-gradient-to-b from-[#ffe3ec] to-[#ffd1e0] px-1.5 py-1 text-sm leading-none shadow-[2px_2px_0_rgba(58,36,48,0.6)]">
              💌
              <span className="fine-glass pointer-events-none absolute inset-0" aria-hidden />
              <span className="absolute bottom-0.5 left-1/2 block h-1 w-3 -translate-x-1/2 bg-[#c9a0b4]" />
            </span>
            {/* wall clock */}
            <span className="relative block h-9 w-9 rounded-full border-[3px] border-[var(--ink)] bg-white shadow-[2px_2px_0_rgba(58,36,48,0.6)]">
              <span className="absolute left-1/2 top-1/2 h-[2px] w-2.5 origin-left -translate-y-1/2 rotate-[-50deg] bg-[var(--ink)]" />
              <span className="absolute left-1/2 top-1/2 h-[2px] w-3 origin-left -translate-y-1/2 rotate-[38deg] bg-[var(--pink-dark)]" />
              {[0, 90, 180, 270].map((deg) => (
                <span
                  key={deg}
                  className="absolute left-1/2 top-1/2 block h-[3px] w-[2px] bg-[var(--ink)]/70"
                  style={{ transform: `translate(-50%,-50%) rotate(${deg}deg) translateY(-13px)` }}
                />
              ))}
              <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--ink)]" />
              <span className="fine-glass pointer-events-none absolute inset-0 rounded-full" aria-hidden />
            </span>
          </div>
          {/* shelf with books + vase */}
          <div className="mt-2.5">
            <div className="flex items-end justify-end gap-[3px] pr-1">
              <PixelTeapot size={28} />
              {["#c94f6d", "#4a90d9", "#ffb703", "#3ec6a7", "#8b7cc8", "#f4845f"].map((c, i) => (
                <span key={c} className="relative block">
                <span
                  aria-hidden
                  className="absolute left-1/2 top-[22%] z-[1] -translate-x-1/2 text-[5px] font-bold leading-none text-white/85"
                  style={{ writingMode: "vertical-rl", textShadow: "0 0.5px 0 rgba(61,39,51,0.55)" }}
                >
                  {["姻缘", "恋爱", "心理", "生活", "婚恋", "幸福"][i]}
                </span>
                <span
                  key={c}
                  className="block w-[9px] border border-[var(--ink)]/70"
                  style={{
                    height: 20 + (i % 3) * 4,
                    background: `linear-gradient(180deg, rgba(255,255,255,0.5) 0 22%, transparent 22% 34%, rgba(255,255,255,0.65) 34% 44%, transparent 44% 78%, rgba(0,0,0,0.2) 78%), ${c}`,
                    transform: i === 5 ? "rotate(9deg)" : undefined,
                  }}
                />
                </span>
              ))}
              <span className="relative block h-6 w-6 rounded-full border-2 border-[var(--ink)]/70" style={{ background: "radial-gradient(circle at 35% 32%, #bde8ff, #4a90d9 62%, #2f6ba6)" }} aria-hidden>
                <span className="absolute left-1 top-1.5 block h-2 w-2.5 rounded-full bg-[#3ec6a7]/90" />
                <span className="absolute bottom-1 right-1 block h-1.5 w-2 rounded-full bg-[#57c785]/90" />
              </span>
              <PixelPlant size={24} />
            </div>
            <span className="block h-2 border-2 border-[var(--ink)]/70 bg-gradient-to-b from-[#c98d54] to-[#8a5a33] shadow-[0_4px_0_rgba(58,36,48,0.35)]" />
          </div>
        </div>
        {/* wall sconces in the gaps, glowing after dark */}
        {[37, 70].map((x) => (
          <span key={x} className="absolute top-[4.4rem] z-[2] hidden flex-col items-center lg:flex" style={{ left: `${x}%` }} aria-hidden>
            <span
              className="block h-3.5 w-5 border-2 border-[var(--ink)]"
              style={{
                borderRadius: "7px 7px 2px 2px",
                background: isNight || isDusk ? "#ffe9a8" : "#fff3d9",
                boxShadow: isNight || isDusk ? "0 0 18px 7px rgba(255,201,60,0.65)" : undefined,
              }}
            />
            <span className="block h-2.5 w-1 bg-[#7a4a2b]" />
            <span className="block h-1 w-3 border border-[var(--ink)]/60 bg-[#a9713f]" />
          </span>
        ))}
        {/* framed wedding portrait filling the left-centre wall */}
        <div className="absolute left-[29%] top-[8.2rem] z-[2] hidden border-[3px] border-[#a9713f] bg-[#fff6ee] p-1 shadow-[3px_3px_0_rgba(58,36,48,0.45)] lg:block" aria-hidden>
          <div className="flex h-14 w-[4.5rem] items-end justify-center gap-1.5 bg-gradient-to-b from-[#ffe3ec] via-[#fff0f4] to-[#ffd1e0] pb-1.5">
            <span className="block h-9 w-3.5 border border-[var(--ink)]/60 bg-gradient-to-b from-[#4a5a7b] to-[#2f3c58]" />
            <Heart size={14} />
            <span className="block h-9 w-4 border border-[var(--ink)]/60 bg-gradient-to-b from-white to-[#ffe3ec]" style={{ clipPath: "polygon(32% 0,68% 0,100% 100%,0 100%)" }} />
          </div>
          <p className="mt-0.5 text-center text-[8px] font-bold tracking-[0.3em] text-[#8a5a33]">百年好合</p>
        </div>
        <div className="absolute left-[38.5%] top-[5.4rem] z-[2] hidden border-[3px] border-[#7a1f1f] bg-[#fff6ee] p-1 shadow-[3px_3px_0_rgba(58,36,48,0.45)] lg:block" aria-hidden title="喜字剪纸">
          <span className="font-pixel flex h-11 w-11 items-center justify-center text-xl font-bold text-[#c2183a]" style={{ background: "radial-gradient(circle, #ffe3ec, #fff6ee 72%)" }}>囍</span>
          <p className="mt-0.5 text-center text-[8px] font-bold tracking-[0.3em] text-[#8a5a33]">天作之合</p>
        </div>
        {/* hanging plant, right-centre wall */}
        <div className="absolute right-[21%] top-9 z-[2] hidden flex-col items-center lg:flex" aria-hidden>
          <span className="block h-6 w-[2px] bg-[#7a4a2b]" />
          <PixelPlant size={36} />
        </div>
        {/* wall calendar showing the day */}
        <div
          className="absolute right-3 top-3 z-10 rounded-md border-2 border-[var(--ink)] bg-white px-1.5 py-0.5 text-center leading-tight shadow-[2.5px_3px_0_rgba(61,39,51,0.82)]"
          title={`第 ${state.day} 天`}
          aria-hidden
        >
          <span className="block bg-[#c0392b] px-1 text-[8px] font-bold text-white">{season.name}季</span>
          <span className="font-pixel block text-[11px] font-bold">{state.day}</span>
        </div>
        {/* sign plaque */}
        <div
          className="font-pixel fine-embroidery absolute left-1/2 top-3 z-10 -translate-x-1/2 whitespace-nowrap rounded-md border-2 border-[#7a1f1f] px-4 py-1.5 text-sm font-bold text-[#ffe9a8]"
          style={{
            background: "linear-gradient(180deg,#d64545,#b02a2a 60%,#962020)",
            boxShadow: "3px 3px 0 rgba(58,36,48,0.9), inset 0 0 0 2px rgba(255,209,102,0.85), inset 0 2px 0 rgba(255,255,255,0.35)",
            textShadow: "0 1.5px 0 rgba(90,10,10,0.85)",
          }}
        >
          <span aria-hidden className="mr-1 text-[#ffd166]">❀</span>
          {state.level >= 5 ? "🏮 月老殿 🏮" : `姻缘 · ${lvl.name}`}
          <span aria-hidden className="ml-1 text-[#ffd166]">❀</span>
        </div>
        {festival && (
          <div className="font-pixel absolute left-1/2 top-12 z-10 -translate-x-1/2 whitespace-nowrap border-2 border-[var(--ink)] bg-[var(--gold)] px-2 py-0.5 text-[11px] font-bold shadow-[2px_2px_0_rgba(58,36,48,0.85)]">
            {festival.icon} {festival.name}快乐 {festival.icon}
          </div>
        )}
        {/* 锦旗 wall grows with marriages/babies */}
        {banners > 0 && (
          <div className="absolute right-3 top-[7.6rem] z-10 flex max-w-24 flex-wrap justify-end gap-0.5 sm:top-[9.5rem]" title={`锦旗墙：${banners} 面`} aria-label={`锦旗墙共${banners}面`}>
            {Array.from({ length: Math.min(banners, 8) }).map((_, i) => (
              <span
                key={i}
                className="fine-embroidery rounded-b-sm border border-[var(--ink)] border-b-[3px] border-b-[#e0a100] px-0.5 text-[9px] font-bold text-[#ffe9a8] shadow-[1.5px_2px_0_rgba(61,39,51,0.68)]"
                style={{ background: "linear-gradient(180deg,#d64545,#a52a2a)", transform: `rotate(${i % 2 ? 2 : -2}deg)` }}
              >
                旗
              </span>
            ))}
          </div>
        )}
        {state.level >= 4 && (
          <div className="neon-sign absolute right-[6%] top-[7.2rem] z-10 hidden border-2 border-[var(--pink)] bg-[#3a2430] px-1.5 py-0.5 text-[10px] font-bold tracking-widest text-[#ff9eb5] sm:block">
            LOVE
          </div>
        )}
        {state.decor.yiqiHall && (
          <div
            className="font-pixel absolute left-2 top-24 z-10 border-[3px] border-[var(--ink)] px-1.5 py-1 text-[11px] font-bold text-[#ffe9a8] shadow-[3px_3px_0_rgba(58,36,48,0.85)]"
            style={{ background: "linear-gradient(180deg,#7a4a2b,#5b3a1e)", writingMode: "vertical-rl" }}
            title="义气堂牌匾：铁哥们结拜一周年解锁，每月涨口碑"
          >
            🍺 义气堂
          </div>
        )}

        {state.story.decor.length > 0 && (
          <div className="absolute bottom-12 left-2 z-10 flex max-w-40 flex-wrap gap-1" aria-label="剧情解锁装饰">
            {state.story.decor.map((id) => (
              <span key={id} className="border-[1.5px] border-[var(--ink)] bg-[#fff6d9]/95 px-1.5 py-0.5 text-[10px] font-bold shadow-[2px_2px_0_rgba(58,36,48,0.7)]">
                {STORY_DECOR_INFO[id] ?? id}
              </span>
            ))}
          </div>
        )}
        {/* floor: warm planks with sheen + perspective seams */}
        <div
          className="fine-wood absolute inset-x-0 bottom-0 z-[1] h-11 border-t-2 border-[var(--ink)]"
          style={{
            background: [
              "radial-gradient(rgba(122,74,43,0.55) 1.8px, transparent 2.6px)",
              "linear-gradient(180deg, rgba(255,246,220,0.55), rgba(255,246,220,0) 38%, rgba(120,70,35,0.28))",
              "repeating-linear-gradient(90deg, transparent 0 33px, rgba(90,50,25,0.55) 33px 36px)",
              "repeating-linear-gradient(0deg, transparent 0 13px, rgba(90,50,25,0.30) 13px 15px)",
              "repeating-linear-gradient(45deg, rgba(255,240,210,0.20) 0 16px, rgba(122,74,43,0.14) 16px 32px)",
              "repeating-linear-gradient(-45deg, rgba(255,240,210,0.14) 0 16px, rgba(122,74,43,0.10) 16px 32px)",
              "linear-gradient(180deg,#e8b478,#c98a4a)",
            ].join(","),
            backgroundSize: "108px 30px, auto, auto, auto, auto, auto, auto",
          }}
          aria-hidden
        />
        {/* polished floor reflection streaks */}
        <div className="pointer-events-none absolute inset-x-8 bottom-1 z-[2] h-8" aria-hidden>
          {[
            [10, "rgba(255,209,102,0.52)"], [30, "rgba(255,158,181,0.42)"],
            [52, "rgba(255,246,220,0.55)"], [72, "rgba(174,227,255,0.36)"],
            [88, "rgba(255,183,197,0.42)"],
          ].map(([x, tint]) => (
            <span
              key={x}
              className="absolute bottom-0 block h-7 w-11 rounded-full"
              style={{
                left: `${x}%`,
                background: `radial-gradient(ellipse, ${tint}, rgba(255,246,220,0) 72%)`,
                transform: "skewX(-18deg)",
                filter: "blur(0.6px)",
              }}
            />
          ))}
        </div>
        {/* foreground blossom branches, out of focus, framing the room */}
        <div className="pointer-events-none absolute -bottom-4 -left-5 z-[46] h-24 w-32 sm:h-28 sm:w-40" aria-hidden>
          <ForegroundBranch />
        </div>
        <div className="pointer-events-none absolute -bottom-4 -right-5 z-[46] h-24 w-32 sm:h-28 sm:w-40" aria-hidden>
          <ForegroundBranch flip />
        </div>
        {/* bokeh petals drifting in front of the action */}
        <div className="pointer-events-none absolute inset-0 z-[47] overflow-hidden" aria-hidden>
          {[
            [12, 8, 11, 0, 0.3], [34, 2, 8, 2.6, 0.24], [58, 10, 12, 5.2, 0.28],
            [78, 4, 9, 1.4, 0.26], [90, 16, 10, 7.4, 0.22], [46, 18, 8, 8.8, 0.22],
          ].map(([x = 0, y = 0, sz = 12, delay = 0, o = 0.4], i) => (
            <span
              key={i}
              className="bokeh-petal absolute"
              style={{
                left: `${x}%`,
                top: `${y}%`,
                width: sz,
                height: sz * 1.25,
                animationDelay: `${delay}s`,
                ["--bokeh-o" as string]: o,
              }}
            />
          ))}
        </div>
        {/* cinematic grade over the whole still, people included */}
        <div className="scene-grade pointer-events-none absolute inset-0 z-[45]" aria-hidden />
        {/* ===== shop door: the scene's front door, upgraded with level.
            New clients push it open (bell + street light), departures
            push it open on their way out. ===== */}
        {/* light spilling across the floor while the door is open */}
        <div
          ref={doorLightRef}
          className="pointer-events-none absolute bottom-0 left-10 z-[4] h-12 w-44 origin-left sm:left-14"
          style={{
            opacity: 0,
            clipPath: "polygon(0 18%, 100% 100%, 0 100%)",
            background: isNight
              ? "linear-gradient(100deg, rgba(255,214,120,0.85), rgba(255,183,3,0.25) 60%, transparent)"
              : isDusk
                ? "linear-gradient(100deg, rgba(255,170,110,0.8), rgba(255,140,90,0.22) 60%, transparent)"
                : "linear-gradient(100deg, rgba(255,246,200,0.9), rgba(255,233,168,0.28) 60%, transparent)",
          }}
          aria-hidden
        />
        <div className="absolute bottom-0 left-1.5 z-[9]" aria-hidden title={`${doorStyle.sign}店门`}>
          {/* 门楣 plaque with red-thread heart */}
          <div className="relative z-[5] -mx-2 mb-[-3px] flex items-center justify-center gap-1">
            {state.level >= 4 && <span className="text-[11px] leading-none">🏮</span>}
            <span
              className="font-pixel fine-embroidery whitespace-nowrap rounded-md border-2 border-[var(--ink)] px-2 py-0.5 text-[11px] font-bold tracking-[0.18em] shadow-[2.5px_3px_0_rgba(61,39,51,0.84)]"
              style={{
                background: doorStyle.plaque,
                color: doorStyle.plaqueText,
                boxShadow: `3px 3px 0 rgba(58,36,48,0.85), inset 0 0 0 1.5px ${doorStyle.trim}`,
                textShadow: "0 1px 0 rgba(58,36,48,0.55)",
              }}
            >
              {state.level >= 5 ? "月老赐福" : doorStyle.sign}
            </span>
            {state.level >= 4 && <span className="text-[11px] leading-none">🏮</span>}
          </div>
          {/* red thread strung under the plaque */}
          <svg className="relative z-[5] mx-auto -mb-1 block h-3 w-[86%]" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden>
            <path d="M0,1 Q50,13 100,1" fill="none" stroke="#d6336c" strokeWidth={2} />
          </svg>
          <span className="relative z-[6] mx-auto -mt-2.5 block w-fit"><Heart size={13} /></span>
          {/* frame + doorway */}
          <div
            className="relative h-[148px] w-[58px] border-[4px] border-b-0 border-[var(--ink)] sm:h-[164px] sm:w-[72px]"
            style={{
              borderRadius: "30px 30px 0 0",
              background: doorStyle.frame,
              boxShadow: `4px 0 10px rgba(90,50,30,0.4), inset 0 0 0 2px ${doorStyle.trim}55`,
              perspective: "520px",
            }}
          >
            {/* street glimpse behind the leaf */}
            <div className="absolute inset-[3px] overflow-hidden" style={{ borderRadius: "26px 26px 0 0", background: skyBg }}>
              <span className="absolute right-2 top-3 block h-4 w-4 rounded-full" style={{ background: isNight ? "#ffe9a8" : "#ffd166", boxShadow: `0 0 10px 3px ${isNight ? "rgba(255,233,168,0.7)" : "rgba(255,209,102,0.8)"}` }} />
              <svg className="absolute inset-x-0 bottom-0 h-14 w-full" viewBox="0 0 60 40" preserveAspectRatio="none" aria-hidden>
                <path d="M0,40 L0,26 L12,26 L17,18 L30,18 L35,24 L46,24 L51,29 L60,29 L60,40 Z" fill={isNight ? "#241b45" : isDusk ? "#6a3a5e" : "#8a6d8f"} opacity={0.95} />
                {isNight && [[8, 30], [24, 24], [42, 28]].map(([wx, wy], i) => (
                  <rect key={i} x={wx} y={wy} width={3} height={4} fill="#ffd166" />
                ))}
              </svg>
              <span className="absolute bottom-1 left-1 text-sm leading-none" style={{ filter: isNight ? "brightness(0.6)" : undefined }}>
                {season.name === "春" ? "🌸" : season.name === "夏" ? "🌳" : season.name === "秋" ? "🍁" : "🌲"}
              </span>
              <span className="absolute bottom-0 inset-x-0 h-2.5 bg-[#5b4a5e]/70" />
            </div>
            {/* the leaf itself — swung by the wander engine */}
            <div
              ref={doorLeafRef}
              className="door-leaf fine-wood absolute inset-[3px] border-2 border-[var(--ink)]/70"
              style={{
                borderRadius: "26px 26px 0 0",
                background: `repeating-linear-gradient(90deg, rgba(58,36,48,0.14) 0 2px, transparent 2px 11px), ${doorStyle.leaf}`,
                transformOrigin: "0% 50%",
                boxShadow: "inset -6px 0 10px rgba(58,36,48,0.35), inset 3px 0 0 rgba(255,255,255,0.25)",
              }}
            >
              {/* arched glass pane: street reflection by day, warm glow by night */}
              <div
                className="absolute inset-x-2 top-2 h-[74px] overflow-hidden border-[3px] sm:h-[84px]"
                style={{
                  borderColor: doorStyle.panel,
                  borderRadius: "22px 22px 4px 4px",
                  background: isNight
                    ? "linear-gradient(180deg,#ffe9a8,#ffd166 70%,#ffb703)"
                    : isDusk
                      ? "linear-gradient(180deg,#e8a0b4,#ffb36b 75%,#ffd9a0)"
                      : `linear-gradient(180deg, ${season.sky}, #eaf6ff 72%, #fff6e3)`,
                  boxShadow: isNight
                    ? "0 0 16px 4px rgba(255,209,102,0.8), inset 0 0 12px rgba(255,255,255,0.65)"
                    : "inset 0 0 10px rgba(255,255,255,0.55)",
                }}
              >
                {/* reflected rooftops + tree in the glass */}
                <svg className="absolute inset-x-0 bottom-0 h-7 w-full opacity-45" viewBox="0 0 60 24" preserveAspectRatio="none" aria-hidden>
                  <path d="M0,24 L0,15 L12,15 L17,8 L30,8 L35,13 L46,13 L51,17 L60,17 L60,24 Z" fill={isNight ? "#8a5a33" : "#6a7a9e"} />
                </svg>
                <span className="absolute -left-3 top-0 h-full w-5 rotate-[18deg] bg-white/45" />
                <span className="absolute left-4 top-0 h-full w-2 rotate-[18deg] bg-white/30" />
                <span className="fine-glass pointer-events-none absolute inset-0" aria-hidden />
                {/* mullions */}
                <span className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2" style={{ background: doorStyle.panel }} />
                <span className="absolute inset-x-0 top-[54%] h-[3px]" style={{ background: doorStyle.panel }} />
                {/* 喜字 paper-cut on the glass */}
                <span
                  className="font-pixel absolute left-1/2 top-[16%] flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full border-2 text-[13px] font-bold"
                  style={{
                    background: "radial-gradient(circle,#e63950,#c2183a)",
                    borderColor: doorStyle.trim,
                    color: "#ffe9a8",
                    boxShadow: "0 1.5px 0 rgba(58,36,48,0.5)",
                  }}
                >
                  喜
                </span>
                {/* 营业中 hanging sign, sways when the door moves */}
                <span
                  ref={doorSignRef}
                  className="absolute bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap border-2 border-[var(--ink)] bg-[#fffaf0] px-0.5 py-px text-[7px] font-bold leading-tight shadow-[1.5px_1.5px_0_rgba(58,36,48,0.7)] sm:px-1 sm:text-[8px]"
                  style={{ transformOrigin: "50% -6px" }}
                >
                  <span className="mr-0.5 hidden h-1.5 w-1.5 rounded-full bg-[#3ec6a7] align-middle sm:inline-block" />
                  营业中
                </span>
              </div>
              {/* wreath on the mid-rail (cosier levels) */}
              {(state.level === 2 || state.level === 3) && (
                <span className="absolute left-1/2 top-[86px] flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full border-[3px] border-dashed border-[#3fae6a] text-[11px] sm:top-[96px]" aria-hidden>
                  🌸
                </span>
              )}
              {/* recessed lower panels */}
              <div className="absolute inset-x-2.5 bottom-3 top-[92px] grid grid-rows-2 gap-1.5 sm:top-[104px]">
                {[0, 1].map((i) => (
                  <span
                    key={i}
                    className="block border-2"
                    style={{
                      borderColor: doorStyle.panel,
                      background: "linear-gradient(180deg, rgba(0,0,0,0.16), rgba(255,255,255,0.14))",
                      boxShadow: `inset 0 0 0 2px ${doorStyle.trim}66, inset 2px 2px 4px rgba(58,36,48,0.35)`,
                      borderRadius: 3,
                    }}
                  />
                ))}
              </div>
              {/* brass kick plate + hinges */}
              <span className="absolute inset-x-1.5 bottom-1 h-2 border border-[var(--ink)]/50" style={{ background: "linear-gradient(180deg,#ffd166,#c98d2e)" }} />
              {[18, 62, 106].map((y) => (
                <span key={y} className="absolute left-0 h-3 w-1.5 border border-[var(--ink)]/60" style={{ top: y, background: "linear-gradient(90deg,#ffd166,#c98d2e)" }} />
              ))}
              {/* handle: brass bar, or a ring at the 月老殿 */}
              {state.level >= 5 ? (
                <span className="absolute right-2 top-[58%] block h-5 w-5 rounded-full border-[3.5px] shadow-[1.5px_1.5px_0_rgba(58,36,48,0.6)]" style={{ borderColor: "#e0a100", background: "radial-gradient(circle at 35% 30%, rgba(255,255,255,0.5), transparent 55%)" }} />
              ) : (
                <span className="absolute right-2 top-[52%] flex flex-col items-center">
                  <span className="block h-1.5 w-2.5 border border-[var(--ink)]/60 bg-[#c98d2e]" />
                  <span className="block h-11 w-[5px] rounded-full border border-[var(--ink)]/60 shadow-[1.5px_1.5px_0_rgba(58,36,48,0.55)]" style={{ background: "linear-gradient(90deg,#ffe9a8,#e0a100 55%,#b57e00)" }} />
                  <span className="block h-1.5 w-2.5 border border-[var(--ink)]/60 bg-[#c98d2e]" />
                </span>
              )}
              {/* door bell, top corner */}
              <span ref={doorBellRef} className="absolute right-1 top-0.5 block text-[13px] leading-none" style={{ transformOrigin: "50% 0%" }}>
                🔔
              </span>
            </div>
            {/* couplets flanking the frame at grander levels */}
            {state.level >= 4 && (
              <>
                <span className="font-pixel absolute -left-3.5 top-8 z-[6] border-2 border-[var(--ink)] bg-[#b02a2a] px-0.5 py-1 text-[9px] font-bold text-[#ffe9a8] shadow-[2px_2px_0_rgba(58,36,48,0.8)]" style={{ writingMode: "vertical-rl" }}>
                  天作之合
                </span>
                <span className="font-pixel absolute -right-3.5 top-8 z-[6] border-2 border-[var(--ink)] bg-[#b02a2a] px-0.5 py-1 text-[9px] font-bold text-[#ffe9a8] shadow-[2px_2px_0_rgba(58,36,48,0.8)]" style={{ writingMode: "vertical-rl" }}>
                  佳偶天成
                </span>
              </>
            )}
            {/* festival / season dressing on the frame */}
            {festival && (
              <span className="absolute -right-2 top-1 z-[6] rotate-6 border-2 border-[var(--ink)] bg-[#e63950] px-1 py-0.5 text-[10px] font-bold text-[#ffe9a8] shadow-[2px_2px_0_rgba(58,36,48,0.8)]">
                {festival.icon}
              </span>
            )}
            {season.name === "夏" && !festival && (
              <span className="absolute -right-2.5 top-6 z-[6] text-base leading-none" title="夏日风铃">🎐</span>
            )}
          </div>
          {/* stone threshold + welcome mat */}
          <span className="relative z-[4] mx-auto block h-2 w-[74px] border-2 border-[var(--ink)]/70 bg-gradient-to-b from-[#cfd8e3] to-[#9fb0c2] sm:w-[88px]" />
          <span
            className="fine-fabric relative z-[4] mx-auto -mt-0.5 flex h-4 w-[86px] items-center justify-center gap-1 border-2 border-[var(--ink)]/70 text-[8px] font-bold text-[#ffe9f1] sm:w-[102px]"
            style={{
              clipPath: "polygon(6% 0, 94% 0, 100% 100%, 0 100%)",
              background: "repeating-linear-gradient(90deg, rgba(255,255,255,0.16) 0 4px, transparent 4px 8px), linear-gradient(180deg,#c94f6d,#a03a56)",
            }}
          >
            <Heart size={9} color="#ffe9a8" /> 欢迎光临 <Heart size={9} color="#ffe9a8" />
          </span>
        </div>
        {/* A-frame sign + flower pots welcoming people in */}
        <div className="absolute bottom-1 left-[5.4rem] z-[2] hidden w-11 -rotate-2 sm:block" aria-hidden>
          <div className="border-[3px] border-[var(--ink)] bg-[#fffaf0] px-1 py-1 text-center shadow-[3px_3px_0_rgba(58,36,48,0.7)]" style={{ borderRadius: "4px 4px 2px 2px" }}>
            <span className="block text-[13px] leading-none">💌</span>
            <span className="mt-0.5 block text-[8px] font-bold leading-tight text-[#a03a56]">有缘人<br />进店看看</span>
          </div>
          <span className="mx-auto block h-1.5 w-8 border-x-[3px] border-b-[3px] border-[var(--ink)] bg-[#8a5a33]" />
        </div>
        <div className="absolute bottom-0.5 left-[4.9rem] z-[3] sm:left-[6.9rem]" aria-hidden>
          <PixelPlant size={26} />
        </div>
        {/* tall plant by the door */}
        {!state.renovations.includes("tree") && (
          <div className="absolute bottom-8 left-[7.6rem] z-[2] max-sm:hidden" style={{ filter: "drop-shadow(2px 3px 0 rgba(58,36,48,0.35))" }} aria-hidden>
            <PixelPlant size={38} />
          </div>
        )}
        {/* floor lamp behind the sofa, glowing after dark */}
        <div className="absolute bottom-8 right-[7.2rem] z-[1] hidden flex-col items-center sm:flex" aria-hidden>
          <span
            className="block h-6 w-9 border-[2.5px] border-[var(--ink)]"
            style={{
              clipPath: "polygon(24% 0, 76% 0, 100% 100%, 0 100%)",
              background: isNight || isDusk ? "linear-gradient(180deg,#ffe9a8,#ffb703)" : "linear-gradient(180deg,#fff3d9,#f2c9d4)",
              boxShadow: isNight || isDusk ? "0 0 20px 8px rgba(255,201,60,0.65)" : undefined,
            }}
          />
          <span className="block h-14 w-[3px] bg-[#7a4a2b]" />
          <span className="block h-1.5 w-6 rounded-full border border-[var(--ink)]/60 bg-[#a9713f]" />
        </div>
        {/* the shop cat's cushion corner */}
        {state.hasCat && (
          <div className="absolute bottom-1.5 right-[6.4rem] z-[2] hidden sm:block" aria-hidden title="店猫的窝">
            <span
              className="flex h-4 w-14 items-center justify-center rounded-full border-2 border-[var(--ink)]/60 text-[9px] leading-none shadow-[2px_2px_0_rgba(58,36,48,0.45)]"
              style={{ background: "repeating-radial-gradient(ellipse at 50% 50%, #ffe3ec 0 5px, #ffd1e0 5px 10px)" }}
            >
              🐾
            </span>
          </div>
        )}
        {/* sofa with cushions (right), plusher with level */}
        <div className="absolute bottom-7 right-0 z-[1] h-3 w-28 rounded-full bg-black/20 blur-[2px] sm:w-36" aria-hidden />
        <div className="absolute bottom-8 right-1 z-[2] w-24 sm:w-32" aria-hidden>
          <div
            className="fine-fabric relative h-12 border-2 border-[var(--ink)] shadow-[3px_3.5px_0_rgba(61,39,51,0.62),0_10px_18px_rgba(90,50,70,0.18)]"
            style={{
              borderRadius: "12px 12px 4px 4px",
              background: `repeating-linear-gradient(90deg, rgba(255,255,255,0.16) 0 3px, transparent 3px 30px), linear-gradient(180deg, ${accent.sofa}, ${accent.sofaDark})`,
            }}
          >
            <span className="fine-fabric absolute left-2 top-1.5 h-6 w-9 border-2 border-[var(--ink)]/45 bg-white/25" style={{ borderRadius: "8px 8px 3px 3px" }} />
            <span className="fine-fabric absolute right-2 top-1.5 h-6 w-9 border-2 border-[var(--ink)]/45 bg-white/25" style={{ borderRadius: "8px 8px 3px 3px" }} />
            <span className="absolute left-3.5 top-2.5 rotate-[-8deg] text-sm leading-none">🧸</span>
            <span className="absolute right-3.5 top-2.5 rotate-[8deg] text-sm leading-none">💗</span>
            {[[26, 10], [52, 10], [78, 10], [39, 24], [65, 24]].map(([bx = 0, by = 0]) => (
              <span key={`${bx}-${by}`} className="absolute h-1.5 w-1.5 rounded-full bg-black/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.5)]" style={{ left: bx, top: by }} />
            ))}
            <span
              className="absolute bottom-1 left-8 h-5 w-10 border-2 border-[var(--ink)]/40"
              style={{
                borderRadius: "3px 3px 6px 6px",
                background: "repeating-linear-gradient(90deg,#fff6d9 0 5px,#ffd1e0 5px 10px)",
                transform: "rotate(-3deg)",
              }}
            />
            <span
              className="absolute -left-2.5 bottom-0 z-[2] block h-11 w-5 border-2 border-[var(--ink)]/70"
              style={{
                borderRadius: "6px 6px 3px 3px",
                background: "repeating-linear-gradient(0deg,#fff6d9 0 5px,#ffb3c8 5px 10px,#fff6d9 10px 15px)",
                boxShadow: "inset -2px 0 3px rgba(58,36,48,0.25)",
              }}
            />
            <span className="absolute -left-2 bottom-0 h-8 w-4 border-[3px] border-[var(--ink)]" style={{ borderRadius: "8px 8px 3px 3px", background: accent.sofaDark }} />
            <span className="absolute -right-2 bottom-0 h-8 w-4 border-[3px] border-[var(--ink)]" style={{ borderRadius: "8px 8px 3px 3px", background: accent.sofaDark }} />
          </div>
          <span className="mx-2 block h-2 border-x-[3px] border-b-[3px] border-[var(--ink)] bg-[#7a4a2b]" />
        </div>
        <div className="absolute bottom-8 right-[9.6rem] z-[2] hidden flex-col items-center lg:flex" aria-hidden title="茶水小桌">
          <span className="flex items-end gap-0.5 leading-none"><PixelTeapot size={30} /><span className="text-sm">🍵</span></span>
          <span className="block h-1.5 w-14 border-2 border-[var(--ink)]/70 bg-gradient-to-b from-[#c98d54] to-[#8a5a33]" />
          <span className="flex w-10 justify-between"><span className="block h-5 w-1 bg-[#7a4a2b]" /><span className="block h-5 w-1 bg-[#7a4a2b]" /></span>
        </div>
        <span className="absolute bottom-1 right-[8.8rem] z-[2] hidden h-3.5 w-11 rounded-full border-2 border-[var(--ink)]/60 lg:block" style={{ background: "repeating-linear-gradient(90deg,#ffe3ec 0 6px,#ffd1e0 6px 12px)" }} aria-hidden />
        {state.decor.teaCorner && (
          <div className="pointer-events-none absolute bottom-[11rem] right-3 z-[3] flex flex-col items-center sm:bottom-[5.6rem] sm:right-[8.2rem]" title="姐妹下午茶角：铁姐们结拜一周年解锁，每月涨口碑" aria-hidden>
            <span className="flex items-end gap-0.5 leading-none"><PixelTeapot size={24} /><span className="text-base">🍰</span></span>
            <span className="mt-0.5 block h-1.5 w-12 border-2 border-[var(--ink)]/70 bg-[#a9713f]" />
          </div>
        )}
        {/* purchased renovations */}
        {state.renovations.includes("tree") && (
          <div className="pointer-events-none absolute bottom-9 left-[5.2rem] z-[2] px-2 text-center sm:left-[7.2rem]" title="红线许愿树" aria-hidden>
            <span className="block leading-none" style={{ filter: "drop-shadow(2px 3px 0 rgba(58,36,48,0.35))" }}>
              <PixelWishTree size={58} />
            </span>
          </div>
        )}
        {state.renovations.includes("fountain") && (
          <div className="pointer-events-none absolute bottom-7 right-2 z-[2] text-center sm:right-[21%]" title="姻缘喷泉" aria-hidden>
            <span className="block leading-none" style={{ filter: "drop-shadow(2px 3px 0 rgba(58,36,48,0.35))" }}><PixelFountain size={60} /></span>
            <span className="block whitespace-nowrap text-[9px] leading-none">✨🪙✨</span>
          </div>
        )}
        {state.renovations.includes("statue") && (
          <div className="pointer-events-none absolute bottom-11 left-[38%] z-[2] text-center sm:left-[31%]" title="月老雕像" aria-hidden>
            <span className="block leading-none" style={{ filter: "drop-shadow(0 0 8px rgba(255,183,3,0.75))" }}><PixelStatue size={44} /></span>
            <span className="font-pixel mx-auto block w-fit border-2 border-[#7a1f1f] bg-[#b02a2a] px-1 text-[9px] font-bold text-[#ffe9a8]">月老</span>
          </div>
        )}
        {/* staff on duty */}
        {state.staff.eye && (
          <div className="absolute bottom-10 left-[8.6rem] z-[13] flex flex-col items-center max-sm:left-[6.2rem]" title="眼光型红娘阿珍在岗">
            <span className="art-rim block"><PixelAvatar
              appearance={{ skin: "#ffe0c2", hair: "#4a3220", hairStyle: 2, shirt: "#9a86c8", accessory: 1, outfit: 3, build: 0, portrait: 3 }} gender="女"
              size={62}
              label="阿珍"
            /></span>
            <span className="ground-shadow -mt-0.5 block" style={{ width: 30 }} aria-hidden />
            <span className="whitespace-nowrap border border-[var(--ink)] bg-[#e8e3ff] px-0.5 text-[9px] max-sm:hidden font-bold shadow-[1.5px_1.5px_0_rgba(58,36,48,0.8)]">👀 阿珍</span>
          </div>
        )}
        {state.staff.talk && (
          <div className="absolute bottom-10 right-14 z-[13] flex flex-col items-center sm:right-[10.5rem]" title="口才型红娘大刘在岗">
            <span className="art-rim block"><PixelAvatar
              appearance={{ skin: "#f6cfa0", hair: "#33241c", hairStyle: 9, shirt: "#7ea6c9", accessory: 5, outfit: 2, build: 2, portrait: 8 }} gender="男"
              size={62}
              label="大刘"
            /></span>
            <span className="ground-shadow -mt-0.5 block" style={{ width: 30 }} aria-hidden />
            <span className="whitespace-nowrap border border-[var(--ink)] bg-[#dbeafe] px-0.5 text-[9px] max-sm:hidden font-bold shadow-[1.5px_1.5px_0_rgba(58,36,48,0.8)]">🗣️ 大刘</span>
          </div>
        )}
        {/* ornate rug under the date table */}
        <div
          className="pointer-events-none absolute bottom-1 left-1/2 z-[2] h-11 w-64 max-w-[78%] -translate-x-1/2 rounded-full border-[3px]"
          style={{
            borderColor: accent.rugRing,
            background: `radial-gradient(ellipse 58% 62% at 50% 50%, rgba(255,255,255,0.75), rgba(255,255,255,0) 72%), repeating-radial-gradient(ellipse 100% 100% at 50% 50%, ${accent.rug} 0 9px, rgba(255,255,255,0.55) 9px 11px)`,
            boxShadow: "inset 0 0 0 3px rgba(255,255,255,0.6), 0 3px 6px rgba(90,50,30,0.3)",
          }}
          aria-hidden
        >
          <span className="fine-embroidery pointer-events-none absolute inset-1 rounded-full opacity-60" aria-hidden />
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-45">
            <Heart size={20} color={accent.rugRing} />
          </span>
          <span className="absolute -left-3 top-1/2 h-8 w-3 -translate-y-1/2" style={{ background: `repeating-linear-gradient(0deg, ${accent.rugRing} 0 2px, transparent 2px 5px)` }} />
          <span className="absolute -right-3 top-1/2 h-8 w-3 -translate-y-1/2" style={{ background: `repeating-linear-gradient(0deg, ${accent.rugRing} 0 2px, transparent 2px 5px)` }} />
        </div>
        {/* red thread between the selected pair */}
        {selected.length === 2 && (() => {
          const [ca, cb] = selected.map((id) => state.clients.find((c) => c.id === id));
          const sameGender = ca && cb && ca.gender === cb.gender;
          const color = sameGender ? (state.buddyDiscovered ? "#4e9a8a" : "#9aa0a8") : "#e6335f";
          return (
            <svg
              className="pointer-events-none absolute inset-0 z-[15] h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden
            >
              <path
                ref={threadGlowRef}
                d="M42.5,72 Q52.5,81 62.5,72"
                fill="none"
                stroke={color}
                strokeWidth={7}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                opacity={0.22}
                className="thread-ribbon-glow"
              />
              <path
                d="M42.5,72 Q52.5,81 62.5,72"
                fill="none"
                stroke={color}
                strokeWidth={3.2}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                className="red-thread thread-ribbon-core"
                ref={threadPathRef}
              />
              <path
                ref={threadCoreRef}
                d="M42.5,72 Q52.5,81 62.5,72"
                fill="none"
                stroke="#ffffff"
                strokeWidth={1}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                opacity={0.5}
                className="red-thread"
              />
              <circle ref={threadDotARef} cx={42.5} cy={72} r={1.4} fill={color} stroke="#fff" strokeWidth={0.5} />
              <circle ref={threadDotBRef} cx={62.5} cy={72} r={1.4} fill={color} stroke="#fff" strokeWidth={0.5} />
            </svg>
          );
        })()}
        {/* center date table appears when two are selected */}
        {selected.length === 2 && (
          <div className="absolute bottom-1.5 left-1/2 z-10 -translate-x-1/2 text-center" aria-hidden>
            {/* chair backs either side of the table */}
            <span className="absolute -left-9 bottom-1 block h-9 w-3.5 border-[2.5px] border-[var(--ink)] bg-gradient-to-b from-[#e88ca0] to-[#c94f6d]" style={{ borderRadius: "7px 7px 2px 2px" }} />
            <span className="absolute -right-9 bottom-1 block h-9 w-3.5 border-[2.5px] border-[var(--ink)] bg-gradient-to-b from-[#7ea6c9] to-[#4a7ba6]" style={{ borderRadius: "7px 7px 2px 2px" }} />
            <span className="anim-heart relative z-10 inline-block"><Heart size={18} /></span>
            <span className="-mt-1 flex items-end justify-center gap-1 text-lg leading-none">
              <span className="relative">
                ☕
                <span className="anim-bubble absolute -top-3 left-1 text-[9px] text-white/90" aria-hidden>〰</span>
              </span>
              <span className="text-base">🌹</span>
              <span>🍰</span>
            </span>
            <span
              className="fine-fabric mx-auto block h-3 w-24 border-2 border-[var(--ink)] shadow-[3px_3.5px_0_rgba(61,39,51,0.68),0_8px_14px_rgba(90,50,70,0.18)]"
              style={{
                borderRadius: "50%",
                background:
                  "repeating-linear-gradient(45deg, rgba(255,93,143,0.35) 0 7px, rgba(255,255,255,0.9) 7px 14px), linear-gradient(180deg,#fff,#ffe3ec)",
              }}
            />
            <span className="mx-auto block h-3.5 w-2 border-x-2 border-[var(--ink)] bg-[#7a4a2b]" />
          </div>
        )}
        {state.hasCat && catAgent && (
          <button
            type="button"
            ref={refInto(elRefs.current, CAT_ID)}
            onClick={pokeCat}
            aria-label="逗一下店猫，它会喵喵叫"
            title="店猫（点它试试）"
            className="scene-walker absolute flex flex-col items-center px-0.5"
            style={{
              left: `${reduced ? catAgent.homeX : catAgent.x}%`,
              bottom: reduced ? 6 : catAgent.y,
              zIndex: 20 - Math.round(catAgent.y / 6),
            }}
          >
            <span
              ref={refInto(bubbleRefs.current, CAT_ID)}
              className="anim-bubble absolute -top-6 whitespace-nowrap speech-bubble border-2 border-[var(--ink)] bg-white px-1.5 py-0.5 text-[11px] font-bold leading-tight"
              style={{ opacity: 0, transition: "opacity 0.25s ease" }}
              aria-hidden
            >
              {catAgent.activity}
            </span>
            <span ref={refInto(flipRefs.current, CAT_ID)} data-f={catAgent.facing} className="scene-flip block" style={{ transform: `scaleX(${catAgent.facing})` }}>
              <span ref={refInto(bobRefs.current, CAT_ID)} className="scene-bob block">
                <PixelCat size={36} />
              </span>
            </span>
            <span ref={refInto(shadowRefs.current, CAT_ID)} className="ground-shadow -mt-0.5 block" style={{ width: 28 }} aria-hidden />
          </button>
        )}
        {/* clients wandering the shop */}
        {state.clients.map((c, idx) => {
          const a = sceneAgents.get(c.id);
          if (!a) return null;
          const isSel = selected.includes(c.id);
          const isHint = hintIds.includes(c.id);
          // Reduced motion: everyone stands at a tidy fixed spot (the
          // selected pair at the table) instead of mid-wander positions.
          const displayLeft = reduced
            ? isSel && selected.length === 2
              ? (TABLE_SPOTS[selected.indexOf(c.id)]?.[0] ?? a.homeX)
              : a.homeX
            : a.x;
          const displayBottom = reduced
            ? isSel && selected.length === 2
              ? 18
              : 8 + (idx % 3) * 12
            : a.y;
          return (
            <button
              key={c.id}
              type="button"
              ref={refInto(elRefs.current, c.id)}
              onClick={() => {
                a.hop = 0.45;
                onPick(c.id);
              }}
              aria-label={`在场景中选择${c.name}`}
              aria-pressed={isSel}
              className="scene-walker absolute flex flex-col items-center px-0.5"
              style={{
                left: `${displayLeft}%`,
                bottom: displayBottom,
                zIndex: isSel && selected.length === 2 ? 40 : 20 - Math.round(displayBottom / 6),
              }}
            >
              {isSel || isHint ? (
                <span className={isSel ? "anim-heart absolute -top-5" : "absolute -top-5"}>
                  <Heart size={17} color={isSel ? "#ff5d8f" : "#ffb703"} />
                </span>
              ) : (
                <span
                  ref={refInto(bubbleRefs.current, c.id)}
                  className="anim-bubble absolute -top-6 whitespace-nowrap speech-bubble border-2 border-[var(--ink)] bg-white px-1.5 py-0.5 text-[11px] leading-tight"
                  style={{ opacity: reduced && c.patience > 5 ? 0 : reduced ? 1 : 0, transition: "opacity 0.25s ease" }}
                  aria-hidden
                >
                  {c.patience <= 5 ? "⏳" : a.activity}
                </span>
              )}
              {(isSel || isHint) && (
                <span className={`select-ring ${isHint && !isSel ? "select-ring-gold" : ""} absolute bottom-3.5`} aria-hidden />
              )}
              <span ref={refInto(flipRefs.current, c.id)} data-f={a.facing} className="scene-flip relative block" style={{ transform: `scaleX(${a.facing})` }}>
                <span ref={refInto(bobRefs.current, c.id)} className="scene-bob scene-client-avatar block" style={{ ["--avatar-h" as string]: Math.min(1.09, Math.max(0.92, (c.height || 170) / 170)) }}>
                  <PixelAvatar appearance={c.appearance} size={72} label={c.name} gender={c.gender} vip={c.vip} age={c.age} mood={isSel ? "blush" : c.patience <= 5 ? "sad" : "normal"} />
                </span>
              </span>
              <span ref={refInto(shadowRefs.current, c.id)} className="ground-shadow -mt-1 block" style={{ width: 36 }} aria-hidden />
              <span
                className={`name-plate mt-0.5 max-w-16 truncate border-[1.5px] border-[var(--ink)] px-1 text-[10px] font-bold leading-tight ${
                  isSel ? "bg-[var(--pink)] text-white" : isHint ? "bg-[var(--gold)]" : "bg-white/94"
                }`}
              >
                {c.vip ? "👑" : ""}{c.secondGen ? "👶" : ""}{c.buddyId ? (c.gender === "男" ? "🍺" : "🧋") : ""}{c.name}
              </span>
            </button>
          );
        })}
        {/* departed clients walking out through the door */}
        {ghosts.map((c) => {
          const a = sceneAgents.get(c.id);
          if (!a) return null;
          return (
            <div
              key={`ghost-${c.id}`}
              ref={refInto(elRefs.current, c.id)}
              className="scene-walker pointer-events-none absolute flex flex-col items-center px-0.5"
              style={{ left: `${a.x}%`, bottom: a.y, zIndex: 20 - Math.round(a.y / 6) }}
              aria-hidden
            >
              <span
                ref={refInto(bubbleRefs.current, c.id)}
                className="anim-bubble absolute -top-6 whitespace-nowrap speech-bubble border-2 border-[var(--ink)] bg-white px-1.5 py-0.5 text-[11px] leading-tight"
                style={{ opacity: 0, transition: "opacity 0.25s ease" }}
              >
                👋
              </span>
              <span ref={refInto(flipRefs.current, c.id)} data-f={a.facing} className="scene-flip relative block" style={{ transform: `scaleX(${a.facing})` }}>
                <span ref={refInto(bobRefs.current, c.id)} className="scene-bob scene-client-avatar block" style={{ ["--avatar-h" as string]: Math.min(1.09, Math.max(0.92, (c.height || 170) / 170)) }}>
                  <PixelAvatar appearance={c.appearance} size={72} label={c.name} gender={c.gender} vip={c.vip} age={c.age} mood="blush" />
                </span>
              </span>
              <span ref={refInto(shadowRefs.current, c.id)} className="ground-shadow -mt-1 block" style={{ width: 36 }} />
              <span className="name-plate mt-0.5 max-w-16 truncate border-[1.5px] border-[var(--ink)] bg-white/94 px-1 text-[10px] font-bold leading-tight">
                {c.name}
              </span>
            </div>
          );
        })}
        {state.clients.length === 0 && (
          <div className="absolute inset-x-0 bottom-14 z-10 px-4 text-center">
            <p className="text-2xl" aria-hidden>🏮</p>
            <p className="mt-1 text-sm font-bold text-[var(--dim)]">
              店里暂时没人，推进时间等新客户推门进来吧（约每周 2 位）
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

// Settlement numbers count up instead of appearing flat.
function AnimatedNumber({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    let raf = 0;
    let start = 0;
    const tick = (now: number) => {
      // Anchor on the first frame's timestamp and clamp: a frame time
      // earlier than performance.now() would otherwise blow the cubic
      // easing up into a huge transient number.
      if (start === 0) start = now;
      const t = Math.max(0, Math.min(1, (now - start) / 650));
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(value * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <>
      {shown > 0 ? "+" : shown < 0 ? "-" : ""}
      {fmt(Math.abs(shown))}
    </>
  );
}

// ---------- Client card ----------

function ClientCard({
  client,
  selected,
  hinted,
  busy,
  eyeStaff,
  fortuneBoost,
  triedWithSelected,
  onPick,
  onTalk,
  onHearStory,
  onResolveKnot,
  onNegotiate,
  onRemedy,
  scoutActive,
  trustSign = false,
  coins,
  day,
  slotsLeft,
}: {
  client: Client;
  selected: boolean;
  hinted: boolean;
  busy: boolean;
  eyeStaff: boolean;
  fortuneBoost: boolean;
  triedWithSelected: boolean;
  onPick: () => void;
  onTalk: (topic: TalkTopic) => void;
  onHearStory: () => void;
  onResolveKnot: (choiceIndex: number) => void;
  onNegotiate: (mode: "bargain" | "rush" | "decline") => void;
  onRemedy: (mode: "apology" | "treat" | "rematch") => void;
  scoutActive: boolean;
  trustSign?: boolean;
  coins: number;
  day: number;
  slotsLeft: number;
}) {
  const patiencePct = Math.max(0, Math.min(100, (client.patience / client.maxPatience) * 100));
  const patienceColor = patiencePct > 50 ? "var(--mint)" : patiencePct > 25 ? "var(--gold)" : "#e63946";
  const knowDeal = client.revealed >= 1 || eyeStaff;
  return (
    <article
      className="px-panel relative overflow-hidden p-3 transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5"
      style={{
        background: selected
          ? "linear-gradient(180deg,#fdf0f3,#f8dbe4)"
          : hinted
            ? "linear-gradient(180deg,#fdf8e8,#f6e8c4)"
            : undefined,
        outline: selected ? "2.5px solid var(--pink)" : hinted ? "2.5px solid var(--gold)" : undefined,
        outlineOffset: -3,
        boxShadow: selected
          ? "3px 4px 0 rgba(80,48,63,0.5), 0 18px 36px rgba(196,61,104,0.22), inset 0 0 0 1px rgba(255,255,255,0.8)"
          : undefined,
      }}
    >
      <span
        aria-hidden
        className="card-ribbon absolute inset-x-0 top-0 h-2"
        style={
          client.gender === "女"
            ? { ["--ribbon-a" as string]: "#df93a6", ["--ribbon-b" as string]: "#f3c3d2" }
            : { ["--ribbon-a" as string]: "#8fb0c9", ["--ribbon-b" as string]: "#c3d8e8" }
        }
      />
      {(client.vip || client.secondGen || client.commission || client.bioRare || (client.knotState === "pending" && client.bioUnlocked >= 2) || (hinted && !selected)) && (
        <span className="mb-1.5 flex flex-wrap gap-1">
          {client.secondGen && (
            <span className="px-chip -rotate-2 bg-[#d8f3e8] px-1.5 py-0.5 text-[10px] font-bold" title={`父母：${client.origin}`}>
              👶 二代客户
            </span>
          )}
          {hinted && !selected && (
            <span className="px-chip -rotate-2 bg-[var(--gold)] px-1.5 py-0.5 text-[10px] font-bold">
              月老推荐
            </span>
          )}
          {client.commission && (
            <span className="px-chip -rotate-1 bg-[#ffe3ec] px-1.5 py-0.5 text-[10px] font-bold" title={client.commission.text}>
              📋 委托 · 还剩 {Math.max(0, client.commission.deadlineDay - day)} 天 · 赏金 {client.commission.bounty}
            </span>
          )}
          {client.bioRare && (
            <span className="px-chip rotate-1 bg-[#ffe9a8] px-1.5 py-0.5 text-[10px] font-bold" title="稀有故事：小传值得集齐三章">
              ✨ 稀有故事
            </span>
          )}
          {client.knotState === "pending" && client.bioUnlocked >= 2 && (
            <span className="px-chip -rotate-1 bg-[#e8e3ff] px-1.5 py-0.5 text-[10px] font-bold">
              🪢 心结待解
            </span>
          )}
          {client.vip && (
            <span className="px-chip ml-auto rotate-2 bg-[var(--gold)] px-1.5 py-0.5 text-[10px] font-bold">
              👑 VIP
            </span>
          )}
        </span>
      )}
      <button
        type="button"
        onClick={onPick}
        aria-label={`选择客户${client.name}`}
        aria-pressed={selected}
        className="block w-full text-left"
      >
        <div className="flex items-start gap-2">
          <span className={`avatar-frame ${client.gender === "男" ? "avatar-frame-m" : ""} relative shrink-0 px-1 pt-1`}>
            <PixelAvatar appearance={client.appearance} size={88} variant="bust" label={`${client.name}的像素形象`} gender={client.gender} vip={client.vip} age={client.age} mood={selected ? "blush" : "normal"} />
            <span className="absolute -bottom-1 -right-2 text-base" aria-hidden title={client.job}>
              {JOB_PROPS[client.job] ?? "💼"}
            </span>
          </span>
          <div className="min-w-0">
            <p className="font-pixel truncate text-base font-bold">
              {client.name}
              <span className="ml-1 text-xs font-normal text-[var(--dim)]">
                {client.gender} · {client.age}岁
              </span>
            </p>
            <p className="text-xs text-[var(--dim)]">
              {client.job} · {client.height}cm · {client.education} · {client.hometown}人
              <span
                className="ml-1.5 whitespace-nowrap font-bold"
                style={{ color: client.favor >= 65 ? "#0e7c66" : client.favor <= 35 ? "#c0392b" : undefined }}
                title="客户对介绍所的信任（不是心动）：认真倾听需求、补贴约会会涨；连环盘问、问到敏感话题、硬凑不合适的人会掉。信任高：好劝说、约会更配合（成功率+3%）；信任≤25：不配合（成功率-5%），耐心每天掉 2 天"
              >
                🤝信任 {client.favor}
                {client.favor >= 70 ? " · 很配合" : client.favor <= 25 ? " · 不配合！" : ""}
              </span>
            </p>
            {/* Known profile lines read as facts; unknown ones collapse
                into quiet "待打听" tags instead of rows of ？？？.
                阿珍 only sees through dealbreakers, not whole profiles. */}
            {client.knownTopics.includes("income") && (
              <p className="text-[11px] text-[var(--dim)]">
                💼 月薪 {client.income}k · {client.housing}{client.hasCar ? " · 有车" : " · 没车"}
              </p>
            )}
            {client.knownTopics.includes("family") && (
              <p className="text-[11px] text-[var(--dim)]">🏠 {client.family}</p>
            )}
            {client.knownTopics.includes("lifestyle") && (
              <p className="text-[11px] text-[var(--dim)]">
                🌙 {client.schedule} · {client.spending} · {client.pet} · {client.habits}
              </p>
            )}
            {client.knownTopics.includes("marriage") && (
              <p className="text-[11px] text-[var(--dim)]">
                💍 {client.marryWhen} · {client.kids} · {client.settle}
              </p>
            )}
            {client.knownTopics.length < 4 && (
              <p className="mt-0.5 flex flex-wrap gap-1" aria-label="还没打听的档案">
                {(
                  [
                    ["income", "💼 收入房车"],
                    ["family", "🏠 家庭"],
                    ["lifestyle", "🌙 生活方式"],
                    ["marriage", "💍 婚恋观"],
                  ] as const
                )
                  .filter(([id]) => !client.knownTopics.includes(id))
                  .map(([id, label]) => (
                    <span
                      key={id}
                      className="rounded-md border border-dashed border-[#c9a0b4] bg-white/60 px-1.5 py-px text-[10px] font-bold text-[var(--dim)]"
                    >
                      {label} · 待打听
                    </span>
                  ))}
              </p>
            )}
            <p className="mt-0.5 text-[11px] font-bold text-[#8a5a33]">
              🎯 要求：{requirementText(client)}
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              {client.traits.map((t) => (
                <span key={t} className="px-tag bg-[#ffe3ec] px-1 text-[10px] font-bold">{t}</span>
              ))}
              {client.hobbies.map((h) => (
                <span key={h} className="px-tag bg-[#d8f3e8] px-1 text-[10px] font-bold">{h}</span>
              ))}
              {fortuneBoost && (
                <span className="px-tag bg-[#fff6d9] px-1 text-[10px] font-bold" title="今日运势加持，配对契合度 +4">
                  ✨ 今日运势
                </span>
              )}
              {triedWithSelected && (
                <span className="px-tag bg-[#dee2e6] px-1 text-[10px] font-bold text-[var(--dim)]">
                  和已选的介绍过
                </span>
              )}
              {client.rematchBoost && (
                <span className="px-tag bg-[#ffe3ec] px-1 text-[10px] font-bold" title="优先换人再约：下一次恋爱介绍少占 1 个时段、成功率 +5%">
                  🔁 优先再约
                </span>
              )}
              {client.buddyId && (
                <span className="px-tag bg-[#d8f3e8] px-1 text-[10px] font-bold">
                  {client.gender === "男" ? "🍺 铁哥们" : "🧋 铁姐们"}：{client.buddyName}
                  {client.wingmanBoost ? " · 僚机+10%" : ""}
                </span>
              )}
            </div>
          </div>
        </div>
        <p className="mt-2 text-xs">
          想要：<b className="text-[var(--pink-dark)]">{client.want}</b>
          <span className="text-[var(--dim)]">
            {" "}· 雷区：{knowDeal ? client.dealbreaker : "？？？（聊天打听）"}
          </span>
        </p>
        <p className="quote-paper mt-1.5 line-clamp-2 min-h-8 rounded-lg border-[1.5px] border-dashed border-[#d8a8b8] px-2 py-1 text-xs italic leading-relaxed text-[var(--dim)] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">「{client.quote}」</p>
        {client.revealed >= 2 && (
          <p className="quote-paper mt-1 rounded-lg border-[1.5px] border-dashed border-[var(--pink)] px-2 py-1 text-[11px] shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
            💗 真心话：「{client.trueHeart}」
          </p>
        )}
        <div className="mt-2 flex items-center gap-1.5 text-[10px] font-bold">
          <span className="shrink-0" title="耐心=客户愿意等你安排的剩余天数。每天等候 -1（信任≤25 时 -2），聊天连问、介绍失败、劝说也会消耗；归零离店并扣口碑">
            ⏳耐心
          </span>
          <span className="h-2.5 flex-1 overflow-hidden rounded-full border-[1.5px] border-[var(--ink)] bg-white shadow-[inset_0_1.5px_3px_rgba(90,50,70,0.18)]" role="img" aria-label={`耐心还能等${client.patience}天，归零离店口碑减${client.vip ? 2 : 1}`}>
            <span className="px-bar block h-full transition-[width] duration-500" style={{ width: `${patiencePct}%`, backgroundColor: patienceColor }} />
          </span>
          <span className={`shrink-0 ${client.patience <= 5 ? "font-bold text-red-600" : ""}`}>
            还能等 {client.patience} 天{client.patience <= 5 ? " · 快走了！" : ""}
          </span>
        </div>
        <p className="mt-0.5 text-[10px] text-[var(--dim)]">
          耐心归零离店，口碑 -{client.vip ? 2 : 1}
          {client.favor <= 25 ? " · 信任太低，耐心每天掉 2 天" : " · 等一天 -1"}
          {client.commission ? ` · 📋委托还剩 ${Math.max(0, client.commission.deadlineDay - day)} 天` : ""}
        </p>
      </button>
      <div className="mt-2">
        <p className="text-[10px] font-bold text-[var(--dim)]">
          💬 聊天打听（占接待时段；关键信息耐心消耗更高，次要信息便宜）
        </p>
        {client.talksToday >= 1 && (
          <p className={`mt-0.5 text-[10px] font-bold ${client.talksToday >= 2 ? "text-red-600" : "text-amber-700"}`}>
            ⚠️ 今天已和 TA 聊了 {client.talksToday} 个话题，再连问代价递增（时段/耐心↑、信任↓），明天再聊重置
          </p>
        )}
        <div className="mt-1 flex flex-wrap gap-1" role="group" aria-label={`和${client.name}聊天打听`}>
          {TALK_TOPIC_INFO.map((topic) => {
            const done =
              topic.id === "heart" ? client.revealed >= 2 : client.knownTopics.includes(topic.id);
            const cost = talkCost(client, topic.id, scoutActive, trustSign);
            const noSlots = slotsLeft < cost.slots;
            const willLeave = !done && cost.patience >= client.patience;
            return (
              <button
                key={topic.id}
                type="button"
                className="px-btn px-1.5 py-1 text-left text-[11px] leading-tight"
                style={{
                  background: done ? "#d8f3e8" : willLeave ? "#ffe0e0" : topic.tier === "关键" ? "#e8e3ff" : "#fff6d9",
                }}
                disabled={busy || done || noSlots}
                onClick={() => onTalk(topic.id)}
                aria-label={
                  done
                    ? `和${client.name}聊${topic.name}，已打听`
                    : `和${client.name}聊${topic.name}，${topic.tier}信息，占${cost.slots}个时段，耐心减${cost.patience}${willLeave ? "，耐心会耗尽离店" : ""}${noSlots ? "，今天时段不够" : ""}`
                }
                title={
                  done
                    ? "已打听"
                    : `${topic.tier}信息 · ${cost.slots} 时段 · 耐心 -${cost.patience}${client.talksToday >= 1 ? "（同一天连问代价递增）" : ""}${willLeave ? " · ⚠️ 耐心会耗尽，TA 会离店扣口碑" : ""}`
                }
              >
                <span className="block font-bold">
                  {done ? "✓ " : ""}{topic.icon} {topic.name}
                  <span className="ml-0.5 text-[9px] text-[var(--dim)]">{topic.tier}</span>
                </span>
                {!done && (
                  <span className={`block text-[9px] font-bold ${willLeave ? "text-red-600" : "text-[var(--dim)]"}`}>
                    {noSlots ? "时段不够" : `${cost.slots}时段 · 耐心-${cost.patience}${willLeave ? " ⚠️会走" : ""}`}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {slotsLeft === 0 && (
          <p className="mt-1 text-[11px] font-bold text-red-600">🌙 今天时段用完了，推进到明天再接待</p>
        )}
      </div>
      <div className="mt-2 border-t border-dashed border-[#d8a8b8] pt-1.5">
        {(client.growthNote || client.referralFrom || client.returnCount > 0) && (
          <p className="mb-1 text-[11px] font-bold text-[#0e7c66]">
            {client.returnCount > 0 ? `🚪 二次进店（第 ${client.returnCount + 1} 次来）` : ""}
            {client.referralFrom ? ` 👂 由 ${client.referralFrom} 介绍进店` : ""}
            {client.growthNote ? ` 🌱 近况：${client.growthNote}` : ""}
          </p>
        )}
        <p className="text-[11px] font-bold">
          📖 小传《{client.bioTitle}》
          <span className="ml-1 text-[10px] font-bold text-[var(--dim)]">
            已解锁 {client.bioUnlocked}/3 章{client.bioRare ? " · ✨稀有" : ""}
          </span>
        </p>
        <div className="mt-1 flex flex-col gap-1 text-xs leading-relaxed">
          <p><b>📜 来历：</b>{client.bioOrigin}</p>
          {client.bioUnlocked >= 2 ? (
            <p><b>🪢 心结：</b>{client.bioKnot}</p>
          ) : (
            <p className="font-bold text-[var(--dim)]">🔒 心结章：TA 为什么怕「雷区」，听故事或聊雷区真心话解锁（敏感章信任-3，否则+4，耐心-1）。</p>
          )}
          {client.bioUnlocked >= 3 ? (
            <>
              <p><b>🌟 愿望：</b>{client.bioWish}</p>
              <p className="font-bold text-[#0e7c66]">
                💡 心仪场子：{DATE_PLANS.find((d) => d.id === client.bioWishPlan)?.name ?? "咖啡馆"}（+3）· 心仪话题：{TOPIC_CARDS.find((t) => t.id === client.bioWishTopic)?.name ?? "聊美食"}（+2）· 劝说放宽硬条件更容易
              </p>
            </>
          ) : (
            <p className="font-bold text-[var(--dim)]">
              🔒 愿望章：{client.bioUnlocked >= 2 ? `信任到 70 解锁（现在 ${client.favor}）` : "先解锁心结章，再把信任提到 70"}，或撮合成功自动解锁；解锁后心仪场子/话题有约会加成。
            </p>
          )}
        </div>
        {client.bioUnlocked < 3 && (
          <button
            type="button"
            className="px-btn mt-1.5 w-full px-2 py-1.5 text-xs"
            style={{ background: "#e8e3ff" }}
            disabled={busy || slotsLeft < 1 || (client.bioUnlocked === 2 && client.favor < 70)}
            onClick={onHearStory}
            aria-label={
              client.bioUnlocked < 2
                ? `听${client.name}的故事，解锁心结章，占1个时段，耐心减1`
                : client.favor < 70
                  ? `听${client.name}的愿望章需要信任70，现在${client.favor}`
                  : `听${client.name}的故事，解锁愿望章，占1个时段，信任加5`
            }
          >
            {slotsLeft < 1
              ? "🌙 时段不够，明天再听 TA 的故事"
              : client.bioUnlocked < 2
                ? "📖 听 TA 的故事 · 解锁心结章（1时段）"
                : client.favor < 70
                  ? `🔒 愿望章需信任 70（现在 ${client.favor}）`
                  : "📖 听 TA 的故事 · 解锁愿望章（1时段）"}
          </button>
        )}
        {client.knotState === "done" && (
          <p className="mt-1.5 border-2 border-[#3ec6a7] bg-[#e6f7f0] px-2 py-1 text-[11px] font-bold">
            🪢 心结已解「{client.knotTitle}」：{client.knotLine}（介绍成功率 +4%）
          </p>
        )}
        {client.knotState === "ignored" && (
          <p className="mt-1.5 border-2 border-[#adb5bd] bg-[#f1f3f5] px-2 py-1 text-[11px] font-bold text-[var(--dim)]">
            🪢 心结未解「{client.knotTitle}」：TA 介绍时有点放不开（成功率 -3%）
          </p>
        )}
        {client.knotKind && client.knotState === "pending" && client.bioUnlocked >= 2 && (
          <div className="mt-1.5 border-2 border-[#9a86c8] bg-[#f3f0ff] p-2">
            <p className="text-xs font-bold">🪢 心结事件 · {client.knotTitle}</p>
            <p className="mt-0.5 text-xs leading-relaxed">{client.knotText}</p>
            <div className="mt-1.5 flex flex-col gap-1" role="group" aria-label={`处理${client.name}的心结`}>
              {client.knotChoices.map((label, i) => (
                <button
                  key={label}
                  type="button"
                  className="px-btn px-2 py-1.5 text-left text-[11px] leading-tight"
                  style={{ background: i === 0 ? "#ffe3ec" : i === 1 ? "#fff6d9" : "#fff" }}
                  disabled={busy || (i < 2 && slotsLeft < 1) || (i === 0 && coins < 30)}
                  onClick={() => onResolveKnot(i)}
                  aria-label={`心结抉择：${label}${i < 2 && slotsLeft < 1 ? "，时段不够" : ""}${i === 0 && coins < 30 ? "，金币不够" : ""}`}
                >
                  <span className="font-bold">{label}</span>
                  {(i < 2 && slotsLeft < 1) || (i === 0 && coins < 30) ? (
                    <span className="block text-[9px] font-bold text-red-600">{i === 0 && coins < 30 ? "金币不够 30" : "🌙 时段不够"}</span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {client.commission && (
        <div className="mt-2 border-t border-dashed border-[#d8a8b8] pt-1.5">
          <p className="text-[10px] font-bold text-[var(--dim)]">
            📋 委托谈判（每单一次）：赏金 {client.commission.bounty} · 还剩 {Math.max(0, client.commission.deadlineDay - day)} 天
            {client.commission.minScore > 0 ? ` · 要求契合度≥${client.commission.minScore}` : ""}
            {client.commission.rush ? " · 已加急" : client.commission.negotiated ? " · 已谈过" : ""}
          </p>
          <div className="mt-1 flex flex-wrap gap-1" role="group" aria-label={`和${client.name}谈判委托`}>
            <button
              type="button"
              className="px-btn px-1.5 py-1 text-left text-[11px] leading-tight"
              style={{ background: "#fff6d9" }}
              disabled={busy || client.commission.negotiated || slotsLeft < 1}
              onClick={() => onNegotiate("bargain")}
              aria-label={`和${client.name}议价，1时段，成功赏金加四成但期限缩短三天且要求契合度至少60，失败信任减6`}
              title="1 时段 · 成功：赏金 +40%（上限+160），期限 -3 天，要求契合度≥60；失败：信任 -6、期限 -1 天。信任和口碑越高越容易成"
            >
              <span className="block font-bold">🤝 议价</span>
              <span className="block text-[9px] font-bold text-[var(--dim)]">1时段 · 赏金+40% / 期限-3天 / 契合≥60</span>
            </button>
            <button
              type="button"
              className="px-btn px-1.5 py-1 text-left text-[11px] leading-tight"
              style={{ background: "#ffe3ec" }}
              disabled={busy || client.commission.negotiated || slotsLeft < 1}
              onClick={() => onNegotiate("rush")}
              aria-label={`把${client.name}的委托改加急，1时段，期限缩到三天内赏金加六成`}
              title="1 时段 · 期限缩到 3 天内，赏金 +60%，信任 +4"
            >
              <span className="block font-bold">⏩ 加急</span>
              <span className="block text-[9px] font-bold text-[var(--dim)]">1时段 · 3天内 / 赏金+60%</span>
            </button>
            <button
              type="button"
              className="px-btn px-1.5 py-1 text-left text-[11px] leading-tight"
              style={{ background: "#fff" }}
              disabled={busy}
              onClick={() => onNegotiate("decline")}
              aria-label={`婉拒${client.name}的委托，不占时段，信任减2，避免过期惩罚`}
              title="不占时段 · 信任 -2，避免过期时信任 -10、耐心 -5"
            >
              <span className="block font-bold">🙏 婉拒保口碑</span>
              <span className="block text-[9px] font-bold text-[var(--dim)]">0时段 · 信任-2</span>
            </button>
          </div>
        </div>
      )}
      {(client.needsRemedy || client.lastFailDimLabel) && (
        <div className="mt-2 border-t border-dashed border-[#d8a8b8] pt-1.5">
          <p className="text-[10px] font-bold text-[var(--dim)]">
            🧠 失败记忆：上次和{client.lastFailPartner}栽在「{client.lastFailDimLabel}」
            {client.failCount > 1 ? `（已失败 ${client.failCount} 次）` : ""}
            ，下次同类短板更敏感（-4），补上短板有加成（+2）
          </p>
          {client.needsRemedy && (
            <div className="mt-1 flex flex-wrap gap-1" role="group" aria-label={`补救${client.name}`}>
              <button
                type="button"
                className="px-btn px-1.5 py-1 text-left text-[11px] leading-tight"
                style={{ background: "#ffe3ec" }}
                disabled={busy || slotsLeft < 1 || coins < 30}
                onClick={() => onRemedy("apology")}
                aria-label={`向${client.name}道歉补偿，1时段30金币，信任加15耐心加3天`}
              >
                <span className="block font-bold">🙏 道歉补偿</span>
                <span className="block text-[9px] font-bold text-[var(--dim)]">1时段·30金 · 信任+15 耐心+3</span>
              </button>
              <button
                type="button"
                className="px-btn px-1.5 py-1 text-left text-[11px] leading-tight"
                style={{ background: "#fff6d9" }}
                disabled={busy || slotsLeft < 1 || coins < 10}
                onClick={() => onRemedy("treat")}
                aria-label={`请${client.name}喝奶茶，1时段10金币，信任加8耐心加2天`}
              >
                <span className="block font-bold">🧋 请喝奶茶</span>
                <span className="block text-[9px] font-bold text-[var(--dim)]">1时段·10金 · 信任+8 耐心+2</span>
              </button>
              <button
                type="button"
                className="px-btn px-1.5 py-1 text-left text-[11px] leading-tight"
                style={{ background: "#d8f3e8" }}
                disabled={busy || slotsLeft < 1}
                onClick={() => onRemedy("rematch")}
                aria-label={`优先给${client.name}换人再约，1时段，下次介绍省1时段成功率加5%`}
              >
                <span className="block font-bold">🔁 优先换人再约</span>
                <span className="block text-[9px] font-bold text-[var(--dim)]">1时段 · 下次省1时段 +5%</span>
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

// ---------- Main app ----------

type Tab = "shop" | "couples" | "story" | "world" | "upgrade" | "log";


export function App() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("shop");
  const [selected, setSelected] = useState<string[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [hintIds, setHintIds] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [planId, setPlanId] = useState<PlanId>("cafe");
  const [pkg, setPkg] = useState<"standard" | "premium" | "subsidy">("standard");
  const [topicCard, setTopicCard] = useState<(typeof TOPIC_CARDS)[number]["id"]>("food");
  const [gift, setGift] = useState<(typeof GIFT_INFO)[number]["id"]>("none");
  const [sortMode, setSortMode] = useState<"default" | "smart" | "patience" | "compat">("smart");
  const [flippedSign, setFlippedSign] = useState<string>("");
  const [quickMode, setQuickMode] = useState(() => {
    try { return localStorage.getItem("matchmaker-quick") === "on"; } catch { return false; }
  });
  const [soundOn, setSoundOn] = useState(() => {
    try { return localStorage.getItem("matchmaker-sound") !== "off"; } catch { return true; }
  });
  const [guideDismissed, setGuideDismissed] = useState(() => {
    try { return localStorage.getItem("matchmaker-guide") === "done"; } catch { return false; }
  });
  const [achievementToasts, setAchievementToasts] = useState<string[]>([]);
  const [showHelp, setShowHelp] = useState(false);
  // Door show: when advancing time brings people through the door, the
  // settlement modal waits a few seconds so the opening door, the
  // doorway pause and the walk-in are actually seen (tap toast to skip).
  const [doorToast, setDoorToast] = useState<string | null>(null);
  const [doorHold, setDoorHold] = useState(false);
  const doorTimerRef = useRef<number | null>(null);
  const pendingNoticeRef = useRef<Notice | null>(null);
  const flushDoorShow = () => {
    if (doorTimerRef.current !== null) window.clearTimeout(doorTimerRef.current);
    doorTimerRef.current = null;
    setDoorHold(false);
    setDoorToast(null);
    if (pendingNoticeRef.current) {
      setNotice(pendingNoticeRef.current);
      pendingNoticeRef.current = null;
    }
  };
  useEffect(() => () => {
    if (doorTimerRef.current !== null) window.clearTimeout(doorTimerRef.current);
  }, []);

  // Notice modal: matching sound + a short buzz on phones.
  useEffect(() => {
    if (!notice) return;
    if (soundOn) {
      const fx = notice.fx;
      playSound(
        fx === "combo"
          ? "hearts"
          : fx === "rank"
            ? "bell"
            : fx === "letter"
              ? "tea"
              : fx === "hearts" || fx === "rain" || fx === "cups" || fx === "tea" || fx === "sparkle"
                ? fx
          : notice.kind === "good" || notice.kind === "money"
            ? "coin"
            : notice.kind === "bad"
              ? "rain"
              : "select",
      );
    }
    try {
      if (notice.kind === "good" || notice.kind === "money") navigator.vibrate?.(30);
      else if (notice.kind === "bad") navigator.vibrate?.([20, 40, 20]);
    } catch { /* no vibrate support */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice]);

  useEffect(() => {
    if (!notice) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNotice(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [notice]);

  const game = useQuery({ queryKey: ["game"], queryFn: () => api.getState({}) });

  const applyEnvelope = (env: Envelope, opts?: { doorShow?: string }) => {
    queryClient.setQueryData(["game"], env);
    if (opts?.doorShow) {
      // Let the door scene play before any modal covers it.
      setTab("shop");
      setDoorHold(true);
      setDoorToast(opts.doorShow);
      pendingNoticeRef.current = env.notice;
      if (doorTimerRef.current !== null) window.clearTimeout(doorTimerRef.current);
      doorTimerRef.current = window.setTimeout(flushDoorShow, 3600);
      window.setTimeout(() => {
        document.getElementById("shop-scene")?.scrollIntoView({
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
          block: "start",
        });
      }, 60);
    } else if (env.notice) setNotice(env.notice);
    if (env.hint) {
      setHintIds([env.hint.a, env.hint.b]);
      setSelected([env.hint.a, env.hint.b]);
    }
    setSelected((prev) => prev.filter((id) => env.state.clients.some((c) => c.id === id)));
    setHintIds((prev) => prev.filter((id) => env.state.clients.some((c) => c.id === id)));
    setErrorMsg("");
  };
  const onError = (e: unknown) => setErrorMsg(e instanceof Error ? e.message : "操作失败，再试一次");
  // Apply an envelope, staging a door show when the roster changed
  // (arrivals walk in, departures walk out) instead of an instant modal.
  const applyWithDoor = (env: Envelope) => {
    if (quickMode) {
      applyEnvelope(env);
      return;
    }
    const prev = queryClient.getQueryData<Envelope>(["game"]);
    const prevIds = new Set(prev?.state.clients.map((c) => c.id) ?? []);
    const nextIds = new Set(env.state.clients.map((c) => c.id));
    const arrivals = env.state.clients.filter((c) => !prevIds.has(c.id));
    const departures = (prev?.state.clients ?? []).filter((c) => !nextIds.has(c.id));
    if (arrivals.length === 0 && departures.length === 0) {
      applyEnvelope(env);
      return;
    }
    const nameList = (people: Client[]) =>
      people.length <= 3
        ? people.map((c) => c.name).join("、")
        : `${people.slice(0, 2).map((c) => c.name).join("、")}等 ${people.length} 位`;
    const parts: string[] = [];
    if (arrivals.length > 0) parts.push(`🚪 ${nameList(arrivals)} 推门进店了`);
    if (departures.length > 0) parts.push(`👋 ${nameList(departures)} 推门离店了`);
    applyEnvelope(env, { doorShow: `${parts.join("；")}（点这里跳过动画看结算）` });
  };

  const introduceMut = useMutation({
    mutationFn: (args: {
      aId: string;
      bId: string;
      planId: PlanId;
      pkg: "standard" | "premium" | "subsidy";
      topic: (typeof TOPIC_CARDS)[number]["id"];
      gift: (typeof GIFT_INFO)[number]["id"];
      persuade: boolean;
    }) => api.introduce(args),
    onSuccess: (env) => {
      applyEnvelope(env);
      setHintIds([]);
      // Clear the pair either way so the next match starts fresh.
      setSelected([]);
    },
    onError,
  });
  const advanceMut = useMutation({
    mutationFn: (days: 1 | 7 | 30) => api.advanceTime({ days }),
    onSuccess: (env) => applyWithDoor(env),
    onError,
  });
  const followupMut = useMutation({
    mutationFn: (coupleId: string) => api.claimFollowup({ coupleId }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const buddyFollowupMut = useMutation({
    mutationFn: (buddyId: string) => api.claimBuddyFollowup({ buddyId }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const claimAllMut = useMutation({
    mutationFn: () => api.claimAllFollowups({}),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const buddyEventMut = useMutation({
    mutationFn: (choiceIndex: number) => api.resolveBuddyEvent({ choiceIndex }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const upgradeMut = useMutation({ mutationFn: () => api.upgradeAgency({}), onSuccess: (env) => applyEnvelope(env), onError });
  const hintMut = useMutation({ mutationFn: () => api.buyHint({}), onSuccess: (env) => applyEnvelope(env), onError });
  const eventMut = useMutation({
    mutationFn: (choiceIndex: number) => api.resolveEvent({ choiceIndex }),
    onSuccess: (env) => applyWithDoor(env),
    onError,
  });
  const talkMut = useMutation({
    mutationFn: (args: { clientId: string; topic: TalkTopic }) => api.talkClient(args),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const careMut = useMutation({
    mutationFn: (args: { coupleId: string; kind: "gift" | "date" }) => api.careCouple(args),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const coupleEventMut = useMutation({
    mutationFn: (choiceIndex: number) => api.resolveCoupleEvent({ choiceIndex }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const hireMut = useMutation({
    mutationFn: (kind: "eye" | "talk") => api.hireStaff({ kind }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const adMut = useMutation({
    mutationFn: (audience: "young" | "senior" | "coder") => api.runAd({ audience }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const eventDayMut = useMutation({
    mutationFn: (theme: "fair" | "senior" | "coder" | "qixi") => api.holdEvent({ theme }),
    onSuccess: (env) => applyWithDoor(env),
    onError,
  });
  const renovationMut = useMutation({
    mutationFn: (id: "tree" | "fountain" | "statue") => api.buyRenovation({ id }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const donateMut = useMutation({
    mutationFn: (amount: 1000 | 5000 | 20000 | 50000) => api.donateFund({ amount }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const dateEventMut = useMutation({
    mutationFn: (choiceIndex: number) => api.resolveDateEvent({ choiceIndex }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const pricingMut = useMutation({
    mutationFn: (tier: "budget" | "standard" | "premium") => api.setPricing({ tier }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const goalMut = useMutation({
    mutationFn: (goalId: string) => api.chooseDailyGoal({ goalId }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const claimGoalMut = useMutation({
    mutationFn: () => api.claimDailyGoal({}),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const skillMut = useMutation({
    mutationFn: (args: { skillId: "eye" | "talk" | "thread" | "soothe"; clientId?: string }) =>
      api.useSkill(args),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const negotiateMut = useMutation({
    mutationFn: (args: { clientId: string; mode: "bargain" | "rush" | "decline" }) =>
      api.negotiateCommission(args),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const remedyMut = useMutation({
    mutationFn: (args: { clientId: string; mode: "apology" | "treat" | "rematch" }) =>
      api.remedyClient(args),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const assignMut = useMutation({
    mutationFn: (args: { kind: "eye" | "talk"; role: "reception" | "scout" | "couples" | "recruit" }) =>
      api.assignStaff(args),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const signMut = useMutation({
    mutationFn: (signId: "redThread" | "gold" | "insight" | "trust" | "welcome" | "calm") =>
      api.drawSign({ signId }),
    onSuccess: (env) => {
      applyEnvelope(env);
      setFlippedSign("");
    },
    onError,
  });
  const streakMut = useMutation({
    mutationFn: (at: number) => api.claimStreakMilestone({ at }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const periodMut = useMutation({
    mutationFn: (args: { scope: "week" | "month"; tierIndex: number }) => api.claimPeriodGoal(args),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const letterMut = useMutation({
    mutationFn: (letterId: string) => api.readLetter({ letterId }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const blessMut = useMutation({
    mutationFn: (coupleId: string) => api.blessAnniversary({ coupleId }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const storyMut = useMutation({
    mutationFn: (args: { line: StoryLine; choiceIndex: number }) => api.resolveStory(args),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const hearStoryMut = useMutation({
    mutationFn: (clientId: string) => api.hearStory({ clientId }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const knotMut = useMutation({
    mutationFn: (args: { clientId: string; choiceIndex: number }) => api.resolveKnot(args),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const coupleChapterMut = useMutation({
    mutationFn: (args: { coupleId: string; choiceIndex: number }) => api.resolveCoupleChapter(args),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const mainlineMut = useMutation({
    mutationFn: (choiceIndex: number) => api.resolveMainline({ choiceIndex }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const brandMut = useMutation({
    mutationFn: (brand: "premium" | "volume" | "healing") => api.setBrand({ brand }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const neighborMut = useMutation({
    mutationFn: (id: "flower" | "cafe" | "book" | "photo") => api.upgradeNeighbor({ id }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const jointMut = useMutation({
    mutationFn: (id: "flower" | "cafe" | "book" | "photo") => api.holdJointEvent({ id }),
    onSuccess: (env) => applyWithDoor(env),
    onError,
  });
  const neighborStoryMut = useMutation({
    mutationFn: (id: "flower" | "cafe" | "book" | "photo") => api.hearNeighborStory({ id }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const trainMut = useMutation({
    mutationFn: (args: { kind: "eye" | "talk"; spec?: "fees" | "insight" | "persuade" | "care" }) =>
      api.trainStaff(args),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const investMut = useMutation({
    mutationFn: (args: { kind: "expand" | "training" | "charity" | "reserve"; amount: 500 | 2000 | 5000 }) =>
      api.invest(args),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const withdrawMut = useMutation({
    mutationFn: (amount: number) => api.withdrawReserve({ amount }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const reportMut = useMutation({
    mutationFn: (month: number) => api.readFinanceReport({ month }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const challengeMut = useMutation({
    mutationFn: (id: string) => api.startChallenge({ id }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const claimChallengeMut = useMutation({
    mutationFn: () => api.claimChallenge({}),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const festivalMut = useMutation({
    mutationFn: () => api.holdAnnualFestival({}),
    onSuccess: (env) => applyWithDoor(env),
    onError,
  });
  const blockMut = useMutation({
    mutationFn: (choiceIndex: number) => api.resolveBlockEvent({ choiceIndex }),
    onSuccess: (env) => applyWithDoor(env),
    onError,
  });
  const ngPlusMut = useMutation({
    mutationFn: () => api.startNewGamePlus({}),
    onSuccess: (env) => {
      applyEnvelope(env);
      setSelected([]);
      setHintIds([]);
      setTab("world");
    },
    onError,
  });
  const todosMut = useMutation({
    mutationFn: () => api.processTodos({}),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const ackMut = useMutation({
    mutationFn: (kind: "offline" | "promotion" | "unlocks") => api.ackRetention({ kind }),
    onSuccess: (env) => applyEnvelope(env),
    onError,
  });
  const resetMut = useMutation({
    mutationFn: () => api.resetGame({}),
    onSuccess: (env) => {
      applyEnvelope(env);
      setSelected([]);
      setHintIds([]);
      setConfirmReset(false);
      setTab("shop");
    },
    onError,
  });

  const busy =
    introduceMut.isPending || advanceMut.isPending || followupMut.isPending ||
    buddyFollowupMut.isPending || claimAllMut.isPending || buddyEventMut.isPending ||
    upgradeMut.isPending || hintMut.isPending || eventMut.isPending || resetMut.isPending ||
    talkMut.isPending || careMut.isPending || coupleEventMut.isPending ||
    hireMut.isPending || adMut.isPending || eventDayMut.isPending || renovationMut.isPending ||
    donateMut.isPending || dateEventMut.isPending || pricingMut.isPending ||
    goalMut.isPending || claimGoalMut.isPending || skillMut.isPending ||
    negotiateMut.isPending || remedyMut.isPending || assignMut.isPending ||
    signMut.isPending || streakMut.isPending || periodMut.isPending || letterMut.isPending ||
    blessMut.isPending || storyMut.isPending || todosMut.isPending || ackMut.isPending ||
    hearStoryMut.isPending || knotMut.isPending || coupleChapterMut.isPending || mainlineMut.isPending ||
    brandMut.isPending || neighborMut.isPending || jointMut.isPending || neighborStoryMut.isPending ||
    trainMut.isPending || investMut.isPending || withdrawMut.isPending || reportMut.isPending ||
    challengeMut.isPending || claimChallengeMut.isPending || festivalMut.isPending || blockMut.isPending ||
    ngPlusMut.isPending;

  const data = game.data;
  const state = data?.state;

  // Achievement unlock toasts: baseline silently on first sight, then
  // celebrate each newly unlocked one (stored set also resets with a
  // fresh game because it always mirrors the current done set).
  useEffect(() => {
    if (!state) return;
    const done = achievementsOf(state).filter((a) => a.done).map((a) => a.label);
    let prev: string[] | null = null;
    try {
      const raw = localStorage.getItem("matchmaker-achievements");
      prev = raw ? (JSON.parse(raw) as string[]) : null;
    } catch {
      prev = null;
    }
    try {
      localStorage.setItem("matchmaker-achievements", JSON.stringify(done));
    } catch { /* private mode */ }
    if (prev === null) return;
    const fresh = done.filter((label) => !prev!.includes(label));
    if (fresh.length > 0) {
      setAchievementToasts((q) => [...q, ...fresh]);
      if (soundOn) playSound("sparkle");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  useEffect(() => {
    if (achievementToasts.length === 0) return;
    const t = setTimeout(() => setAchievementToasts((q) => q.slice(1)), 3600);
    return () => clearTimeout(t);
  }, [achievementToasts]);

  const selectedClients = useMemo(
    () => (state ? selected.map((id) => state.clients.find((c) => c.id === id)).filter((c): c is Client => !!c) : []),
    [state, selected],
  );
  const pairInfo = useMemo(() => {
    if (!data || selected.length !== 2) return null;
    return (
      data.pairs.find(
        (p) =>
          (p.a === selected[0] && p.b === selected[1]) || (p.a === selected[1] && p.b === selected[0]),
      ) ?? null
    );
  }, [data, selected]);

  const dueCouples = useMemo(
    () =>
      state
        ? state.couples.filter(
            (c) => c.stage < 3 && state.day >= c.matchedDay + (FOLLOWUP_DAYS[c.stage] ?? 9999),
          )
        : [],
    [state],
  );
  const dueBuddies = useMemo(
    () =>
      state
        ? state.buddies.filter(
            (bd) => bd.stage < 3 && state.day >= bd.swornDay + (FOLLOWUP_DAYS[bd.stage] ?? 9999),
          )
        : [],
    [state],
  );

  const pick = (id: string) => {
    if (busy) return;
    if (soundOn && !selected.includes(id)) playSound("select");
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1]!, id];
      return [...prev, id];
    });
  };

  // Keep Tab focus inside an open modal.
  const trapTab = (e: { key: string; shiftKey: boolean; preventDefault: () => void; currentTarget: HTMLDivElement }) => {
    if (e.key !== "Tab") return;
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    if (buttons.length === 0) return;
    const first = buttons[0]!;
    const last = buttons[buttons.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    try { localStorage.setItem("matchmaker-sound", next ? "on" : "off"); } catch { /* private mode */ }
    if (next) playSound("sparkle");
  };

  // When a new romance pair is picked, pre-select the best-fitting date
  // plan (highest bonus, cheapest on ties, only ones you can afford).
  // Manual changes afterwards are left alone.
  const autoPlanPairRef = useRef("");
  useEffect(() => {
    if (selectedClients.length < 2) {
      autoPlanPairRef.current = "";
      return;
    }
    if (!pairInfo || pairInfo.kind !== "romance") return;
    const key = selectedClients.map((c) => c.id).sort().join("|");
    if (autoPlanPairRef.current === key) return;
    autoPlanPairRef.current = key;
    const pool = DATE_PLANS;
    const [a, b] = selectedClients as [Client, Client];
    const best = [...pool].sort(
      (x, y) => planBonus(y.id, a, b) - planBonus(x.id, a, b) || x.cost - y.cost,
    )[0];
    if (best) setPlanId(best.id);
  }, [selectedClients, pairInfo]);

  // Keyboard: 1-5 switch tabs (not while typing or a modal is up).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || notice) return;
      if (state?.pendingEvent || state?.pendingCoupleEvent || state?.pendingBuddyEvent) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const tabs: Tab[] = ["shop", "couples", "story", "world", "upgrade", "log"];
      const idx = ["1", "2", "3", "4", "5", "6"].indexOf(e.key);
      if (idx >= 0) setTab(tabs[idx]!);
      else if (e.key === "n" || e.key === "N") {
        if (!busy && !state?.pendingDateEvent) advanceMut.mutate(1);
      } else if (e.key === "g" || e.key === "G") {
        if (!busy) todosMut.mutate();
      } else if (e.key === "h" || e.key === "H") {
        if (!busy) hintMut.mutate();
      } else if (e.key === "?") {
        setShowHelp((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [notice, state?.pendingEvent, state?.pendingCoupleEvent, state?.pendingBuddyEvent, state?.pendingDateEvent, busy, advanceMut, todosMut, hintMut]);

  if (game.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)]">
        <p className="font-pixel text-lg font-bold">🏮 红娘开店中……</p>
      </div>
    );
  }
  if (game.error || !state || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--bg)] px-4">
        <p className="font-bold">店门卡住了：{game.error instanceof Error ? game.error.message : "加载失败"}</p>
        <button type="button" className="px-btn bg-[var(--pink)] px-4 py-2 text-white" onClick={() => game.refetch()}>
          再推一次门
        </button>
      </div>
    );
  }

  const lvl = levelInfo(state.level);
  const nextLvl = LEVELS[state.level] ?? null;
  const fortune = fortuneText(state.day);

  // Pair panel math, computed once (mirrors server introduce()).
  const chosenPlan = DATE_PLANS.find((d) => d.id === planId) ?? DATE_PLANS[0];
  const pairBonus =
    selectedClients.length === 2
      ? planBonus(planId, selectedClients[0]!, selectedClients[1]!)
      : 0;
  const premiumBalkKnown =
    pkg === "premium" &&
    selectedClients.length === 2 &&
    selectedClients.every((c) => c.knownTopics.includes("income")) &&
    Math.min(selectedClients[0]!.income, selectedClients[1]!.income) < 8 &&
    !selectedClients.some((c) => c.vip);
  const pairChance =
    pairInfo?.kind === "romance"
      ? Math.min(
          0.98,
          Math.max(
            0.03,
            0.08 +
              ((pairInfo.score + pairBonus - (pairInfo.blocks.length > 0 ? 8 : 0)) / 100) * 0.85 +
              (selectedClients.some((c) => c.wingmanBoost) ? 0.1 : 0) +
              (state.day <= state.eventUntilDay ? 0.05 : 0) +
              (festivalOf(state.day) ? 0.03 : 0) +
              (state.staff.talk ? 0.05 : 0) +
              (pkg === "premium" ? (premiumBalkKnown ? -0.04 : 0.06) : pkg === "subsidy" ? 0.05 : 0) +
              (state.pricing === "premium" ? -0.03 : 0) +
              (state.thickness.brand === "premium" ? -0.01 : state.thickness.brand === "volume" ? 0.01 : 0) +
              (state.thickness.brand === "healing" && selectedClients.some((c) => c.bioUnlocked >= 2) ? 0.02 : 0) +
              (planId === "cafe" ? (state.thickness.neighbors.find((n) => n.id === "cafe")?.level ?? 0) * 0.01 : 0) +
              (state.threadBoostDay === state.day ? 0.08 : 0) +
              (activeSignOf(state)?.id === "redThread" ? 0.04 : activeSignOf(state)?.id === "gold" ? -0.03 : activeSignOf(state)?.id === "insight" ? -0.02 : 0) +
              rankOf(state).successAdj +
              (selectedClients.some((c) => c.rematchBoost) ? 0.05 : 0) +
              (selectedClients.length === 2
                ? (selectedClients[0]!.favor + selectedClients[1]!.favor) / 2 >= 70
                  ? 0.03
                  : (selectedClients[0]!.favor + selectedClients[1]!.favor) / 2 <= 25
                    ? -0.05
                    : 0
                : 0),
          ),
        )
      : 0;
  const persuadeChance =
    pairInfo?.kind === "romance" && pairInfo.blocks.length > 0 && selectedClients.length === 2
      ? Math.min(
          0.95,
          0.42 +
            (state.staff.talk ? 0.25 : 0) +
            (selectedClients[0]!.favor + selectedClients[1]!.favor) / 600 +
            (state.goldTongueDay === state.day ? 0.3 : 0),
        )
      : 0;
  const pairSlotCost =
    pairInfo?.kind === "buddy"
      ? 1
      : Math.max(
          1,
          (pairInfo && pairInfo.blocks.length > 0 ? 3 : 2) -
            (selectedClients.some((c) => c.rematchBoost) ? 1 : 0),
        );
  const giftCost = GIFT_INFO.find((g) => g.id === gift)?.cost ?? 0;
  const upfrontCost = (pkg === "subsidy" ? chosenPlan.cost : 0) + giftCost;
  const pairFee =
    pairInfo?.kind === "romance"
      ? Math.round(
          (60 + pairInfo.score * 1.6) *
            lvl.rewardMul *
            (selectedClients.some((c) => c.vip) ? 1.5 : 1) *
            chosenPlan.feeMul *
            (state.staff.eye ? 1.1 : 1) *
            (PRICING_INFO.find((x) => x.id === state.pricing)?.feeMul ?? 1) *
            (activeSignOf(state)?.id === "gold" ? 1.15 : activeSignOf(state)?.id === "redThread" || activeSignOf(state)?.id === "trust" ? 0.92 : 1) *
            rankOf(state).feeMul *
            (state.story.decor.includes("azhenLedger") ? 1.02 : 1) *
            (state.thickness.brand === "premium" ? 1.2 : state.thickness.brand === "volume" ? 0.85 : state.thickness.brand === "healing" ? 0.95 : 1) *
            (1 + (state.thickness.neighbors.find((n) => n.id === "photo")?.level ?? 0) * 0.03) *
            (1 + Math.min(0.06, state.thickness.legacy.ngPlus * 0.02)),
        ) + (pkg === "premium" ? (premiumBalkKnown ? 30 : 80) : 0)
      : 0;
  const pairVerdict =
    pairChance >= 0.8 ? "稳了" : pairChance >= 0.6 ? "很有戏" : pairChance >= 0.4 ? "五五开" : "有点悬";

  const salaryTotal = (state.staff.eye ? 80 : 0) + (state.staff.talk ? 100 : 0);
  const daysToRent = 30 - (state.day % 30);
  const rentDue = lvl.rent + salaryTotal;

  // What advancing N days will actually do, shown on the buttons.
  const advancePreview = (days: number): string => {
    const parts: string[] = [];
    const leavingClients = state.clients.filter(
      (c) => c.patience - (c.favor <= 25 ? days * 2 : days) <= 0,
    );
    const leaving = leavingClients.length;
    if (leaving > 0)
      parts.push(
        `${leaving}位耐心耗尽离店（口碑-${leavingClients.reduce((sum, c) => sum + (c.vip ? 2 : 1), 0)}）`,
      );
    const rentCross = Math.floor((state.day + days) / 30) - Math.floor(state.day / 30);
    if (rentCross > 0) parts.push(`房租 -${rentCross * rentDue}`);
    const adOn = state.day <= state.adUntilDay;
    const pricingMul = PRICING_INFO.find((x) => x.id === state.pricing)?.arrivalMul ?? 1;
    const credit = Math.min(2, (state.arrivalCredit ?? 0) + (days * (adOn ? 3 : 2) * pricingMul) / 7);
    // Mirror the server refill target: low reputation draws a smaller
    // crowd, and due second-generation clients reserve a seat.
    let target = state.reputation >= 8 || adOn ? lvl.capacity : Math.max(3, lvl.capacity - 2);
    const dueKids = state.pendingSecondGen.filter((p) => state.day + days >= p.dueDay).length;
    if (dueKids > 0) target = Math.max(3, target - Math.min(dueKids, 2));
    const vacancies = Math.max(0, target - (state.clients.length - leaving));
    const walkIns = Math.min(vacancies, Math.floor(credit + 1e-9));
    if (walkIns > 0) parts.push(`约${walkIns}位新客户进店`);
    const dueBy =
      state.couples.filter(
        (c) => c.stage < 3 && state.day + days >= c.matchedDay + (FOLLOWUP_DAYS[c.stage] ?? 9999),
      ).length +
      state.buddies.filter(
        (bd) => bd.stage < 3 && state.day + days >= bd.swornDay + (FOLLOWUP_DAYS[bd.stage] ?? 9999),
      ).length;
    if (dueBy > 0) parts.push(`${dueBy}对回访到期`);
    return parts.length > 0 ? parts.join(" · ") : "岁月静好";
  };

  // One-glance todo strip: only what needs the player right now.
  const dueTotal = dueCouples.length + dueBuddies.length;
  const impatient = state.clients
    .filter((c) => c.patience <= 5)
    .sort((x, y) => x.patience - y.patience);
  const todos: { label: string; urgent?: boolean; onClick: () => void }[] = [];
  if (state.slotsLeft === 0) {
    todos.push({
      label: "🌙 今天时段用完了，推进到明天（时段回满，耐心各 -1 天）",
      urgent: true,
      onClick: () => setTab("shop"),
    });
  }
  if (state.dailyGoal && state.dailyGoal.day === state.day && !state.dailyGoal.claimed) {
    const def = DAILY_GOAL_INFO[state.dailyGoal.id];
    if (def && state.dailyGoal.progress >= def.target) {
      todos.push({
        label: `🎁 今日目标「${def.name}」达成，去领奖励`,
        onClick: () => setTab("shop"),
      });
    }
  } else if (!state.dailyGoal || state.dailyGoal.day !== state.day) {
    todos.push({
      label: "🎯 今日主攻还没选，三选一定个方向",
      onClick: () => setTab("shop"),
    });
  }
  if (dueTotal > 0) {
    todos.push({
      label: `💌 ${dueTotal} 对回访到期，去结算`,
      onClick: () => setTab("couples"),
    });
  }
  if (impatient.length > 0) {
    const first = impatient[0]!;
    todos.push({
      label: `⏳ ${first.name} 还能等 ${first.patience} 天，归零离店扣口碑${impatient.length > 1 ? `（还有 ${impatient.length - 1} 位也快走了）` : ""}`,
      urgent: true,
      onClick: () => {
        setTab("shop");
        setSelected([first.id]);
      },
    });
  }
  if (daysToRent <= 3) {
    todos.push({
      label: `🏠 ${daysToRent} 天后交房租 ${rentDue} 金币${state.coins < rentDue ? "，金币不够！" : ""}`,
      urgent: state.coins < rentDue,
      onClick: () => setTab("upgrade"),
    });
  }
  if (state.opening.day !== state.day) {
    todos.push({
      label: `🎴 今日运势签还没抽（连营 ${state.opening.streak} 天，断签不清零）`,
      onClick: () => setTab("shop"),
    });
  }
  const periodClaimable =
    (state.day >= 4 && WEEK_TIERS.some((t, i) => state.period.weekPoints >= t.points && !state.period.weekClaimed.includes(i))) ||
    ((state.day >= 15 || state.level >= 2) && MONTH_TIERS.some((t, i) => state.period.monthPoints >= t.points && !state.period.monthClaimed.includes(i)));
  if (periodClaimable) {
    todos.push({ label: "📅 周/月目标有奖励可领", onClick: () => setTab("shop") });
  }
  const unreadLetters = state.letters.filter((l) => !l.read).length;
  if (unreadLetters > 0) {
    todos.push({ label: `✉️ ${unreadLetters} 封感谢信/喜帖未读`, onClick: () => setTab("couples") });
  }
  const anniversaryDue = state.couples.filter(
    (c) => c.status !== "已分手" && anniversaryInfo(c, state.day) && !state.blessedAnniversaries.includes(anniversaryInfo(c, state.day)!.key),
  );
  if (anniversaryDue.length > 0) {
    todos.push({
      label: `🎂 ${anniversaryDue[0]!.a.name} 与 ${anniversaryDue[0]!.b.name} 周年纪念日到了，去祝福`,
      onClick: () => setTab("couples"),
    });
  }
  if (state.day >= 7) {
    const storyReady = (["azhen", "cat", "regular"] as StoryLine[]).find((line) => !storyLockedReason(state, line));
    if (storyReady) {
      todos.push({
        label: `📖 常客剧情「${STORY_SCENES[`${storyReady}:${state.story[storyReady]}`]?.title ?? "新剧情"}」可推进`,
        onClick: () => setTab("shop"),
      });
    }
  }
  const chapterWaiting = state.couples.filter((c) => c.pendingChapter);
  if (chapterWaiting.length > 0) {
    todos.push({
      label: `📖 ${chapterWaiting[0]!.a.name} 与 ${chapterWaiting[0]!.b.name} 的故事章节「${chapterWaiting[0]!.pendingChapter!.title}」等你抉择`,
      urgent: true,
      onClick: () => setTab("couples"),
    });
  }
  if (data.mainline && !data.mainline.lockedHint) {
    todos.push({
      label: `🏮 店铺主线「${data.mainline.title}」可推进`,
      onClick: () => setTab("story"),
    });
  }
  const knotWaiting = state.clients.filter((c) => c.knotState === "pending" && c.bioUnlocked >= 2);
  if (knotWaiting.length > 0) {
    todos.push({
      label: `🪢 ${knotWaiting[0]!.name} 的心结「${knotWaiting[0]!.knotTitle}」等你帮 TA 解开`,
      onClick: () => {
        setTab("shop");
        setSelected([knotWaiting[0]!.id]);
      },
    });
  }
  if (data.thickness?.pendingBlock) {
    todos.push({
      label: `${data.thickness.pendingBlock.title}：街区事件等你抉择`,
      urgent: true,
      onClick: () => setTab("world"),
    });
  }
  if (data.thickness && data.thickness.annual.festivalYear > 0) {
    todos.push({
      label: `🎆 第 ${data.thickness.annual.festivalYear} 年年度盛典可办，去街区页`,
      onClick: () => setTab("world"),
    });
  }
  if (data.thickness?.challenges.some((c) => c.state === "claimable")) {
    todos.push({ label: "🏆 挑战达成，去街区页领奖励", onClick: () => setTab("world") });
  }
  if (data.thickness && data.thickness.finance.unreadReports > 0) {
    todos.push({
      label: `🧾 ${data.thickness.finance.unreadReports} 份月度经营报表未读`,
      onClick: () => setTab("world"),
    });
  }
  if (!state.thickness.brand && state.day >= 3) {
    todos.push({ label: "🏷️ 还没定品牌定位，去街区页三选一（首次免费）", onClick: () => setTab("world") });
  }
  if (nextLvl && state.coins >= nextLvl.cost && state.reputation >= nextLvl.repReq) {
    todos.push({
      label: `⬆️ 可以升级为「${nextLvl.name}」了`,
      onClick: () => setTab("upgrade"),
    });
  }

  return (
    <OneScreen maxWidth="64rem" className="app-shell px-3 pt-safe sm:px-4">
      {/* HUD */}
      <header className="pb-2 pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-chip px-2 py-1 text-sm font-bold" style={{ background: "linear-gradient(180deg,#ffd166,#ffb703)" }} aria-label={`金币${state.coins}`}>
            <span className="hud-coin" aria-hidden /> <span key={state.coins} className="anim-tick">{fmt(state.coins)}</span>
          </span>
          <span className="px-chip px-2 py-1 text-sm font-bold" style={{ background: "linear-gradient(180deg,#fff0f5,#ffd1e0)" }} aria-label={`口碑${state.reputation}`}>
            <Heart size={14} /> 口碑 <span key={state.reputation} className="anim-tick">{fmt(state.reputation)}</span>
          </span>
          <span className="px-chip bg-white px-2 py-1 text-sm font-bold">
            Lv.{state.level} {lvl.name}
          </span>
          <span className="px-chip bg-[#fff6d9] px-2 py-1 text-sm font-bold" title={`红娘晋升：声望分 ${rankOf(state).score}（口碑 + 撮合×3 + 结婚×8）${rankOf(state).next ? `，距「${rankOf(state).next!.name}」还差 ${rankOf(state).next!.at - rankOf(state).score} 分` : "，已是最高称号"}；被动：介绍费 x${rankOf(state).feeMul}${rankOf(state).successAdj ? `、成功率 +${Math.round(rankOf(state).successAdj * 100)}%` : ""}`}>
            {rankOf(state).icon} {rankOf(state).name}
          </span>
          {state.combo.count >= 1 && (
            <span className="px-chip px-2 py-1 text-sm font-bold text-white" style={{ background: "linear-gradient(180deg,#ff8c42,#e63946)" }} title={`牵线连胜 ${state.combo.count}（最高 ${state.combo.best}）：下一对成功奖励 +${comboBonusFor(state.combo.count + 1).coins} 金币，失败或 14 天不撮合清零`}>
              🔥 {state.combo.count} 连胜
            </span>
          )}
          {activeSignOf(state) && (
            <span className="px-chip bg-[#e8e3ff] px-2 py-1 text-sm font-bold" title={`${activeSignOf(state)!.upside}；代价：${activeSignOf(state)!.downside}`}>
              {activeSignOf(state)!.icon} {activeSignOf(state)!.name} · 连营{state.opening.streak}天
            </span>
          )}
          <span
            className="px-chip px-2 py-1 text-sm font-bold"
            style={{
              background:
                state.slotsLeft === 0
                  ? "linear-gradient(180deg,#ffe0e0,#ffc9c9)"
                  : "linear-gradient(180deg,#e8e3ff,#d5ccff)",
            }}
            aria-label={`今日接待时段还剩${state.slotsLeft}个，共${maxSlotsOf(state)}个${state.slotsLeft === 0 ? "，用完了，推进到明天" : ""}`}
            title="每天有限接待时段：聊天打听占 1-2 个，安排介绍占 2 个（劝说 3 个），回访/关怀占 1 个。时段用完只能推进到明天，所有客户耐心少一天。员工每人每天 +1 时段。"
          >
            🕐 {state.slotsLeft === 0 ? "时段用完" : `${SLOT_PERIODS[maxSlotsOf(state) - state.slotsLeft] ?? "晚上"}`}{" "}
            <span aria-hidden>
              {"●".repeat(state.slotsLeft)}
              {"○".repeat(Math.max(0, maxSlotsOf(state) - state.slotsLeft))}
            </span>{" "}
            {state.slotsLeft}/{maxSlotsOf(state)}
          </span>
          <button
            type="button"
            className="px-chip ml-auto bg-white px-2 py-0.5 text-xs font-bold"
            aria-expanded={showHelp}
            aria-label="数值说明：时段、耐心、信任、契合度与收费"
            onClick={() => setShowHelp((v) => !v)}
          >
            ❓ 数值说明
          </button>
          <button
            type="button"
            className="px-chip bg-white px-1.5 py-0.5 text-sm"
            aria-label={soundOn ? "关闭音效" : "打开音效"}
            aria-pressed={soundOn}
            onClick={toggleSound}
          >
            {soundOn ? "🔊" : "🔇"}
          </button>
          <span className="order-5 text-[11px] font-bold text-[var(--dim)]">{dateLabel(state.day)}</span>
          <p className="order-6 rounded-full border-[1.5px] border-dashed border-[#d8a8b8] bg-white/65 px-2.5 py-0.5 text-xs font-bold text-[var(--pink-dark)] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">🔮 {fortune}</p>
        </div>
        {todos.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5" aria-label="待办提醒">
            <span className="relative px-chip bg-[#e63946] px-2 py-1 text-[11px] font-bold text-white" aria-label={`待办共${todos.length}项`}>
              待办 {todos.length}
            </span>
            <button
              type="button"
              className="px-btn bg-[#d8f3e8] px-2 py-1 text-[11px]"
              disabled={busy}
              onClick={() => todosMut.mutate()}
              aria-keyshortcuts="g"
              aria-label="一键处理全部机械待办：今日目标、周月目标、到期回访、未读信、连营里程碑，逐项明示；抽签和剧情选择留给你"
              title="一键处理：今日目标奖励、周/月目标奖励、到期回访（占2时段）、未读信标记、连营里程碑。抽签、选目标、剧情选择需要你亲自决定。"
            >
              ⚡ 一键处理待办
            </button>
            {todos.map((todo) => (
              <button
                key={todo.label}
                type="button"
                className="px-chip px-2 py-1 text-[11px] font-bold"
                style={{ background: todo.urgent ? "#ffe0e0" : "#fff6d9" }}
                onClick={todo.onClick}
              >
                {todo.label}
              </button>
            ))}
          </div>
        )}
        {showHelp && (
          <section aria-label="数值说明" className="px-panel anim-pop mt-1.5 p-2.5 text-xs leading-relaxed">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-pixel text-sm font-bold">❓ 数值一句话说清</h2>
              <button type="button" className="px-btn bg-white px-2 py-0.5 text-xs" aria-label="关闭数值说明" onClick={() => setShowHelp(false)}>
                关掉
              </button>
            </div>
            <dl className="mt-1.5 grid grid-cols-1 gap-x-4 gap-y-1 min-[560px]:grid-cols-2">
              <div><dt className="inline font-bold">🕐 接待时段</dt><dd className="inline">：每天 {maxSlotsOf(state)} 个，聊天占 1–2、介绍占 2（劝说 3）、回访/关怀占 1；用完只能推进到明天，全体耐心少一天。</dd></div>
              <div><dt className="inline font-bold">⏳ 耐心</dt><dd className="inline">：客户愿意等你安排的天数；每天 -1（信任≤25 时 -2），连问、失败、劝说也扣；归零离店扣口碑（VIP -2）。</dd></div>
              <div><dt className="inline font-bold">🤝 信任</dt><dd className="inline">：客户对介绍所的信任（不是心动）；认真倾听、补贴约会涨，连环盘问、敏感话题、硬凑掉；高了好劝说且成功率 +3%，≤25 成功率 -5% 且耐心掉更快。</dd></div>
              <div><dt className="inline font-bold">💗 契合度与六维</dt><dd className="inline">：门当户对、三观、性格、爱好、生活方式、眼缘加权；没打听全只显示区间，打听越全区间越窄——只问决定性的，别全问。</dd></div>
              <div><dt className="inline font-bold">🚫 硬性条件</dt><dd className="inline">：身高/月薪/年龄/定居等要求，不满足对方拒绝见面；可花 3 时段劝说（两人耐心各 -3），信任越高越好劝。</dd></div>
              <div><dt className="inline font-bold">🧾 收费</dt><dd className="inline">：约会费由客户付（谁请客/AA 会明示），你只收介绍费；高端套餐向客户收费抽成，补贴和礼物是你自愿先出的钱，失败不退。</dd></div>
              <div><dt className="inline font-bold">🎲 失败代价</dt><dd className="inline">：两人耐心各 -3、信任各 -5，契合度低于 40 还扣口碑；这对以后不能再介绍。</dd></div>
              <div><dt className="inline font-bold">🎯 今日主攻</dt><dd className="inline">：每天开店三选一（冲业绩/攒口碑/清委托等），达成领奖励，未达成无惩罚。</dd></div>
              <div><dt className="inline font-bold">✨ 主动技能</dt><dd className="inline">：火眼金睛看穿一人、金牌话术劝说+30%、月老显灵今日成功率+8%、安抚人心恢复耐心信任；各占 1 时段、有冷却。</dd></div>
              <div><dt className="inline font-bold">💘 三阶段约会</dt><dd className="inline">：开场话题→中途插曲→收尾助攻，每步按已打听信息给红绿提示；失败可挽回一次（补救局/换人再约/作罢）。</dd></div>
              <div><dt className="inline font-bold">📋 委托谈判</dt><dd className="inline">：议价涨赏金但期限缩短、要求契合≥60；加急 3 天赏金+60%；婉拒保口碑。每单谈一次。</dd></div>
              <div><dt className="inline font-bold">🧭 员工派岗</dt><dd className="inline">：每天派接待/打听/维护情侣/拉客，锁定一天，明天重排。</dd></div>
              <div><dt className="inline font-bold">🧠 失败记忆</dt><dd className="inline">：失败记住短板维度，下次同类短板 -4、补上 +2；客户卡上可道歉补偿/请奶茶/优先换人再约。</dd></div>
              <div><dt className="inline font-bold">🎴 开店抽签与连营</dt><dd className="inline">：每天三张运势签翻牌三选一，加成互斥且各有代价；连营天数断签不清零只暂停，3/7/14/30/60/100 天有里程碑奖励。</dd></div>
              <div><dt className="inline font-bold">🔥 牵线连胜</dt><dd className="inline">：连续撮合成功攒连胜，2 连胜起奖励递增封顶 60 金币，3/5 连胜另有口碑；约会失败或 14 天不撮合清零。</dd></div>
              <div><dt className="inline font-bold">📅 周/月目标与晋升</dt><dd className="inline">：撮合 +3 点、委托 +2 点、回访/今日目标 +1 点，周目标三档、月目标三档；声望分（口碑+撮合×3+结婚×8）晋升学徒→金牌→月老传人，被动涨介绍费与成功率。</dd></div>
              <div><dt className="inline font-bold">📖 人物小传三章</dt><dd className="inline">：每位客户有来历/心结/愿望三章故事（客户卡上读）。来历公开；心结章占 1 时段听（或聊雷区解锁），解释雷区来历，敏感章信任 -3；愿望章信任到 70 或撮合成功解锁，心仪场子 +3、心仪话题 +2、劝说更容易。部分客户带专属心结事件，解开得隐藏加成 +4%，不管则 -3%。</dd></div>
              <div><dt className="inline font-bold">🏮 故事页</dt><dd className="inline">：店铺主线六章（姻缘墙来历→老街改造→竞对阿珍→店猫庙会→月老庙大典→街区新章）抉择影响口碑客流装饰；姻缘图谱看关系网点节点读小传；故事收集册集小传/主线/结局完成度，稀有故事有标记。情侣回访先做故事抉择再结算，羁绊影响结婚/生子/分手。</dd></div>
              <div><dt className="inline font-bold">📸 相册与姻缘墙</dt><dd className="inline">：成功合影、感谢信、喜帖都收进情侣页；周年纪念日 30 天内可祝福（1 时段 30 金币，羁绊+8、口碑+1、回赠谢礼）；姻缘墙集齐 5/15/30/60 件涨口碑。</dd></div>
              <div><dt className="inline font-bold">🔭 明日预告与离线</dt><dd className="inline">：推进时间前看明日来客概率、回访、委托与纪念日；离开 2 小时以上回来，店猫招客小费封顶到账（最多 120 金币，扣猫粮）。</dd></div>
              <div><dt className="inline font-bold">⌨️ 快捷键</dt><dd className="inline">：1-6 切页签，N 推进到明天，G 一键处理待办，H 月老提示，? 数值说明。</dd></div>
              <div><dt className="inline font-bold">🏘️ 街区厚度</dt><dd className="inline">：四家邻居合作升级/联名/听故事，互相推荐客人（维护费月结）；品牌三流派（高端精品/亲民走量/故事治愈）切换有费有冷却；员工经验专长；月报+现金流预警+储备金+四种投资；限时挑战、年度盛典年终报告、传承评级与新周目+；季节节日改变客群，客户会升职搬家心态转变，离店的可能二次进店，成了的情侣会介绍朋友来。</dd></div>
              <div><dt className="inline font-bold">🏠 房租与客流</dt><dd className="inline">：每 30 天交房租（+员工工资）；新客户约每周 2 位（广告 3 位），推进时间才会推门进店。</dd></div>
            </dl>
          </section>
        )}
        {(state.titles.length > 0 || state.day <= state.eventUntilDay || state.day <= state.adUntilDay) && (
          <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] font-bold">
            {state.titles[0] && <span className="px-chip bg-[#fff6d9] px-1.5 py-0.5">🏆 {state.titles[0]}</span>}
            {state.day <= state.eventUntilDay && (
              <span className="px-chip bg-[#ffe3ec] px-1.5 py-0.5">🎪 活动氛围中：成功率 +5%（至第{state.eventUntilDay}天）</span>
            )}
            {state.day <= state.adUntilDay && (
              <span className="px-chip bg-[#d8f3e8] px-1.5 py-0.5">
                📣 广告投放中：{AD_INFO.find((x) => x.id === state.adAudience)?.name ?? ""}（至第{state.adUntilDay}天）
              </span>
            )}
          </div>
        )}
      </header>

      <OneScreen.Fill scroll className="pb-8">
        {tab === "shop" && (
          <div className="flex flex-col gap-3">
            {state.stats.attempts === 0 && !guideDismissed && (
              <section aria-label="新手引导" className="px-panel flex items-start gap-2 bg-[#fff6d9] p-2.5">
                <span className="hidden text-2xl sm:block" aria-hidden>🏮</span>
                <div className="min-w-0 flex-1 text-sm leading-snug">
                  <p className="font-pixel font-bold">红娘开店三步走（时间就是钱）</p>
                  <ol className="mt-0.5 list-decimal space-y-0.5 pl-5 text-[13px]">
                    <li>每天只有 {maxSlotsOf(state)} 个接待时段：聊天占 1-2 个、安排介绍占 2 个、回访占 1 个，用完只能到明天；</li>
                    <li>别把每个人的信息问全——同一天连问代价递增，还挤占介绍别人的时间。只打听决定性的那一两项（收入、雷区、婚恋观），没打听的维度只显示区间；</li>
                    <li>耐心是客户愿意等的天数，归零离店扣口碑。先选今日主攻定方向，技能和委托谈判选时机用；介绍后约会分开场→插曲→收尾三阶段决策，失败还能挽回一次。</li>
                  </ol>
                  <p className="mt-1 hidden text-xs text-[var(--dim)] sm:block">小提示：🤝信任是客户对介绍所的信任，不是心动——认真倾听涨，连环盘问/问到敏感话题掉。信任高好劝说、约会更配合；信任≤25 不配合且耐心掉得快。带📋委托的客户限时撮合有赏金，过期信任大跌。</p>
                </div>
                <button
                  type="button"
                  className="px-btn shrink-0 bg-white px-2 py-1 text-xs"
                  aria-label="关闭新手引导"
                  onClick={() => {
                    setGuideDismissed(true);
                    try { localStorage.setItem("matchmaker-guide", "done"); } catch { /* private mode */ }
                  }}
                >
                  知道了
                </button>
              </section>
            )}
            {/* opening ritual: sign draw + streak + period goals */}
            <section aria-label="开店仪式" className="px-panel p-3" style={{ background: "linear-gradient(180deg,#fdf0f3,#f9e6ea)" }}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-pixel text-sm font-bold">🎴 开店仪式</h2>
                <span className="px-chip bg-white px-2 py-0.5 text-[11px] font-bold" title="每天抽签经营连营天数加一；歇几天不清零，只是暂停，回来接着算">
                  🔥 连营 {state.opening.streak} 天{state.opening.bestStreak > state.opening.streak ? `（最高 ${state.opening.bestStreak}）` : ""}
                </span>
                {(() => {
                  const next = STREAK_MILESTONES.find((m) => !state.opening.claimedMilestones.includes(m.at));
                  return next ? (
                    <span className="text-[11px] font-bold text-[var(--dim)]">
                      下一里程碑「{next.label}」{state.opening.streak >= next.at ? "已达成" : `还差 ${next.at - state.opening.streak} 天`} · 奖励 {next.coins}金币{next.rep ? `+口碑${next.rep}` : ""}
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-[var(--dim)]">连营里程碑已拿满</span>
                  );
                })()}
                {STREAK_MILESTONES.filter(
                  (m) => state.opening.streak >= m.at && !state.opening.claimedMilestones.includes(m.at),
                ).map((m) => (
                  <button
                    key={m.at}
                    type="button"
                    className="px-btn bg-[var(--gold)] px-2 py-1 text-xs"
                    disabled={busy}
                    onClick={() => streakMut.mutate(m.at)}
                    aria-label={`领取连营里程碑${m.label}奖励${m.coins}金币${m.rep ? "口碑加" + m.rep : ""}`}
                  >
                    🎁 领「{m.label}」{m.coins}金币
                  </button>
                ))}
              </div>
              {state.opening.day !== state.day ? (
                <div>
                  <p className="mt-1.5 text-xs font-bold">
                    今日运势签三选一：点一张翻牌看清加成与代价，再确认。选定后另外两张收起，今天就按这张经营。
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="抽今日运势签">
                    {data.signOffers.map((offer) => {
                      const flipped = flippedSign === offer.id;
                      const cantAfford = offer.id === "calm" && state.coins < 20;
                      return (
                        <div key={offer.id} className="[perspective:600px]">
                          <div
                            className="relative min-h-36 transition-transform duration-500 [transform-style:preserve-3d]"
                            style={{ transform: flipped ? "rotateY(180deg)" : undefined }}
                          >
                            <button
                              type="button"
                              className="px-btn absolute inset-0 flex w-full flex-col items-center justify-center gap-1 px-2 py-3 [backface-visibility:hidden]"
                              style={{ background: "linear-gradient(160deg,#c43d68,#8a2a4d)" }}
                              disabled={busy}
                              onClick={() => {
                                setFlippedSign(offer.id);
                                if (soundOn) playSound("sparkle");
                              }}
                              aria-label={`翻开运势签${offer.name}：${offer.upside}，代价${offer.downside}`}
                              aria-pressed={flipped}
                            >
                              <span className="text-3xl" aria-hidden>{offer.icon}</span>
                              <span className="font-pixel text-sm font-bold text-[#ffe9a8]">{offer.name}</span>
                              <span className="text-[10px] font-bold text-white/85">点我翻牌</span>
                            </button>
                            <div
                              className="px-panel absolute inset-0 flex flex-col items-center justify-center gap-1 p-2 text-center [backface-visibility:hidden] [transform:rotateY(180deg)]"
                              style={{ background: "linear-gradient(180deg,#fff8e6,#fdf0d5)" }}
                              aria-hidden={!flipped}
                            >
                              <span className="text-2xl" aria-hidden>{offer.icon}</span>
                              <span className="font-pixel text-sm font-bold">{offer.name}</span>
                              <span className="text-[11px] font-bold leading-tight text-emerald-700">{offer.upside}</span>
                              <span className="text-[11px] font-bold leading-tight text-red-600">代价：{offer.downside}</span>
                              <button
                                type="button"
                                className="px-btn mt-1 bg-[var(--pink)] px-3 py-1 text-xs text-white"
                                disabled={busy || cantAfford || !flipped}
                                tabIndex={flipped ? 0 : -1}
                                onClick={() => signMut.mutate(offer.id as "redThread" | "gold" | "insight" | "trust" | "welcome" | "calm")}
                                aria-label={`确认抽${offer.name}：${offer.upside}，代价${offer.downside}${cantAfford ? "，金币不够20" : ""}`}
                              >
                                {cantAfford ? "金币不够 20" : "就选这张"}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="mt-1.5 text-xs font-bold">
                  {activeSignOf(state)?.icon} 今日运势「{activeSignOf(state)?.name}」生效中：
                  <span className="text-emerald-700">{activeSignOf(state)?.upside}</span>；
                  <span className="text-red-600">代价：{activeSignOf(state)?.downside}</span>。
                  明天开店再抽新签，连营接着算。
                </p>
              )}
              {state.day >= 4 || state.period.weekPoints > 0 ? (
                <div className="mt-2.5 border-t border-dashed border-[#d8a8b8] pt-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-pixel text-xs font-bold">📅 周目标三档</h3>
                    <span className="text-[11px] font-bold text-[var(--dim)]">
                      本周 {state.period.weekPoints} 点（撮合+3 · 委托+2 · 回访/今日目标+1）· 还剩 {7 - ((state.day - 1) % 7)} 天，达成未领自动到账
                    </span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5" role="group" aria-label="周目标奖励">
                    {WEEK_TIERS.map((tier, i) => {
                      const claimed = state.period.weekClaimed.includes(i);
                      const reached = state.period.weekPoints >= tier.points;
                      return (
                        <button
                          key={tier.points}
                          type="button"
                          className="px-btn px-1.5 py-1.5 text-[11px] leading-tight"
                          style={{ background: claimed ? "#d8f3e8" : reached ? "var(--gold)" : "#fff" }}
                          disabled={busy || claimed || !reached}
                          onClick={() => periodMut.mutate({ scope: "week", tierIndex: i })}
                          aria-label={claimed ? `周目标第${i + 1}档已领取` : reached ? `领取周目标第${i + 1}档奖励${tier.coins}金币${tier.rep ? "口碑加" + tier.rep : ""}` : `周目标第${i + 1}档需要${tier.points}点，还差${tier.points - state.period.weekPoints}点`}
                        >
                          <span className="block font-bold">{claimed ? "✓ " : ""}第{i + 1}档 · {tier.points}点</span>
                          <span className="block">{claimed ? "已领取" : reached ? `领 ${tier.coins}金币${tier.rep ? `+口碑${tier.rep}` : ""}` : `还差 ${tier.points - state.period.weekPoints} 点 · ${tier.coins}金币`}</span>
                        </button>
                      );
                    })}
                  </div>
                  {state.day >= 15 || state.level >= 2 ? (
                    <>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <h3 className="font-pixel text-xs font-bold">🌙 月目标三档</h3>
                        <span className="text-[11px] font-bold text-[var(--dim)]">
                          本月 {state.period.monthPoints} 点 · 还剩 {30 - ((state.day - 1) % 30)} 天
                        </span>
                      </div>
                      <div className="mt-1.5 grid grid-cols-3 gap-1.5" role="group" aria-label="月目标奖励">
                        {MONTH_TIERS.map((tier, i) => {
                          const claimed = state.period.monthClaimed.includes(i);
                          const reached = state.period.monthPoints >= tier.points;
                          return (
                            <button
                              key={tier.points}
                              type="button"
                              className="px-btn px-1.5 py-1.5 text-[11px] leading-tight"
                              style={{ background: claimed ? "#d8f3e8" : reached ? "var(--gold)" : "#fff" }}
                              disabled={busy || claimed || !reached}
                              onClick={() => periodMut.mutate({ scope: "month", tierIndex: i })}
                              aria-label={claimed ? `月目标第${i + 1}档已领取` : reached ? `领取月目标第${i + 1}档奖励${tier.coins}金币口碑加${tier.rep}` : `月目标第${i + 1}档需要${tier.points}点，还差${tier.points - state.period.monthPoints}点`}
                            >
                              <span className="block font-bold">{claimed ? "✓ " : ""}第{i + 1}档 · {tier.points}点</span>
                              <span className="block">{claimed ? "已领取" : reached ? `领 ${tier.coins}金币+口碑${tier.rep}` : `还差 ${tier.points - state.period.monthPoints} 点 · ${tier.coins}金币`}</span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <p className="mt-1.5 text-[11px] font-bold text-[var(--dim)]">🔒 月目标：第 15 天或店铺升到 2 级解锁</p>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-[11px] font-bold text-[var(--dim)]">🔒 周目标三档：第 4 天解锁（撮合、委托、回访都积点）</p>
              )}
            </section>
            {/* daily goal: pick today's direction */}
            <section aria-label="今日主攻目标" className="px-panel p-3" style={{ background: "linear-gradient(180deg,#fff8e6,#fdf0d5)" }}>
              {state.dailyGoal && state.dailyGoal.day === state.day ? (
                (() => {
                  const def = DAILY_GOAL_INFO[state.dailyGoal.id];
                  if (!def) return null;
                  const done = state.dailyGoal.progress >= def.target;
                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold">
                        🎯 今日主攻：{def.icon} {def.name}
                        <span className="ml-1 text-xs font-normal text-[var(--dim)]">{def.desc}</span>
                      </p>
                      <span className="flex min-w-32 flex-1 items-center gap-1.5 text-[11px] font-bold">
                        <span className="h-2.5 flex-1 overflow-hidden rounded-full border-[1.5px] border-[var(--ink)] bg-white" role="img" aria-label={`目标进度${state.dailyGoal.progress}/${def.target}`}>
                          <span className="px-bar block h-full bg-[var(--gold)] transition-[width] duration-500" style={{ width: `${Math.min(100, (state.dailyGoal.progress / def.target) * 100)}%` }} />
                        </span>
                        {state.dailyGoal.progress}/{def.target}
                      </span>
                      {state.dailyGoal.claimed ? (
                        <span className="px-chip bg-[#d8f3e8] px-2 py-1 text-xs font-bold">✓ 奖励已领</span>
                      ) : done ? (
                        <button
                          type="button"
                          className="px-btn bg-[var(--gold)] px-3 py-1.5 text-sm"
                          disabled={busy}
                          onClick={() => claimGoalMut.mutate()}
                          aria-label={`领取今日目标奖励${def.rewardCoins ? def.rewardCoins + "金币" : ""}${def.rewardRep ? "口碑加" + def.rewardRep : ""}`}
                        >
                          🎁 领奖励{def.rewardCoins ? ` ${def.rewardCoins}金币` : ""}{def.rewardRep ? ` 口碑+${def.rewardRep}` : ""}
                        </button>
                      ) : (
                        <span className="text-xs font-bold text-[var(--dim)]">
                          奖励{def.rewardCoins ? ` ${def.rewardCoins}金币` : ""}{def.rewardRep ? ` 口碑+${def.rewardRep}` : ""} · 没达成无惩罚
                        </span>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div>
                  <p className="text-sm font-bold">🎯 今日主攻三选一 <span className="text-xs font-normal text-[var(--dim)]">选个方向再开店，达成领奖励，未达成无惩罚</span></p>
                  <div className="mt-1.5 grid grid-cols-1 gap-1.5 min-[560px]:grid-cols-3" role="group" aria-label="选择今日主攻目标">
                    {data.goalOffers.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        className="px-btn px-2 py-1.5 text-left text-xs leading-tight"
                        style={{ background: "#fff" }}
                        disabled={busy}
                        onClick={() => goalMut.mutate(g.id)}
                        aria-label={`选今日主攻${g.name}：${g.desc}，奖励${g.rewardCoins ? g.rewardCoins + "金币" : ""}${g.rewardRep ? "口碑加" + g.rewardRep : ""}`}
                      >
                        <span className="block text-sm font-bold">{g.icon} {g.name}</span>
                        <span className="block text-[var(--dim)]">{g.desc}</span>
                        <span className="block font-bold text-[var(--pink-dark)]">
                          奖励{g.rewardCoins ? ` ${g.rewardCoins}金币` : ""}{g.rewardRep ? ` 口碑+${g.rewardRep}` : ""}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
            <Scene state={state} selected={selected} hintIds={hintIds} onPick={pick} soundOn={soundOn} />

            {/* pair panel */}
            <section
              aria-label="配对面板"
              className="px-panel relative overflow-hidden p-3 pt-4"
              style={{ background: "linear-gradient(180deg,#fdf6f4,#f9e6ea 70%,#f6dbe2)" }}
            >
              <span className="motif-cloud pointer-events-none absolute inset-x-0 top-0 h-[22px] opacity-80" aria-hidden />
              {selectedClients.length === 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold">👆 点选两位客户，看看他们合不合拍</p>
                  <button
                    type="button"
                    className="px-btn ml-auto bg-[#e8e3ff] px-3 py-1.5 text-sm"
                    disabled={busy || (!state.staff.eye && activeSignOf(state)?.id !== "insight" && state.coins < 25)}
                    onClick={() => hintMut.mutate()}
                  >
                    🔮 月老提示（{state.staff.eye ? "阿珍免费" : activeSignOf(state)?.id === "insight" ? "明镜签免费" : state.coins < 25 ? "金币不够25" : "25金币"}）
                  </button>
                </div>
              )}
              {selectedClients.length === 1 && (
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold">
                      已选 <span className="text-[var(--pink-dark)]">{selectedClients[0]!.name}</span>，再选一位给 TA 介绍吧
                    </p>
                    <button
                      type="button"
                      className="px-btn ml-auto bg-[#e8e3ff] px-3 py-1.5 text-sm"
                      disabled={busy || (!state.staff.eye && activeSignOf(state)?.id !== "insight" && state.coins < 25)}
                      onClick={() => hintMut.mutate()}
                    >
                      🔮 月老提示（{state.staff.eye ? "阿珍免费" : activeSignOf(state)?.id === "insight" ? "明镜签免费" : state.coins < 25 ? "金币不够25" : "25金币"}）
                    </button>
                  </div>
                  {(() => {
                    const me = selectedClients[0]!;
                    const candidates = data.pairs
                      .filter((p) => p.kind === "romance" && !p.tried && (p.a === me.id || p.b === me.id))
                      .sort(
                        (x, y) =>
                          Number(x.blocks.length > 0) - Number(y.blocks.length > 0) || y.score - x.score,
                      )
                      .slice(0, 3)
                      .map((p) => ({
                        pair: p,
                        other: state.clients.find((c) => c.id === (p.a === me.id ? p.b : p.a)),
                      }))
                      .filter((x): x is { pair: (typeof data.pairs)[number]; other: Client } => !!x.other);
                    if (candidates.length === 0) {
                      return (
                        <p className="mt-2 text-xs font-bold text-[var(--dim)]">
                          店里暂时没有可介绍给 {me.name} 的新对象了，推进时间等新客户吧。
                        </p>
                      );
                    }
                    return (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-[var(--dim)]">和 TA 最合拍的：</span>
                        {candidates.map(({ pair, other }) => (
                          <button
                            key={other.id}
                            type="button"
                            className="px-btn flex items-center gap-1 bg-white px-2 py-1 text-xs"
                            aria-label={`选择${other.name}，契合度${pair.approx ? "约" : ""}${pair.score}${pair.blocks.length > 0 ? "，硬性条件未满足" : ""}`}
                            onClick={() => pick(other.id)}
                          >
                            <PixelAvatar appearance={other.appearance} size={30} variant="bust" label={other.name} gender={other.gender} age={other.age} />
                            {other.name}
                            <span className={`font-bold ${pair.blocks.length > 0 ? "text-red-600" : pair.score >= 80 ? "text-[var(--pink-dark)]" : pair.score >= 55 ? "text-amber-600" : "text-[var(--dim)]"}`}>
                              {pair.blocks.length > 0 ? "🚫" : ""}{pair.approx ? "约" : ""}{pair.score}
                            </span>
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}
              {selectedClients.length === 2 && pairInfo && (
                <div>
                  <div className="flex items-center justify-center gap-3">
                    <div className="flex flex-col items-center">
                      <span className={`avatar-frame ${selectedClients[0]!.gender === "男" ? "avatar-frame-m" : ""} px-1.5 pt-1`}>
                        <PixelAvatar appearance={selectedClients[0]!.appearance} size={98} variant="bust" label={selectedClients[0]!.name} gender={selectedClients[0]!.gender} vip={selectedClients[0]!.vip} age={selectedClients[0]!.age} mood="blush" />
                      </span>
                      <span className="text-xs font-bold">{selectedClients[0]!.name}</span>
                    </div>
                    <div className="flex flex-col items-center">
                      {pairInfo.kind === "buddy" && state.buddyDiscovered ? (
                        <span className="anim-wiggle text-[26px] leading-none" aria-hidden>
                          {selectedClients[0]!.gender === "男" ? "🍺" : "🧋"}
                        </span>
                      ) : (
                        <span className="anim-wiggle"><Heart size={26} color={pairInfo.kind === "buddy" ? "#adb5bd" : "#ff5d8f"} /></span>
                      )}
                      <span className="font-pixel text-[26px] font-bold leading-none text-[var(--pink-dark)]" style={{ textShadow: "2px 2px 0 rgba(255,158,181,0.75)" }}>
                        {pairInfo.kind === "buddy" && !state.buddyDiscovered
                          ? "？？？"
                          : `${pairInfo.approx ? "约" : ""}${pairInfo.score}`}
                      </span>
                      <span className="text-[10px] font-bold text-[var(--dim)]">
                        {pairInfo.kind === "buddy"
                          ? state.buddyDiscovered
                            ? "义气契合度"
                            : "契合度"
                          : pairInfo.approx
                            ? `契合度区间 ${pairInfo.lo}–${pairInfo.hi}（打听越全越窄）`
                            : "契合度（已打听全）"}
                      </span>
                    </div>
                    <div className="flex flex-col items-center">
                      <span className={`avatar-frame ${selectedClients[1]!.gender === "男" ? "avatar-frame-m" : ""} px-1.5 pt-1`}>
                        <PixelAvatar appearance={selectedClients[1]!.appearance} size={98} variant="bust" label={selectedClients[1]!.name} gender={selectedClients[1]!.gender} vip={selectedClients[1]!.vip} age={selectedClients[1]!.age} mood="blush" />
                      </span>
                      <span className="text-xs font-bold">{selectedClients[1]!.name}</span>
                    </div>
                  </div>
                  <div
                    className="relative mx-auto mt-2 h-3.5 max-w-sm overflow-hidden rounded-full border-2 border-[var(--ink)] bg-white shadow-[inset_0_2px_4px_rgba(90,50,70,0.20)]"
                    role="img"
                    aria-label={
                      pairInfo.kind === "buddy" && !state.buddyDiscovered
                        ? "契合度未知"
                        : `${pairInfo.kind === "buddy" ? "义气契合度" : "契合度"}${pairInfo.score}分`
                    }
                  >
                    <div
                      className="px-bar h-full transition-all duration-500"
                      style={{
                        width: `${pairInfo.kind === "buddy" && !state.buddyDiscovered ? 100 : pairInfo.score}%`,
                        background:
                          pairInfo.kind === "buddy" && !state.buddyDiscovered
                            ? "repeating-linear-gradient(45deg,#e9ecef 0 8px,#ced4da 8px 16px)"
                            : pairInfo.kind === "buddy"
                              ? pairInfo.score >= BUDDY_THRESHOLD
                                ? "repeating-linear-gradient(90deg,#3ec6a7 0 10px,#2a9d8f 10px 20px)"
                                : "repeating-linear-gradient(90deg,#adb5bd 0 10px,#868e96 10px 20px)"
                              : pairInfo.score >= 80
                                ? "repeating-linear-gradient(90deg,#ff5d8f 0 10px,#d6336c 10px 20px)"
                                : pairInfo.score >= 55
                                  ? "repeating-linear-gradient(90deg,#ffb703 0 10px,#f59e42 10px 20px)"
                                  : "repeating-linear-gradient(90deg,#adb5bd 0 10px,#868e96 10px 20px)",
                      }}
                    />
                    {pairInfo.kind === "romance" && pairInfo.approx && (
                      <span
                        className="absolute top-0 h-full bg-[#ff5d8f]/25"
                        style={{ left: `${pairInfo.lo}%`, width: `${Math.max(2, pairInfo.hi - pairInfo.lo)}%` }}
                        title={`不确定区间 ${pairInfo.lo}–${pairInfo.hi}`}
                        aria-hidden
                      />
                    )}
                    {pairInfo.kind === "buddy" && state.buddyDiscovered && (
                      <span
                        className="absolute -top-1 h-5 w-[3px] bg-[var(--ink)]"
                        style={{ left: `${BUDDY_THRESHOLD}%` }}
                        title={`结拜门槛 ${BUDDY_THRESHOLD}`}
                        aria-hidden
                      />
                    )}
                  </div>
                  <ul className="mt-2 flex flex-wrap justify-center gap-1.5">
                    {pairInfo.reasons.map((r) => (
                      <li key={r} className="px-tag bg-[#fff6d9] px-1.5 py-0.5 text-[11px] font-bold">
                        {r}
                      </li>
                    ))}
                  </ul>
                  {pairInfo.kind === "romance" && pairInfo.dims.length > 0 && (
                    <div className="mx-auto mt-3 grid max-w-lg grid-cols-2 gap-x-4 gap-y-1.5 min-[560px]:grid-cols-3" aria-label="六维契合拆解">
                      {pairInfo.dims.map((d) => (
                        <div key={d.key} title={d.reasons.join("；") || d.label}>
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span>{d.label}</span>
                            <span className={d.score >= 70 ? "text-[var(--pink-dark)]" : d.score >= 50 ? "text-amber-600" : "text-red-600"}>
                              {d.lo < d.hi ? `约${d.score} · ${d.lo}–${d.hi}` : d.score}
                            </span>
                          </div>
                          <div className="relative h-2 overflow-hidden rounded-full border-[1.5px] border-[var(--ink)] bg-white shadow-[inset_0_1px_3px_rgba(90,50,70,0.18)]">
                            {d.lo < d.hi && (
                              <span
                                className="absolute top-0 h-full bg-[#3a2430]/20"
                                style={{ left: `${d.lo}%`, width: `${Math.max(2, d.hi - d.lo)}%` }}
                                aria-hidden
                              />
                            )}
                            <div
                              className="px-bar relative h-full transition-all duration-500"
                              style={{
                                width: `${d.score}%`,
                                backgroundColor: d.score >= 70 ? "#ff5d8f" : d.score >= 50 ? "#ffb703" : "#e63946",
                              }}
                            />
                          </div>
                          <p className="mt-0.5 truncate text-[10px] text-[var(--dim)]" title={d.reasons.join("；")}>
                            {d.reasons[0] ?? "—"}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                  {pairInfo.kind === "romance" && pairInfo.blocks.length > 0 && (
                    <div className="mx-auto mt-2 max-w-lg border-2 border-red-600 bg-red-50 px-2 py-1.5 text-center text-xs font-bold text-red-700" role="alert">
                      🚫 硬性条件未满足：{pairInfo.blocks.join("；")}。直接介绍会被拒绝，可以花耐心劝说，或换人。
                    </div>
                  )}
                  {pairInfo.kind === "romance" && pairInfo.approx && (() => {
                    const [pa, pb] = selectedClients as [Client, Client];
                    const suggestion =
                      !pa.knownTopics.includes("income") && pb.reqIncome > 0
                        ? `先聊 ${pa.name} 的收入——${pb.name} 有月薪要求，这一项直接决定能不能见面`
                        : !pb.knownTopics.includes("income") && pa.reqIncome > 0
                          ? `先聊 ${pb.name} 的收入——${pa.name} 有月薪要求，这一项直接决定能不能见面`
                          : pa.revealed < 1 && !state.staff.eye
                            ? `先聊 ${pa.name} 的雷区——踩雷是契合度里扣得最狠的一项`
                            : pb.revealed < 1 && !state.staff.eye
                              ? `先聊 ${pb.name} 的雷区——踩雷是契合度里扣得最狠的一项`
                              : !pa.knownTopics.includes("marriage") || !pb.knownTopics.includes("marriage")
                                ? "先聊婚恋观——结婚节奏、要不要孩子、定居城市，冲突都是硬伤"
                                : !pa.knownTopics.includes("income") || !pb.knownTopics.includes("income")
                                  ? "先聊收入——决定门当户对，也决定高端套餐卖不卖得动"
                                  : "剩下的都是次要信息，不必问全，区间够窄就可以介绍了";
                    return (
                      <p className="mx-auto mt-2 max-w-lg border-2 border-dashed border-[#c9a0b4] bg-white/70 px-2 py-1 text-center text-[11px] font-bold text-[var(--dim)]">
                        💡 只打听一项的话：{suggestion}。全问一遍要占好几天时段，还会把人问烦——不划算。
                      </p>
                    );
                  })()}
                  {pairInfo.kind === "romance" ? (
                    <div className="mt-3">
                      <p className="text-center text-xs font-bold">📋 约会策划（选个适合他们的场子）</p>
                      <div className="mt-1.5 grid grid-cols-2 gap-1.5 min-[560px]:grid-cols-4" role="group" aria-label="约会策划">
                        {DATE_PLANS.map((plan) => {
                          const bonus = planBonus(plan.id, selectedClients[0]!, selectedClients[1]!);
                          const active = planId === plan.id;
                          const isBest =
                            bonus > 0 &&
                            bonus ===
                              Math.max(...DATE_PLANS.map((d) => planBonus(d.id, selectedClients[0]!, selectedClients[1]!)));
                          return (
                            <button
                              key={plan.id}
                              type="button"
                              aria-pressed={active}
                              aria-label={`约会策划${plan.name}，约会费${plan.cost}金币由客户承担，契合加成${bonus}`}
                              className="px-btn px-1.5 py-1.5 text-left text-[11px] leading-tight"
                              style={{ background: active ? "#ffe3ec" : "#fff", outline: active ? "3px solid var(--pink)" : undefined, outlineOffset: -3 }}
                              onClick={() => setPlanId(plan.id)}
                            >
                              <span className="block text-xs font-bold">
                                {plan.icon} {plan.name}
                                {isBest && (
                                  <span className="ml-1 border border-[var(--ink)] bg-[var(--pink)] px-0.5 text-[9px] font-bold text-white">
                                    推荐
                                  </span>
                                )}
                                <span className={bonus >= 0 ? "text-emerald-700" : "text-red-600"}>
                                  {" "}{bonus >= 0 ? "+" : ""}{bonus}
                                </span>
                              </span>
                              <span className="block text-[var(--dim)]">{plan.desc}</span>
                              <span className="block font-bold">{plan.cost > 0 ? `约会费${plan.cost} · 客户付` : "免费"}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-2 grid grid-cols-1 gap-1.5 min-[560px]:grid-cols-3">
                        <div>
                          <p className="text-center text-[11px] font-bold">💬 话题卡（选错踩雷）</p>
                          <div className="mt-1 flex flex-wrap justify-center gap-1" role="group" aria-label="话题卡">
                            {TOPIC_CARDS.map((tc) => (
                              <button
                                key={tc.id}
                                type="button"
                                aria-pressed={topicCard === tc.id}
                                className="px-btn px-1.5 py-1 text-[11px]"
                                style={{ background: topicCard === tc.id ? "#ffe3ec" : "#fff" }}
                                onClick={() => setTopicCard(tc.id)}
                              >
                                {tc.icon} {tc.name}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <p className="text-center text-[11px] font-bold">🎁 礼物搭配（你出钱）</p>
                          <div className="mt-1 flex flex-wrap justify-center gap-1" role="group" aria-label="礼物">
                            {GIFT_INFO.map((g) => (
                              <button
                                key={g.id}
                                type="button"
                                aria-pressed={gift === g.id}
                                aria-label={`${g.name}${g.cost > 0 ? `，你出${g.cost}金币` : ""}`}
                                className="px-btn px-1.5 py-1 text-[11px]"
                                style={{ background: gift === g.id ? "#ffe3ec" : "#fff" }}
                                onClick={() => setGift(g.id)}
                              >
                                {g.icon} {g.name}{g.cost > 0 ? ` ${g.cost}金` : ""}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <p className="text-center text-[11px] font-bold">🧾 收费方式</p>
                          <div className="mt-1 flex flex-col gap-1" role="group" aria-label="收费方式">
                            {PACKAGE_INFO.map((pk) => (
                              <button
                                key={pk.id}
                                type="button"
                                aria-pressed={pkg === pk.id}
                                className="px-btn px-1.5 py-1 text-left text-[11px] leading-tight"
                                style={{ background: pkg === pk.id ? "#ffe3ec" : "#fff" }}
                                onClick={() => setPkg(pk.id)}
                              >
                                <span className="font-bold">{pk.icon} {pk.name}</span>
                                <span className="block text-[10px] text-[var(--dim)]">{pk.desc}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                      <ul className="mx-auto mt-2 flex max-w-lg flex-col gap-0.5" aria-label="当前选择提示">
                        {dateChoiceHints(topicCard, gift, pkg, selectedClients[0]!, selectedClients[1]!).map((h) => (
                          <li
                            key={h.text}
                            className="border-2 px-2 py-0.5 text-center text-[11px] font-bold"
                            style={{
                              borderColor: h.tone === "warn" ? "#e63946" : h.tone === "good" ? "#2a9d8f" : "#c9a0b4",
                              background: h.tone === "warn" ? "#ffe0e0" : h.tone === "good" ? "#e2f4ea" : "#fff6d9",
                              color: h.tone === "warn" ? "#a4133c" : h.tone === "good" ? "#1d6f5f" : "#77586a",
                            }}
                          >
                            {h.text}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-center text-xs text-[var(--dim)]">
                        {pairInfo.blocks.length > 0
                          ? `劝说成功率约 ${Math.round(persuadeChance * 100)}%（两人信任越高、口才型大刘在岗越好劝），劝成后约会成功率约 ${Math.round(pairChance * 100)}%（${pairVerdict}，话题/礼物另算）`
                          : `成功率约 ${Math.round(pairChance * 100)}%（${pairVerdict}，话题/礼物另算）`}
                        {selectedClients.some((c) => c.wingmanBoost) ? "（含僚机 +10%）" : ""}
                        {state.threadBoostDay === state.day ? "（月老显灵 +8%）" : ""}
                        {selectedClients.some((c) => c.rematchBoost) ? "（优先再约 +5%，省 1 时段）" : ""}
                        {state.goldTongueDay === state.day && pairInfo.blocks.length > 0 ? "（金牌话术劝说 +30%）" : ""}
                        {state.staff.talk ? "（大刘口才 +5%）" : ""}
                        {activeSignOf(state) ? `（${activeSignOf(state)!.name}生效中）` : ""}
                        {rankOf(state).successAdj ? `（${rankOf(state).name} +${Math.round(rankOf(state).successAdj * 100)}%）` : ""}
                        {pairInfo.kind === "romance" && state.combo.count >= 1
                          ? ` · 🔥 当前 ${state.combo.count} 连胜，成了奖励 +${comboBonusFor(state.combo.count + 1).coins} 金币，失败清零`
                          : pairInfo.kind === "romance"
                            ? " · 🔥 成了开启连胜，下一对奖励 +15 金币"
                            : ""}
                        {state.day <= state.eventUntilDay ? "（活动氛围 +5%）" : ""}
                        {festivalOf(state.day) ? `（${festivalOf(state.day)!.name}氛围 +3%）` : ""}
                        {" · "}成功介绍费约 {pairFee} 金币
                        {selectedClients.some((c) => c.commission && state.day <= c.commission.deadlineDay)
                          ? ` + 委托赏金 ${selectedClients.reduce((s, c) => s + (c.commission && state.day <= c.commission.deadlineDay ? c.commission.bounty : 0), 0)}`
                          : ""}
                        {" · "}
                        {pkg === "subsidy"
                          ? `你补贴约会费 ${chosenPlan.cost} 金币`
                          : `约会费 ${chosenPlan.cost} 金币由客户承担（${pairInfo.payer}）`}
                        {upfrontCost > 0 ? ` · 你要先出 ${upfrontCost} 金币` : ""}
                        {" · "}安排介绍占 {pairSlotCost} 时段，三阶段决策（开场→插曲→收尾），失败可挽回一次
                        {" · "}失败两人耐心各 -3、信任各 -5{pairInfo.score < 40 ? "、口碑 -1" : ""}
                        {selectedClients.some((c) => c.patience <= 3) ? "，有人耐心≤3，失败就会离店扣口碑" : ""}
                      </p>
                    </div>
                  ) : !state.buddyDiscovered ? (
                    <p className="mt-2 text-center text-xs font-bold text-[var(--dim)]">
                      月老看了看红线，欲言又止……这根线，好像有点歪？
                    </p>
                  ) : selectedClients.some((c) => c.buddyId) ? (
                    <p className="mt-2 text-center text-xs font-bold text-[var(--dim)]">
                      {selectedClients.find((c) => c.buddyId)!.name} 已经有铁子了，义气讲究从一而终，还是给 TA 介绍对象吧
                    </p>
                  ) : pairInfo.score < BUDDY_THRESHOLD &&
                    pairInfo.score + 10 >= BUDDY_THRESHOLD &&
                    Math.abs(state.day) % 11 !== 5 ? (
                    <p className="mt-2 text-center text-xs font-bold text-[var(--dim)]">
                      就差一点气氛：等「红线有点歪」的日子（义气 +10）再让他们聊聊，就能结拜成
                      {selectedClients[0]!.gender === "男" ? "铁哥们 🍺" : "铁姐们 🧋"}了
                    </p>
                  ) : (
                    <p className="mt-2 text-center text-xs text-[var(--dim)]">
                      义气契合度达到 {BUDDY_THRESHOLD} 就会当场结拜成
                      {selectedClients[0]!.gender === "男" ? "铁哥们 🍺" : "铁姐们 🧋"}
                      {" · "}不算撮合业绩，只收小额茶水费，两人照常相亲并各得僚机加成
                    </p>
                  )}
                  {pairInfo.tried ? (
                    <div className="mt-2 text-center">
                      <p className="text-sm font-bold text-[var(--dim)]">这两人已经介绍过了，没看对眼，换一对吧</p>
                      <button
                        type="button"
                        className="px-btn mt-2 bg-white px-4 py-1.5 text-sm"
                        onClick={() => setSelected([])}
                      >
                        清空选择，重新挑人
                      </button>
                    </div>
                  ) : (
                    <>
                      {pairInfo.kind === "romance" && pairChance < 0.4 && (
                          <p className="mt-2 text-center text-xs font-bold text-red-600">
                            ⚠️ 成功率只有约 {Math.round(pairChance * 100)}%，失败还会让两人耐心各 -3{selectedClients.some((c) => c.patience <= 3) ? "，有人会因此离店扣口碑" : ""}。确定要介绍吗？
                          </p>
                        )}
                      {pairInfo.kind === "romance" && upfrontCost > state.coins && (
                          <p className="mt-2 text-center text-xs font-bold text-red-600">
                            金币不够：这场你要先出 {upfrontCost} 金币（补贴/礼物），换个便宜的礼物或改回客户付费吧。
                          </p>
                        )}
                      <button
                        type="button"
                        className="px-btn mx-auto mt-3 block px-7 py-2.5 text-base text-white"
                        style={{ background: "linear-gradient(180deg,#ff7ba9,#ff5d8f 55%,#e63e77)", textShadow: "0 1.5px 0 rgba(150,20,70,0.55)" }}
                        disabled={
                          busy ||
                          state.slotsLeft < pairSlotCost ||
                          (pairInfo.kind === "buddy" && state.buddyDiscovered && selectedClients.some((c) => c.buddyId)) ||
                          (pairInfo.kind === "buddy" &&
                            state.buddyDiscovered &&
                            pairInfo.score < BUDDY_THRESHOLD &&
                            pairInfo.score + 10 >= BUDDY_THRESHOLD &&
                            Math.abs(state.day) % 11 !== 5) ||
                          (pairInfo.kind === "romance" && upfrontCost > state.coins)
                        }
                        onClick={() =>
                          introduceMut.mutate({
                            aId: selectedClients[0]!.id,
                            bId: selectedClients[1]!.id,
                            planId,
                            pkg,
                            topic: topicCard,
                            gift,
                            persuade: pairInfo.kind === "romance" && pairInfo.blocks.length > 0,
                          })
                        }
                      >
                        {introduceMut.isPending
                          ? "牵线中……"
                          : state.slotsLeft < pairSlotCost
                            ? `🌙 时段不够（还剩 ${state.slotsLeft} 个），明天再介绍`
                            : pairInfo.kind === "romance" && pairInfo.blocks.length > 0
                              ? `🗣️ 劝说试试（${pairSlotCost} 时段 · 耐心各 -3）`
                              : pairInfo.kind === "buddy"
                                ? "💬 让他们聊聊（1 时段）"
                                : `💘 介绍他们认识（${pairSlotCost} 时段 · 三阶段约会）`}
                      </button>
                    </>
                  )}
                </div>
              )}
            </section>

            {/* regular-customer storylines */}
            {state.day >= 7 && (
              <section aria-label="常客剧情线" className="px-panel p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-pixel text-sm font-bold">📖 常客剧情线</h2>
                  <span className="text-[11px] text-[var(--dim)]">阿珍、店猫、老客户各三阶段，选项各有成本与收益，可解锁装饰</span>
                  {state.story.decor.length > 0 && (
                    <span className="flex flex-wrap gap-1">
                      {state.story.decor.map((id) => (
                        <span key={id} className="px-chip bg-[#fff6d9] px-1.5 py-0.5 text-[10px] font-bold">{STORY_DECOR_INFO[id] ?? id}</span>
                      ))}
                    </span>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-3">
                  {(
                    [
                      { id: "azhen" as StoryLine, name: "阿珍的红娘路", icon: "👀" },
                      { id: "cat" as StoryLine, name: "店猫的领地", icon: "🐱" },
                      { id: "regular" as StoryLine, name: "老客户的回礼", icon: "💌" },
                    ]
                  ).map((line) => {
                    const stage = state.story[line.id];
                    const locked = storyLockedReason(state, line.id);
                    const scene = STORY_SCENES[`${line.id}:${stage}`];
                    return (
                      <article key={line.id} className="border-2 border-[var(--ink)] bg-white/80 p-2.5">
                        <p className="flex items-center gap-1.5 text-sm font-bold">
                          {line.icon} {line.name}
                          <span className="ml-auto flex gap-0.5" aria-label={`剧情进度${stage}/3`}>
                            {[0, 1, 2].map((i) => (
                              <span key={i} className="inline-block h-2.5 w-2.5 rounded-full border border-[var(--ink)]" style={{ background: stage > i ? "var(--pink)" : "#fff" }} aria-hidden />
                            ))}
                          </span>
                        </p>
                        {stage >= 3 ? (
                          <p className="mt-1 text-xs font-bold text-emerald-700">✓ 这条剧情已经完结，装饰摆在店里。</p>
                        ) : locked || !scene ? (
                          <p className="mt-1 text-xs font-bold text-[var(--dim)]">🔒 {locked}</p>
                        ) : (
                          <>
                            <p className="mt-1 text-xs font-bold">{scene.title}</p>
                            <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">{scene.text}</p>
                            <div className="mt-1.5 flex flex-col gap-1.5" role="group" aria-label={`${line.name}剧情选择`}>
                              {scene.choices.map((choice, i) => (
                                <button
                                  key={choice.label}
                                  type="button"
                                  className="px-btn px-2 py-1.5 text-left text-xs leading-tight"
                                  style={{ background: i === 0 ? "#ffe3ec" : "#fff6d9" }}
                                  disabled={busy || state.coins < choice.cost}
                                  onClick={() => storyMut.mutate({ line: line.id, choiceIndex: i })}
                                  aria-label={`剧情选择${choice.label}：${choice.desc}${state.coins < choice.cost ? "，金币不够" : ""}`}
                                >
                                  <span className="block font-bold">{choice.label}</span>
                                  <span className="block text-[10px] font-bold text-[var(--dim)]">{choice.desc}{state.coins < choice.cost ? "（金币不够）" : ""}</span>
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
            {/* matchmaker active skills */}
            <section aria-label="红娘主动技能" className="px-panel p-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-pixel text-sm font-bold">✨ 红娘主动技能</h2>
                <span className="text-[11px] text-[var(--dim)]">各占 1 时段、有冷却，选时机用；对人技能先点选一位客户</span>
                {state.goldTongueDay === state.day && (
                  <span className="px-chip bg-[#fff6d9] px-1.5 py-0.5 text-[11px] font-bold">🗣️ 金牌话术已备好（劝说+30%）</span>
                )}
                {state.threadBoostDay === state.day && (
                  <span className="px-chip bg-[#ffe3ec] px-1.5 py-0.5 text-[11px] font-bold">🏮 月老显灵中（今日成功率+8%）</span>
                )}
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 lg:grid-cols-4" role="group" aria-label="使用技能">
                {SKILL_INFO.map((sk) => {
                  const readyDay = state.skillReadyDay[sk.id];
                  const cooling = state.day < readyDay;
                  const targetClient = selectedClients[0];
                  const noTarget = sk.target && !targetClient;
                  const active =
                    (sk.id === "talk" && state.goldTongueDay === state.day) ||
                    (sk.id === "thread" && state.threadBoostDay === state.day);
                  return (
                    <button
                      key={sk.id}
                      type="button"
                      className="px-btn px-2 py-1.5 text-left text-xs leading-tight"
                      style={{ background: active ? "#d8f3e8" : cooling ? "#eee" : "#fff" }}
                      disabled={busy || cooling || active || noTarget || state.slotsLeft < 1 || state.coins < sk.coins}
                      onClick={() => skillMut.mutate({ skillId: sk.id, clientId: sk.target ? targetClient?.id : undefined })}
                      aria-label={
                        cooling
                          ? `${sk.name}冷却中，还要${readyDay - state.day}天`
                          : active
                            ? `${sk.name}今天已生效`
                            : noTarget
                              ? `${sk.name}，1时段${sk.coins ? sk.coins + "金币" : ""}，冷却${sk.cooldown}天，需要先选一位客户`
                              : `使用${sk.name}${sk.target && targetClient ? "对" + targetClient.name : ""}，1时段${sk.coins ? sk.coins + "金币" : ""}，冷却${sk.cooldown}天`
                      }
                      title={sk.desc}
                    >
                      <span className="block text-sm font-bold">{sk.icon} {sk.name}</span>
                      <span className="block text-[var(--dim)]">{sk.desc}</span>
                      <span className="block font-bold">
                        {cooling
                          ? `⏳ 冷却中 · 第${readyDay}天可用`
                          : active
                            ? "✓ 今天已生效"
                            : noTarget
                              ? `1时段${sk.coins ? ` · ${sk.coins}金` : ""} · 冷却${sk.cooldown}天 · 先点选一位客户`
                              : state.slotsLeft < 1
                                ? "🌙 时段不够"
                                : state.coins < sk.coins
                                  ? `金币还差 ${sk.coins - state.coins}`
                                  : `1时段${sk.coins ? ` · ${sk.coins}金` : ""} · 冷却${sk.cooldown}天${sk.target && targetClient ? ` · 对${targetClient.name}` : ""}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* clients */}
            <section aria-label="客户列表">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h2 className="font-pixel section-kicker text-base font-bold">
                  店里客户（{state.clients.length}/{lvl.capacity}）
                </h2>
                <span className="text-xs font-bold text-[var(--dim)]">
                  男 {state.clients.filter((c) => c.gender === "男").length} · 女{" "}
                  {state.clients.filter((c) => c.gender === "女").length}
                </span>
                <span className="text-xs text-[var(--dim)]">耐心=还能等的天数，归零离店扣口碑（VIP -2）· 今天还剩 {state.slotsLeft} 个接待时段，聊天/介绍/回访都要占</span>
                <span className="ml-auto flex gap-1" role="group" aria-label="客户排序">
                  {(
                    [
                      { id: "smart", label: "🧭 智能推荐" },
                      { id: "default", label: "默认" },
                      { id: "patience", label: "耐心优先" },
                      { id: "compat", label: "契合优先" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={sortMode === opt.id}
                      className="px-btn px-2 py-1 text-[11px]"
                      style={{ background: sortMode === opt.id ? "#ffe3ec" : "#fff" }}
                      onClick={() => setSortMode(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3">
                {[...state.clients]
                  .sort((x, y) => {
                    if (sortMode === "smart") {
                      const urgency = (c: Client) => {
                        const bestPair = Math.max(
                          0,
                          ...data.pairs
                            .filter((pp) => pp.kind === "romance" && !pp.tried && (pp.a === c.id || pp.b === c.id))
                            .map((pp) => pp.score - (pp.blocks.length > 0 ? 35 : 0)),
                        );
                        return (
                          Math.max(0, 14 - c.patience) * 6 +
                          (c.commission ? Math.max(0, 12 - (c.commission.deadlineDay - state.day)) * 4 : 0) +
                          (c.needsRemedy ? 18 : 0) +
                          (c.vip ? 8 : 0) +
                          bestPair * 0.55
                        );
                      };
                      return urgency(y) - urgency(x);
                    }
                    if (sortMode === "patience") return x.patience - y.patience;
                    if (sortMode === "compat" && selected.length === 1) {
                      const scoreOf = (c: Client) => {
                        const pp = data.pairs.find(
                          (x) =>
                            x.kind === "romance" &&
                            ((x.a === selected[0] && x.b === c.id) || (x.b === selected[0] && x.a === c.id)),
                        );
                        return pp ? pp.score - (pp.blocks.length > 0 ? 35 : 0) : -1;
                      };
                      return scoreOf(y) - scoreOf(x);
                    }
                    return 0;
                  })
                  .map((c) => (
                    <ClientCard
                      key={c.id}
                      client={c}
                      selected={selected.includes(c.id)}
                      hinted={hintIds.includes(c.id)}
                      busy={busy}
                      eyeStaff={state.staff.eye}
                      fortuneBoost={(() => {
                        const t = fortuneTrait(state.day);
                        return !!t && c.traits.includes(t);
                      })()}
                      triedWithSelected={
                        selected.length === 1 &&
                        selected[0] !== c.id &&
                        data.pairs.some(
                          (pp) =>
                            pp.tried &&
                            ((pp.a === selected[0] && pp.b === c.id) || (pp.b === selected[0] && pp.a === c.id)),
                        )
                      }
                      onPick={() => pick(c.id)}
                      day={state.day}
                      slotsLeft={state.slotsLeft}
                      coins={state.coins}
                      scoutActive={staffRoleActive(state, "scout")}
                      trustSign={activeSignOf(state)?.id === "trust"}
                      onTalk={(topic) => talkMut.mutate({ clientId: c.id, topic })}
                      onHearStory={() => hearStoryMut.mutate(c.id)}
                      onResolveKnot={(choiceIndex) => knotMut.mutate({ clientId: c.id, choiceIndex })}
                      onNegotiate={(mode) => negotiateMut.mutate({ clientId: c.id, mode })}
                      onRemedy={(mode) => remedyMut.mutate({ clientId: c.id, mode })}
                    />
                  ))}
              </div>
              {sortMode === "smart" && (
                <p className="mt-1.5 text-xs font-bold text-[var(--dim)]">🧭 智能推荐按耐心告急、委托期限、失败待补救、VIP 与最佳契合潜力综合排序，先处理排在前面的。</p>
              )}
              {sortMode === "compat" && selected.length !== 1 && (
                <p className="mt-1.5 text-xs font-bold text-[var(--dim)]">先选中一位客户，列表会按和 TA 的契合度排序。</p>
              )}
              {state.clients.length === 0 && (
                <div className="px-panel p-5 text-center">
                  <p className="text-3xl" aria-hidden>🚪</p>
                  <p className="mt-1 font-bold">店里暂时没有客户</p>
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    用下面的「推进时间」等新客户上门，或去经营页投广告、办活动日把客流拉回来。
                  </p>
                </div>
              )}
            </section>

            {/* time controls */}
            <section aria-label="推进时间" className="px-panel p-3">
              <h2 className="font-pixel text-base font-bold">⏰ 推进时间</h2>
              <p className="mt-1 text-xs text-[var(--dim)]">
                推进到明天：接待时段回满（{maxSlotsOf(state)} 个）、连问代价重置；代价是所有客户耐心 -1 天（信任≤25 的 -2），归零离店扣口碑，委托和房租也逼近一步。
                {state.slotsLeft > 0 ? `今天还剩 ${state.slotsLeft} 个时段没用，推进就浪费了。` : "今天时段已用完。"}
                每 30 天交一次房租（当前 {lvl.rent} 金币
                {state.staff.eye || state.staff.talk
                  ? ` + 工资 ${(state.staff.eye ? 80 : 0) + (state.staff.talk ? 100 : 0)} 金币`
                  : ""}
                ，还有 {30 - (state.day % 30)} 天）。新客户约每周来 2 位{state.day <= state.adUntilDay ? "（广告期间 3 位）" : ""}，推进时间才会进店。
              </p>
              {state.clients.some((c) => c.patience <= 7) && (
                <p className="mt-1 text-xs font-bold text-red-600">
                  ⏳ {state.clients.filter((c) => c.patience <= 7).sort((x, y) => x.patience - y.patience).map((c) => `${c.name}（还能等 ${c.patience} 天）`).join("、")}
                  快等不及了，归零就离店扣口碑，先给他们安排吧。
                </p>
              )}
              {(() => {
                const upcoming = state.couples
                  .filter((c) => c.stage < 3)
                  .map((c) => c.matchedDay + (FOLLOWUP_DAYS[c.stage] ?? 9999) - state.day)
                  .filter((d) => d > 0)
                  .sort((x, y) => x - y)[0];
                return upcoming ? (
                  <p className="mt-1 text-xs font-bold text-[var(--pink-dark)]">
                    💌 最近一对情侣的回访还有 {upcoming} 天。
                  </p>
                ) : null;
              })()}
              <div className="mt-2 border-2 border-dashed border-[#c9a0b4] bg-white/70 px-2.5 py-2" aria-label="明日预告">
                <p className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  🔭 明日预告（第 {data.tomorrowPreview.day} 天）
                  <button
                    type="button"
                    className="px-btn ml-auto px-2 py-1 text-[11px]"
                    style={{ background: quickMode ? "#d8f3e8" : "#fff" }}
                    aria-pressed={quickMode}
                    aria-label={quickMode ? "关闭快速推进模式" : "打开快速推进模式，跳过进门动画"}
                    onClick={() => {
                      const next = !quickMode;
                      setQuickMode(next);
                      try { localStorage.setItem("matchmaker-quick", next ? "on" : "off"); } catch { /* private mode */ }
                    }}
                  >
                    ⚡ 快速推进{quickMode ? "：开（跳过进门动画）" : "：关"}
                  </button>
                </p>
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {data.tomorrowPreview.lines.map((line) => (
                    <li key={line} className="px-tag bg-[#fff6d9] px-1.5 py-0.5 text-[11px] font-bold">{line}</li>
                  ))}
                </ul>
                <p className="mt-1 text-[10px] font-bold text-[var(--dim)]">快捷键：N 推进到明天 · G 一键处理待办 · H 月老提示 · 1-6 切页签</p>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(
                  [
                    { days: 1 as const, label: "明天", bg: "#fff" },
                    { days: 7 as const, label: "一周后", bg: "#d8f3e8" },
                    { days: 30 as const, label: "一个月后", bg: "#ffe3ec" },
                  ]
                ).map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    className="px-btn px-2 py-2 text-sm"
                    style={{
                      background: opt.days === 1 && state.slotsLeft === 0 ? "#ffe3ec" : opt.bg,
                      outline: opt.days === 1 && state.slotsLeft === 0 ? "3px solid var(--pink)" : undefined,
                      outlineOffset: -3,
                    }}
                    disabled={busy}
                    aria-label={`${opt.label}：${advancePreview(opt.days)}`}
                    onClick={() => advanceMut.mutate(opt.days)}
                  >
                    <span className="block font-bold">{opt.label}</span>
                    <span className="mt-0.5 block text-[10px] font-normal leading-tight text-[var(--dim)]">
                      {advancePreview(opt.days)}
                    </span>
                  </button>
                ))}
              </div>
              {dueTotal > 0 && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    className="px-btn bg-[var(--gold)] px-3 py-2 text-sm"
                    onClick={() => setTab("couples")}
                  >
                    💌 {dueCouples.length} 对情侣
                    {dueBuddies.length > 0 ? `、${dueBuddies.length} 对铁子` : ""}回访到期，去看看
                  </button>
                  <button
                    type="button"
                    className="px-btn bg-[#d8f3e8] px-3 py-2 text-sm"
                    disabled={busy || state.slotsLeft < 2}
                    onClick={() => claimAllMut.mutate()}
                    aria-label={`一键领取全部${dueTotal}对到期回访，占2个时段`}
                  >
                    {claimAllMut.isPending
                      ? "结算中……"
                      : state.slotsLeft < 2
                        ? "🌙 时段不够，明天再领回访"
                        : "⚡ 一键领取全部回访（2 时段）"}
                  </button>
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "couples" && (
          <CouplesTab
            state={state}
            busy={busy}
            slotsLeft={state.slotsLeft}
            dueTotal={dueTotal}
            onClaim={(id) => followupMut.mutate(id)}
            onClaimBuddy={(id) => buddyFollowupMut.mutate(id)}
            onClaimAll={() => claimAllMut.mutate()}
            onCare={(id, kind) => careMut.mutate({ coupleId: id, kind })}
            onReadLetter={(id) => letterMut.mutate(id)}
            onBless={(id) => blessMut.mutate(id)}
            onResolveChapter={(id, choiceIndex) => coupleChapterMut.mutate({ coupleId: id, choiceIndex })}
          />
        )}

        {tab === "world" && data.thickness && (
          <WorldTab
            state={state}
            view={data.thickness}
            busy={busy}
            onSetBrand={(brand) => brandMut.mutate(brand)}
            onUpgradeNeighbor={(id) => neighborMut.mutate(id)}
            onJoint={(id) => jointMut.mutate(id)}
            onNeighborStory={(id) => neighborStoryMut.mutate(id)}
            onTrain={(kind, spec) => trainMut.mutate({ kind, spec })}
            onInvest={(kind, amount) => investMut.mutate({ kind, amount })}
            onWithdraw={(amount) => withdrawMut.mutate(amount)}
            onReadReport={(month) => reportMut.mutate(month)}
            onStartChallenge={(id) => challengeMut.mutate(id)}
            onClaimChallenge={() => claimChallengeMut.mutate()}
            onFestival={() => festivalMut.mutate()}
            onBlockEvent={(choiceIndex) => blockMut.mutate(choiceIndex)}
            onNewGamePlus={() => ngPlusMut.mutate()}
          />
        )}

        {tab === "upgrade" && (
          <section aria-label="经营介绍所" className="flex flex-col gap-3">
            <div className="px-panel p-4 text-center">
              <p className="text-4xl" aria-hidden>{["🏠", "🏡", "🏢", "🏆", "🏮"][state.level - 1]}</p>
              <h2 className="font-pixel section-kicker mt-1 text-xl font-bold">Lv.{state.level} {lvl.name}</h2>
              <p className="mt-1 text-sm text-[var(--dim)]">
                客户容量 {lvl.capacity} 位 · 介绍费倍率 x{lvl.rewardMul} · 房租 {lvl.rent} 金币/月
              </p>
              {nextLvl ? (
                <>
                  <p className="mt-2 text-sm">
                    升级到「{nextLvl.name}」需要 <b>{fmt(nextLvl.cost)} 金币</b> + <b>口碑 {nextLvl.repReq}</b>
                    （你有 {fmt(state.coins)} 金币 / 口碑 {fmt(state.reputation)}）
                  </p>
                  <div className="mx-auto mt-2 max-w-sm text-left text-[11px] font-bold">
                    <div className="flex items-center gap-1.5">
                      <span className="w-14 shrink-0 whitespace-nowrap"><span className="hud-coin" aria-hidden /> 金币</span>
                      <span className="h-2.5 flex-1 overflow-hidden rounded-full border-[1.5px] border-[var(--ink)] bg-white shadow-[inset_0_1.5px_3px_rgba(90,50,70,0.18)]" role="img" aria-label={`金币进度${state.coins}/${nextLvl.cost}`}>
                        <span className="px-bar block h-full bg-[var(--gold)] transition-[width] duration-500" style={{ width: `${Math.min(100, (state.coins / nextLvl.cost) * 100)}%` }} />
                      </span>
                      <span className="shrink-0">{Math.min(state.coins, nextLvl.cost)}/{nextLvl.cost}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className="w-14 shrink-0 whitespace-nowrap">💗 口碑</span>
                      <span className="h-2.5 flex-1 overflow-hidden rounded-full border-[1.5px] border-[var(--ink)] bg-white shadow-[inset_0_1.5px_3px_rgba(90,50,70,0.18)]" role="img" aria-label={`口碑进度${state.reputation}/${nextLvl.repReq}`}>
                        <span className="px-bar block h-full bg-[var(--pink)] transition-[width] duration-500" style={{ width: `${Math.min(100, (state.reputation / nextLvl.repReq) * 100)}%` }} />
                      </span>
                      <span className="shrink-0">{Math.min(state.reputation, nextLvl.repReq)}/{nextLvl.repReq}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="px-btn mt-3 bg-[var(--pink)] px-6 py-2.5 text-base text-white"
                    disabled={busy || state.coins < nextLvl.cost || state.reputation < nextLvl.repReq}
                    onClick={() => upgradeMut.mutate()}
                  >
                    {state.coins < nextLvl.cost
                      ? `金币还差 ${fmt(nextLvl.cost - state.coins)}`
                      : state.reputation < nextLvl.repReq
                        ? `口碑还差 ${nextLvl.repReq - state.reputation}`
                        : `⬆️ 升级为${nextLvl.name}`}
                  </button>
                </>
              ) : (
                <p className="mt-2 font-bold text-[var(--pink-dark)]">已是最高级，月老本老就是你！</p>
              )}
            </div>
            <div className="px-panel p-3" style={{ background: "linear-gradient(180deg,#fff8e6,#fdf0d5)" }}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-pixel font-bold">🎖️ 红娘晋升线</h3>
                <span className="px-chip bg-white px-2 py-0.5 text-xs font-bold">
                  {rankOf(state).icon} {rankOf(state).name} · 声望分 {rankOf(state).score}
                </span>
                <span className="text-[11px] font-bold text-[var(--dim)]">
                  声望分 = 口碑 + 撮合×3 + 结婚×8 · 被动：介绍费 x{rankOf(state).feeMul}
                  {rankOf(state).successAdj ? `、成功率 +${Math.round(rankOf(state).successAdj * 100)}%` : ""}
                  {rankOf(state).next ? ` · 距「${rankOf(state).next!.name}」还差 ${rankOf(state).next!.at - rankOf(state).score} 分` : " · 已是最高称号"}
                </span>
              </div>
              <ol className="mt-2 grid grid-cols-2 gap-1.5 min-[560px]:grid-cols-4 lg:grid-cols-7" aria-label="红娘晋升路线">
                {RANKS.map((r, i) => (
                  <li
                    key={r.name}
                    className="border-2 border-[var(--ink)] px-1.5 py-1.5 text-center text-[11px] font-bold leading-tight"
                    style={{ background: i === rankOf(state).index ? "#ffe3ec" : i < rankOf(state).index ? "#d8f3e8" : "#fff", opacity: i > rankOf(state).index ? 0.62 : 1 }}
                  >
                    <span className="block text-base" aria-hidden>{r.icon}</span>
                    {r.name}
                    <span className="block text-[10px] text-[var(--dim)]">{r.at} 分 · 费x{r.feeMul}{r.successAdj ? ` · 成功+${Math.round(r.successAdj * 100)}%` : ""}</span>
                    {i === rankOf(state).index && <span className="block text-[var(--pink-dark)]">当前</span>}
                  </li>
                ))}
              </ol>
              <h3 className="font-pixel mb-1 mt-3 font-bold">🗺️ 成长路线（系统逐步解锁）</h3>
              <ul className="grid grid-cols-1 gap-1.5 min-[560px]:grid-cols-2">
                {UNLOCK_INFO.map((u) => {
                  const unlocked = state.unlockedSeen.includes(u.id);
                  return (
                    <li key={u.id} className="flex items-center gap-2 border-[1.5px] border-[var(--ink)] px-2 py-1.5 text-xs font-bold" style={{ background: unlocked ? "#d8f3e8" : "#fff", opacity: unlocked ? 1 : 0.66 }}>
                      <span aria-hidden>{unlocked ? "✓" : "🔒"}</span>
                      <span>{u.label}</span>
                      <span className="ml-auto text-right text-[10px] text-[var(--dim)]">{unlocked ? "已解锁" : u.hint}</span>
                    </li>
                  );
                })}
              </ul>
              {state.story.decor.length > 0 && (
                <p className="mt-2 text-xs font-bold text-[var(--dim)]">
                  剧情装饰：{state.story.decor.map((id) => STORY_DECOR_INFO[id] ?? id).join(" · ")}（摆在店里场景，每月招人喜欢涨口碑）
                </p>
              )}
            </div>
            <div className="px-panel p-3">
              <h3 className="font-pixel mb-2 font-bold">升级路线</h3>
              <ul className="flex flex-col gap-2">
                {LEVELS.map((l) => (
                  <li
                    key={l.level}
                    className="fine-tile flex flex-wrap items-center gap-x-2 gap-y-1 border-[1.5px] border-[var(--ink)] px-2.5 py-1.5 text-sm"
                    style={{ background: l.level === state.level ? "#ffe3ec" : l.level < state.level ? "#d8f3e8" : "#fff" }}
                  >
                    <span aria-hidden>{["🏠", "🏡", "🏢", "🏆", "🏮"][l.level - 1]}</span>
                    <b>Lv.{l.level} {l.name}</b>
                    <span className="text-xs text-[var(--dim)]">
                      容量{l.capacity} · 倍率x{l.rewardMul} · 房租{l.rent}/月
                      {l.level > 1 ? ` · 升级 ${l.cost}金币+口碑${l.repReq}` : ""}
                    </span>
                    {l.level === state.level && <span className="ml-auto text-xs font-bold text-[var(--pink-dark)]">当前</span>}
                    {l.level < state.level && <span className="ml-auto text-xs font-bold text-emerald-700">已达成</span>}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-[var(--dim)]">升级后店面会变样：盆栽、沙发、霓虹灯、月老殿招牌，VIP 客户也更愿意来。</p>
            </div>
            <div className="px-panel p-3">
              <h3 className="font-pixel mb-1 font-bold">🧑‍🤝‍🧑 红娘员工</h3>
              <p className="mb-2 text-xs text-[var(--dim)]">月薪随房租一起结算（每 30 天）。聘请后每天给员工派一个岗位：接待多时段、打听降聊天代价、维护情侣加羁绊、拉客加快客流——排兵布阵你说了算。</p>
              <div className="grid grid-cols-1 gap-2 min-[560px]:grid-cols-2">
                {STAFF_INFO.map((st) => {
                  const hired = state.staff[st.kind];
                  return (
                    <div key={st.kind} className="border-2 border-[var(--ink)] bg-white p-2.5">
                      <p className="font-bold">{st.icon} {st.name}</p>
                      <p className="mt-0.5 text-xs text-[var(--dim)]">{st.desc}</p>
                      <button
                        type="button"
                        className="px-btn mt-2 w-full px-2 py-1.5 text-sm"
                        style={{ background: hired ? "#d8f3e8" : "var(--pink)", color: hired ? undefined : "#fff" }}
                        disabled={busy || hired || state.coins < st.cost}
                        onClick={() => hireMut.mutate(st.kind)}
                        aria-label={hired ? `${st.name}已在岗` : `聘请${st.name}，${st.cost}金币，月薪${st.salary}`}
                      >
                        {hired ? "✓ 已在岗" : state.coins < st.cost ? `金币还差 ${st.cost - state.coins}` : `聘请 · ${st.cost}金币（月薪${st.salary}）`}
                      </button>
                      {hired && (
                        <div className="mt-2">
                          <p className="text-[11px] font-bold text-[var(--dim)]">
                            🧭 今日派岗（锁定一天，明天重排）
                            {state.staffAssignmentDay === state.day && state.staffAssignment[st.kind]
                              ? `：已派「${STAFF_ROLE_INFO.find((r) => r.id === state.staffAssignment[st.kind])?.name}」`
                              : "：还没派"}
                          </p>
                          <div className="mt-1 grid grid-cols-2 gap-1" role="group" aria-label={`给${st.name}派岗`}>
                            {STAFF_ROLE_INFO.map((role) => {
                              const locked =
                                state.staffAssignmentDay === state.day && !!state.staffAssignment[st.kind];
                              const active = locked && state.staffAssignment[st.kind] === role.id;
                              return (
                                <button
                                  key={role.id}
                                  type="button"
                                  className="px-btn px-1.5 py-1 text-left text-[11px] leading-tight"
                                  style={{ background: active ? "#d8f3e8" : "#fff" }}
                                  disabled={busy || locked}
                                  onClick={() => assignMut.mutate({ kind: st.kind, role: role.id })}
                                  aria-label={active ? `${st.name}今日已派${role.name}` : `派${st.name}去${role.name}：${role.desc}`}
                                  title={role.desc}
                                >
                                  <span className="block font-bold">{role.icon} {role.name}{active ? " ✓" : ""}</span>
                                  <span className="block text-[9px] font-bold text-[var(--dim)]">{role.desc}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="px-panel p-3">
              <h3 className="font-pixel mb-1 font-bold">🏷️ 收费策略（介绍费档位）</h3>
              <p className="mb-2 text-xs text-[var(--dim)]">
                约会费始终由客户承担，介绍所只收介绍费。当前「{PRICING_INFO.find((x) => x.id === state.pricing)?.name}」。
                已完成委托 {state.stats.commissionsDone} 单 · 卖出高端套餐 {state.stats.premiumSold} 份。
              </p>
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="收费策略">
                {PRICING_INFO.map((tier) => (
                  <button
                    key={tier.id}
                    type="button"
                    aria-pressed={state.pricing === tier.id}
                    className="px-btn px-1.5 py-2 text-xs leading-tight"
                    style={{ background: state.pricing === tier.id ? "#ffe3ec" : "#fff" }}
                    disabled={busy || state.pricing === tier.id}
                    onClick={() => pricingMut.mutate(tier.id)}
                  >
                    <span className="block text-sm font-bold">
                      {tier.name}{state.pricing === tier.id ? " · 当前" : ""}
                    </span>
                    <span className="block text-[var(--dim)]">{tier.desc}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="px-panel p-3">
              <h3 className="font-pixel mb-1 font-bold">📣 投广告选客群（150金币 / 30天）</h3>
              <p className="mb-2 text-xs text-[var(--dim)]">
                {state.day <= state.adUntilDay
                  ? `投放中：${AD_INFO.find((x) => x.id === state.adAudience)?.name ?? ""}，到第 ${state.adUntilDay} 天。再投会覆盖。`
                  : "广告期间新客户来得更快（约每周 3 位），构成按客群倾斜。口碑越高，VIP 越多；口碑够高，隔壁介绍所也不敢挖人。"}
                {state.coins < 150 ? ` 金币还差 ${150 - state.coins}，先撮合一对攒攒。` : ""}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {AD_INFO.map((ad) => {
                  const active = state.day <= state.adUntilDay && state.adAudience === ad.id;
                  return (
                    <button
                      key={ad.id}
                      type="button"
                      className="px-btn px-1.5 py-2 text-xs leading-tight"
                      style={{ background: active ? "#d8f3e8" : "#fff" }}
                      disabled={busy || state.coins < 150 || active}
                      onClick={() => adMut.mutate(ad.id)}
                      aria-label={active ? `${ad.name}广告投放中` : `投放${ad.name}广告，150金币`}
                    >
                      <span className="block text-sm font-bold">{ad.icon} {ad.name}{active ? " · 投放中" : ""}</span>
                      <span className="block text-[var(--dim)]">{ad.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="px-panel p-3">
              <h3 className="font-pixel mb-1 font-bold">🎪 活动日（120金币，一周一次）</h3>
              <p className="mb-2 text-xs text-[var(--dim)]">
                迎来 2 位主题客户（店满则涨口碑），接下来一周介绍成功率 +5%。
                {state.day - state.lastEventDay < 7 ? ` 下次可办：第 ${state.lastEventDay + 7} 天。` : ""}
                {state.coins < 120 ? ` 金币还差 ${120 - state.coins}。` : ""}
              </p>
              <div className="grid grid-cols-2 gap-2 min-[560px]:grid-cols-4">
                {EVENT_INFO.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    className="px-btn bg-[#ffe3ec] px-1.5 py-2 text-sm font-bold"
                    disabled={busy || state.coins < 120 || state.day - state.lastEventDay < 7}
                    onClick={() => eventDayMut.mutate(ev.id)}
                    aria-label={`举办${ev.name}，120金币`}
                  >
                    {ev.icon} {ev.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="px-panel p-3">
              <h3 className="font-pixel mb-1 font-bold">🛠️ 店面装修（后期金币的去处）</h3>
              <p className="mb-2 text-xs text-[var(--dim)]">买了就摆进店里场景，还能涨一截口碑。集齐三件解锁成就「店面焕新」。</p>
              <div className="grid grid-cols-1 gap-2 min-[560px]:grid-cols-3">
                {RENOVATION_INFO.map((r) => {
                  const owned = state.renovations.includes(r.id);
                  return (
                    <div key={r.id} className="border-2 border-[var(--ink)] bg-white p-2.5 text-center">
                      <p className="text-3xl" aria-hidden>{r.icon}</p>
                      <p className="mt-0.5 font-bold">{r.name}</p>
                      <p className="mt-0.5 text-xs text-[var(--dim)]">{r.desc}（口碑 +{r.rep}）</p>
                      <button
                        type="button"
                        className="px-btn mt-2 w-full px-2 py-1.5 text-sm"
                        style={{ background: owned ? "#d8f3e8" : "var(--gold)" }}
                        disabled={busy || owned || state.coins < r.cost}
                        onClick={() => renovationMut.mutate(r.id)}
                        aria-label={owned ? `${r.name}已摆在店里` : `添置${r.name}，${r.cost}金币`}
                      >
                        {owned ? "✓ 已摆在店里" : state.coins < r.cost ? `金币还差 ${fmt(r.cost - state.coins)}` : `添置 · ${fmt(r.cost)}金币`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="px-panel p-3">
              <h3 className="font-pixel mb-1 font-bold">🪔 公益牵线基金</h3>
              <p className="mb-2 text-xs text-[var(--dim)]">
                帮条件困难的单身青年免费牵线，涨口碑。累计捐赠 {fmt(state.stats.donated)} 金币
                {(() => {
                  const next = [
                    { at: 10000, title: "善心红娘" },
                    { at: 50000, title: "街区月老" },
                    { at: 150000, title: "传奇红娘" },
                    { at: 400000, title: "红线祖师" },
                  ].find((t) => state.stats.donated < t.at);
                  return next
                    ? `，再捐 ${fmt(next.at - state.stats.donated)} 解锁称号「${next.title}」。`
                    : "，称号已经拿满了，功德无量。";
                })()}
              </p>
              <div className="grid grid-cols-2 gap-2 min-[560px]:grid-cols-4">
                {(
                  [
                    { amount: 1000 as const, label: "添香火", rep: 2 },
                    { amount: 5000 as const, label: "办公益相亲角", rep: 6 },
                    { amount: 20000 as const, label: "建月老文化角", rep: 15 },
                    { amount: 50000 as const, label: "建月老文化馆", rep: 30 },
                  ]
                ).map((tier) => (
                  <button
                    key={tier.amount}
                    type="button"
                    className="px-btn px-1.5 py-2 text-xs leading-tight"
                    style={{ background: "#fff6d9" }}
                    disabled={busy || state.coins < tier.amount}
                    onClick={() => donateMut.mutate(tier.amount)}
                    aria-label={`捐赠${tier.amount}金币${tier.label}，口碑加${tier.rep}`}
                  >
                    <span className="block text-sm font-bold">🪔 {tier.label}</span>
                    <span className="block font-bold">{fmt(tier.amount)}金币</span>
                    <span className="block text-[var(--dim)]">
                      {state.coins < tier.amount ? `还差 ${fmt(tier.amount - state.coins)}` : `口碑 +${tier.rep}`}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div className="px-panel p-3">
              <h3 className="font-pixel mb-2 font-bold">🏙️ 街区红娘排名</h3>
              <ol className="flex flex-col gap-1.5">
                {[
                  { name: "隔壁·月老速配", score: 55 + Math.floor(state.day * 1.15) },
                  { name: "街口·王婆说媒", score: 38 + Math.floor(state.day * 0.85) },
                  { name: "你 · " + lvl.name, score: state.reputation + state.stats.successes * 2, you: true },
                  { name: "巷尾·缘分小站", score: 20 + Math.floor(state.day * 0.55) },
                  { name: "天桥·算命兼说媒", score: 8 + Math.floor(state.day * 0.3) },
                ]
                  .sort((x, y) => y.score - x.score)
                  .map((r, i) => (
                    <li
                      key={r.name}
                      className="fine-tile flex items-center gap-2 border-[1.5px] border-[var(--ink)] px-2.5 py-1.5 text-sm"
                      style={{ background: r.you ? "#ffe3ec" : "#fff", fontWeight: r.you ? 700 : undefined }}
                    >
                      <span aria-hidden>{["🥇", "🥈", "🥉", "4️⃣", "5️⃣"][i]}</span>
                      <span>{r.name}</span>
                      <span className="ml-auto text-xs text-[var(--dim)]">声望 {r.score}</span>
                    </li>
                  ))}
              </ol>
              {(() => {
                const mine = state.reputation + state.stats.successes * 2;
                const rivals = [
                  { name: "隔壁·月老速配", score: 55 + Math.floor(state.day * 1.15) },
                  { name: "街口·王婆说媒", score: 38 + Math.floor(state.day * 0.85) },
                  { name: "巷尾·缘分小站", score: 20 + Math.floor(state.day * 0.55) },
                  { name: "天桥·算命兼说媒", score: 8 + Math.floor(state.day * 0.3) },
                ].filter((r) => r.score > mine).sort((x, y) => x.score - y.score);
                const next = rivals[0];
                return (
                  <p className="mt-2 text-xs font-bold text-[var(--pink-dark)]">
                    {next
                      ? `再涨 ${next.score - mine + 1} 点声望，就能超过「${next.name}」！`
                      : "🏆 你已经是这条街声望最高的红娘了！"}
                  </p>
                );
              })()}
              <p className="mt-2 text-xs text-[var(--dim)]">
                你的声望 = 口碑 + 撮合成功×2，同行们的声望也会随时间慢慢涨。本年已撮合 {state.yearSuccesses} 对，距年末评选还有 {365 - ((state.day - 1) % 365)} 天：6 对新锐、12 对人气、20 对年度金牌红娘。
                {state.titles.length > 0 ? ` 已获称号：${state.titles.join("、")}。` : ""}
                {state.pendingSecondGen.length > 0
                  ? ` 有 ${state.pendingSecondGen.length} 个宝宝在长大，将来会来店里相亲。`
                  : ""}
              </p>
            </div>
            <div className="px-panel p-3">
              <h3 className="font-pixel mb-2 font-bold">重新开局</h3>
              {confirmReset ? (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold">确定要清空存档，从街角小店重新开始吗？</p>
                  <button type="button" className="px-btn bg-[#e63946] px-3 py-1.5 text-sm text-white" disabled={busy} onClick={() => resetMut.mutate()}>
                    确定重开
                  </button>
                  <button type="button" className="px-btn bg-white px-3 py-1.5 text-sm" onClick={() => setConfirmReset(false)}>
                    算了
                  </button>
                </div>
              ) : (
                <button type="button" className="px-btn bg-white px-3 py-1.5 text-sm" onClick={() => setConfirmReset(true)}>
                  清空存档重开
                </button>
              )}
            </div>
          </section>
        )}

        {tab === "story" && (
          <StoryTab
            state={state}
            mainline={data.mainline}
            busy={busy}
            coins={state.coins}
            onResolveMainline={(choiceIndex) => mainlineMut.mutate(choiceIndex)}
          />
        )}

        {tab === "log" && <LogTab state={state} />}

        {/* Bottom spacer inside the scroll area so the last panel (e.g. 推进时间
            buttons) can scroll fully clear of the tab bar below, even where a
            scroll container's own padding-bottom is not honored. */}
        <div aria-hidden className="h-10 shrink-0" />
      </OneScreen.Fill>

      {/* door-show toast: non-blocking while arrivals/departures play */}
      {doorToast && (
        <button
          type="button"
          role="status"
          aria-label={`${doorToast}。点击跳过动画查看结算`}
          className="px-panel anim-pop fixed inset-x-3 bottom-24 z-40 mx-auto max-w-md px-3 py-2 text-center text-sm font-bold"
          style={{ background: "linear-gradient(180deg,#fff6d9,#ffe9a8)" }}
          onClick={flushDoorShow}
        >
          {doorToast}
        </button>
      )}

      {/* error toast floats above everything, including event modals */}
      {errorMsg && (
        <div
          role="alert"
          className="px-panel anim-pop fixed inset-x-3 bottom-24 z-50 mx-auto flex max-w-md items-center justify-between gap-2 bg-[#ffe0e0] px-3 py-2 text-sm font-bold"
        >
          <span>{errorMsg}</span>
          <button type="button" aria-label="关闭提示" className="px-btn shrink-0 bg-white px-2 py-0.5 text-xs" onClick={() => setErrorMsg("")}>
            知道了
          </button>
        </div>
      )}

      {/* tab bar */}
      <nav aria-label="游戏页签" className="grid grid-cols-6 gap-1 pb-2 pt-1">
        {(
          [
            { id: "shop", label: "🏪 店里", keyHint: "1" },
            { id: "couples", label: `💑 情侣${dueTotal > 0 ? ` (${dueTotal})` : ""}`, keyHint: "2" },
            { id: "story", label: "📖 故事", keyHint: "3" },
            { id: "world", label: "🏘️ 街区", keyHint: "4" },
            { id: "upgrade", label: "🏢 经营", keyHint: "5" },
            { id: "log", label: "📜 记录", keyHint: "6" },
          ] as { id: Tab; label: string; keyHint: string }[]
        ).map((t) => {
          const badge =
            t.id === "shop"
              ? todos.length
              : t.id === "couples"
                ? dueTotal + state.letters.filter((l) => !l.read).length + anniversaryDue.length
                : t.id === "story"
                  ? (data.mainline && !data.mainline.lockedHint ? 1 : 0) +
                    state.couples.filter((c) => c.pendingChapter).length +
                    state.clients.filter((c) => c.knotState === "pending" && c.bioUnlocked >= 2).length
                : t.id === "world"
                  ? (data.thickness?.pendingBlock ? 1 : 0) +
                    (data.thickness?.finance.unreadReports ?? 0) +
                    (data.thickness?.challenges.some((c) => c.state === "claimable") ? 1 : 0) +
                    (data.thickness && data.thickness.annual.festivalYear > 0 ? 1 : 0)
                : t.id === "upgrade"
                  ? (periodClaimable ? 1 : 0) +
                    (state.day >= 7 && (["azhen", "cat", "regular"] as StoryLine[]).some((line) => !storyLockedReason(state, line)) ? 1 : 0)
                  : 0;
          return (
          <button
            key={t.id}
            type="button"
            aria-keyshortcuts={t.keyHint}
            aria-pressed={tab === t.id}
            className="px-btn px-0.5 py-2 text-[13px]"
            style={{ background: tab === t.id ? "linear-gradient(180deg,#ef8fab,#e75480 55%,#c43d68)" : "linear-gradient(180deg,#fffdf8,#f9ecdc)", color: tab === t.id ? "#fff" : undefined, textShadow: tab === t.id ? "0 1.5px 0 rgba(140,30,70,0.45)" : undefined, boxShadow: tab === t.id ? "2px 2.5px 0 rgba(80,48,63,0.6), 0 10px 20px rgba(196,61,104,0.3), inset 0 1.5px 0 rgba(255,255,255,0.55)" : undefined }}
            onClick={() => setTab(t.id)}
          >
            <span className={`relative inline-block ${badge > 0 ? "pr-3.5" : ""}`}>
              {t.label}
              {badge > 0 && (
                <span className="absolute -right-0.5 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full border border-white bg-[#e63946] px-0.5 text-[9px] font-bold text-white" aria-label={`待办${badge}项`}>
                  {badge}
                </span>
              )}
            </span>
          </button>
          );
        })}
      </nav>

      {/* achievement unlock toast */}
      {achievementToasts.length > 0 && (
        <div
          role="status"
          className="px-panel anim-pop fixed left-1/2 top-4 z-50 w-max max-w-[92vw] -translate-x-1/2 px-4 py-2 text-center"
          style={{ background: "linear-gradient(180deg,#fff6d9,#ffe9a8)" }}
        >
          <p className="font-pixel text-sm font-bold">🏅 成就解锁：{achievementToasts[0]}</p>
          {achievementToasts.length > 1 && (
            <p className="text-[11px] font-bold text-[var(--dim)]">还有 {achievementToasts.length - 1} 个新成就，去「记录」页看看</p>
          )}
        </div>
      )}

      {/* notice modal */}
      {notice && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#3a2430]/55 px-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onKeyDown={trapTab}
          aria-label={notice.title}
          onClick={() => setNotice(null)}
        >
          <div
            className="px-panel modal-panel anim-pop relative max-h-[88dvh] w-full max-w-sm overflow-y-auto p-5 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <span className={`modal-halo stage-glow pointer-events-none absolute inset-0 ${notice.fx === "rain" ? "settlement-stage-rain" : "settlement-stage"}`} aria-hidden />
            {notice.fx === "hearts" && (
              <div className="pointer-events-none absolute inset-x-0 -top-2 flex justify-center gap-4" aria-hidden>
                {[0, 1, 2, 3, 4, 5, 6].map((i) =>
                  i % 2 ? (
                    <span key={i} className="anim-heart" style={{ animationDelay: `${i * 0.18}s` }}>
                      <span className="petal-particle" style={{ transform: `rotate(${i * 28 - 60}deg) scale(${0.82 + (i % 3) * 0.16})` }} />
                    </span>
                  ) : (
                    <span key={i} className="anim-heart" style={{ animationDelay: `${i * 0.18}s` }}>
                      <Heart size={17} color={i === 2 ? "#ffb703" : "#ff5d8f"} />
                    </span>
                  ),
                )}
              </div>
            )}
            {notice.fx === "rain" && (
              <div className="pointer-events-none absolute inset-x-0 -top-3 flex justify-center gap-4" aria-hidden>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                  <span key={i} className="anim-fall" style={{ animationDelay: `${i * 0.19}s` }}>
                    <span className="rain-line" style={{ height: 13 + (i % 3) * 5, opacity: 0.62 + (i % 3) * 0.16 }} />
                  </span>
                ))}
              </div>
            )}
            {(notice.fx === "cups" || notice.fx === "tea") && (
              <div className="pointer-events-none absolute inset-x-0 -top-5 flex justify-center text-3xl" aria-hidden>
                <span className="anim-clink-l">{notice.fx === "cups" ? "🍺" : "🧋"}</span>
                <span className="anim-clink-r">{notice.fx === "cups" ? "🍺" : "🧋"}</span>
              </div>
            )}
            {notice.fx === "combo" && (
              <div className="pointer-events-none absolute inset-x-0 -top-3 flex justify-center gap-3 text-2xl" aria-hidden>
                {["🔥", "💗", "🔥", "🪙", "🔥"].map((e, i) => (
                  <span key={i} className="anim-heart" style={{ animationDelay: `${i * 0.14}s` }}>{e}</span>
                ))}
              </div>
            )}
            {notice.fx === "rank" && (
              <div className="pointer-events-none absolute inset-x-0 -top-3 flex justify-center gap-3 text-2xl" aria-hidden>
                {["🎖️", "✨", "🏮", "✨", "🎖️"].map((e, i) => (
                  <span key={i} className="anim-sparkle" style={{ animationDelay: `${i * 0.16}s` }}>{e}</span>
                ))}
              </div>
            )}
            {notice.fx === "letter" && (
              <div className="pointer-events-none absolute inset-x-0 -top-3 flex justify-center gap-3 text-2xl" aria-hidden>
                {["💌", "💗", "✉️", "💗", "💌"].map((e, i) => (
                  <span key={i} className="anim-heart" style={{ animationDelay: `${i * 0.16}s` }}>{e}</span>
                ))}
              </div>
            )}
            {notice.fx === "sparkle" && (
              <div className="pointer-events-none absolute inset-x-0 -top-2 flex justify-center gap-4 text-base" aria-hidden>
                {["✨", "coin", "⭐", "coin", "✨"].map((e, i) => (
                  <span key={i} className="anim-sparkle" style={{ animationDelay: `${i * 0.2}s` }}>
                    {e === "coin" ? <span className="coin-particle" /> : e}
                  </span>
                ))}
              </div>
            )}
            <h2 className="font-pixel section-kicker text-xl font-bold">{notice.title}</h2>
            <div className="motif-divider mx-auto mt-1.5 max-w-[220px]" aria-hidden />
            <p className="mt-2 text-sm leading-relaxed" aria-live="polite">{notice.text}</p>
            {notice.coins > 0 && (
              <div className="pointer-events-none absolute inset-x-0 bottom-16 flex justify-center gap-5" aria-hidden>
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className="coin-fly" style={{ animationDelay: `${i * 0.13}s` }} />
                ))}
              </div>
            )}
            {(notice.coins !== 0 || notice.rep !== 0) && (
              <div className="mt-3 flex justify-center gap-2">
                {notice.coins !== 0 && (
                  <span className="px-chip bg-[var(--gold)] px-2 py-1 text-sm font-bold">
                    <span className="hud-coin" aria-hidden /> <AnimatedNumber value={notice.coins} />
                  </span>
                )}
                {notice.rep !== 0 && (
                  <span className="px-chip bg-[#ffe3ec] px-2 py-1 text-sm font-bold">
                    口碑 <AnimatedNumber value={notice.rep} />
                  </span>
                )}
              </div>
            )}
            <button
              type="button"
              autoFocus
              className="px-btn mt-4 bg-[var(--pink)] px-6 py-2 text-white"
              onClick={() => setNotice(null)}
            >
              知道了
            </button>
          </div>
        </div>
      )}

      {/* offline cat return */}
      {!notice && !doorHold && state.pendingOffline && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#3a2430]/55 px-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="店猫招客收益" onKeyDown={trapTab}>
          <div className="px-panel modal-panel anim-pop w-full max-w-sm p-5 text-center">
            <p className="text-4xl" aria-hidden>🐱</p>
            <h2 className="font-pixel section-kicker mt-1 text-xl font-bold">店猫替你看店啦</h2>
            <p className="mt-2 text-sm leading-relaxed">
              你离开的约 {state.pendingOffline.hours} 小时里，店猫在门口招呼路过的客人，登记了几位意向客户，还留下小费。
              毛收入 {state.pendingOffline.gross} 金币，扣掉猫粮 10 金币，到账 <b>{state.pendingOffline.coins} 金币</b>（离线收益封顶，刷不开）。
            </p>
            <div className="mt-3 flex justify-center">
              <span className="px-chip bg-[var(--gold)] px-2 py-1 text-sm font-bold">
                <span className="hud-coin" aria-hidden /> <AnimatedNumber value={state.pendingOffline.coins} />
              </span>
            </div>
            <button
              type="button"
              autoFocus
              className="px-btn mt-4 bg-[var(--pink)] px-6 py-2 text-white"
              disabled={busy}
              onClick={() => ackMut.mutate("offline")}
              aria-label={`收下店猫招客收益${state.pendingOffline.coins}金币`}
            >
              收下，摸摸店猫
            </button>
          </div>
        </div>
      )}

      {/* rank promotion ceremony */}
      {!notice && !doorHold && !state.pendingOffline && state.pendingPromotion && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#3a2430]/55 px-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label={`红娘晋升为${state.pendingPromotion}`} onKeyDown={trapTab}>
          <div className="px-panel modal-panel anim-pop relative w-full max-w-sm overflow-hidden p-5 text-center">
            <span className="modal-halo stage-glow settlement-stage pointer-events-none absolute inset-0" aria-hidden />
            <div className="pointer-events-none absolute inset-x-0 -top-2 flex justify-center gap-3 text-2xl" aria-hidden>
              {["🎖️", "✨", "🏮", "✨", "🎖️"].map((e, i) => (
                <span key={i} className="anim-sparkle" style={{ animationDelay: `${i * 0.16}s` }}>{e}</span>
              ))}
            </div>
            <p className="text-4xl" aria-hidden>{rankOf(state).icon}</p>
            <h2 className="font-pixel section-kicker mt-1 text-xl font-bold">🎖️ 红娘晋升：{state.pendingPromotion}</h2>
            <p className="mt-2 text-sm leading-relaxed">
              街坊送来新牌匾。声望分 {rankOf(state).score}，被动生效：介绍费 x{rankOf(state).feeMul}
              {rankOf(state).successAdj ? `、介绍成功率 +${Math.round(rankOf(state).successAdj * 100)}%` : ""}。
              {rankOf(state).next ? `距「${rankOf(state).next!.name}」还差 ${rankOf(state).next!.at - rankOf(state).score} 分。` : "已经是红线宗师，月老本老就是你！"}
            </p>
            <button
              type="button"
              autoFocus
              className="px-btn mt-4 bg-[var(--pink)] px-6 py-2 text-white"
              disabled={busy}
              onClick={() => ackMut.mutate("promotion")}
              aria-label={`确认晋升为${state.pendingPromotion}`}
            >
              挂上新牌匾
            </button>
          </div>
        </div>
      )}

      {/* staged unlock summary */}
      {!notice && !doorHold && !state.pendingOffline && !state.pendingPromotion && state.pendingUnlocks.length > 0 && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#3a2430]/55 px-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="新系统解锁" onKeyDown={trapTab}>
          <div className="px-panel modal-panel anim-pop w-full max-w-sm p-5 text-center">
            <p className="text-4xl" aria-hidden>🗺️</p>
            <h2 className="font-pixel section-kicker mt-1 text-xl font-bold">新玩法解锁</h2>
            <ul className="mt-2 flex flex-col gap-1.5">
              {state.pendingUnlocks.map((label) => (
                <li key={label} className="border-2 border-[var(--ink)] bg-[#d8f3e8] px-2 py-1.5 text-sm font-bold">✓ {label}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs font-bold text-[var(--dim)]">都在店里页、情侣页和经营页里，慢慢玩，不用一次看完。</p>
            <button
              type="button"
              autoFocus
              className="px-btn mt-4 bg-[var(--pink)] px-6 py-2 text-white"
              disabled={busy}
              onClick={() => ackMut.mutate("unlocks")}
              aria-label="确认新系统解锁提示"
            >
              知道了，去看看
            </button>
          </div>
        </div>
      )}

      {/* three-stage date modal */}
      {!notice && !doorHold && state.pendingDateEvent && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#3a2430]/55 px-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label={state.pendingDateEvent.title} onKeyDown={trapTab}>
          <div className="px-panel modal-panel anim-pop max-h-[88dvh] w-full max-w-sm overflow-y-auto p-5">
            <p className="text-center text-3xl" aria-hidden>{state.pendingDateEvent.stage === 4 ? "🆘" : "💘"}</p>
            <div className="mt-1 flex items-center justify-center gap-1" aria-label={`约会阶段${Math.min(state.pendingDateEvent.stage, 3)}/3`}>
              {["开场", "插曲", "收尾"].map((label, i) => (
                <span
                  key={label}
                  className="border-2 border-[var(--ink)] px-2 py-0.5 text-[11px] font-bold"
                  style={{
                    background:
                      state.pendingDateEvent!.stage > i + 1 || state.pendingDateEvent!.stage === 4
                        ? "#d8f3e8"
                        : state.pendingDateEvent!.stage === i + 1
                          ? "#ffe3ec"
                          : "#fff",
                    opacity: state.pendingDateEvent!.stage < i + 1 ? 0.55 : 1,
                  }}
                >
                  {state.pendingDateEvent!.stage > i + 1 || state.pendingDateEvent!.stage === 4 ? "✓ " : ""}{label}
                </span>
              ))}
              {state.pendingDateEvent.stage === 4 && (
                <span className="border-2 border-red-600 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700">挽回</span>
              )}
            </div>
            <h2 className="font-pixel mt-2 text-center text-xl font-bold">{state.pendingDateEvent.title}</h2>
            <p className="mt-2 text-sm leading-relaxed">{state.pendingDateEvent.text}</p>
            {state.pendingDateEvent.notes.length > 0 && (
              <p className="mt-1.5 border border-dashed border-[#d8a8b8] bg-white/70 px-2 py-1 text-[11px] font-bold text-[var(--dim)]">
                前情：{state.pendingDateEvent.notes.join(" ")}
              </p>
            )}
            <div className="mt-4 flex flex-col gap-2">
              {state.pendingDateEvent.choices.map((choice, i) => {
                const tone = state.pendingDateEvent!.choiceTones[i] ?? "warn";
                const hint = state.pendingDateEvent!.choiceHints[i];
                const cantAfford =
                  (state.pendingDateEvent!.stage === 3 && i === 1 && state.coins < 30) ||
                  (state.pendingDateEvent!.stage === 4 && i === 0 && (state.coins < 50 || state.slotsLeft < 1));
                return (
                  <button
                    key={choice}
                    type="button"
                    autoFocus={i === 0 && !cantAfford}
                    className="px-btn w-full px-3 py-2.5 text-left text-sm leading-tight"
                    style={{
                      background: tone === "good" ? "#e2f4ea" : tone === "bad" ? "#ffe0e0" : "#fff6d9",
                    }}
                    disabled={busy || cantAfford}
                    onClick={() => dateEventMut.mutate(i)}
                    aria-label={`${choice}${hint ? "，" + hint : ""}${cantAfford ? "，时段或金币不够" : ""}`}
                  >
                    <span className="block font-bold">{choice}</span>
                    {hint && (
                      <span
                        className="mt-0.5 block text-[11px] font-bold"
                        style={{ color: tone === "good" ? "#1d6f5f" : tone === "bad" ? "#a4133c" : "#8a6d1d" }}
                      >
                        {hint}{cantAfford ? "（时段/金币不够）" : ""}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* couple quarrel modal */}
      {!notice && !doorHold && !state.pendingDateEvent && state.pendingCoupleEvent && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#3a2430]/55 px-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label={state.pendingCoupleEvent.title} onKeyDown={trapTab}>
          <div className="px-panel modal-panel anim-pop max-h-[88dvh] w-full max-w-sm overflow-y-auto p-5">
            <p className="text-center text-3xl" aria-hidden>💢</p>
            <h2 className="font-pixel mt-1 text-center text-xl font-bold">{state.pendingCoupleEvent.title}</h2>
            <p className="mt-2 text-sm leading-relaxed">{state.pendingCoupleEvent.text}</p>
            <div className="mt-4 flex flex-col gap-2">
              {state.pendingCoupleEvent.choices.map((choice, i) => {
                const cost = i === 0 ? 60 : i === 1 ? 100 : 0;
                const cantAfford = state.coins < cost;
                return (
                  <button
                    key={choice}
                    type="button"
                    autoFocus={i === (state.coins >= 60 ? 0 : 2)}
                    className="px-btn w-full px-3 py-2.5 text-sm"
                    style={{ background: i === 0 ? "#fff6d9" : i === 1 ? "#ffe3ec" : "#fff" }}
                    disabled={busy || cantAfford}
                    onClick={() => coupleEventMut.mutate(i)}
                  >
                    {choice}
                    {cantAfford ? "（金币不够）" : ""}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* buddy conflict modal (easter egg half-year choice) */}
      {!notice && !doorHold && !state.pendingDateEvent && !state.pendingCoupleEvent && state.pendingBuddyEvent && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#3a2430]/55 px-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label={state.pendingBuddyEvent.title} onKeyDown={trapTab}>
          <div className="px-panel modal-panel anim-pop max-h-[88dvh] w-full max-w-sm overflow-y-auto p-5">
            <h2 className="font-pixel mt-1 text-center text-xl font-bold">{state.pendingBuddyEvent.title}</h2>
            <p className="mt-2 text-sm leading-relaxed">{state.pendingBuddyEvent.text}</p>
            <div className="mt-4 flex flex-col gap-2">
              {state.pendingBuddyEvent.choices.map((choice, i) => {
                const cantAfford = i === 0 && state.coins < 30;
                return (
                  <button
                    key={choice}
                    type="button"
                    autoFocus={i === (state.coins >= 30 ? 0 : 1)}
                    className="px-btn w-full px-3 py-2.5 text-sm"
                    style={{ background: i === 0 ? "#d8f3e8" : "#fff" }}
                    disabled={busy || cantAfford}
                    onClick={() => buddyEventMut.mutate(i)}
                  >
                    {choice}
                    {cantAfford ? "（金币不够）" : ""}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* random event modal */}
      {!notice && !doorHold && !state.pendingDateEvent && !state.pendingCoupleEvent && !state.pendingBuddyEvent && state.pendingEvent && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#3a2430]/55 px-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label={state.pendingEvent.title} onKeyDown={trapTab}>
          <div className="px-panel modal-panel anim-pop max-h-[88dvh] w-full max-w-sm overflow-y-auto p-5">
            <p className="text-center text-3xl" aria-hidden>🎲</p>
            <h2 className="font-pixel mt-1 text-center text-xl font-bold">{state.pendingEvent.title}</h2>
            <p className="mt-2 text-sm leading-relaxed">{state.pendingEvent.text}</p>
            <div className="mt-4 flex flex-col gap-2">
              {state.pendingEvent.choices.map((choice, i) => {
                const costMatch = /（-(\d+)金币）$/.exec(choice);
                const cantAfford = !!costMatch && state.coins < Number(costMatch[1]);
                const firstAffordable = (state.pendingEvent?.choices ?? []).findIndex((ch) => {
                  const m = /（-(\d+)金币）$/.exec(ch);
                  return !m || state.coins >= Number(m[1]);
                });
                return (
                  <button
                    key={choice}
                    type="button"
                    autoFocus={i === firstAffordable}
                    className="px-btn w-full px-3 py-2.5 text-sm"
                    style={{ background: i === 0 ? "#ffe3ec" : "#fff" }}
                    disabled={busy || cantAfford}
                    onClick={() => eventMut.mutate(i)}
                  >
                    {choice}
                    {cantAfford ? "（金币不够）" : ""}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </OneScreen>
  );
}

// ---------- Couples tab ----------

// ---------- Story tab: mainline +姻缘图谱 + collection book ----------

const MAINLINE_TITLES: { id: string; title: string; icon: string }[] = [
  { id: "wall-origin", title: "第一章 · 姻缘墙的来历", icon: "🧱" },
  { id: "old-street", title: "第二章 · 老街改造", icon: "🏮" },
  { id: "azhen-rival", title: "第三章 · 竞对与同行", icon: "👀" },
  { id: "cat-temple", title: "第四章 · 店猫与庙会", icon: "🐱" },
  { id: "temple-fair", title: "第五章 · 月老庙大典", icon: "🏮" },
  { id: "new-chapter", title: "终章 · 街区新章", icon: "🌸" },
];
const MAINLINE_DECOR_NAMES: Record<string, string> = {
  wallFragment: "姻缘墙残片",
  templeThread: "庙会红线",
  templePlaque: "月老祠牌匾",
  streetLandmark: "街区地标",
};
const ENDING_DEFS: { id: string; label: string; icon: string; hint: string }[] = [
  { id: "meetParents", label: "见家长了", icon: "🏠", hint: "情侣半年回访见家长" },
  { id: "married", label: "喜结连理", icon: "💒", hint: "情侣一年后结婚" },
  { id: "baby", label: "迎来宝宝", icon: "👶", hint: "情侣一年后生娃" },
  { id: "longlasting", label: "长长久久", icon: "💞", hint: "情侣一年后感情依旧" },
  { id: "breakup", label: "体面分手", icon: "💔", hint: "有情侣分手（也是故事的一种）" },
  { id: "buddyYear", label: "比爱情长久", icon: "🍺", hint: "铁子结拜满一年还铁着" },
];

type GraphNode = {
  key: string;
  name: string;
  kind: string;
  gender: string;
  age: number;
  job: string;
  appearance?: Client["appearance"];
  bioTitle: string;
  bioOrigin: string;
  bioKnot: string;
  bioWish: string;
  bioUnlocked: number;
  bioRare: boolean;
  note: string;
};

function StoryTab({
  state,
  mainline,
  busy,
  coins,
  onResolveMainline,
}: {
  state: GameState;
  mainline: Envelope["mainline"];
  busy: boolean;
  coins: number;
  onResolveMainline: (choiceIndex: number) => void;
}) {
  const [selectedKey, setSelectedKey] = useState("");
  const [bookShown, setBookShown] = useState(12);

  const nodes: GraphNode[] = [];
  const byName = new Map<string, GraphNode>();
  const addNode = (n: GraphNode) => {
    if (byName.has(n.name)) return byName.get(n.name)!;
    nodes.push(n);
    byName.set(n.name, n);
    return n;
  };
  for (const c of state.clients) {
    addNode({
      key: `client-${c.id}`,
      name: c.name,
      kind: c.secondGen ? "二代客户" : "店里客户",
      gender: c.gender,
      age: c.age,
      job: c.job,
      appearance: c.appearance,
      bioTitle: c.bioTitle,
      bioOrigin: c.bioOrigin,
      bioKnot: c.bioKnot,
      bioWish: c.bioWish,
      bioUnlocked: c.bioUnlocked,
      bioRare: c.bioRare,
      note: c.secondGen && c.origin ? `父母：${c.origin}` : `想要「${c.want}」· 信任 ${c.favor} · 还能等 ${c.patience} 天`,
    });
  }
  for (const couple of state.couples) {
    for (const p of [couple.a, couple.b]) {
      addNode({
        key: `couple-${couple.id}-${p.name}`,
        name: p.name,
        kind: `情侣 · ${couple.status}`,
        gender: p.gender,
        age: p.age,
        job: p.job,
        appearance: p.appearance,
        bioTitle: p.bioTitle,
        bioOrigin: p.bioOrigin,
        bioKnot: p.bioKnot,
        bioWish: p.bioWish,
        bioUnlocked: p.bioUnlocked,
        bioRare: p.bioRare,
        note: `与 ${p.name === couple.a.name ? couple.b.name : couple.a.name} 第 ${couple.matchedDay} 天牵线 · 羁绊 ${couple.bond}`,
      });
    }
  }
  for (const bd of state.buddies) {
    for (const p of [bd.a, bd.b]) {
      addNode({
        key: `buddy-${bd.id}-${p.name}`,
        name: p.name,
        kind: `${bd.kind} · ${bd.status}`,
        gender: p.gender,
        age: p.age,
        job: p.job,
        appearance: p.appearance,
        bioTitle: p.bioTitle,
        bioOrigin: p.bioOrigin,
        bioKnot: p.bioKnot,
        bioWish: p.bioWish,
        bioUnlocked: p.bioUnlocked,
        bioRare: p.bioRare,
        note: `与 ${p.name === bd.a.name ? bd.b.name : bd.a.name} 结拜 · 义气 ${bd.loyalty}`,
      });
    }
  }
  const shownNodes = nodes.slice(0, 28);
  const shownNames = new Set(shownNodes.map((n) => n.name));
  const edges: { a: string; b: string; kind: string }[] = [];
  for (const couple of state.couples)
    if (shownNames.has(couple.a.name) && shownNames.has(couple.b.name))
      edges.push({ a: couple.a.name, b: couple.b.name, kind: "情侣" });
  for (const bd of state.buddies)
    if (shownNames.has(bd.a.name) && shownNames.has(bd.b.name))
      edges.push({ a: bd.a.name, b: bd.b.name, kind: "铁子" });
  for (const c of state.clients) {
    if (c.secondGen && c.origin) {
      for (const parent of c.origin.split(" 与 ")) {
        const pn = parent.trim();
        if (shownNames.has(pn) && shownNames.has(c.name))
          edges.push({ a: pn, b: c.name, kind: "二代" });
      }
    }
    if (c.buddyName && shownNames.has(c.buddyName) && shownNames.has(c.name))
      edges.push({ a: c.name, b: c.buddyName, kind: "铁子" });
  }
  const pos = new Map<string, { x: number; y: number }>();
  shownNodes.forEach((n, i) => {
    const angle = (i / Math.max(1, shownNodes.length)) * Math.PI * 2 - Math.PI / 2;
    const ring = shownNodes.length > 14 && i % 2 === 1 ? 0.62 : 1;
    pos.set(n.name, {
      x: 200 + Math.cos(angle) * 168 * ring,
      y: 160 + Math.sin(angle) * 128 * ring,
    });
  });
  const selectedNode = shownNodes.find((n) => n.key === selectedKey) ?? null;

  // Collection book: archived bios merged with people still in shop.
  const bookMap = new Map<string, { name: string; title: string; rare: boolean; unlocked: number; origin: string; knot: string; wish: string }>();
  for (const b of state.storyBook.bios)
    bookMap.set(b.name, { name: b.name, title: b.title, rare: b.rare, unlocked: b.unlocked, origin: b.origin, knot: b.knot, wish: b.wish });
  for (const n of nodes) {
    const cur = bookMap.get(n.name);
    if (!cur || n.bioUnlocked > cur.unlocked)
      bookMap.set(n.name, { name: n.name, title: n.bioTitle, rare: n.bioRare, unlocked: n.bioUnlocked, origin: n.bioOrigin, knot: n.bioKnot, wish: n.bioWish });
  }
  const book = [...bookMap.values()].sort((x, y) => Number(y.rare) - Number(x.rare) || y.unlocked - x.unlocked);
  const chaptersGot = book.reduce((sum, b) => sum + b.unlocked, 0);
  const chaptersTotal = Math.max(1, book.length * 3);
  const endingsGot = ENDING_DEFS.filter((e) => state.storyBook.endings.includes(e.id)).length;
  const completion = Math.round(
    ((chaptersGot / chaptersTotal) * 0.5 +
      (state.mainline.done.length / MAINLINE_TITLES.length) * 0.25 +
      (endingsGot / ENDING_DEFS.length) * 0.25) *
      100,
  );

  return (
    <div className="flex flex-col gap-3">
      {/* Shop mainline */}
      <section aria-label="店铺主线" className="px-panel p-3" style={{ background: "linear-gradient(180deg,#fff8ec,#fdeeda)" }}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-pixel text-base font-bold">🏮 店铺主线 · 月老庙传说</h2>
          <span className="px-chip bg-white px-2 py-0.5 text-[11px] font-bold">
            进度 {state.mainline.done.length}/{MAINLINE_TITLES.length}
          </span>
          {state.mainline.decor.length > 0 && (
            <span className="text-[11px] font-bold text-[var(--dim)]">
              已解锁：{state.mainline.decor.map((d) => MAINLINE_DECOR_NAMES[d] ?? d).join("、")}
            </span>
          )}
        </div>
        <ol className="mt-2 flex flex-wrap gap-1" aria-label="主线章节进度">
          {MAINLINE_TITLES.map((ch) => {
            const done = state.mainline.done.includes(ch.id);
            const current = mainline?.id === ch.id;
            return (
              <li
                key={ch.id}
                className="border-2 border-[var(--ink)] px-1.5 py-1 text-[11px] font-bold"
                style={{ background: done ? "#d8f3e8" : current ? "#fff6d9" : "#fff", opacity: done || current ? 1 : 0.55 }}
              >
                {done ? "✓ " : current ? "▶ " : "🔒 "}{ch.icon} {ch.title}
              </li>
            );
          })}
        </ol>
        {mainline === null ? (
          <p className="mt-2 text-sm font-bold">🌸 主线完结。老街的传说写完了，接下来每一对情侣，都是你续写的新章。</p>
        ) : mainline.lockedHint ? (
          <p className="mt-2 text-sm font-bold text-[var(--dim)]">
            🔒 下一章「{mainline.title}」：{mainline.lockedHint}。常客剧情（阿珍 {state.story.azhen}/3 · 店猫 {state.story.cat}/3 · 老客户 {state.story.regular}/3）也并入主线，推进它们能提前开启章节。
          </p>
        ) : (
          <div className="mt-2 border-2 border-[var(--gold)] bg-white/80 p-3">
            <h3 className="font-pixel text-sm font-bold">{mainline.icon} {mainline.title}</h3>
            <p className="mt-1 text-sm leading-relaxed">{mainline.text}</p>
            <div className="mt-2 grid grid-cols-1 gap-1.5 min-[560px]:grid-cols-2" role="group" aria-label="主线抉择">
              {mainline.choices.map((ch, i) => (
                <button
                  key={ch.label}
                  type="button"
                  className="px-btn px-2.5 py-2 text-left text-sm leading-tight"
                  style={{ background: i === 0 ? "#ffe3ec" : "#fff" }}
                  disabled={busy || coins < ch.cost}
                  onClick={() => onResolveMainline(i)}
                  aria-label={`主线抉择：${ch.label}，${ch.desc}${coins < ch.cost ? "，金币不够" : ""}`}
                >
                  <span className="block font-bold">{ch.label}</span>
                  <span className="block text-[11px] font-bold text-[var(--dim)]">{coins < ch.cost ? `金币不够（需 ${ch.cost}）· ` : ""}{ch.desc}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Relationship graph */}
      <section aria-label="姻缘图谱" className="px-panel p-3" style={{ background: "linear-gradient(180deg,#fffafd,#fdf0f3)" }}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-pixel text-base font-bold">🕸️ 姻缘图谱</h2>
          <span className="px-chip bg-white px-2 py-0.5 text-[11px] font-bold">
            {nodes.length} 人 · {edges.length} 条关系
          </span>
          <span className="text-[11px] font-bold text-[var(--dim)]">点节点看小传 · 粉线情侣 · 绿线铁子 · 金线二代</span>
        </div>
        {shownNodes.length === 0 ? (
          <p className="mt-2 text-sm font-bold text-[var(--dim)]">图谱还空着，客户进店后这里会长出关系网。</p>
        ) : (
          <>
            <svg
              viewBox="0 0 400 320"
              className="mt-2 w-full border-2 border-[var(--ink)] bg-white/70"
              role="img"
              aria-label={`姻缘图谱：${shownNodes.length}个节点，${edges.length}条关系线`}
            >
              {edges.map((e, i) => {
                const pa = pos.get(e.a);
                const pb = pos.get(e.b);
                if (!pa || !pb) return null;
                return (
                  <line
                    key={i}
                    x1={pa.x}
                    y1={pa.y}
                    x2={pb.x}
                    y2={pb.y}
                    stroke={e.kind === "情侣" ? "#e75480" : e.kind === "铁子" ? "#3ec6a7" : "#ffb703"}
                    strokeWidth={e.kind === "情侣" ? 2.5 : 1.8}
                    strokeDasharray={e.kind === "二代" ? "5 4" : undefined}
                    opacity={0.75}
                  />
                );
              })}
              <circle cx={200} cy={160} r={17} fill="#fff6d9" stroke="#8a5a2b" strokeWidth={2} />
              <text x={200} y={157} textAnchor="middle" fontSize={13} aria-hidden>🏮</text>
              <text x={200} y={171} textAnchor="middle" fontSize={8} fontWeight="bold" fill="#8a5a2b">介绍所</text>
              {shownNodes.map((n) => {
                const p = pos.get(n.name)!;
                const isSel = selectedKey === n.key;
                return (
                  <g
                    key={n.key}
                    role="button"
                    aria-label={`图谱节点${n.name}，${n.kind}，小传解锁${n.bioUnlocked}/3${n.bioRare ? "，稀有故事" : ""}`}
                    tabIndex={0}
                    onClick={() => setSelectedKey(isSel ? "" : n.key)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedKey(isSel ? "" : n.key);
                      }
                    }}
                    style={{ cursor: "pointer" }}
                  >
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isSel ? 15 : 12}
                      fill={n.bioRare ? "#ffd166" : n.gender === "女" ? "#ffd1e0" : "#c3d8e8"}
                      stroke={isSel ? "#c43d68" : "#5a3a4a"}
                      strokeWidth={isSel ? 3 : 1.8}
                    />
                    <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize={11} fontWeight="bold" fill="#3a2430">
                      {n.name.slice(-2)}
                    </text>
                    <text x={p.x} y={p.y + 24} textAnchor="middle" fontSize={8.5} fill="#7a5a6a">
                      {n.name}
                    </text>
                  </g>
                );
              })}
            </svg>
            {nodes.length > shownNodes.length && (
              <p className="mt-1 text-[11px] font-bold text-[var(--dim)]">图谱只画最近 {shownNodes.length} 人（共 {nodes.length} 人），其余在收集册里。</p>
            )}
            <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="图谱节点列表">
              {shownNodes.map((n) => (
                <button
                  key={n.key}
                  type="button"
                  aria-pressed={selectedKey === n.key}
                  className="px-btn px-1.5 py-1 text-[11px]"
                  style={{ background: selectedKey === n.key ? "#ffe3ec" : "#fff" }}
                  onClick={() => setSelectedKey(selectedKey === n.key ? "" : n.key)}
                  aria-label={`查看${n.name}的小传，${n.kind}`}
                >
                  {n.bioRare ? "✨" : ""}{n.name} · {n.kind} · 📖{n.bioUnlocked}/3
                </button>
              ))}
            </div>
            {selectedNode && (
              <article className="anim-pop mt-2 border-2 border-[var(--ink)] bg-white p-3" aria-label={`${selectedNode.name}的小传`}>
                <div className="flex items-start gap-2">
                  {selectedNode.appearance && (
                    <span className={`avatar-frame ${selectedNode.gender === "男" ? "avatar-frame-m" : ""} shrink-0 px-1 pt-1`}>
                      <PixelAvatar appearance={selectedNode.appearance} size={72} variant="bust" label={selectedNode.name} gender={selectedNode.gender as "男" | "女"} age={selectedNode.age} />
                    </span>
                  )}
                  <div className="min-w-0">
                    <h3 className="font-pixel font-bold">
                      {selectedNode.name}
                      <span className="ml-1 text-xs font-normal text-[var(--dim)]">
                        {selectedNode.gender} · {selectedNode.age}岁 · {selectedNode.job} · {selectedNode.kind}
                      </span>
                      {selectedNode.bioRare && <span className="px-chip ml-1 bg-[var(--gold)] px-1.5 py-0.5 text-[10px] font-bold">✨ 稀有故事</span>}
                    </h3>
                    <p className="text-xs font-bold text-[var(--pink-dark)]">《{selectedNode.bioTitle}》· 已解锁 {selectedNode.bioUnlocked}/3 章</p>
                    <p className="text-[11px] font-bold text-[var(--dim)]">{selectedNode.note}</p>
                  </div>
                </div>
                <div className="mt-2 flex flex-col gap-1.5 text-sm leading-relaxed">
                  <p><b>📜 来历章：</b>{selectedNode.bioOrigin}</p>
                  {selectedNode.bioUnlocked >= 2 ? (
                    <p><b>🪢 心结章：</b>{selectedNode.bioKnot}</p>
                  ) : (
                    <p className="font-bold text-[var(--dim)]">🔒 心结章未解锁——在店里听 TA 的故事或聊雷区真心话解锁。</p>
                  )}
                  {selectedNode.bioUnlocked >= 3 ? (
                    <p><b>🌟 愿望章：</b>{selectedNode.bioWish}</p>
                  ) : (
                    <p className="font-bold text-[var(--dim)]">🔒 愿望章未解锁——信任到 70 或撮合成功后解锁。</p>
                  )}
                </div>
              </article>
            )}
          </>
        )}
      </section>

      {/* Collection book */}
      <section aria-label="故事收集册" className="px-panel p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-pixel text-base font-bold">📚 故事收集册</h2>
          <span className="px-chip bg-[#fff6d9] px-2 py-0.5 text-[11px] font-bold">完成度 {completion}%</span>
          <span className="text-[11px] font-bold text-[var(--dim)]">
            小传 {book.length} 人（{chaptersGot}/{chaptersTotal} 章，稀有 {book.filter((b) => b.rare).length}）· 主线 {state.mainline.done.length}/{MAINLINE_TITLES.length} · 结局 {endingsGot}/{ENDING_DEFS.length}
          </span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full border-[1.5px] border-[var(--ink)] bg-white" role="img" aria-label={`故事收集完成度${completion}%`}>
          <div className="px-bar h-full bg-[var(--pink)] transition-[width] duration-500" style={{ width: `${completion}%` }} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="结局图鉴">
          {ENDING_DEFS.map((e) => {
            const got = state.storyBook.endings.includes(e.id);
            return (
              <span
                key={e.id}
                className="border-2 border-[var(--ink)] px-2 py-1 text-[11px] font-bold"
                style={{ background: got ? "#fff6d9" : "#fff", opacity: got ? 1 : 0.5 }}
                title={e.hint}
              >
                {got ? e.icon : "🔒"} {e.label}
              </span>
            );
          })}
        </div>
        {book.length === 0 ? (
          <p className="mt-2 text-sm font-bold text-[var(--dim)]">收集册还空着。去店里听客户的故事，三章集齐就收进这里。</p>
        ) : (
          <>
            <ul className="mt-2 grid grid-cols-1 gap-1.5 min-[560px]:grid-cols-2">
              {book.slice(0, bookShown).map((b) => (
                <li key={b.name} className="border-2 border-[var(--ink)] bg-white px-2.5 py-2 text-sm" style={b.rare ? { background: "linear-gradient(180deg,#fff8ec,#ffeec9)" } : undefined}>
                  <p className="font-bold">
                    {b.rare ? "✨ " : "📖 "}{b.name}《{b.title}》
                    <span className="ml-1 text-[11px] font-bold text-[var(--dim)]">{b.unlocked}/3 章{b.rare ? " · 稀有" : ""}</span>
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--dim)]">
                    {b.unlocked >= 3 ? b.wish : b.unlocked >= 2 ? b.knot : b.origin}
                  </p>
                </li>
              ))}
            </ul>
            {book.length > bookShown && (
              <button type="button" className="px-btn mt-2 w-full bg-white px-3 py-1.5 text-sm" onClick={() => setBookShown((n) => n + 12)}>
                显示更多小传（还有 {book.length - bookShown} 人）
              </button>
            )}
          </>
        )}
        <p className="mt-2 text-[11px] font-bold text-[var(--dim)]">
          已听故事 {state.stats.storiesHeard} 章 · 解开心结 {state.stats.knotsResolved} 个 · 情侣章节 {state.stats.coupleChapters} 次 · 主线章节 {state.stats.mainlineChapters} 章。换一局，遇见的人和故事都不一样。
        </p>
      </section>
    </div>
  );
}

function CouplesTab({
  state,
  busy,
  slotsLeft,
  dueTotal,
  onClaim,
  onClaimBuddy,
  onClaimAll,
  onCare,
  onReadLetter,
  onBless,
  onResolveChapter,
}: {
  state: GameState;
  busy: boolean;
  slotsLeft: number;
  dueTotal: number;
  onClaim: (id: string) => void;
  onClaimBuddy: (id: string) => void;
  onClaimAll: () => void;
  onCare: (id: string, kind: "gift" | "date") => void;
  onReadLetter: (id: string) => void;
  onBless: (id: string) => void;
  onResolveChapter: (id: string, choiceIndex: number) => void;
}) {
  const [filter, setFilter] = useState<"all" | "due" | "active" | "done">("all");
  const [query, setQuery] = useState("");
  const [shownCount, setShownCount] = useState(12);
  const [buddyShown, setBuddyShown] = useState(8);
  const [selectedPhoto, setSelectedPhoto] = useState("");
  const wallTotal = state.couples.length + state.letters.length;
  const nextWallTier = [
    { at: 5, rep: 2 },
    { at: 15, rep: 5 },
    { at: 30, rep: 10 },
    { at: 60, rep: 20 },
  ].find((t) => wallTotal < t.at);
  const anniversaryList = state.couples
    .filter((c) => c.status !== "已分手")
    .map((couple) => ({ couple, ann: anniversaryInfo(couple, state.day) }))
    .filter((x): x is { couple: Couple; ann: NonNullable<ReturnType<typeof anniversaryInfo>> } => !!x.ann);
  const selectedPhotoCouple = state.couples.find((c) => c.id === selectedPhoto) ?? null;
  useEffect(() => {
    setShownCount(12);
  }, [filter, query]);
  const isDue = (c: Couple) =>
    c.stage < 3 && state.day >= c.matchedDay + (FOLLOWUP_DAYS[c.stage] ?? 9999);
  const q = query.trim();
  const shownCouples = state.couples
    .filter((c) => !q || c.a.name.includes(q) || c.b.name.includes(q))
    .filter((c) =>
      filter === "all" ? true : filter === "due" ? isDue(c) : filter === "done" ? c.stage >= 3 : c.stage < 3,
    )
    .slice()
    .sort((x, y) => Number(isDue(y)) - Number(isDue(x)) || y.matchedDay - x.matchedDay);
  const shownBuddies = state.buddies
    .filter((bd) => !q || bd.a.name.includes(q) || bd.b.name.includes(q))
    .slice()
    .sort((x, y) => {
      const dueOf = (bd: Buddy) =>
        bd.stage < 3 && state.day >= bd.swornDay + (FOLLOWUP_DAYS[bd.stage] ?? 9999);
      return Number(dueOf(y)) - Number(dueOf(x)) || y.swornDay - x.swornDay;
    });
  return (
    <div className="flex flex-col gap-3">
      {/* album + wall + letters collection */}
      <section aria-label="情侣相册与姻缘墙" className="px-panel p-3" style={{ background: "linear-gradient(180deg,#fffafd,#fdf0f3)" }}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-pixel text-base font-bold">📸 情侣相册 · 姻缘墙</h2>
          <span className="px-chip bg-white px-2 py-0.5 text-[11px] font-bold">
            合影 {state.couples.length} 张 · 信件 {state.letters.length} 封
            {state.letters.some((l) => !l.read) ? `（${state.letters.filter((l) => !l.read).length} 未读）` : ""}
          </span>
          <span className="text-[11px] font-bold text-[var(--dim)]">
            姻缘墙 {wallTotal} 件
            {nextWallTier ? `，集齐 ${nextWallTier.at} 件口碑 +${nextWallTier.rep}` : "，已集满最高档"}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1" role="img" aria-label={`姻缘墙已收集${wallTotal}件`}>
          {Array.from({ length: 30 }).map((_, i) => (
            <span key={i} className="text-base leading-none" style={{ opacity: i < Math.min(30, wallTotal) ? 1 : 0.18 }} aria-hidden>
              {i % 5 === 4 ? "💌" : "💗"}
            </span>
          ))}
          {wallTotal > 30 && <span className="text-xs font-bold text-[var(--pink-dark)]">+{wallTotal - 30}</span>}
        </div>
        {anniversaryList.length > 0 && (
          <div className="mt-2 flex flex-col gap-1.5" aria-label="周年纪念日提醒">
            {anniversaryList.map(({ couple, ann }) => {
              const blessed = state.blessedAnniversaries.includes(ann.key);
              return (
                <div key={ann.key} className="flex flex-wrap items-center gap-2 border-2 border-[var(--gold)] bg-[#fff6d9] px-2.5 py-1.5 text-xs font-bold">
                  <span>🎂 {couple.a.name} 与 {couple.b.name} 在一起 {ann.years} 周年了（30 天内可祝福）</span>
                  <button
                    type="button"
                    className="px-btn ml-auto bg-[var(--gold)] px-2.5 py-1 text-xs"
                    disabled={busy || blessed || slotsLeft < 1 || state.coins < 30}
                    onClick={() => onBless(couple.id)}
                    aria-label={blessed ? `${couple.a.name}和${couple.b.name}今年纪念日已祝福` : `祝福${couple.a.name}和${couple.b.name}的${ann.years}周年纪念日，占1时段30金币，羁绊加8口碑加1并回赠谢礼`}
                  >
                    {blessed ? "✓ 已祝福" : slotsLeft < 1 ? "🌙 时段不够" : state.coins < 30 ? "金币不够 30" : "🎁 送祝福（1时段·30金）"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {state.couples.length === 0 ? (
          <p className="mt-2 text-sm font-bold text-[var(--dim)]">还没有合影。撮合成功第一对，他们的合影卡就会贴上姻缘墙。</p>
        ) : (
          <>
            <div className="mt-2 grid grid-cols-3 gap-2 min-[560px]:grid-cols-4 lg:grid-cols-6" role="group" aria-label="成功合影卡">
              {state.couples.slice(0, 18).map((couple) => (
                <button
                  key={couple.id}
                  type="button"
                  className="px-btn px-1.5 py-2 text-center"
                  style={{ background: selectedPhoto === couple.id ? "#ffe3ec" : "#fff", outline: selectedPhoto === couple.id ? "3px solid var(--pink)" : undefined, outlineOffset: -3 }}
                  onClick={() => setSelectedPhoto(selectedPhoto === couple.id ? "" : couple.id)}
                  aria-pressed={selectedPhoto === couple.id}
                  aria-label={`翻看${couple.a.name}和${couple.b.name}的合影卡，契合度${couple.compat}，第${couple.matchedDay}天牵线，状态${couple.status}`}
                >
                  <span className="flex items-end justify-center">
                    <PixelAvatar appearance={couple.a.appearance} size={42} variant="bust" label={couple.a.name} gender={couple.a.gender} age={couple.a.age} mood="blush" />
                    <span className="-mx-1 pb-2 text-sm" aria-hidden>{couple.status === "已分手" ? "💔" : "💗"}</span>
                    <PixelAvatar appearance={couple.b.appearance} size={42} variant="bust" label={couple.b.name} gender={couple.b.gender} age={couple.b.age} mood="blush" />
                  </span>
                  <span className="mt-1 block truncate text-[11px] font-bold">{couple.a.name} ❤ {couple.b.name}</span>
                  <span className="block text-[10px] font-bold text-[var(--dim)]">契合 {couple.compat} · {couple.status}</span>
                </button>
              ))}
            </div>
            {selectedPhotoCouple && (
              <div className="anim-pop mx-auto mt-2 max-w-md border-2 border-[var(--ink)] bg-white p-3 text-center shadow-[3px_4px_0_rgba(80,48,63,0.5)]" aria-label="合影卡详情">
                <div className="flex items-end justify-center gap-2">
                  <span className={`avatar-frame ${selectedPhotoCouple.a.gender === "男" ? "avatar-frame-m" : ""} px-1.5 pt-1`}>
                    <PixelAvatar appearance={selectedPhotoCouple.a.appearance} size={92} variant="bust" label={selectedPhotoCouple.a.name} gender={selectedPhotoCouple.a.gender} age={selectedPhotoCouple.a.age} mood="blush" />
                  </span>
                  <span className="anim-wiggle pb-8"><Heart size={30} color={selectedPhotoCouple.status === "已分手" ? "#adb5bd" : "#ff5d8f"} /></span>
                  <span className={`avatar-frame ${selectedPhotoCouple.b.gender === "男" ? "avatar-frame-m" : ""} px-1.5 pt-1`}>
                    <PixelAvatar appearance={selectedPhotoCouple.b.appearance} size={92} variant="bust" label={selectedPhotoCouple.b.name} gender={selectedPhotoCouple.b.gender} age={selectedPhotoCouple.b.age} mood="blush" />
                  </span>
                </div>
                <p className="font-pixel mt-1 font-bold">{selectedPhotoCouple.a.name} ❤ {selectedPhotoCouple.b.name}</p>
                <p className="text-xs font-bold text-[var(--dim)]">
                  第 {selectedPhotoCouple.matchedDay} 天牵线 · 契合 {selectedPhotoCouple.compat} · 羁绊 {selectedPhotoCouple.bond} · {selectedPhotoCouple.status}
                  {selectedPhotoCouple.history[0] ? ` · 「${selectedPhotoCouple.history[0].text}」` : ""}
                </p>
              </div>
            )}
          </>
        )}
        {state.letters.length > 0 && (
          <div className="mt-3 border-t border-dashed border-[#d8a8b8] pt-2">
            <h3 className="font-pixel text-xs font-bold">✉️ 感谢信与喜帖收藏（点开阅读）</h3>
            <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="信件收藏">
              {state.letters.slice(0, 24).map((letter) => (
                <button
                  key={letter.id}
                  type="button"
                  className="px-btn px-2 py-1.5 text-left text-[11px] leading-tight"
                  style={{ background: letter.read ? "#fff" : "#fff6d9" }}
                  disabled={busy}
                  onClick={() => onReadLetter(letter.id)}
                  aria-label={`${letter.read ? "重读" : "打开未读"}信件${letter.title}`}
                >
                  <span className="block font-bold">{letter.kind.includes("invite") ? "💌" : "✉️"} {letter.title}{letter.read ? "" : " · 未读"}</span>
                  <span className="block text-[10px] font-bold text-[var(--dim)]">第 {letter.day} 天收到</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
      <section aria-label="情侣档案" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-pixel text-base font-bold">
            情侣档案（{state.couples.length} 对）
          </h2>
          <span className="text-xs text-[var(--dim)]">回访/关怀占接待时段（单个 1 个，一键全部 2 个）· 今天还剩 {slotsLeft} 个</span>
          {state.couples.length > 0 && (
            <span className="ml-auto flex gap-1" role="group" aria-label="情侣筛选">
              {(
                [
                  { id: "all", label: "全部" },
                  { id: "due", label: `待回访${state.couples.filter(isDue).length ? ` ${state.couples.filter(isDue).length}` : ""}` },
                  { id: "active", label: "进行中" },
                  { id: "done", label: "已完结" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={filter === opt.id}
                  className="px-btn px-2 py-1 text-[11px]"
                  style={{ background: filter === opt.id ? "#ffe3ec" : "#fff" }}
                  onClick={() => setFilter(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </span>
          )}
        </div>
        {(state.couples.length > 3 || state.buddies.length > 3 || dueTotal > 0) && (
          <div className="flex flex-wrap items-center gap-2">
            {(state.couples.length > 3 || state.buddies.length > 3) && (
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="🔍 按名字找情侣 / 铁子"
                aria-label="按名字搜索情侣和铁子"
                className="px-input min-w-0 flex-1 px-2 py-1.5 text-sm"
              />
            )}
            {dueTotal > 0 && (
              <button
                type="button"
                className="px-btn ml-auto bg-[var(--gold)] px-3 py-1.5 text-sm"
                disabled={busy || slotsLeft < 2}
                onClick={onClaimAll}
                aria-label={`一键领取全部${dueTotal}对到期回访，占2个时段`}
              >
                {slotsLeft < 2
                  ? "🌙 时段不够，明天再领"
                  : `⚡ 一键领取回访（${dueTotal} 对 · 2 时段${state.couples.some((c) => c.pendingChapter) ? "，故事章节需先抉择" : ""}）`}
              </button>
            )}
          </div>
        )}
        {state.couples.length === 0 ? (
          <div className="px-panel p-6 text-center">
            <p className="text-4xl" aria-hidden>💑</p>
            <p className="mt-2 font-bold">还没有撮合成功的情侣</p>
            <p className="mt-1 text-sm text-[var(--dim)]">
              去店里介绍一对吧。成功后他们会在满月、半年、一年后回来反馈，结婚生娃都有大红包。
            </p>
          </div>
        ) : shownCouples.length === 0 ? (
          <p className="px-panel p-4 text-center text-sm font-bold text-[var(--dim)]">
            {q ? `没找到名字里有「${q}」的情侣。` : "这个分类下暂时没有情侣。"}
          </p>
        ) : (
          <>
            {shownCouples.slice(0, shownCount).map((couple) => (
              <CoupleCard
                key={couple.id}
                couple={couple}
                day={state.day}
                busy={busy}
                slotsLeft={slotsLeft}
                coins={state.coins}
                onClaim={() => onClaim(couple.id)}
                onCare={(kind) => onCare(couple.id, kind)}
                onResolveChapter={(choiceIndex) => onResolveChapter(couple.id, choiceIndex)}
              />
            ))}
            {shownCouples.length > shownCount && (
              <button
                type="button"
                className="px-btn w-full bg-white px-3 py-2 text-sm"
                onClick={() => setShownCount((n) => n + 12)}
              >
                显示更多情侣（还有 {shownCouples.length - shownCount} 对）
              </button>
            )}
          </>
        )}
      </section>

      {/* Easter egg archive: only appears once discovered, kept small. */}
      {state.buddyDiscovered && (
        <section aria-label="铁子档案" className="mt-2 flex flex-col gap-3">
          <h2 className="font-pixel text-sm font-bold text-[var(--dim)]">
            🍺 铁子档案（{state.buddies.length} 对）
            <span className="ml-2 text-xs font-normal">
              红线牵歪的彩蛋，不算业绩；价值在僚机加成、人脉和伴郎/伴娘红包
              {state.decor.yiqiHall ? " · 已解锁义气堂" : ""}
              {state.decor.teaCorner ? " · 已解锁姐妹下午茶角" : ""}
            </span>
          </h2>
          {state.buddies.length === 0 ? (
            <p className="px-panel p-4 text-center text-sm font-bold text-[var(--dim)]">
              还没有铁子。选两位同性客户介绍认识，义气契合度够高就会结拜。
            </p>
          ) : shownBuddies.length === 0 ? (
            <p className="px-panel p-4 text-center text-sm font-bold text-[var(--dim)]">
              没找到名字里有「{q}」的铁子。
            </p>
          ) : (
            <>
              {shownBuddies.slice(0, buddyShown).map((buddy) => (
                <BuddyCard key={buddy.id} buddy={buddy} day={state.day} busy={busy} slotsLeft={slotsLeft} onClaim={() => onClaimBuddy(buddy.id)} />
              ))}
              {shownBuddies.length > buddyShown && (
                <button
                  type="button"
                  className="px-btn w-full bg-white px-3 py-2 text-sm"
                  onClick={() => setBuddyShown((n) => n + 8)}
                >
                  显示更多铁子（还有 {shownBuddies.length - buddyShown} 对）
                </button>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

function BuddyCard({ buddy, day, busy, slotsLeft, onClaim }: { buddy: Buddy; day: number; busy: boolean; slotsLeft: number; onClaim: () => void }) {
  const dueDay = buddy.stage < 3 ? buddy.swornDay + (FOLLOWUP_DAYS[buddy.stage] ?? 9999) : null;
  const due = dueDay !== null && day >= dueDay;
  const icon = buddy.kind === "铁哥们" ? "🍺" : "🧋";
  const role = buddy.kind === "铁哥们" ? "伴郎" : "伴娘";
  return (
    <article className="px-panel relative overflow-hidden p-3" style={{ background: "linear-gradient(180deg,#f4fbf7,#e2f4ea)" }}>
      <span aria-hidden className="absolute inset-x-0 top-0 h-1.5" style={{ background: "repeating-linear-gradient(90deg,#3ec6a7 0 14px,#a7e8d4 14px 28px)" }} />
      <div className="flex items-center gap-2">
        <div className="flex flex-col items-center">
          <span className="avatar-frame px-1 pt-0.5" style={{ background: "linear-gradient(180deg,#e6f7f0,#cdeee0)" }}><PixelAvatar appearance={buddy.a.appearance} size={56} variant="bust" label={buddy.a.name} gender={buddy.a.gender} age={buddy.a.age} /></span>
          <span className="mt-1 text-[11px] font-bold leading-tight">{buddy.a.name}{buddy.aMatched ? ` · ${role}✓` : ""}</span>
        </div>
        <div className="flex flex-col items-center px-1">
          <span className="text-xl leading-none" aria-hidden>{icon}</span>
          <span className="text-[10px] font-bold text-[var(--dim)]">义气 {buddy.loyalty}</span>
        </div>
        <div className="flex flex-col items-center">
          <span className="avatar-frame px-1 pt-0.5" style={{ background: "linear-gradient(180deg,#e6f7f0,#cdeee0)" }}><PixelAvatar appearance={buddy.b.appearance} size={56} variant="bust" label={buddy.b.name} gender={buddy.b.gender} age={buddy.b.age} /></span>
          <span className="mt-1 text-[11px] font-bold leading-tight">{buddy.b.name}{buddy.bMatched ? ` · ${role}✓` : ""}</span>
        </div>
        <div className="ml-auto text-right">
          <span className="px-chip inline-block bg-[#d8f3e8] px-2 py-0.5 text-xs font-bold">
            {buddy.kind} · {buddy.status}
          </span>
          <p className="mt-1 text-[11px] text-[var(--dim)]">
            第 {buddy.swornDay} 天结拜 · 已铁 {Math.max(0, day - buddy.swornDay)} 天
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-1" aria-label="铁子回访进度">
        {FOLLOWUP_LABELS.map((label, i) => {
          const doneStage = buddy.stage > i;
          const isNext = buddy.stage === i;
          return (
            <div key={label} className="flex flex-1 items-center gap-1">
              <span
                className="flex-1 border-2 border-[var(--ink)] px-1 py-1 text-center text-[11px] font-bold"
                style={{
                  background: doneStage ? "#d8f3e8" : isNext && due ? "var(--gold)" : "#fff",
                  opacity: !doneStage && !isNext ? 0.5 : 1,
                }}
              >
                {doneStage ? "✓ " : ""}{label}
              </span>
              {i < 2 && <span aria-hidden className="font-bold">→</span>}
            </div>
          );
        })}
      </div>

      {dueDay !== null && !due && (
        <div className="mt-2 h-2 border-2 border-[var(--ink)] bg-white" role="img" aria-label={`距离${FOLLOWUP_LABELS[buddy.stage]}还有${dueDay - day}天`}>
          <div
            className="px-bar h-full bg-[var(--mint)]"
            style={{
              width: `${Math.max(
                2,
                Math.min(
                  100,
                  ((day - (buddy.stage === 0 ? buddy.swornDay : buddy.swornDay + (FOLLOWUP_DAYS[buddy.stage - 1] ?? 0))) /
                    Math.max(1, dueDay - (buddy.stage === 0 ? buddy.swornDay : buddy.swornDay + (FOLLOWUP_DAYS[buddy.stage - 1] ?? 0)))) *
                    100,
                ),
              )}%`,
            }}
          />
        </div>
      )}
      {dueDay !== null &&
        (due ? (
          <button
            type="button"
            className="px-btn mt-3 w-full bg-[#d8f3e8] px-3 py-2.5 text-sm"
            disabled={busy || slotsLeft < 1}
            onClick={onClaim}
            aria-label={`领取${buddy.a.name}和${buddy.b.name}的${FOLLOWUP_LABELS[buddy.stage]}，占1个时段`}
          >
            {slotsLeft < 1
              ? "🌙 今天时段用完了，明天再回访"
              : `${icon} ${FOLLOWUP_LABELS[buddy.stage]}到了，看看这对${buddy.kind}怎么样了（1 时段）`}
          </button>
        ) : (
          <p className="mt-2 text-center text-xs font-bold text-[var(--dim)]">
            {FOLLOWUP_LABELS[buddy.stage]}：还有 {dueDay - day} 天（第 {dueDay} 天）
          </p>
        ))}

      <ul className="mt-3 flex flex-col gap-1.5 border-t-2 border-dashed border-[var(--ink)]/30 pt-2">
        {buddy.history.map((h, i) => (
          <li key={i} className="text-xs leading-relaxed">
            <b>{h.label}</b>
            <span className="text-[var(--dim)]">（第{h.day}天）</span> {h.text}
            {(h.coins !== 0 || h.rep !== 0) && (
              <span className="font-bold text-emerald-700">
                {" "}{h.coins !== 0 ? `🪙${h.coins > 0 ? "+" : ""}${h.coins} ` : ""}
                {h.rep !== 0 ? `口碑${h.rep > 0 ? "+" : ""}${h.rep}` : ""}
              </span>
            )}
          </li>
        ))}
      </ul>
    </article>
  );
}

function CoupleCard({
  couple,
  day,
  busy,
  slotsLeft,
  coins,
  onClaim,
  onCare,
  onResolveChapter,
}: {
  couple: Couple;
  day: number;
  busy: boolean;
  slotsLeft: number;
  coins: number;
  onClaim: () => void;
  onCare: (kind: "gift" | "date") => void;
  onResolveChapter: (choiceIndex: number) => void;
}) {
  const dueDay = couple.stage < 3 ? couple.matchedDay + (FOLLOWUP_DAYS[couple.stage] ?? 9999) : null;
  const due = dueDay !== null && day >= dueDay;
  const statusColor =
    couple.status === "已结婚" || couple.status === "迎来宝宝"
      ? "bg-[var(--gold)]"
      : couple.status === "已分手"
        ? "bg-[#dee2e6]"
        : "bg-[#ffe3ec]";
  return (
    <article className="px-panel relative overflow-hidden p-3" style={{ background: "linear-gradient(180deg,#fffafd,#fff0f4)" }}>
      <span aria-hidden className="absolute inset-x-0 top-0 h-1.5" style={{ background: "repeating-linear-gradient(90deg,#ff5d8f 0 14px,#ffb703 14px 28px)" }} />
      <div className="flex items-center gap-2">
        <div className="flex flex-col items-center">
          <span className={`avatar-frame ${couple.a.gender === "男" ? "avatar-frame-m" : ""} px-1 pt-0.5`}><PixelAvatar appearance={couple.a.appearance} size={60} variant="bust" label={couple.a.name} gender={couple.a.gender} age={couple.a.age} mood="blush" /></span>
          <span className="mt-1 text-[11px] font-bold leading-tight">{couple.a.name}</span>
        </div>
        <div className="flex flex-col items-center px-1">
          <Heart size={20} color={couple.status === "已分手" ? "#adb5bd" : "#ff5d8f"} />
          <span className="text-[10px] font-bold text-[var(--dim)]">契合 {couple.compat}</span>
        </div>
        <div className="flex flex-col items-center">
          <span className={`avatar-frame ${couple.b.gender === "男" ? "avatar-frame-m" : ""} px-1 pt-0.5`}><PixelAvatar appearance={couple.b.appearance} size={60} variant="bust" label={couple.b.name} gender={couple.b.gender} age={couple.b.age} mood="blush" /></span>
          <span className="mt-1 text-[11px] font-bold leading-tight">{couple.b.name}</span>
        </div>
        <div className="ml-auto text-right">
          <span className={`px-chip inline-block px-2 py-0.5 text-xs font-bold ${statusColor}`}>{couple.status}</span>
          <p className="mt-1 text-[11px] text-[var(--dim)]">
            第 {couple.matchedDay} 天牵线 · 已在一起 {Math.max(0, day - couple.matchedDay)} 天
          </p>
        </div>
      </div>

      {/* follow-up progress */}
      <div className="mt-3 flex items-center gap-1" aria-label="回访进度">
        {FOLLOWUP_LABELS.map((label, i) => {
          const doneStage = couple.stage > i || (couple.stage === 3 && couple.history.some((h) => h.label === label));
          const isNext = couple.stage === i;
          return (
            <div key={label} className="flex flex-1 items-center gap-1">
              <span
                className="flex-1 border-2 border-[var(--ink)] px-1 py-1 text-center text-[11px] font-bold"
                style={{
                  background: doneStage ? "#d8f3e8" : isNext && due ? "var(--gold)" : "#fff",
                  opacity: !doneStage && !isNext ? 0.5 : 1,
                }}
              >
                {doneStage ? "✓ " : ""}{label}
              </span>
              {i < 2 && <span aria-hidden className="font-bold">→</span>}
            </div>
          );
        })}
      </div>

      {dueDay !== null && !due && (
        <div className="mt-2 h-2 border-2 border-[var(--ink)] bg-white" role="img" aria-label={`距离${FOLLOWUP_LABELS[couple.stage]}还有${dueDay - day}天`}>
          <div
            className="px-bar h-full bg-[var(--pink)]"
            style={{
              width: `${Math.max(
                2,
                Math.min(
                  100,
                  ((day - (couple.stage === 0 ? couple.matchedDay : couple.matchedDay + (FOLLOWUP_DAYS[couple.stage - 1] ?? 0))) /
                    Math.max(1, dueDay - (couple.stage === 0 ? couple.matchedDay : couple.matchedDay + (FOLLOWUP_DAYS[couple.stage - 1] ?? 0)))) *
                    100,
                ),
              )}%`,
            }}
          />
        </div>
      )}
      {couple.pendingChapter && (
        <div className="mt-3 border-2 border-[#9a86c8] bg-[#f3f0ff] p-2.5">
          <p className="text-sm font-bold">📖 故事章节 · {couple.pendingChapter.title}</p>
          <p className="mt-0.5 text-sm leading-relaxed">{couple.pendingChapter.text}</p>
          <p className="mt-0.5 text-[11px] font-bold text-[var(--dim)]">先抉择，再领{FOLLOWUP_LABELS[couple.pendingChapter.stage] ?? "回访"}结算——羁绊高低会影响结婚/生子/分手走向。</p>
          <div className="mt-1.5 flex flex-col gap-1" role="group" aria-label={`${couple.a.name}和${couple.b.name}的故事抉择`}>
            {couple.pendingChapter.choices.map((ch, i) => (
              <button
                key={ch.label}
                type="button"
                className="px-btn px-2.5 py-1.5 text-left text-xs leading-tight"
                style={{ background: i === 0 ? "#ffe3ec" : i === 1 ? "#fff6d9" : "#fff" }}
                disabled={busy || coins < ch.cost}
                onClick={() => onResolveChapter(i)}
                aria-label={`故事抉择：${ch.label}，${ch.desc}${coins < ch.cost ? "，金币不够" : ""}`}
              >
                <span className="block font-bold">{ch.label}</span>
                <span className="block text-[10px] font-bold text-[var(--dim)]">{coins < ch.cost ? `金币不够（需 ${ch.cost}）· ` : ""}{ch.desc}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {dueDay !== null &&
        (due ? (
          <button
            type="button"
            className="px-btn mt-3 w-full bg-[var(--gold)] px-3 py-2.5 text-sm"
            disabled={busy || slotsLeft < 1 || !!couple.pendingChapter}
            onClick={onClaim}
            aria-label={couple.pendingChapter ? `先做${couple.a.name}和${couple.b.name}的故事抉择，再领回访` : `领取${couple.a.name}和${couple.b.name}的${FOLLOWUP_LABELS[couple.stage]}，占1个时段`}
          >
            {couple.pendingChapter
              ? "📖 先做上面的故事抉择，再领回访结算"
              : slotsLeft < 1
                ? "🌙 今天时段用完了，明天再回访"
                : `💌 ${FOLLOWUP_LABELS[couple.stage]}到了，点开看看他们怎么样了（1 时段）`}
          </button>
        ) : (
          <p className="mt-2 text-center text-xs font-bold text-[var(--dim)]">
            {FOLLOWUP_LABELS[couple.stage]}：还有 {dueDay - day} 天（第 {dueDay} 天）
          </p>
        ))}

      {/* bond meter + care */}
      {couple.stage < 3 && couple.status !== "已分手" && (
        <div className="mt-3 border-2 border-[var(--ink)] bg-white/70 p-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold">
            <span className="shrink-0">💞 羁绊 {couple.bond}</span>
            <span className="h-2.5 flex-1 border-2 border-[var(--ink)] bg-white" role="img" aria-label={`羁绊${couple.bond}`}>
              <span
                className="block h-full transition-[width] duration-500"
                style={{
                  width: `${couple.bond}%`,
                  background:
                    couple.bond >= 70
                      ? "repeating-linear-gradient(90deg,#ff5d8f 0 8px,#d6336c 8px 16px)"
                      : couple.bond >= 45
                        ? "repeating-linear-gradient(90deg,#ffb703 0 8px,#f59e42 8px 16px)"
                        : "repeating-linear-gradient(90deg,#adb5bd 0 8px,#868e96 8px 16px)",
                }}
              />
            </span>
            <span className="shrink-0 text-[var(--dim)]">{couple.bond >= 70 ? "如胶似漆" : couple.bond >= 45 ? "平稳" : "有点危险"}</span>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              className="px-btn bg-[#fff6d9] px-2 py-1.5 text-xs"
              disabled={busy || slotsLeft < 1 || coins < 50 || couple.bond >= 100 || (couple.lastCareDay > 0 && day - couple.lastCareDay < 14)}
              onClick={() => onCare("gift")}
              aria-label={`给${couple.a.name}和${couple.b.name}送礼，50金币，占1个时段`}
            >
              🎁 送礼关怀（50金币 · 1时段）
            </button>
            <button
              type="button"
              className="px-btn bg-[#ffe3ec] px-2 py-1.5 text-xs"
              disabled={busy || slotsLeft < 1 || coins < 80 || couple.bond >= 100 || (couple.lastCareDay > 0 && day - couple.lastCareDay < 14)}
              onClick={() => onCare("date")}
              aria-label={`给${couple.a.name}和${couple.b.name}安排约会，80金币，占1个时段`}
            >
              🕯️ 安排约会（80金币 · 1时段）
            </button>
          </div>
          {couple.bond >= 100 ? (
            <p className="mt-1 text-center text-[11px] font-bold text-[var(--pink-dark)]">羁绊已满格，不用再花钱关怀啦</p>
          ) : day - couple.lastCareDay < 14 && couple.lastCareDay > 0 ? (
            <p className="mt-1 text-center text-[11px] text-[var(--dim)]">刚关怀过，第 {couple.lastCareDay + 14} 天可再关怀</p>
          ) : null}
        </div>
      )}
      {couple.feed.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1" aria-label="情侣动态">
          {couple.feed.slice(0, 3).map((f, i) => (
            <li key={i} className="border-l-4 border-[var(--pink)] bg-white/60 px-2 py-1 text-[11px] leading-relaxed">
              {f.text}
              <span className="text-[var(--dim)]">（第{f.day}天）</span>
            </li>
          ))}
        </ul>
      )}

      {couple.storyNodes.length > 0 && (
        <div className="mt-3 border-t-2 border-dashed border-[#9a86c8]/50 pt-2">
          <p className="text-[11px] font-bold text-[var(--dim)]">📖 他们的故事（{couple.storyNodes.length} 个节点）</p>
          <ol className="mt-1 flex flex-col gap-1">
            {couple.storyNodes.map((node, i) => (
              <li key={i} className="border-l-4 border-[#9a86c8] bg-white/60 px-2 py-1 text-[11px] leading-relaxed">
                <b>{node.label}</b>
                <span className="text-[var(--dim)]">（第{node.day}天）</span> {node.text}
                {node.choice && <span className="font-bold text-[#6b4fa1]"> 你的选择：{node.choice}</span>}
              </li>
            ))}
          </ol>
        </div>
      )}
      <ul className="mt-3 flex flex-col gap-1.5 border-t-2 border-dashed border-[var(--ink)]/30 pt-2">
        {couple.history.map((h, i) => (
          <li key={i} className="text-xs leading-relaxed">
            <b>{h.label}</b>
            <span className="text-[var(--dim)]">（第{h.day}天）</span> {h.text}
            {(h.coins !== 0 || h.rep !== 0) && (
              <span className="font-bold text-[var(--pink-dark)]">
                {" "}{h.coins !== 0 ? `🪙${h.coins > 0 ? "+" : ""}${h.coins} ` : ""}
                {h.rep !== 0 ? `口碑${h.rep > 0 ? "+" : ""}${h.rep}` : ""}
              </span>
            )}
          </li>
        ))}
      </ul>
    </article>
  );
}

// ---------- Log / stats tab ----------

type Achievement = { label: string; done: boolean; hint: string; cur?: number; target?: number };

function achievementsOf(state: GameState): Achievement[] {
  const s = state.stats;
  return [
    { label: "初试红线", done: s.successes >= 1, hint: "撮合成功 1 对", cur: s.successes, target: 1 },
    { label: "小有名气", done: s.successes >= 5, hint: "撮合成功 5 对", cur: s.successes, target: 5 },
    { label: "金牌红娘", done: s.successes >= 15, hint: "撮合成功 15 对", cur: s.successes, target: 15 },
    { label: "月老本老", done: s.successes >= 30, hint: "撮合成功 30 对", cur: s.successes, target: 30 },
    { label: "桃李满天下", done: s.successes >= 50, hint: "撮合成功 50 对", cur: s.successes, target: 50 },
    { label: "红线传奇", done: s.successes >= 100, hint: "撮合成功 100 对", cur: s.successes, target: 100 },
    { label: "姻缘祖师", done: s.successes >= 200, hint: "撮合成功 200 对", cur: s.successes, target: 200 },
    { label: "喜结连理", done: s.married >= 1, hint: "有情侣一年后结婚" },
    { label: "添丁进口", done: s.babies >= 1, hint: "有情侣迎来宝宝" },
    { label: "日进斗金", done: s.earned >= 5000, hint: "累计赚 5000 金币", cur: s.earned, target: 5000 },
    { label: "富甲一方", done: s.earned >= 50000, hint: "累计赚 50000 金币", cur: s.earned, target: 50000 },
    { label: "口碑爆棚", done: state.reputation >= 60, hint: "口碑达到 60", cur: state.reputation, target: 60 },
    { label: "金字招牌", done: state.reputation >= 150, hint: "口碑达到 150", cur: state.reputation, target: 150 },
    { label: "街区传奇", done: state.reputation >= 500, hint: "口碑达到 500", cur: state.reputation, target: 500 },
    { label: "功德无量", done: s.donated >= 50000, hint: "公益捐赠累计 50000 金币", cur: s.donated, target: 50000 },
    { label: "功德圆满", done: s.donated >= 400000, hint: "公益捐赠累计 400000 金币，称号红线祖师", cur: s.donated, target: 400000 },
    { label: "登顶月老殿", done: state.level >= 5, hint: "介绍所升到 5 级", cur: state.level, target: 5 },
    { label: "店猫铲屎官", done: state.hasCat, hint: "收养店猫" },
    { label: "知心红娘", done: s.chats >= 10, hint: "和客户聊天打听 10 次", cur: s.chats, target: 10 },
    { label: "约会策划师", done: s.datesPlanned >= 10, hint: "策划 10 次约会介绍", cur: s.datesPlanned, target: 10 },
    { label: "劝架高手", done: s.quarrelsResolved >= 3, hint: "劝和 3 次情侣吵架", cur: s.quarrelsResolved, target: 3 },
    { label: "活动达人", done: s.eventsHeld >= 3, hint: "举办 3 次活动日", cur: s.eventsHeld, target: 3 },
    { label: "团队作战", done: state.staff.eye && state.staff.talk, hint: "聘齐两位红娘员工" },
    { label: "年度金牌", done: state.titles.some((t) => t.includes("金牌")), hint: "一年撮合 20 对拿年度金牌", cur: state.yearSuccesses, target: 20 },
    { label: "二代红娘", done: s.secondGen >= 1, hint: "撮合的情侣的孩子来相亲" },
    { label: "店面焕新", done: state.renovations.length >= 3, hint: "集齐许愿树、姻缘喷泉、月老雕像", cur: state.renovations.length, target: 3 },
    { label: "委托达人", done: s.commissionsDone >= 10, hint: "完成 10 单限时委托", cur: s.commissionsDone, target: 10 },
    { label: "高端策划师", done: s.premiumSold >= 10, hint: "卖出 10 份高端策划套餐", cur: s.premiumSold, target: 10 },
    { label: "目标达人", done: s.goalsDone >= 7, hint: "达成 7 次今日主攻目标", cur: s.goalsDone, target: 7 },
    { label: "技能大师", done: s.skillsUsed >= 10, hint: "使用 10 次红娘主动技能", cur: s.skillsUsed, target: 10 },
    { label: "谈判专家", done: s.negotiations >= 5, hint: "谈成/谈过 5 次委托谈判", cur: s.negotiations, target: 5 },
    { label: "力挽狂澜", done: s.rescues >= 3, hint: "用补救局挽回 3 次要凉的约会", cur: s.rescues, target: 3 },
    { label: "连营一周", done: state.opening.bestStreak >= 7, hint: "连营抽签经营 7 天（断签不清零）", cur: state.opening.bestStreak, target: 7 },
    { label: "连营一月", done: state.opening.bestStreak >= 30, hint: "连营抽签经营 30 天", cur: state.opening.bestStreak, target: 30 },
    { label: "三连胜", done: state.combo.best >= 3, hint: "牵线连胜达到 3", cur: state.combo.best, target: 3 },
    { label: "五连胜", done: state.combo.best >= 5, hint: "牵线连胜达到 5", cur: state.combo.best, target: 5 },
    { label: "金牌晋升", done: rankOf(state).index >= 3, hint: "晋升为金牌红娘（声望分 100）", cur: rankOf(state).score, target: 100 },
    { label: "月老传人", done: rankOf(state).index >= 5, hint: "晋升为月老传人（声望分 300）", cur: rankOf(state).score, target: 300 },
    { label: "信件收藏家", done: s.lettersReceived >= 5, hint: "收到 5 封感谢信/喜帖", cur: s.lettersReceived, target: 5 },
    { label: "姻缘墙满格", done: state.couples.length + state.letters.length >= 30, hint: "姻缘墙集齐 30 件合影与信件", cur: state.couples.length + state.letters.length, target: 30 },
    { label: "周年守护者", done: s.blessings >= 3, hint: "祝福 3 次情侣周年纪念日", cur: s.blessings, target: 3 },
    { label: "常客知己", done: s.storyChoices >= 9, hint: "完成阿珍、店猫、老客户三条剧情线", cur: s.storyChoices, target: 9 },
    { label: "听故事的人", done: s.storiesHeard >= 10, hint: "听完 10 章客户小传", cur: s.storiesHeard, target: 10 },
    { label: "解铃人", done: s.knotsResolved >= 5, hint: "帮客户解开 5 个心结", cur: s.knotsResolved, target: 5 },
    { label: "故事见证者", done: s.coupleChapters >= 6, hint: "完成 6 次情侣故事抉择", cur: s.coupleChapters, target: 6 },
    { label: "老街传说", done: state.mainline.done.length >= 6, hint: "完成店铺主线全部六章", cur: state.mainline.done.length, target: 6 },
    { label: "稀有收藏家", done: state.storyBook.bios.filter((b) => b.rare && b.unlocked >= 3).length >= 3, hint: "集齐 3 人的稀有故事三章", cur: state.storyBook.bios.filter((b) => b.rare && b.unlocked >= 3).length, target: 3 },
    // Easter-egg achievements stay hidden until the egg is discovered.
    ...(state.buddyDiscovered
      ? [
          { label: "缘分跑偏", done: s.buddies >= 1, hint: "首次结拜铁哥们/铁姐们" },
          {
            label: "桃园分店",
            done:
              state.buddies.filter((bd) => bd.kind === "铁哥们").length >= 3 &&
              state.buddies.filter((bd) => bd.kind === "铁姐们").length >= 3,
            hint: "累计 3 对铁哥们 + 3 对铁姐们",
          },
          { label: "最佳僚机", done: s.bestWingman >= 1, hint: "铁子当上伴郎/伴娘" },
          { label: "双喜临门", done: s.doubleHappiness >= 1, hint: "一对铁子先后都找到对象" },
          { label: "比爱情长久", done: state.buddies.some((bd) => bd.yearDone), hint: "一对铁子结拜满一年还铁着" },
        ]
      : []),
  ];
}


// ---------- Thickness pack: block / brand / finance / long game tab ----------

type ThicknessView = NonNullable<Envelope["thickness"]>;

const BRAND_INFO = [
  { id: "premium" as const, name: "高端精品", icon: "👑", desc: "介绍费 +20%，新客更优质；客流 -10%，客户更挑剔（成功率 -1%）" },
  { id: "volume" as const, name: "亲民走量", icon: "🛒", desc: "客流 +25%，新客耐心足，成功率 +1%；介绍费 -15%" },
  { id: "healing" as const, name: "故事治愈", icon: "🕯️", desc: "听过小传的客户契合 +2、成功率 +2%，新客信任高，成了口碑多 +1；介绍费 -5%" },
];
const INVEST_INFO = [
  { id: "expand" as const, name: "扩店预备金", icon: "🏗️", desc: "30天后连本带利（封顶+12%），期间客流慢慢涨" },
  { id: "training" as const, name: "员工培训", icon: "🎓", desc: "30天后在岗员工经验大涨" },
  { id: "charity" as const, name: "公益牵线", icon: "🪔", desc: "30天后结算口碑，计入捐赠称号" },
  { id: "reserve" as const, name: "存入储备金", icon: "🏦", desc: "房租不够自动补，月息2%封顶60，随时取回" },
];
const SPEC_INFO: Record<string, { id: "fees" | "insight" | "persuade" | "care"; name: string }[]> = {
  eye: [
    { id: "fees", name: "金牌定价·费+5%" },
    { id: "insight", name: "读心术·聊天省耐心" },
  ],
  talk: [
    { id: "persuade", name: "三寸不烂之舌·劝说+10%" },
    { id: "care", name: "售后管家·回访口碑+1" },
  ],
};
const SPEC_NAMES: Record<string, string> = {
  fees: "金牌定价", insight: "读心术", persuade: "三寸不烂之舌", care: "售后管家",
};

function WorldTab({
  state,
  view,
  busy,
  onSetBrand,
  onUpgradeNeighbor,
  onJoint,
  onNeighborStory,
  onTrain,
  onInvest,
  onWithdraw,
  onReadReport,
  onStartChallenge,
  onClaimChallenge,
  onFestival,
  onBlockEvent,
  onNewGamePlus,
}: {
  state: GameState;
  view: ThicknessView;
  busy: boolean;
  onSetBrand: (brand: "premium" | "volume" | "healing") => void;
  onUpgradeNeighbor: (id: "flower" | "cafe" | "book" | "photo") => void;
  onJoint: (id: "flower" | "cafe" | "book" | "photo") => void;
  onNeighborStory: (id: "flower" | "cafe" | "book" | "photo") => void;
  onTrain: (kind: "eye" | "talk", spec?: "fees" | "insight" | "persuade" | "care") => void;
  onInvest: (kind: "expand" | "training" | "charity" | "reserve", amount: 500 | 2000 | 5000) => void;
  onWithdraw: (amount: number) => void;
  onReadReport: (month: number) => void;
  onStartChallenge: (id: string) => void;
  onClaimChallenge: () => void;
  onFestival: () => void;
  onBlockEvent: (choiceIndex: number) => void;
  onNewGamePlus: () => void;
}) {
  const [investAmount, setInvestAmount] = useState<500 | 2000 | 5000>(500);
  const [confirmNg, setConfirmNg] = useState(false);
  const t = state.thickness;
  const fin = view.finance;
  return (
    <section aria-label="街区与经营厚度" className="flex flex-col gap-3">
      <div
        className="px-panel p-3"
        style={{ background: "linear-gradient(180deg,#e8f6ff,#fdf3e3)" }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-pixel text-lg font-bold">
            {view.season.icon} {view.season.name} · 老街生态
          </h2>
          {view.festival && (
            <span className="px-chip bg-[#ffe3ec] px-2 py-0.5 text-xs font-bold">
              {view.festival.icon} {view.festival.name}期间：成功率 +3%、客流更旺
            </span>
          )}
          {view.legacy.ngPlus > 0 && (
            <span className="px-chip bg-[#e8e3ff] px-2 py-0.5 text-xs font-bold">
              🌙 第 {view.legacy.ngPlus + 1} 周目 · 介绍费 +{Math.min(6, view.legacy.ngPlus * 2)}%
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-[var(--dim)]">{view.season.desc}。季节和节日会改变谁推门进店、谁更受欢迎。</p>
        <p className="mt-1 text-xs font-bold text-[var(--dim)]">
          👂 口碑传播队列 {view.referralCount} 人在路上 · 🚪 离店老客户 {view.returnPoolCount} 位可能二次进店 ·
          🌱 客户成长事件 {state.stats.growthEvents} 次 · 介绍进店 {state.stats.referralsIn} 人 · 二次进店 {state.stats.returnees} 人
        </p>
        {view.pendingBlock && (
          <div className="mt-2 border-2 border-[var(--ink)] bg-[#fff6d9] p-2.5" role="group" aria-label={`街区事件：${view.pendingBlock.title}`}>
            <p className="font-pixel font-bold">{view.pendingBlock.title}</p>
            <p className="mt-0.5 text-sm leading-snug">{view.pendingBlock.text}</p>
            <div className="mt-2 grid grid-cols-1 gap-1.5 min-[560px]:grid-cols-2">
              {view.pendingBlock.choices.map((choice, i) => (
                <button
                  key={choice}
                  type="button"
                  className="px-btn bg-white px-2 py-2 text-left text-xs font-bold leading-snug"
                  disabled={busy}
                  onClick={() => onBlockEvent(i)}
                  aria-label={`街区事件选择：${choice}`}
                >
                  {choice}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="px-panel p-3">
        <h3 className="font-pixel mb-1 font-bold">🏷️ 品牌定位（经营流派）</h3>
        <p className="mb-2 text-xs text-[var(--dim)]">
          {view.brand
            ? `当前「${BRAND_INFO.find((b) => b.id === view.brand)?.name}」。切换需 ${fmt(view.brandSwitchCost)} 金币、口碑 -2，${state.day < view.brandSwitchReadyDay ? `第 ${view.brandSwitchReadyDay} 天后才能再换` : "现在可以换"}。`
            : "还没定定位：第一次免费，定下来客群、费率和口碑打法都不一样。"}
        </p>
        <div className="grid grid-cols-1 gap-2 min-[560px]:grid-cols-3" role="group" aria-label="品牌定位三选一">
          {BRAND_INFO.map((brand) => {
            const active = view.brand === brand.id;
            const locked = !!view.brand && state.day < view.brandSwitchReadyDay;
            return (
              <button
                key={brand.id}
                type="button"
                aria-pressed={active}
                className="px-btn px-2 py-2 text-left text-xs leading-snug"
                style={{ background: active ? "#ffe3ec" : "#fff" }}
                disabled={busy || active || locked || (!!view.brand && state.coins < view.brandSwitchCost)}
                onClick={() => onSetBrand(brand.id)}
                aria-label={active ? `当前品牌定位${brand.name}` : `切换品牌定位为${brand.name}：${brand.desc}${view.brand ? `，切换费${view.brandSwitchCost}金币口碑减2` : "，首次免费"}`}
              >
                <span className="block text-sm font-bold">
                  {brand.icon} {brand.name}
                  {active ? " · 当前" : ""}
                </span>
                <span className="block text-[var(--dim)]">{brand.desc}</span>
                {!active && (
                  <span className="block font-bold text-[var(--pink-dark)]">
                    {locked
                      ? `冷却中，第 ${view.brandSwitchReadyDay} 天可换`
                      : view.brand
                        ? state.coins < view.brandSwitchCost
                          ? `切换费还差 ${fmt(view.brandSwitchCost - state.coins)}`
                          : `切换 · ${fmt(view.brandSwitchCost)}金币 · 口碑-2`
                        : "首次定定位 · 免费"}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-panel p-3">
        <h3 className="font-pixel mb-1 font-bold">🏘️ 街区邻居（合作生态）</h3>
        <p className="mb-2 text-xs text-[var(--dim)]">
          花店、咖啡馆、书店、照相馆：合作升级解锁联名活动和邻居故事，互相推荐客人；维护费每月随房租结算（每级 25 金币）。
          已办联名 {state.stats.neighborJoints} 次。
        </p>
        <div className="grid grid-cols-1 gap-2 min-[560px]:grid-cols-2">
          {view.neighbors.map((n) => {
            const id = n.id as "flower" | "cafe" | "book" | "photo";
            const jointReady = state.day >= n.jointReadyDay;
            return (
              <article key={n.id} className="border-2 border-[var(--ink)] bg-white p-2.5" aria-label={`${n.name}合作等级${n.level}`}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="font-bold">
                    {n.icon} {n.name}
                  </p>
                  <span className="px-chip bg-[#fff6d9] px-1.5 py-0.5 text-[11px] font-bold">
                    {n.level === 0 ? "未合作" : `合作 Lv.${n.level}`}
                  </span>
                  <span className="text-[11px] font-bold text-[var(--dim)]">
                    好感 {n.favor} · 推荐客人 {n.referrals} 位{n.upkeep ? ` · 维护 ${n.upkeep}/月` : ""}
                  </span>
                </div>
                <p className="mt-0.5 text-xs font-bold text-[var(--dim)]">{n.owner}</p>
                <p className="mt-0.5 text-xs leading-snug text-[var(--dim)]">{n.desc}</p>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    className="px-btn px-1.5 py-1.5 text-[11px] leading-tight"
                    style={{ background: n.level >= 3 ? "#d8f3e8" : "var(--gold)" }}
                    disabled={busy || n.level >= 3 || state.coins < n.upgradeCost}
                    onClick={() => onUpgradeNeighbor(id)}
                    aria-label={n.level >= 3 ? `${n.name}已深度联名` : `升级与${n.name}合作到${n.level + 1}级，${n.upgradeCost}金币`}
                  >
                    {n.level >= 3 ? "✓ 深度联名" : state.coins < n.upgradeCost ? `还差 ${fmt(n.upgradeCost - state.coins)}` : `${n.level === 0 ? "建立合作" : "升级合作"} · ${fmt(n.upgradeCost)}`}
                  </button>
                  <button
                    type="button"
                    className="px-btn bg-[#ffe3ec] px-1.5 py-1.5 text-[11px] leading-tight"
                    disabled={busy || n.level < 1 || !jointReady || state.coins < n.jointCost || state.slotsLeft < 1}
                    onClick={() => onJoint(id)}
                    aria-label={`与${n.name}办联名活动，${n.jointCost}金币占1时段${n.level < 1 ? "，需先建立合作" : !jointReady ? `，第${n.jointReadyDay}天可再办` : ""}`}
                  >
                    {n.level < 1 ? "联名需先合作" : !jointReady ? `联名冷却至第${n.jointReadyDay}天` : state.slotsLeft < 1 ? "时段不够" : `办联名 · ${n.jointCost}金币`}
                  </button>
                  <button
                    type="button"
                    className="px-btn bg-[#e8e3ff] px-1.5 py-1.5 text-[11px] leading-tight"
                    disabled={busy || n.storyStage >= 3 || n.level < n.storyStage + 1 || state.slotsLeft < 1}
                    onClick={() => onNeighborStory(id)}
                    aria-label={`${n.nextStory}，占1时段`}
                  >
                    {n.storyStage >= 3 ? "✓ 故事听完" : n.level < n.storyStage + 1 ? `故事需合作Lv.${n.storyStage + 1}` : `听故事 ${n.storyStage + 1}/3 · 1时段`}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      <div className="px-panel p-3">
        <h3 className="font-pixel mb-1 font-bold">🎓 员工成长与专长</h3>
        <p className="mb-2 text-xs text-[var(--dim)]">
          撮合、回访、聊天都涨经验；阿珍每级介绍费 +1%，大刘每级成功率 +0.5%（封顶 Lv.5）。培训涨经验并可选专长。
        </p>
        <div className="grid grid-cols-1 gap-2 min-[560px]:grid-cols-2">
          {view.staffGrowth.map((sg) => {
            const kind = sg.kind as "eye" | "talk";
            return (
              <div key={sg.kind} className="border-2 border-[var(--ink)] bg-white p-2.5">
                <p className="font-bold">
                  {sg.name} · Lv.{sg.level}
                  {sg.spec ? ` · 专长「${SPEC_NAMES[sg.spec] ?? sg.spec}」` : ""}
                </p>
                <p className="mt-0.5 text-xs text-[var(--dim)]">
                  {sg.hired
                    ? `经验 ${sg.xp}${sg.level < 5 ? ` / ${sg.nextXp} 升 Lv.${sg.level + 1}` : "（满级）"}`
                    : "还没聘请，去经营页聘请后才能培养"}
                </p>
                {sg.hired && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className="px-btn bg-[var(--gold)] px-2 py-1.5 text-xs"
                      disabled={busy || state.coins < sg.trainCost || (sg.level >= 5 && !!sg.spec)}
                      onClick={() => onTrain(kind)}
                      aria-label={`送${sg.name}培训，${sg.trainCost}金币经验加60`}
                    >
                      {sg.level >= 5 && sg.spec ? "✓ 满级专长" : state.coins < sg.trainCost ? `培训还差 ${fmt(sg.trainCost - state.coins)}` : `培训 · ${fmt(sg.trainCost)}金币`}
                    </button>
                    {(SPEC_INFO[sg.kind] ?? []).map((spec) => (
                      <button
                        key={spec.id}
                        type="button"
                        aria-pressed={sg.spec === spec.id}
                        className="px-btn px-2 py-1.5 text-xs"
                        style={{ background: sg.spec === spec.id ? "#d8f3e8" : "#fff" }}
                        disabled={busy || sg.spec === spec.id || state.coins < sg.trainCost}
                        onClick={() => onTrain(kind, spec.id)}
                        aria-label={`培训${sg.name}并选专长${spec.name}，${sg.trainCost}金币`}
                      >
                        {spec.name}
                        {sg.spec === spec.id ? " ✓" : ""}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="px-panel p-3">
        <h3 className="font-pixel mb-1 font-bold">🧾 财务厚度（月报 · 现金流 · 投资）</h3>
        <div className="flex flex-wrap gap-1.5 text-xs font-bold">
          <span className="px-chip bg-[#d8f3e8] px-2 py-1">本月到账 {fmt(fin.monthIncome)}</span>
          <span className="px-chip bg-[#ffe0e0] px-2 py-1">本月支出 {fmt(fin.monthExpense)}</span>
          <span className="px-chip bg-white px-2 py-1">
            本月撮合 {fin.monthSuccesses} 成 / {fin.monthFailures} 败
          </span>
          <span className="px-chip bg-[#fff6d9] px-2 py-1">🏦 储备金 {fmt(fin.reserve)}</span>
          <span className="px-chip bg-white px-2 py-1">
            第 {fin.nextRentDay} 天支出 {fmt(fin.nextRentDue)}（房租+工资+维护）
          </span>
        </div>
        {fin.cashWarning && (
          <p className="mt-2 border-[1.5px] border-[var(--ink)] bg-[#fff6d9] px-2 py-1.5 text-xs font-bold" role="status">
            {fin.cashWarning}
          </p>
        )}
        {t.finance.investments.length > 0 && (
          <p className="mt-2 text-xs font-bold text-[var(--dim)]">
            运作中投资：
            {t.finance.investments
              .map((i) => `${INVEST_INFO.find((x) => x.id === i.kind)?.name ?? i.kind} ${fmt(i.amount)}（第 ${i.readyDay} 天结算）`)
              .join("；")}
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="投资金额">
          <span className="text-xs font-bold">投资金额</span>
          {([500, 2000, 5000] as const).map((amount) => (
            <button
              key={amount}
              type="button"
              aria-pressed={investAmount === amount}
              className="px-btn px-2 py-1 text-xs"
              style={{ background: investAmount === amount ? "#ffe3ec" : "#fff" }}
              onClick={() => setInvestAmount(amount)}
            >
              {fmt(amount)}金币
            </button>
          ))}
          {fin.reserve > 0 && (
            <button
              type="button"
              className="px-btn bg-white px-2 py-1 text-xs"
              disabled={busy}
              onClick={() => onWithdraw(fin.reserve)}
              aria-label={`取回全部储备金${fin.reserve}金币`}
            >
              取回储备 {fmt(fin.reserve)}
            </button>
          )}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {INVEST_INFO.map((inv) => {
            const active = inv.id !== "reserve" && t.finance.investments.some((i) => i.kind === inv.id);
            return (
              <button
                key={inv.id}
                type="button"
                className="px-btn px-2 py-2 text-left text-xs leading-snug"
                style={{ background: active ? "#d8f3e8" : "#fff" }}
                disabled={busy || active || state.coins < investAmount}
                onClick={() => onInvest(inv.id, investAmount)}
                aria-label={`${inv.name}投资${investAmount}金币：${inv.desc}${active ? "，已有一笔运作中" : ""}`}
              >
                <span className="block text-sm font-bold">
                  {inv.icon} {inv.name}
                  {active ? " · 运作中" : ""}
                </span>
                <span className="block text-[var(--dim)]">{inv.desc}</span>
                <span className="block font-bold text-[var(--pink-dark)]">
                  {active ? "等到期结算" : state.coins < investAmount ? `金币还差 ${fmt(investAmount - state.coins)}` : `投入 ${fmt(investAmount)}`}
                </span>
              </button>
            );
          })}
        </div>
        {t.finance.reports.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-bold">
              月度经营报表{fin.unreadReports > 0 ? `（${fin.unreadReports} 份未读）` : ""}
            </p>
            <ul className="mt-1 flex flex-col gap-1.5">
              {t.finance.reports.slice(0, 6).map((r) => (
                <li
                  key={r.month}
                  className="fine-tile flex flex-wrap items-center gap-x-2 gap-y-1 border-[1.5px] border-[var(--ink)] px-2.5 py-1.5 text-xs"
                  style={{ background: r.read ? "#fff" : "#fff6d9" }}
                >
                  <b>第 {r.month} 月</b>
                  <span>
                    到账 {fmt(r.income)} · 支出 {fmt(r.expense)} · 净{r.net >= 0 ? "赚" : "亏"} {fmt(Math.abs(r.net))} · 撮合 {r.successes} 成
                  </span>
                  <button
                    type="button"
                    className="px-btn ml-auto bg-white px-2 py-1 text-[11px]"
                    disabled={busy}
                    onClick={() => onReadReport(r.month)}
                    aria-label={`打开第${r.month}月经营报表`}
                  >
                    {r.read ? "再看一遍" : "打开月报"}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="px-panel p-3">
        <h3 className="font-pixel mb-1 font-bold">🏆 挑战目标（限时 · 困难条件）</h3>
        <p className="mb-2 text-xs text-[var(--dim)]">同时只能接一个，过期无惩罚；完成得金币、口碑和专属称号。已完成 {state.stats.challengesDone} 个。</p>
        <div className="grid grid-cols-1 gap-2 min-[560px]:grid-cols-2">
          {view.challenges.map((c) => (
            <div
              key={c.id}
              className="border-2 border-[var(--ink)] p-2.5"
              style={{ background: c.state === "done" ? "#d8f3e8" : c.state === "claimable" ? "#fff6d9" : "#fff", opacity: c.state === "locked" ? 0.62 : 1 }}
            >
              <p className="font-bold">
                {c.icon} {c.name}
                {c.state === "done" ? " ✓ 已完成" : ""}
              </p>
              <p className="mt-0.5 text-xs text-[var(--dim)]">
                {c.desc} · 奖励 {fmt(c.rewardCoins)} 金币 + 口碑 {c.rewardRep}
              </p>
              {(c.state === "active" || c.state === "claimable") && (
                <p className="mt-1 text-xs font-bold text-[var(--pink-dark)]">
                  进度 {fmt(Math.min(c.progress, c.target))}/{fmt(c.target)} · 截止第 {c.deadlineDay} 天（还剩 {Math.max(0, c.deadlineDay - state.day)} 天）
                </p>
              )}
              {c.state === "available" && (
                <button
                  type="button"
                  className="px-btn mt-2 bg-[var(--pink)] px-3 py-1.5 text-sm text-white"
                  disabled={busy}
                  onClick={() => onStartChallenge(c.id)}
                  aria-label={`接下挑战${c.name}：${c.desc}`}
                >
                  接下挑战（{c.days}天）
                </button>
              )}
              {c.state === "claimable" && (
                <button
                  type="button"
                  className="px-btn mt-2 bg-[var(--gold)] px-3 py-1.5 text-sm"
                  disabled={busy}
                  onClick={onClaimChallenge}
                  aria-label={`领取挑战${c.name}奖励${c.rewardCoins}金币口碑${c.rewardRep}`}
                >
                  🎁 领取奖励 {fmt(c.rewardCoins)}金币
                </button>
              )}
              {c.state === "locked" && <p className="mt-1 text-xs font-bold text-[var(--dim)]">先完成进行中的挑战</p>}
            </div>
          ))}
        </div>
      </div>

      <div className="px-panel p-3">
        <h3 className="font-pixel mb-1 font-bold">🎆 年度盛典与年终报告</h3>
        <p className="text-sm text-[var(--dim)]">
          第 {view.annual.year} 年进行中：本年已撮合 {view.annual.yearSuccesses} 对，距年终 {view.annual.daysLeft} 天。
          年终出报告并评选（6 对新锐 / 12 对人气 / 20 对年度金牌），之后可办年度盛典。
        </p>
        {t.annual.reports.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1.5">
            {t.annual.reports.slice(0, 4).map((r) => (
              <li key={r.year} className="fine-tile border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 text-xs">
                <b>第 {r.year} 年年终报告</b>：撮合 {r.successes} 对 · 结婚 {r.married} 对 · 评级「{r.grade}」
                {r.title ? ` · ${r.title}` : ""} · {r.festivalHeld ? "盛典已办 ✓" : "盛典未办"}
              </li>
            ))}
          </ul>
        )}
        {view.annual.festivalYear > 0 && (
          <button
            type="button"
            className="px-btn mt-2 bg-[var(--pink)] px-4 py-2 text-sm text-white"
            disabled={busy || state.coins < view.annual.festivalCost || state.slotsLeft < 2}
            onClick={onFestival}
            aria-label={`办第${view.annual.festivalYear}年年度盛典，300金币占2时段`}
          >
            {state.slotsLeft < 2
              ? "时段不够（需 2 个）"
              : state.coins < view.annual.festivalCost
                ? `盛典还差 ${fmt(view.annual.festivalCost - state.coins)} 金币`
                : `🎆 办第 ${view.annual.festivalYear} 年年度盛典 · 300金币+2时段`}
          </button>
        )}
      </div>

      <div className="px-panel p-3">
        <h3 className="font-pixel mb-1 font-bold">🌙 传承评价与新周目+</h3>
        <p className="text-sm">
          当前传承评级 <b>「{view.legacy.grade}」</b>（传承分 {fmt(view.legacy.score)}：撮合、结婚、宝宝、口碑、等级、图鉴、挑战、捐赠综合）。
        </p>
        <p className="mt-1 text-xs text-[var(--dim)]">{view.legacy.hint}。已办盛典 {state.stats.festivalsHeld} 次 · 街区事件 {state.stats.blockEvents} 次。</p>
        {view.legacy.eligible &&
          (confirmNg ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold">开启新周目+？店面、金币、客户重置，图鉴/称号/信件保留。</p>
              <button
                type="button"
                className="px-btn bg-[var(--pink)] px-3 py-1.5 text-sm text-white"
                disabled={busy}
                onClick={() => {
                  setConfirmNg(false);
                  onNewGamePlus();
                }}
              >
                确定开启新周目+
              </button>
              <button type="button" className="px-btn bg-white px-3 py-1.5 text-sm" onClick={() => setConfirmNg(false)}>
                再想想
              </button>
            </div>
          ) : (
            <button type="button" className="px-btn mt-2 bg-[#e8e3ff] px-3 py-1.5 text-sm" disabled={busy} onClick={() => setConfirmNg(true)}>
              🌙 开启新周目+（保留图鉴称号）
            </button>
          ))}
      </div>
    </section>
  );
}

function LogTab({ state }: { state: GameState }) {
  const s = state.stats;
  const achievements = achievementsOf(state);
  const [logShown, setLogShown] = useState(30);
  const statItems: [string, string][] = [
    ["介绍尝试", fmt(s.attempts)],
    ["牵线成功", fmt(s.successes)],
    ["成功率", s.attempts > 0 ? `${Math.round((s.successes / s.attempts) * 100)}%` : "—"],
    ["没看对眼", fmt(s.failures)],
    ["已结婚", fmt(s.married)],
    ["迎来宝宝", fmt(s.babies)],
    ["已分手", fmt(s.breakups)],
    ["回访次数", fmt(s.followups)],
    ["累计收入", fmt(s.earned)],
    ["公益捐赠", fmt(s.donated)],
    ["聊天打听", fmt(s.chats)],
    ["耐心耗尽离店", fmt(s.clientsLeft)],
    ["约会策划", fmt(s.datesPlanned)],
    ["劝和成功", fmt(s.quarrelsResolved)],
    ["活动日", fmt(s.eventsHeld)],
    ["铁子结拜", fmt(s.buddies)],
    ["二代上门", fmt(s.secondGen)],
    ["目标达成", fmt(s.goalsDone)],
    ["技能使用", fmt(s.skillsUsed)],
    ["委托谈判", fmt(s.negotiations)],
    ["约会补救", fmt(s.rescues)],
    ["失败补救", fmt(s.remedies)],
    ["连营天数", fmt(state.opening.streak)],
    ["最高连胜", fmt(state.combo.best)],
    ["抽签次数", fmt(s.signsDrawn)],
    ["信件收藏", fmt(s.lettersReceived)],
    ["周年祝福", fmt(s.blessings)],
    ["剧情进度", `${s.storyChoices}/9`],
    ["离线招客", fmt(s.offlineEarned)],
    ["周期目标", fmt(s.periodClaims)],
    ["听故事", fmt(s.storiesHeard)],
    ["解心结", fmt(s.knotsResolved)],
    ["情侣章节", fmt(s.coupleChapters)],
    ["主线章节", `${state.mainline.done.length}/6`],
  ];
  return (
    <section aria-label="记录与成就" className="flex flex-col gap-3">
      <div className="px-panel p-3">
        <h2 className="font-pixel mb-2 font-bold">📊 红娘战绩</h2>
        <div className="grid grid-cols-4 gap-2">
          {statItems.map(([label, value]) => (
            <div key={label} className="fine-tile border-[1.5px] border-[var(--ink)] bg-white px-1 py-2 text-center">
              <p className="font-pixel text-lg font-bold leading-none">{value}</p>
              <p className="mt-1 text-[10px] font-bold text-[var(--dim)]">{label}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="px-panel p-3">
        <h2 className="font-pixel mb-2 font-bold">🏆 成就（{achievements.filter((a) => a.done).length}/{achievements.length}）</h2>
        <ul className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
          {achievements.map((a) => (
            <li
              key={a.label}
              className="flex items-center gap-2 border-2 border-[var(--ink)] px-2 py-1.5 text-sm"
              style={{ background: a.done ? "#fff6d9" : "#fff", opacity: a.done ? 1 : 0.55 }}
            >
              <span aria-hidden>{a.done ? "🏅" : "🔒"}</span>
              <span className="min-w-0 flex-1">
                <b>{a.label}</b>
                <span className="block text-[11px] text-[var(--dim)]">{a.hint}</span>
                {!a.done && a.cur !== undefined && a.target !== undefined && (
                  <span className="mt-1 flex items-center gap-1.5">
                    <span className="h-2 flex-1 overflow-hidden rounded-full border-[1.5px] border-[var(--ink)] bg-white shadow-[inset_0_1px_3px_rgba(90,50,70,0.18)]" role="img" aria-label={`${a.label}进度${a.cur}/${a.target}`}>
                      <span className="px-bar block h-full bg-[var(--gold)] transition-[width] duration-500" style={{ width: `${Math.min(100, (a.cur / a.target) * 100)}%` }} />
                    </span>
                    <span className="shrink-0 text-[10px] font-bold text-[var(--dim)]">{Math.min(a.cur, a.target)}/{a.target}</span>
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="px-panel p-3">
        <h2 className="font-pixel mb-2 font-bold">📜 店里大事记</h2>
        {state.log.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">还没有记录——撮合第一对、处理第一个事件后，这里会记下店里的大事。</p>
        ) : (
          <>
            <ul className="flex flex-col gap-1.5">
              {state.log.slice(0, logShown).map((entry) => (
                <li key={entry.id} className="flex gap-2 text-sm leading-relaxed">
                  <span className="shrink-0 text-xs font-bold text-[var(--dim)]">第{entry.day}天</span>
                  <span>{entry.text}</span>
                </li>
              ))}
            </ul>
            {state.log.length > logShown && (
              <button
                type="button"
                className="px-btn mt-2 w-full bg-white px-3 py-1.5 text-sm"
                onClick={() => setLogShown((n) => n + 30)}
              >
                显示更早的记录（还有 {state.log.length - logShown} 条）
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
