// Sidebar matchmaking game engine — a compact, complete loop:
// clients wander in, you chat to learn what they hide, tie the red
// thread between two of them, earn coins/reputation, upgrade the
// shop, and follow couples at 1 month / 6 months / 1 year.
// Same-sex picks secretly score 义气 (buddy chemistry) as an easter
// egg; the main line stays male-female romance.

export type Gender = "f" | "m";
export type ViewMode = "mini" | "side" | "wide";
export type BrandKind = "warm" | "elite" | "swift";
export type NeighborId = "florist" | "cafe" | "bookstore";

export interface ClientStory {
  title: string; // archetype title, e.g. 异乡打拼的人
  origin: string; // 第一章 · 来历
  knot: string; // 第二章 · 心结 (explains the secret / 雷区)
  wish: string; // 第三章 · 愿望 (names the venue they dream of)
  knotDim: string; // compatibility dimension the knot is sensitive to
  wishVenue: string; // venue id that fulfils the wish (+success when known)
}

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
  // story pack (optional in old saves; normalizeState backfills)
  story: ClientStory;
  storyUnlocked: number; // chapters dug up: 0..3 （来历/心结/愿望）
  hasStoryEvent: boolean; // some clients' knot surfaces as a choice event
  storyEventDone: boolean;
  storyAttempted: boolean; // has been introduced at least once (opens 愿望）
  // thickness pack: growth + where they came from
  interactions: number; // talks + story digs + introduction attempts
  visits: number; // times they have walked into the shop (老客回流 counts up)
  source: string | null; // 邻居推荐 / 老客回流 tag, null = walked in alone
  growthNote: string | null; // how they changed since last time
  growthLevel: number; // long-stay growth milestones already applied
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
  storyLine: string; // how their two backstories met (album + follow-ups)
  // snapshots so a broken couple's member can return as an old client
  aSnapshot?: Client;
  bSnapshot?: Client;
}

export interface Neighbor {
  id: NeighborId;
  level: number; // cooperation level 0..3
  referrals: number; // clients they have sent over
  earned: number; // co-branding coins they helped earn （花店分成 etc.)
}

export interface Alumni {
  client: Client;
  leftDay: number;
  returnDay: number;
  reason: string; // why they left / why they may come back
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
  label: string; // 第 1 月（第 1–30 天）
  day: number; // day the report landed
  matched: number;
  failed: number;
  buddies: number;
  chats: number;
  stories: number;
  arrivals: number;
  left: number;
  returned: number;
  feeIncome: number; // introduction fees earned in the period
  coinsDelta: number; // net coin change (after rent, costs, bonuses)
  repDelta: number;
  rating: "S" | "A" | "B" | "C";
  title: string;
  suggestion: string;
  bonus: number; // 街区口碑奖金 already paid
}

export interface AnnualReport {
  id: string;
  label: string; // 第 1 年（360 天）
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
  title: string; // 年度称号
  summary: string;
  bonus: number;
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
  chapter: string; // 来历 / 心结 / 愿望 / 牵线 / 回访
  title: string;
  text: string;
}

