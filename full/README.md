# 婚恋介绍所游戏 · 完整版（full）

这是 Cupid 项目的**完整版**源码快照：一款像素 / 动漫风婚恋介绍所经营游戏，
原本作为 Muse 的 TypeScript Space 运行。仓库里另有桌面侧边栏版，两版独立存档、互不影响；
本目录只包含完整版。

## 玩法概览

- 每天有有限的接待时段，在聊天打听、劝说、安排介绍、领取回访之间分配
- 客户有六维契合度与硬条件（收入、家庭、婚恋观、雷区等），信息靠话题打听逐步揭示，
  同一天连问同一客户代价递增；未打听的信息只显示区间
- 约会可选场子、话题、礼物与套餐，并有开场话题 / 中途插曲 / 收尾助攻三阶段决策，
  失败可挽回一次；客户会记住失败原因，下次同类短板更敏感，可道歉补偿或优先换人再约
- 每日目标三选一、红娘四项主动技能（火眼金睛 / 金牌话术 / 月老显灵 / 安抚人心）、
  限时委托与委托谈判（议价 / 加急 / 婉拒）、三档收费、雇员工并每日指派岗位、
  投广告、活动日、竞对挖人
- 介绍成功赚金币与口碑，店面从街边小店升级到月老殿；情侣有满月 / 半年 / 一年回访，
  期间可送礼、安排约会、劝架干预结局
- 彩蛋：同性高义气组合可结拜为铁哥们 / 铁姐们（不计入牵线成功），另有店面装修、
  公益捐赠等后期金币去处；存档自动保存，旧存档兼容
- 留存包（2026-12-25）：开店抽每日运势签（三选一互斥加成）、连续经营天数与里程碑奖励
  （断签不清零只暂停）、周目标 / 月目标三档奖励与红娘晋升称号（带被动加成）、
  介绍成功连击奖励递增封顶、情侣相册合影卡与感谢信 / 喜帖收藏、周年纪念日祝福、
  明日预告（VIP / 活动 / 回访到期）与离线收益（店猫招客，封顶）、常客剧情线
  （阿珍 / 店猫 / 老客户分阶段解锁）、智能排序与一键处理待办、快捷键，
  新系统随进度阶段解锁
- 故事包（2026-12-25）：每位客户有来历 / 心结 / 愿望三章人物小传，与职业、家庭、
  性格、雷区逻辑自洽。来历章公开；心结章占 1 时段听 TA 讲（或聊雷区真心话解锁），
  解释雷区为什么存在，敏感章信任 -3、否则 +4，耐心 -1；愿望章信任到 70 或撮合成功
  解锁，心仪场子 +3、心仪话题 +2，劝说放宽硬条件也更容易。部分客户带专属心结事件
  （前任阴影 / 家庭催婚 / 异地抉择 / 事业低谷 / 照护父母），陪解或体谅解锁隐藏加成
  成功率 +4% 与专属台词，不管则信任耐心受损、成功率 -3%。情侣满月 / 半年 / 一年回访
  前先做故事抉择（第一次吵架、见家长或异地、求婚或平淡期等），选择改变羁绊并影响
  结婚 / 生子 / 分手结局，节点记进相册与信件。店铺主线六章（姻缘墙来历 → 老街改造 →
  竞对阿珍 → 店猫庙会 → 月老庙大典 → 街区新章）随经营推进，抉择影响口碑、客流与装饰，
  常客剧情并入主线。姻缘图谱把客户、情侣、铁子、介绍人关系网可视化，点节点读小传；
  故事收集册集小传章节、主线与结局完成度，稀有故事有标记

人物为扁平赛璐璐风 2D 动漫立绘（非写实）：17 位年轻女性 + 19 位年轻男性 +
4 位成熟女性 + 4 位成熟男性，共 44 张；本快照以 base64 data URI 内嵌在
`client/src/portraits-data*.ts`（原项目中为 `client/src/assets/portraits/` 下的 webp 文件，
`avatar.tsx` 的 import 已相应改写）。其中 f11 是一张男性立绘，已从女性池划入男性池，
旧存档会自动自愈换脸。

## 目录结构