export interface StoryEvent {
  clientId: string;
  title: string;
  body: string;
  choices: { label: string; hint: string }[];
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
  storyBook: StoryBookEntry[];
  storyEvent: StoryEvent | null;
  // thickness pack (optional in old saves; normalizeState fills defaults)
  brand: BrandKind | null; // 品牌定位三选一， null = not chosen yet
  brandSinceDay: number;
  neighbors: Neighbor[]; // 街区邻居合作： 花店 / 咖啡馆 / 书店
  pendingReferrals: NeighborId[]; // guaranteed referred arrivals queued
  alumni: Alumni[]; // departed clients who may return grown
  monthBase: PeriodBase;
  yearBase: PeriodBase;
  periodArrivals: number;
  periodLeft: number;
  periodReturned: number;
  monthlyReports: MonthlyReport[];
  annualReports: AnnualReport[];
  stats: { matched: number; failed: number; earned: number; chats: number; buddies: number; stories: number };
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
  wishVenues: { name: string; venueId: string; venueName: string }[]; // known wishes only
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

// 品牌定位三选一： every 流派 is a real trade-off, not a pure buff.
// First choice is free; rebranding later costs coins (see chooseBrand).
export const BRANDS: { id: BrandKind; name: string; icon: string; pros: string; cons: string }[] = [
  { id: "warm", name: "温情小店", icon: "🌸", pros: "介绍成功率 +4%，聊天深挖信任 +2，回访更稳", cons: "介绍费 −10%" },
  { id: "elite", name: "高端会馆", icon: "👑", pros: "介绍费 +25%，VIP 客人更常登门", cons: "周租金 +60，新客耐心 −2 天" },
  { id: "swift", name: "高效红娘", icon: "⚡", pros: "每天多 1 个时段（共 5 个）", cons: "介绍成功率 −5%，聊天深挖信任 −2" },
];

export const REBRAND_COST = 300;

// 街区邻居合作： pay coins + a time slot to deepen cooperation (max Lv3).
// Each neighbour also sends referred clients who arrive trusting you more.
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

// ---------- backstories ----------
// Every client carries a three-chapter 小传： 来历 (where they come from),
// 心结 (the knot that explains their 雷区/真心话）, 愿望 (what they quietly
// hope for, tied to a date venue). Templates slot in the client's real
// job / hobby / personality / secret so the story stays self-consistent.

interface StoryTemplate {
  title: string;
  knotDim: string;
  matureOk?: boolean;
  origin: string;
  knot: string;
  wish: string;
  eventTitle: string;
  eventBody: string;
  mines: number[]; // indices into MINES that this knot plausibly causes
  hearts: number[]; // indices into HEARTS
}

const STORY_TEMPLATES: StoryTemplate[] = [
  {
    title: "异乡打拼的人", knotDim: "性格", matureOk: true,
    origin: "{name}是外地来的，做{job}这行已经好些年。出租屋的窗台上养着一盆绿植，是这座城市里最像「家」的东西；周末靠{hobby}给自己充电。",
    knot: "一个人在异乡久了，什么事都习惯自己扛。不是不想依靠谁，是怕一开口就成了别人的负担。",
    wish: "想找个能一起把日子过出烟火气的人，下班有人等，冰箱里有两个人份的菜。",
    eventTitle: "房东要涨租", eventBody: "{name}刚收到房东涨租的消息，坐在店里发呆，说实在不行就搬去更远的地方——那样来店里就不方便了。",
    mines: [2, 0], hearts: [5, 2],
  },
  {
    title: "错过青梅竹马的人", knotDim: "缘分",
    origin: "{name}（{job}）心里有个从小一起长大的人，毕业那年一个去了外地，话到嘴边又咽了回去。后来各自忙碌，只剩节日里一句客气的问候。",
    knot: "总拿新人跟记忆里那个人比，比着比着就把人比没了。其实放不下的不是那个人，是没说出口的遗憾。",
    wish: "想认真开始一次，不再把喜欢藏着掖着，遇到了就大大方方说出口。",
    eventTitle: "老同学聚会", eventBody: "{name}收到老同学聚会邀请，那个人也会去。来店里问你：去，还是不去？",
    mines: [3, 5], hearts: [4, 0],
  },
  {
    title: "工作狂的软肋", knotDim: "爱好", matureOk: true,
    origin: "{name}做{job}，是同事眼里出了名的拼命三郎，手机相册里全是工作截图。难得的休息，全给了{hobby}。",
    knot: "忙成了习惯，也成了借口。怕停下来才发现，身边连个分享好消息的人都没有。",
    wish: "想找个能把自己从工作里「捞」出来的人，周末一起虚度时光也不心慌。",
    eventTitle: "项目上线前夜", eventBody: "{name}连续加班一周，顶着黑眼圈来店里，说再这样下去，相亲都要排进项目表里了。",
    mines: [4, 0], hearts: [5, 1],
  },
  {
    title: "照顾家人的人", knotDim: "条件", matureOk: true,
    origin: "{name}（{job}）这几年一边工作一边照顾家里，自己的事一拖再拖。街坊都说这孩子孝顺，就是没人问过累不累。",
    knot: "习惯了先顾所有人，最后才轮到自己。怕谈了恋爱，又多一份亏欠。",
    wish: "想找个懂体谅的人，不用多轰烈，能分担一点、陪伴一点就好。",
    eventTitle: "家人住院", eventBody: "{name}家里人住了院，医院和单位两头跑，还惦记着跟你道歉，说最近没法好好相亲了。",
    mines: [0, 1], hearts: [0, 5],
  },
  {
    title: "被前任伤过的人", knotDim: "性格",
    origin: "{name}（{job}）上一段感情谈了很久，认真到把未来都规划好了，最后还是散了。分开后靠{hobby}慢慢把自己拼回来。",
    knot: "不是不相信爱情，是怕重蹈覆辙。对方稍微冷淡一点，心里就开始打鼓。",
    wish: "想要一份安安稳稳的感情，不用猜、不用试，喜欢就明明白白。",
    eventTitle: "前任发来消息", eventBody: "{name}的前任突然发来消息说想聊聊。来店里坐了半天，问你：回，还是不回？",
    mines: [3, 5], hearts: [0, 4],
  },
  {
    title: "慢热社恐星人", knotDim: "性格",
    origin: "{name}（{job}）是典型的慢热，熟人面前话多，陌生人面前能把天聊死。{personality}的外表下，其实观察力特别细。",
    knot: "怕被嫌弃无趣，所以先把自己藏起来。相亲对这样的人来说，每次都是硬着头皮上场。",
    wish: "想找个有耐心的人，愿意等自己慢慢打开话匣子，聊到打烊也不嫌烦。",
    eventTitle: "相亲恐惧发作", eventBody: "{name}说一想到要和陌生人面对面就手心出汗，问你能不能先在店里「排练」一下。",
    mines: [5, 1], hearts: [3, 5],
  },
  {
    title: "向往远方的人", knotDim: "爱好",
    origin: "{name}（{job}）的抽屉里有一张手绘地图，标满了想去的地方。{hobby}是日常，远方是念想，日子过得比同龄人野一点。",
    knot: "怕被柴米油盐磨平了棱角，也怕自己的不安分吓跑想安稳的人。",
    wish: "想找个能一起看世界的人，不一定说走就走，但心里得有同一片远方。",
    eventTitle: "年假批下来了", eventBody: "{name}的年假批了，兴奋地来店里分享路线图，又有点失落：要是有人一起去就好了。",
    mines: [2, 4], hearts: [5, 0],
  },
  {
    title: "被店猫收编的人", knotDim: "缘分", matureOk: true,
    origin: "{name}（{job}）第一次进店就被店猫缠上了，从此三天两头来「顺路」坐坐。{personality}的人，对小动物却一点抵抗力都没有。",
    knot: "对人慢热，对猫毫无保留。说到底，是怕真心换不来真心。",
    wish: "想找个同样心软的人，以后家里有猫、有热饭、有人等门。",
    eventTitle: "捡到一只小猫", eventBody: "{name}在楼下捡到一只小奶猫，抱来店里问你：养，还是帮它找个家？",
    mines: [1, 5], hearts: [3, 5],
  },
  {
    title: "梦想没熄火的人", knotDim: "条件",
    origin: "{name}现在做{job}，但心里一直有个没实现的梦，业余时间全扑在{hobby}和学习上。身边人劝过放弃，嘴上应着，心里没松口。",
    knot: "怕另一半嫌自己不切实际，所以一谈到未来就先自我否定。",
    wish: "想找个愿意听自己聊梦想的人，哪怕最后没成，也陪着试过。",
    eventTitle: "梦想的机会来了", eventBody: "{name}等了很久的机会终于有了眉目，又怕投入太多影响生活，来店里想听听你的看法。",
    mines: [4, 0], hearts: [4, 1],
  },
  {
    title: "被催婚包围的人", knotDim: "年龄",
    origin: "{name}（{job}）每次回家，饭桌话题绕不过「什么时候带一个回来」。亲戚介绍的相亲排成了队，越相越麻木。",
    knot: "怕为了交差随便凑合，也怕辜负家人的期待。夹在中间，最难受。",
    wish: "想自己选一次，选一个真心喜欢的人，理直气壮地带回家。",
    eventTitle: "妈妈又安排了相亲", eventBody: "{name}的妈妈又安排了一场相亲，推不掉。来店里叹气：这日子什么时候是个头？",
    mines: [0, 5], hearts: [0, 2],
  },
  {
    title: "回到旧城的人", knotDim: "年龄", matureOk: true,
    origin: "{name}（{job}）在大城市漂了几年，又回到了这座小城。老街还是老街，朋友却各奔东西，周末靠{hobby}打发时间。",
    knot: "回来是想安定，可安定下来才发现，身边连个说话的人都少了。",
    wish: "想在这座城里扎下根，和一个人把平淡日子过出滋味。",
    eventTitle: "老朋友要离开了", eventBody: "{name}在本地最后一个老朋友也要搬去外地了，来店里坐着，说这座城越来越安静了。",
    mines: [2, 0], hearts: [2, 0],
  },
  {
    title: "重新出发的人", knotDim: "身高", matureOk: true,
    origin: "{name}（{job}）前两年经历了低谷，靠{hobby}和咬牙坚持一点点爬出来。现在的{personality}，是摔过跤之后长出来的铠甲。",
    knot: "怕别人看到自己狼狈的过去，所以总是先把最好的一面端出来，累得很。",
    wish: "想找个能接住真实自己的人，开心一起笑，低落也不用躲。",
    eventTitle: "低谷的纪念日", eventBody: "{name}说今天是某个「纪念日」，不想一个人待着，来店里坐坐，聊聊也好。",
    mines: [5, 4], hearts: [1, 5],
  },
];

const WISH_VENUE_CLAUSES: Record<string, string> = {
  cafe: "最想和对的人在咖啡馆靠窗的位置，把话慢慢说完。",
  park: "最想和对的人去公园野餐，躺在草地上看云，什么都不用赶。",
  escape: "最想找个敢陪自己进密室的人，害怕的时候有人在身边壮胆。",
  corner: "最想在相亲角的人来人往里，一眼认出那个对的人——自己选的，才算数。",
};

function fillStory(template: string, c: { name: string; job: string; hobby: string; personality: string }): string {
  return template
    .replaceAll("{name}", c.name)
    .replaceAll("{job}", c.job)
    .replaceAll("{hobby}", c.hobby)
    .replaceAll("{personality}", c.personality);
}

function storyTemplateFor(name: string, job: string, age: number): StoryTemplate {
  const pool = age >= 42 ? STORY_TEMPLATES.filter((t) => t.matureOk) : STORY_TEMPLATES;
  return pool[hashStr(`${name}|${job}`) % pool.length] ?? STORY_TEMPLATES[0]!;
}

/** Secret chosen to match the client's backstory, so the knot explains it. */
export function pickStorySecret(name: string, job: string, age: number, secretKind: "mine" | "heart"): string {
  const tpl = storyTemplateFor(name, job, age);
  const indices = secretKind === "mine" ? tpl.mines : tpl.hearts;
  const list = secretKind === "mine" ? MINES : HEARTS;
  const idx = indices[hashStr(`${name}|secret`) % indices.length] ?? 0;
  return list[idx] ?? list[0]!;
}

export function makeStory(c: {
  name: string; age: number; job: string; hobbies: string[]; personality: string;
  secret: string; secretKind: "mine" | "heart";
}): ClientStory {
  const tpl = storyTemplateFor(c.name, c.job, c.age);
  const slots = { name: c.name, job: c.job, hobby: c.hobbies[0] ?? "发呆", personality: c.personality };
  const venueIds = ["cafe", "park", "escape", "cafe", "park", "corner"];
  const wishVenue = venueIds[hashStr(`${c.name}|wish`) % venueIds.length] ?? "cafe";
  const secretClause = c.secretKind === "mine"
    ? `所以才有了那个雷区：${c.name}${c.secret}。`
    : `所以心里一直藏着一句话：${c.name}${c.secret}。`;
  return {
    title: tpl.title,
    origin: fillStory(tpl.origin, slots),
    knot: `${fillStory(tpl.knot, slots)}${secretClause}`,
    wish: `${fillStory(tpl.wish, slots)}${WISH_VENUE_CLAUSES[wishVenue] ?? ""}`,
    knotDim: tpl.knotDim,
    wishVenue,
  };
}

function storyEventFor(c: Client): StoryEvent {
  const tpl = STORY_TEMPLATES.find((t) => t.title === c.story.title) ?? STORY_TEMPLATES[0]!;
  const slots = { name: c.name, job: c.job, hobby: c.hobbies[0] ?? "发呆", personality: c.personality };
  return {
    clientId: c.id,
    title: `📖 ${c.name}的心结 · ${tpl.eventTitle}`,
    body: fillStory(tpl.eventBody, slots),
    choices: [
      { label: "用心帮一把", hint: "花 40 金币请客开导，信任 +12，耐心 +3，口碑 +2" },
      { label: "陪着聊聊", hint: "不花钱，信任 +6，耐心 +1" },
    ],
  };
}

export const STORY_CHAPTERS = ["来历", "心结", "愿望"];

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
  const job = pick(g === "f" ? JOBS_F : JOBS_M);
  const personality = pick(PERSONALITIES);
  const secret = pickStorySecret(name, job, age, secretKind);
  state.seq += 1;
  return {
    id: `c${state.seq}`,
    name,
    gender: g,
    age,
    job,
    income,
    height,
    personality,
    hobbies,
    // 高端会馆的客人更挑剔、更没耐心
    patience: Math.max(4, ri(6, 14) - (state.brand === "elite" ? 2 : 0)),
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
    secret,
    secretKind,
    wingman: 0,
    failDim: null,
    arrivedDay: state.day,
    buddyDone: false,
    story: makeStory({ name, age, job, hobbies, personality, secret, secretKind }),
    storyUnlocked: 0,
    hasStoryEvent: hashStr(`${name}|event`) % 5 < 3,
    storyEventDone: false,
    storyAttempted: false,
    interactions: 0,
    visits: 1,
    source: null,
    growthNote: null,
    growthLevel: 0,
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
  const vip = Math.random() < (state.reputation >= 60 ? 0.3 : 0.15) + (state.brand === "elite" ? 0.15 : 0);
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

function addStoryBook(state: GameState, name: string, portrait: string, chapter: string, title: string, text: string): void {
  state.seq += 1;
  state.storyBook.unshift({ id: `s${state.seq}`, day: state.day, name, portrait, chapter, title, text });
  state.storyBook = state.storyBook.slice(0, 80);
}

function periodBase(state: GameState): PeriodBase {
  return {
    day: state.day,
    coins: state.coins,
    reputation: state.reputation,
    matched: state.stats.matched,
    failed: state.stats.failed,
    buddies: state.stats.buddies,
    chats: state.stats.chats,
    stories: state.stats.stories,
    earned: state.stats.earned,
  };
}

function freshNeighbors(): Neighbor[] {
  return NEIGHBOR_DEFS.map((d) => ({ id: d.id, level: 0, referrals: 0, earned: 0 }));
}

/** Monthly report for the 30-day period that just ended; pays a small
 *  街区口碑奖金 for strong months. Called when a new period begins. */
function generateMonthlyReport(state: GameState, notes: string[]): void {
  const base = state.monthBase;
  const monthNo = Math.max(1, Math.floor((state.day - 1) / 30));
  const matched = state.stats.matched - base.matched;
  const failed = state.stats.failed - base.failed;
  const buddies = state.stats.buddies - base.buddies;
  const chats = state.stats.chats - base.chats;
  const stories = state.stats.stories - base.stories;
  const feeIncome = state.stats.earned - base.earned;
  const coinsDelta = state.coins - base.coins;
  const repDelta = state.reputation - base.reputation;
  const score = matched * 18 + buddies * 6 + stories * 2 + repDelta * 1.5 + Math.max(0, coinsDelta) / 40 - failed * 4;
  const rating: MonthlyReport["rating"] = score >= 90 ? "S" : score >= 60 ? "A" : score >= 35 ? "B" : "C";
  const bonus = rating === "S" ? 200 : rating === "A" ? 120 : rating === "B" ? 60 : 0;
  const title = rating === "S" ? "红线牵满街" : rating === "A" ? "街坊都夸的红娘" : rating === "B" ? "稳扎稳打" : "刚起步，慢慢来";
  const suggestion = matched === 0
    ? "这个月还没牵成一对：先聊天打听摸清底细，再挑契合高的组合。"
    : failed > matched
      ? "翻车比牵成多：多挖小传看心结，别硬凑短板明显的组合。"
      : stories < 3
        ? "故事挖得少：心结和愿望能实打实提高成功率，值得花时段。"
        : coinsDelta < 0
          ? "账面在亏：留意周租金和场子钱，财运签与邻居分成能补一补。"
          : "势头不错：保持节奏，邻居合作和品牌定位能把上限再抬一截。";
  state.coins += bonus;
  state.seq += 1;
  state.monthlyReports.unshift({
    id: `r${state.seq}`,
    label: `第 ${monthNo} 月（第 ${base.day}–${state.day - 1} 天）`,
    day: state.day,
    matched, failed, buddies, chats, stories,
    arrivals: state.periodArrivals,
    left: state.periodLeft,
    returned: state.periodReturned,
    feeIncome, coinsDelta, repDelta,
    rating, title, suggestion, bonus,
  });
  state.monthlyReports = state.monthlyReports.slice(0, 24);
  notes.push(`📊 第 ${monthNo} 月小报表出炉：评级 ${rating}「${title}」，牵成 ${matched} 对${bonus ? `，街区口碑奖金 +${bonus} 金币` : ""}（经营页可看）`);
  log(state, `第 ${monthNo} 月小报表：评级 ${rating}，牵成 ${matched} 对，净收益 ${coinsDelta >= 0 ? "+" : ""}${coinsDelta} 金币${bonus ? `，奖金 +${bonus}` : ""}`, rating === "C" ? "info" : "good");
  state.monthBase = periodBase(state);
  state.periodArrivals = 0;
  state.periodLeft = 0;
  state.periodReturned = 0;
  // a game year = 12 monthly periods (360 days)
  if (monthNo % 12 === 0) generateAnnualReport(state, notes);
}

function generateAnnualReport(state: GameState, notes: string[]): void {
  const base = state.yearBase;
  const yearNo = Math.max(1, Math.floor(state.day / 360));
  const matched = state.stats.matched - base.matched;
  const married = state.couples.filter((c) => c.status === "married").length;
  const broken = state.couples.filter((c) => c.status === "broken").length;
  const best = [...state.couples]
    .filter((c) => c.status !== "broken")
    .sort((x, y) => y.bond - x.bond)[0];
  const title = matched >= 60 ? "月老本老" : matched >= 40 ? "红线大掌柜" : matched >= 24 ? "街区金牌红娘" : matched >= 12 ? "姻缘引路人" : "初出茅庐的红娘";
  const bonus = matched >= 40 ? 1000 : matched >= 24 ? 600 : matched >= 12 ? 300 : 100;
  state.coins += bonus;
  state.seq += 1;
  const summary = `这一年牵成 ${matched} 对，其中 ${married} 对领了证${broken ? `，${broken} 对走散了` : ""}；挖到 ${state.stats.stories - base.stories} 章小传，收到 ${state.letters.length} 封感谢信。${best ? `最甜的一对是 ${best.aName} × ${best.bName}（羁绊 ${best.bond}）。` : ""}街区给小店发了年度红包 +${bonus} 金币。`;
  state.annualReports.unshift({
    id: `y${state.seq}`,
    label: `第 ${yearNo} 年（360 天）`,
    day: state.day,
    matched, married, broken,
    buddies: state.stats.buddies - base.buddies,
    stories: state.stats.stories - base.stories,
    letters: state.letters.length,
    feeIncome: state.stats.earned - base.earned,
    coinsDelta: state.coins - bonus - base.coins,
    repDelta: state.reputation - base.reputation,
    bestCouple: best ? `${best.aName} × ${best.bName}` : null,
    title, summary, bonus,
  });
  state.annualReports = state.annualReports.slice(0, 10);
  notes.push(`🏆 年度报告出炉：称号「${title}」，全年牵成 ${matched} 对，年度红包 +${bonus} 金币（经营页可看）`);
  log(state, `年度报告：称号「${title}」，全年牵成 ${matched} 对，红包 +${bonus} 金币`, "good");
  state.yearBase = periodBase(state);
}

/** Fill retention/story-pack defaults and self-heal old saves (incl. f11). */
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
  fill("storyBook", []);
  fill("storyEvent", null);
  // thickness pack defaults (brand starts unchosen so old players pick too)
  fill("brand", null);
  fill("brandSinceDay", 0);
  fill("neighbors", freshNeighbors());
  fill("pendingReferrals", []);
  fill("alumni", []);
  fill("periodArrivals", 0);
  fill("periodLeft", 0);
  fill("periodReturned", 0);
  fill("monthlyReports", []);
  fill("annualReports", []);
  if (!state.monthBase) { state.monthBase = periodBase(state); changed = true; }
  if (!state.yearBase) { state.yearBase = periodBase(state); changed = true; }
  // neighbour roster self-heal (missing shops join at level 0)
  for (const def of NEIGHBOR_DEFS) {
    if (!state.neighbors.some((n) => n.id === def.id)) {
      state.neighbors.push({ id: def.id, level: 0, referrals: 0, earned: 0 });
      changed = true;
    }
  }
  for (const c of [...state.clients, ...state.alumni.map((a) => a.client)]) {
    if (c.interactions === undefined) { c.interactions = 0; changed = true; }
    if (c.visits === undefined) { c.visits = 1; changed = true; }
    if (c.source === undefined) { c.source = null; changed = true; }
    if (c.growthNote === undefined) { c.growthNote = null; changed = true; }
    if (c.growthLevel === undefined) { c.growthLevel = 0; changed = true; }
  }
  if (state.stats && state.stats.stories === undefined) { state.stats.stories = 0; changed = true; }
  // story backfill: old clients get a 小传 built from their existing fields;
  // chapters already earned by chatting (secret known) start unlocked.
  for (const c of state.clients) {
    if (!c.story) {
      c.story = makeStory(c);
      c.storyUnlocked = c.revealed?.secret ? 2 : c.revealed?.hobbies ? 1 : 0;
      c.hasStoryEvent = hashStr(`${c.name}|event`) % 5 < 3;
      c.storyEventDone = false;
      c.storyAttempted = Boolean(c.failDim || c.buddyDone);
      const chapters = [c.story.origin, c.story.knot, c.story.wish];
      for (let i = 0; i < c.storyUnlocked; i++) {
        addStoryBook(state, c.name, c.portrait, STORY_CHAPTERS[i] ?? "", c.story.title, chapters[i] ?? "");
        state.stats.stories += 1;
      }
      changed = true;
    }
  }
  for (const c of state.couples) {
    if (!c.storyLine) {
      c.storyLine = `${c.aName}和${c.bName}的故事，从这间小店的红线开始。`;
      changed = true;
    }
  }
  if (state.storyEvent && !state.clients.some((c) => c.id === state.storyEvent?.clientId)) {
    state.storyEvent = null;
    changed = true;
  }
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
    storyBook: [],
    storyEvent: null,
    brand: null,
    brandSinceDay: 0,
    neighbors: freshNeighbors(),
    pendingReferrals: [],
    alumni: [],
    monthBase: { day: 1, coins: 300, reputation: 50, matched: 0, failed: 0, buddies: 0, chats: 0, stories: 0, earned: 0 },
    yearBase: { day: 1, coins: 300, reputation: 50, matched: 0, failed: 0, buddies: 0, chats: 0, stories: 0, earned: 0 },
    periodArrivals: 0,
    periodLeft: 0,
    periodReturned: 0,
    monthlyReports: [],
    annualReports: [],
    stats: { matched: 0, failed: 0, earned: 0, chats: 0, buddies: 0, stories: 0 },
    seq: 0,
  };
  for (let i = 0; i < 4; i++) state.clients.push(makeClient(state, "f"));
  for (let i = 0; i < 4; i++) state.clients.push(makeClient(state, "m"));
  state.goalChoices = goalOptions(state);
  state.fortuneChoices = fortuneOptions();
  state.tomorrow = planTomorrow(state);
  log(state, "街角小铺开张啦，红线牵起来！先抽运势签，再给小店选个品牌定位吧。", "good");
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
  // 心结被接住 / 被戳中： only once the knot chapter is dug up does the
  // matchmaker know which dimension this client is tender about.
  if (!sameSex) {
    for (const self of [a, b]) {
      if (self.storyUnlocked >= 2) {
        const dim = dims.find((d) => d.label === self.story.knotDim);
        if (dim && dim.score >= 70) {
          compat += 3;
          reasons.push({ text: `${self.name}的心结在「${self.story.knotDim}」上，这次正好被接住（+3）`, good: true });
        } else if (dim && dim.score < 45) {
          compat -= 3;
          reasons.push({ text: `正戳中${self.name}的心结「${self.story.knotDim}」（−3）`, good: false });
        }
      }
    }
  }
  compat = clamp(compat, 5, 99);

  const wishVenues = [a, b]
    .filter((c) => c.storyUnlocked >= 3)
    .map((c) => ({
      name: c.name,
      venueId: c.story.wishVenue,
      venueName: VENUES.find((v) => v.id === c.story.wishVenue)?.name ?? c.story.wishVenue,
    }));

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
      wishVenues,
    };
  }

  const wingman = a.wingman + b.wingman;
  const trustAvg = (a.trust + b.trust) / 2;
  // brand trade-offs baked into the numbers the player sees
  const brandRate = state.brand === "warm" ? 4 : state.brand === "swift" ? -5 : 0;
  const brandFeeMul = state.brand === "warm" ? 0.9 : state.brand === "elite" ? 1.25 : 1;
  const successRate = clamp(Math.round(compat * 0.95 + (trustAvg - 60) * 0.25 + wingman) + brandRate, 5, 97);
  const level = LEVELS[state.level] ?? LEVELS[0];
  // 被理解的溢价： each fully-dug story （愿望 known) adds to the fee;
  // the bookstore's 故事沙龙 raises that premium per cooperation level
  const bookstoreLv = neighborLevel(state, "bookstore");
  const storyPremium = wishVenues.length * (15 + bookstoreLv * 10);
  if (storyPremium) reasons.unshift({ text: `故事挖透了，介绍费含被理解的溢价 +${storyPremium}${bookstoreLv ? "（含书店故事沙龙）" : ""}`, good: true });
  if (state.brand === "warm") reasons.unshift({ text: "🌸 温情小店：成功率 +4%，介绍费 −10%", good: true });
  if (state.brand === "elite") reasons.unshift({ text: "👑 高端会馆：介绍费 +25%", good: true });
  if (state.brand === "swift") reasons.unshift({ text: "⚡ 高效红娘：时段多，但成功率 −5%", good: false });
  const fee = Math.round((60 + compat * 1.6 + (a.vip || b.vip ? 120 : 0)) * (level?.feeMul ?? 1) * brandFeeMul) + storyPremium;
  return { aId: a.id, bId: b.id, sameSex, compat, dims, reasons: reasons.slice(0, 6), successRate, fee, wishVenues };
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