```
full/
├── client/
│   ├── index.html          # 入口页面
│   ├── build.mjs           # 客户端打包（委托给 @hatch/space-sdk/build）
│   ├── tsconfig.json
│   └── src/
│       ├── App.tsx         # 全部前端 UI 与场景动画
│       ├── api.ts          # 类型化 RPC 客户端（类型来自 server/src/actions.ts）
│       ├── avatar.tsx      # 立绘选取与展示
│       ├── main.tsx        # React 入口
│       ├── theme.css       # 主题与样式
│       ├── globals.d.ts
│       └── portraits-data*.ts  # 44 张动漫立绘（base64 data URI，分 4 个模块）
├── server/
│   ├── tsconfig.json
│   └── src/
│       ├── actions.ts      # 服务端 actions：存档读写 + 每个玩法操作的入口
│       ├── game.ts         # 核心游戏逻辑（纯函数，作用于 JSON 游戏状态）
│       └── schema.ts       # Drizzle 表结构（单行存档表 game_saves）
├── drizzle/                # SQLite 迁移 SQL 与 journal
├── package.json / bun.lock / bunfig.toml / tsconfig.base.json
├── space.json              # Muse Space 元数据（名称、入口、运行时）
├── DATA-PLAN.md            # 素材来源说明
├── AGENTS.md               # 在 Muse 里维护本项目的说明
└── icon.webp.b64.txt       # 应用图标（base64 文本）
```

存档是单个 JSON 状态，存在 SQLite 的 `game_saves` 表里（见 `server/src/schema.ts`
与 `drizzle/` 迁移）；本快照不包含任何数据库或存档数据，首次运行会开新局。

## 本地运行

### 前提（重要）

本项目依赖 Muse 的 Space SDK `@hatch/space-sdk`。`package.json` 里它写的是
Muse 运行环境内的本地路径：

```json
"@hatch/space-sdk": "file:/opt/hatch/skills/spaces/ts-runtime/dist/space-sdk.tgz"
```

这个包不在公开 npm 上，所以在普通电脑上直接 `bun install` 会在这一步失败。
其余依赖（React 19、TanStack Query、Drizzle ORM、Zod、Tailwind CSS 4 等）都是公开包，
版本锁定在 `package.json` 与 `bun.lock` 里；包管理器为 Bun（`packageManager: bun@1.3.10`）。

### 在 Muse 环境里运行 / 构建

把本目录放回 Muse 的 TypeScript Space 里后：

```bash
bun install          # 安装依赖（含本地的 @hatch/space-sdk）
bun run typecheck    # 前后端类型检查（strict）
bun run build        # 构建服务端 actions 与客户端 bundle
```

构建产物分别输出到 `server/dist/` 与 `client/dist/`（入口 `client/dist/index.html`，
与 `space.json` 的 `entry` 一致）。日常游玩直接在 Muse 里打开这个 Space 即可，
不需要手动构建。

### 脱离 Muse 二次开发

游戏逻辑本身几乎不依赖平台，移植主要替换 SDK 这一层：

1. `server/src/game.ts` 只从 `@hatch/space-sdk` 引入了 `z`，换成公开的 `zod` 即可独立使用；
   全部玩法规则都是作用于 JSON 状态的纯函数。
2. `server/src/actions.ts` 里的 `defineAction` / `ctx.db` / `ctx.invalidateQueries`
   需要换成自己的 HTTP 路由与数据库访问；表结构在 `server/src/schema.ts`，
   迁移在 `drizzle/`，可用任意 SQLite + Drizzle 环境执行。
3. 前端 `client/src/api.ts` 的 `createActionClient`、`main.tsx` 的 `spaceQueryClient`、
   `App.tsx` 的 `OneScreen` 来自 `@hatch/space-sdk/client`，需要换成自己的
   fetch 封装、TanStack Query 的 `QueryClient` 和普通全屏布局容器。
4. `client/build.mjs` 委托 SDK 打包，脱离 Muse 时换成 Vite / Bun.build 等常规前端构建，
   入口为 `client/index.html` + `client/src/main.tsx`。

## 快照说明

本快照只包含源码与在用素材，不包含：`node_modules/`、构建产物（`client/dist/`、
`server/dist/`、`.tsbuildinfo*`）、数据库与存档（`app.db*`）、审计截图、
立绘的原始生成图与已被替换的旧版备份，以及任何密钥或凭据。
2026-12-25 重新导出，包含留存包（运势签 / 连营 / 周月目标与晋升 / 连击 /
相册感谢信 / 明日预告与离线收益 / 常客剧情 / 操作减负 / 阶段解锁）、f11 立绘修正，
以及故事包（人物小传三章 / 心结事件 / 情侣回访故事抉择 / 店铺主线六章 /
姻缘图谱 / 故事收集册）。