/** Trust gained from a chat/dig after brand + bookstore adjustments. */
function trustGainFor(state: GameState, base: number): number {
  const brandAdj = state.brand === "warm" ? 2 : state.brand === "swift" ? -2 : 0;
  const bookstoreAdj = neighborLevel(state, "bookstore") * 2;
  const peopleMul = state.fortune?.kind === "people" ? 2 : 1;
  return Math.max(1, (base + brandAdj + bookstoreAdj) * peopleMul);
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

export function chooseBrand(state: GameState, kind: BrandKind): ActionResult {
  const brand = BRANDS.find((b) => b.id === kind);
  if (!brand) return result("noop", "没有这个定位", "", "bad");
  if (state.brand === kind) return result("noop", `已经是「${brand.name}」啦`, "换个定位才需要重新装修。", "info");
  const rebranding = state.brand !== null;
  if (rebranding && state.coins < REBRAND_COST) {
    return result("noop", "金币不够换定位", `重新装修换定位需要 ${REBRAND_COST} 金币。`, "bad");
  }
  if (rebranding) state.coins -= REBRAND_COST;
  const wasSwift = state.brand === "swift";
  state.brand = kind;
  state.brandSinceDay = state.day;
  state.actedToday = true;
  // 高效红娘的额外时段立刻生效；离开高效则收回（不低于 0）
  if (kind === "swift" && !wasSwift) state.slots += 1;
  if (kind !== "swift" && wasSwift) state.slots = Math.max(0, state.slots - 1);
  log(state, `${rebranding ? "小店换定位" : "小店定下品牌定位"}：「${brand.name}」${brand.pros}；${brand.cons}`, "good");
  return result(
    "brand",
    `${brand.icon} 定位「${brand.name}」`,
    `${brand.pros}。代价：${brand.cons}。${rebranding ? `重新装修花了 ${REBRAND_COST} 金币。` : "第一次定位免费，之后换定位要花 " + REBRAND_COST + " 金币重新装修。"}`,
    "good",
    rebranding ? -REBRAND_COST : 0,
    0,
  );
}

export function cooperateNeighbor(state: GameState, neighborId: NeighborId): ActionResult {
  const def = NEIGHBOR_DEFS.find((d) => d.id === neighborId);
  const neighbor = state.neighbors.find((n) => n.id === neighborId);
  if (!def || !neighbor) return result("noop", "这位邻居不在街区里", "", "bad");
  if (neighbor.level >= 3) return result("noop", `和${def.shop}已经是铁合作啦`, "合作等级满了，联名加成全开。", "info");
  const cost = def.costs[neighbor.level] ?? 480;
  if (state.coins < cost) return result("noop", "金币不够谈合作", `和${def.shop}升到合作 Lv${neighbor.level + 1} 需要 ${cost} 金币。`, "bad");
  if (!spendSlot(state)) return result("noop", "今天的时段用完啦", "推进到明天再去串门吧。", "bad");
  state.coins -= cost;
  neighbor.level += 1;
  // the neighbour promises to send a referred client over soon
  state.pendingReferrals.push(neighborId);
  let favor = "";
  if (neighborId === "florist") {
    for (const c of state.clients) c.patience = Math.min(16, c.patience + 1);
    favor = "阿婆送来一束花摆在店里，全员耐心 +1。";
  } else if (neighborId === "cafe") {
    for (const c of state.clients) c.trust = clamp(c.trust + 3, 0, 100);
    favor = "老板娘请全店喝咖啡，全员信任 +3。";
  } else {
    for (const c of state.clients) {
      c.trust = clamp(c.trust + 2, 0, 100);
      c.patience = Math.min(16, c.patience + 1);
    }
    favor = "老周在店里办了场读书分享，全员信任 +2、耐心 +1。";
  }
  log(state, `和${def.shop}（${def.owner}）合作升到 Lv${neighbor.level}：${def.effect}`, "good");
  return result(
    "neighbor",
    `${def.icon} 与${def.shop}合作 Lv${neighbor.level}`,
    `${def.effect}。${favor}${def.owner}说：回头给你介绍一位靠谱客人来。`,
    "good",
    -cost,
    0,
  );
}

export function talkClient(state: GameState, clientId: string): ActionResult {
  const client = state.clients.find((c) => c.id === clientId);
  if (!client) return result("noop", "这位客户已经不在店里了", "", "bad");
  if (!spendSlot(state)) return result("noop", "今天的时段用完啦", "推进到明天再继续接待吧。", "bad");
  state.stats.chats += 1;
  bumpGoal(state, "chat", 1);
  client.interactions += 1;
  const trustGain = trustGainFor(state, ri(3, 7));
  client.trust = clamp(client.trust + trustGain, 0, 100);
  const order: (keyof Client["revealed"])[] = ["income", "hobbies", "height", "wants", "secret"];
  const next = order.find((k) => !client.revealed[k]);
  if (!next) {
    client.patience += 1;
    const storyHint = client.storyUnlocked < 3
      ? `底细摸清了，但小传还剩 ${3 - client.storyUnlocked} 章，去档案里深挖故事吧。`
      : "底细和小传都摸清了。";
    return result("talk", `和${client.name}聊了聊`, `${storyHint}耐心 +1，信任也涨了。`, "good");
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

/** Gate for the next story chapter; returns a hint when still locked. */
export function storyGateHint(client: Client): string | null {
  if (client.storyUnlocked >= 3) return "三章小传已经挖完啦。";
  if (client.storyUnlocked === 1 && client.trust < 58) {
    return `心结还没到能说的时候（信任 ${client.trust}/58），先聊天打听把信任聊上去。`;
  }
  if (
    client.storyUnlocked === 2 &&
    client.trust < 72 && !client.storyAttempted && !client.storyEventDone
  ) {
    return `愿望藏得更深（信任 ${client.trust}/72），多聊聊，或先介绍一次、陪过心结事件再来。`;
  }
  return null;
}

export function digStory(state: GameState, clientId: string): ActionResult {
  const client = state.clients.find((c) => c.id === clientId);
  if (!client) return result("noop", "这位客户已经不在店里了", "", "bad");
  if (client.storyUnlocked >= 3) return result("noop", "小传已经挖完啦", `${client.name}的三章故事都在故事册里。`, "info");
  const hint = storyGateHint(client);
  if (hint) return result("noop", "还挖不动这一章", hint, "info");
  if (!spendSlot(state)) return result("noop", "今天的时段用完啦", "推进到明天再慢慢聊吧。", "bad");
  const chapterIdx = client.storyUnlocked;
  const chapter = STORY_CHAPTERS[chapterIdx] ?? "";
  const chapters = [client.story.origin, client.story.knot, client.story.wish];
  const text = chapters[chapterIdx] ?? "";
  client.storyUnlocked += 1;
  client.interactions += 1;
  state.stats.stories += 1;
  const trustGain = trustGainFor(state, 4);
  client.trust = clamp(client.trust + trustGain, 0, 100);
  addStoryBook(state, client.name, client.portrait, chapter, client.story.title, text);
  let extra = "";
  if (chapterIdx === 1) {
    // 心结 explains the secret: it is revealed, and being understood
    // buys patience. Some knots then surface as a choice event.
    client.revealed.secret = true;
    client.patience = Math.min(16, client.patience + 2);
    extra = "被理解了，耐心 +2；配对时心结维度会被接住或戳中，看你怎么选人。";
    if (client.hasStoryEvent && !client.storyEventDone && !state.storyEvent) {
      state.storyEvent = storyEventFor(client);
      extra += "聊着聊着，心结的事浮上来了——有个抉择等你拿主意。";
    }
  }
  if (chapterIdx === 2) {
    const venueName = VENUES.find((v) => v.id === client.story.wishVenue)?.name ?? "";
    extra = `约会去「${venueName}」正合心愿，成功率 +5；介绍费也含被理解的溢价。`;
  }
  log(state, `挖到${client.name}的小传·${chapter}「${client.story.title}」`, "good");
  const res = result("story", `📖 ${client.name} · ${chapter}「${client.story.title}」`, `${text}${extra ? `\n${extra}` : ""}`, "good");
  res.aPortrait = client.portrait;
  res.aName = client.name;
  return res;
}

export function resolveStoryEvent(state: GameState, choiceIndex: number): ActionResult {
  const event = state.storyEvent;
  if (!event) return result("noop", "没有待处理的心结事件", "", "info");
  const client = state.clients.find((c) => c.id === event.clientId);
  if (!client) {
    state.storyEvent = null;
    return result("noop", "这位客户已经离开小店了", "", "info");
  }
  if (choiceIndex === 0 && state.coins < 40) {
    return result("noop", "金币不够用心帮一把", "需要 40 金币，或者选「陪着聊聊」。", "bad");
  }
  state.storyEvent = null;
  client.storyEventDone = true;
  state.actedToday = true;
  if (choiceIndex === 0) {
    state.coins -= 40;
    client.trust = clamp(client.trust + 12, 0, 100);
    client.patience = Math.min(16, client.patience + 3);
    state.reputation = clamp(state.reputation + 2, 0, 999);
    log(state, `陪${client.name}过了心结那一关，花 40 金币，信任大涨`, "good");
    const res = result("story-event", "心结松动了", `你请${client.name}吃了顿好的，把话说开了。信任 +12，耐心 +3，口碑 +2。愿望那一章，现在挖得动了。`, "good", -40, 2);
    res.aPortrait = client.portrait;
    res.aName = client.name;
    return res;
  }
  client.trust = clamp(client.trust + 6, 0, 100);
  client.patience = Math.min(16, client.patience + 1);
  log(state, `陪${client.name}聊了聊心结，信任 +6`, "good");
  const res = result("story-event", "陪着聊聊", `你陪${client.name}在店里坐了很久，没给大道理，就听着。信任 +6，耐心 +1。愿望那一章，现在挖得动了。`, "good");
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
  a.storyAttempted = true;
  b.storyAttempted = true;
  a.interactions += 1;
  b.interactions += 1;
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
  // 愿望成真： each known wish fulfilled by this venue adds +5 (cap +10)
  const wishBonus = Math.min(info.wishVenues.filter((w) => w.venueId === venue.id).length * 5, 10);
  // 邻居联名： florist bouquet always helps; café co-branding at the café
  const floristLv = neighborLevel(state, "florist");
  const neighborBonus = floristLv * 2 + (venue.id === "cafe" ? neighborLevel(state, "cafe") * 3 : 0);
  const rate = clamp(info.successRate + venue.bonus + fortuneBonus + wishBonus + neighborBonus, 3, 98);
  const roll = Math.random() * 100;
  if (roll < rate) {
    state.combo += 1;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    const comboBonus = state.combo >= 2 ? Math.min((state.combo - 1) * 20, 100) : 0;
    const wealthBonus = state.fortune?.kind === "wealth" ? Math.round(info.fee * 0.25) : 0;
    const floristShare = floristLv * 15;
    if (floristShare > 0) {
      const florist = state.neighbors.find((n) => n.id === "florist");
      if (florist) florist.earned += floristShare;
    }
    const totalFee = info.fee + comboBonus + wealthBonus + floristShare;
    state.coins += totalFee;
    const repGain = info.compat >= 80 ? 6 : info.compat >= 65 ? 4 : 2;
    state.reputation = clamp(state.reputation + repGain, 0, 999);
    state.stats.matched += 1;
    state.stats.earned += totalFee;
    bumpGoal(state, "match", 1);
    bumpGoal(state, "earn", totalFee);
    const storyLine = `「${a.story.title}」${a.name}，遇上「${b.story.title}」${b.name}——两个人的心结，恰好被对方接住。`;
    state.seq += 1;
    state.couples.unshift({
      id: `p${state.seq}`, aName: a.name, bName: b.name,
      aPortrait: a.portrait, bPortrait: b.portrait,
      compat: info.compat, bond: info.compat, startDay: state.day,
      stage: 0, status: "together", fee: info.fee, storyLine,
      aSnapshot: { ...a, revealed: { ...a.revealed }, wants: { ...a.wants }, hobbies: [...a.hobbies] },
      bSnapshot: { ...b, revealed: { ...b.revealed }, wants: { ...b.wants }, hobbies: [...b.hobbies] },
    });
    state.clients = state.clients.filter((c) => c.id !== a.id && c.id !== b.id);
    if (state.storyEvent && (state.storyEvent.clientId === a.id || state.storyEvent.clientId === b.id)) {
      state.storyEvent = null;
    }
    addLetter(state, `${a.name} & ${b.name}`, a.portrait, b.portrait);
    addStoryBook(state, `${a.name} × ${b.name}`, a.portrait, "牵线", storyLine, `${a.name}和${b.name}在${venue.name}看对眼。${storyLine}满月、半年、一年，他们的故事还会续写。`);
    const bonusNote = [
      comboBonus ? `连击 ×${state.combo} 奖励 +${comboBonus}` : state.combo >= 2 ? "" : "再连成一对有连击奖励",
      wealthBonus ? `财运签 +${wealthBonus}` : "",
      wishBonus ? `愿望成真 +${wishBonus}%` : "",
      neighborBonus ? `邻居联名 +${neighborBonus}%` : "",
      floristShare ? `花店分成 +${floristShare}` : "",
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

const FOLLOWUP_DILEMMAS = [
  "第一次大吵架：一个想冷静冷静，一个想立刻把话说清，僵住了。",
  "一方收到异地的好机会，去还是留，两个人拿不定主意。",
  "见家长和婚房的压力一起来了，甜蜜里掺着焦虑。",
];

export function claimFollowup(state: GameState, coupleId: string, choiceIndex = 1): ActionResult {
  const couple = state.couples.find((c) => c.id === coupleId);
  if (!couple || couple.status === "broken") return result("noop", "这对已经不在档案里了", "", "bad");
  if (!dueFollowup(state, couple.startDay, couple.stage)) return result("noop", "还没到回访时间", "", "info");
  const label = FOLLOWUP_LABELS[couple.stage] ?? "回访";
  const dilemma = FOLLOWUP_DILEMMAS[couple.stage] ?? "";
  // story choice: 0 = 用心帮忙 (花 50 金币，分手风险大降，红包更厚）
  //               1 = 送祝福不干预 (正常风险，尊重边界口碑 +1)
  const help = choiceIndex === 0;
  if (help && state.coins < 50) {
    return result("noop", "金币不够用心帮忙", "需要 50 金币，或者选「送祝福不干预」。", "bad");
  }
  if (help) state.coins -= 50;
  state.actedToday = true;
  let breakChance = clamp(38 - couple.bond * 0.35, 4, 40);
  if (help) breakChance *= 0.45;
  if (state.brand === "warm") breakChance *= 0.75;
  couple.stage += 1;
  if (Math.random() * 100 < breakChance) {
    couple.status = "broken";
    const refund = Math.min(state.coins, Math.round(couple.fee * 0.4));
    state.coins -= refund;
    state.reputation = clamp(state.reputation - 5, 0, 999);
    addStoryBook(state, `${couple.aName} × ${couple.bName}`, couple.aPortrait, "回访", `${label} · 故事的岔路`, `${dilemma}${help ? "你用心帮了忙，还是没能留住。" : "你送了祝福没有干预，他们还是走散了。"}${couple.storyLine}`);
    // 老客回流： one of them may come back later, grown, to try again
    let returnNote = "";
    const snapshot = Math.random() < 0.5 ? couple.aSnapshot : couple.bSnapshot;
    if (snapshot && !state.clients.some((c) => c.name === snapshot.name) && !state.alumni.some((x) => x.client.name === snapshot.name)) {
      state.alumni.push({
        client: { ...snapshot, trust: Math.max(35, snapshot.trust - 10) },
        leftDay: state.day,
        returnDay: state.day + ri(10, 24),
        reason: "分手后缓了一阵，想重新开始",
      });
      state.alumni = state.alumni.slice(-12);
      returnNote = `${snapshot.name}临走说：过阵子缓过来，还想回店里试试。`;
    }
    log(state, `${couple.aName}和${couple.bName}${label}回访：已经分手了，退费 ${refund} 金币，口碑 −5`, "bad");
    const res = result("followup-bad", `${label}回访：分手了`, `${dilemma}${help ? "你请他们来店里喝茶调解，还是没能留住。" : "你送了祝福、没有干预，他们还是走散了。"}按规矩退费 ${refund} 金币，口碑 −5。故事收进了故事册。${returnNote}`, "bad", -refund - (help ? 50 : 0), -5);
    res.aPortrait = couple.aPortrait;
    res.bPortrait = couple.bPortrait;
    res.aName = couple.aName;
    res.bName = couple.bName;
    return res;
  }
  const stageIdx = couple.stage - 1;
  const basePayout = [80, 200, 500][stageIdx] ?? 80;
  const payout = help ? Math.round(basePayout * 1.4) : basePayout;
  const repGain = ([3, 5, 10][stageIdx] ?? 3) + (help ? 0 : 1);
  couple.bond = clamp(couple.bond + (help ? 6 : 3), 0, 100);
  state.coins += payout;
  state.reputation = clamp(state.reputation + repGain, 0, 999);
  bumpGoal(state, "earn", payout);
  const choiceNote = help
    ? "你请他们来店里坐坐、帮着出主意，这一关算是过去了。"
    : "你送了祝福、没有干预，他们自己把这一关过了，感情更稳了。";
  let body = `${dilemma}${choiceNote}${couple.aName}和${couple.bName}送来锦旗和红包 +${payout} 金币${help ? "（含用心帮忙的谢礼）" : ""}，口碑 +${repGain}。`;
  if (stageIdx === 2) {
    couple.status = "married";
    body = `${dilemma}${choiceNote}${couple.aName}和${couple.bName}领证啦！喜糖红包 +${payout} 金币，口碑 +${repGain}。月老殿的招牌又亮了一分。`;
  }
  addLetter(state, `${couple.aName} & ${couple.bName}`, couple.aPortrait, couple.bPortrait,
    stageIdx === 2 ? "我们领证啦！喜糖随后就到，谢谢红娘把我们牵到一起。" : `${label}啦。${help ? "谢谢你那天帮我们把话说开。" : "谢谢你信任我们自己处理，我们更好啦。"}`);
  addStoryBook(state, `${couple.aName} × ${couple.bName}`, couple.aPortrait, "回访", `${label} · 故事续写`, `${dilemma}${choiceNote}${couple.storyLine}`);
  log(state, `${couple.aName} ❤ ${couple.bName} ${label}回访圆满，红包 +${payout} 金币`, "good");
  const res = result("followup", `${label}回访圆满`, body, "good", payout - (help ? 50 : 0), repGain);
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
    state.periodArrivals += 1;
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
    state.slots = slotsPerDay(state);
    state.catPetsToday = 0;
    state.catMood = clamp(state.catMood - 5, 0, 100);
    // a new 30-day period begins: last month's report lands first
    if (state.day > 1 && (state.day - 1) % 30 === 0) generateMonthlyReport(state, notes);
    // patience decay & leaving; clients who bonded with the shop may
    // return later as grown old clients （老客回流） instead of vanishing
    const leaving = state.clients.filter((c) => c.patience <= 1);
    for (const c of leaving) {
      state.periodLeft += 1;
      state.reputation = clamp(state.reputation - 2, 0, 999);
      const bonded = c.trust >= 40 || c.storyUnlocked >= 1 || c.interactions >= 2;
      if (bonded && Math.random() < 0.75 && !state.alumni.some((x) => x.client.name === c.name)) {
        state.alumni.push({
          client: c,
          leftDay: state.day,
          returnDay: state.day + ri(7, 21),
          reason: "等太久先离开，说过阵子还想回来",
        });
        state.alumni = state.alumni.slice(-12);
        notes.push(`${c.name}等太久先离开了（说过阵子还想回来）`);
      } else {
        notes.push(`${c.name}等太久，离开了小店`);
      }
    }
    state.clients = state.clients.filter((c) => c.patience > 1);
    if (state.storyEvent && !state.clients.some((c) => c.id === state.storyEvent?.clientId)) {
      state.storyEvent = null;
    }
    for (const c of state.clients) {
      c.patience -= 1;
      // long-stay growth: every ~15 days in the shop they loosen up a bit
      const growth = Math.floor((state.day - c.arrivedDay) / 15);
      if (growth > c.growthLevel) {
        c.growthLevel = growth;
        c.trust = clamp(c.trust + 3, 0, 100);
        c.wants.incomeMin = Math.max(5, Math.round(c.wants.incomeMin * 0.9));
        if (days <= 7) notes.push(`🌿 ${c.name}在店里待熟了，要求放宽了些，信任 +3`);
      }
    }
    // weekly rent （高端会馆门面更贵）
    if (state.day % 7 === 0) {
      const rent = 40 + state.level * 60 + (state.brand === "elite" ? 60 : 0);
      const paid = Math.min(state.coins, rent);
      state.coins -= paid;
      notes.push(`周租金 −${paid} 金币`);
    }
    // 老客回流： due alumni walk back in grown, if there is room
    const capacity0 = (LEVELS[state.level] ?? LEVELS[0])?.capacity ?? 8;
    for (const alum of [...state.alumni]) {
      if (alum.returnDay > state.day) continue;
      if (state.clients.length >= capacity0) { alum.returnDay += 3; continue; }
      state.alumni = state.alumni.filter((x) => x !== alum);
      const c = alum.client;
      const away = state.day - alum.leftDay;
      c.visits += 1;
      c.arrivedDay = state.day;
      c.growthLevel = 0;
      c.patience = ri(8, 14);
      c.trust = clamp(c.trust + 12, 0, 100);
      c.income = Math.round(c.income * rnd(1.05, 1.3));
      c.wants.incomeMin = Math.max(5, Math.round(c.wants.incomeMin * 0.85));
      c.failDim = null;
      c.wingman = 0;
      if (away >= 180) c.age += 1;
      c.source = `老客回流·第${c.visits}次进店`;
      c.growthNote = alum.reason.includes("分手")
        ? "分手后缓过来了，这次想找个真正合拍的人，条件也放宽了。"
        : pick([
            "这段时间升职加薪了，底气足了，要求也更实在。",
            "出去走了一圈想通了：合拍比条件重要。",
            "搬回老街附近了，还是觉得这间小店靠谱。",
            "工作稳定下来了，这次是认真来找对象的。",
          ]);
      state.periodReturned += 1;
      state.clients.push(c);
      notes.push(`🔁 老客回流：${c.name}（第 ${c.visits} 次进店）回来了——${c.growthNote}`);
      log(state, `老客回流：${c.name}第 ${c.visits} 次进店，${c.growthNote}`, "good");
    }
    // new arrivals fill toward capacity (keep gender balance-ish);
    // the first day follows yesterday's 明日预告 plan, incl. the VIP tease
    const capacity = (LEVELS[state.level] ?? LEVELS[0])?.capacity ?? 8;
    const planned = d === 0 && plan ? plan.arrivals : null;
    let arrivals = planned ?? (state.clients.length < capacity - 2 ? ri(1, 2) : state.clients.length < capacity ? 1 : 0);
    // a neighbour's promised referral shows up even if the shop is full
    // (slightly over capacity is the neighbour squeezing them in)
    if (state.pendingReferrals.length > 0) arrivals = Math.max(arrivals, 1);
    for (
      let i = 0;
      i < arrivals && (state.clients.length < capacity || (state.pendingReferrals.length > 0 && state.clients.length < capacity + 2));
      i++
    ) {
      const fCount = state.clients.filter((c) => c.gender === "f").length;
      const mCount = state.clients.length - fCount;
      const gender: Gender = fCount <= mCount ? "f" : "m";
      const c = makeClient(state, Math.random() < 0.75 ? gender : undefined);
      state.periodArrivals += 1;
      // 邻居推荐： queued referrals first, then a passive chance that
      // grows with total cooperation level; referred clients trust you
      let referral: NeighborId | null = state.pendingReferrals.shift() ?? null;
      if (!referral) {
        const totalLv = state.neighbors.reduce((s, n) => s + n.level, 0);
        if (totalLv > 0 && Math.random() < Math.min(0.25, totalLv * 0.04)) {
          const leveled = state.neighbors.filter((n) => n.level > 0);
          referral = pick(leveled).id;
        }
      }
      if (referral) {
        const def = NEIGHBOR_DEFS.find((x) => x.id === referral);
        const nb = state.neighbors.find((n) => n.id === referral);
        if (nb) nb.referrals += 1;
        c.source = `${def?.shop ?? "邻居"}推荐`;
        c.trust = clamp(c.trust + 10, 0, 100);
        c.patience = Math.min(16, c.patience + 3);
        notes.push(`🏘️ ${def?.shop ?? "邻居"}推荐 ${c.name}（${c.age}岁·${c.job}）进店，信任更高`);
      } else if (d === 0 && plan?.vip && i === 0) {
        c.vip = true;
        c.income = Math.max(c.income, ri(80, 150));
        notes.push(`👑 预告中的 VIP ${c.name}（${c.age}岁·${c.job}）进店`);
      } else {
        if (state.brand === "elite" && !c.vip && Math.random() < 0.1) {
          c.vip = true;
          c.income = Math.max(c.income, ri(80, 150));
        }
        notes.push(`${c.vip ? "👑 VIP " : ""}${c.name}（${c.age}岁·${c.job}）进店`);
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
  if (state.storyEvent) n += 1;
  if (state.goalChoices) n += 1;
  if (state.fortuneChoices) n += 1;
  if (!state.brand) n += 1; // 品牌定位还没选
  n += state.alumni.filter((a) => a.returnDay === state.day + 1).length;
  // follow-ups due tomorrow also light the dot, so you come back for them
  n += state.couples.filter((c) => c.status !== "broken" && FOLLOWUP_DAYS[c.stage] !== undefined && state.day + 1 - c.startDay === FOLLOWUP_DAYS[c.stage]).length;
  n += state.buddies.filter((b) => b.status !== "drifted" && FOLLOWUP_DAYS[b.stage] !== undefined && state.day + 1 - b.startDay === FOLLOWUP_DAYS[b.stage]).length;
  return n;
}
