# 婚恋介绍所 · 侧边栏版（Cupid Sidebar）

桌面侧边栏版的婚恋介绍所小游戏：挂在桌面边上随手玩，可以随时缩小放大。
这是与完整版并存的独立版本，存档独立、互不影响；完整版在仓库的另一个目录。

## 三种形态

一键切换、平滑缩放动画，并记住上次用的形态：

- **迷你条**：店招、金币/口碑、今日目标、待办红点、客户头像、摸店猫、推进一天、展开按钮。
- **侧边栏窄版**：约 320–392px 竖向单列，适合挂在桌面边上。
- **展开版**：宽版双栏面板，店面场景 + 客户卡网格。

## 玩法（精简闭环）

- 迷你店面里动漫人物立牌走动、冒气泡；店猫可点；选两位客户会牵起红线到约会桌。
- 每天 4 个时段：聊天打听（逐步揭示收入、爱好、身高、择偶要求与雷区/真心话）、安排介绍、领取回访等，成本都会明示。
- 六维契合度带加减分理由；四种约会场子可选；介绍成功赚金币和口碑。
- 每日目标三选一，达成有奖励；随机小事件二选一。
- 店面五级升级，从街角小铺一路升到月老殿（容量变大、介绍费倍率提高）。
- 情侣满月 / 半年 / 一年回访：感情稳定得红包口碑，分手则退费扣口碑。
- 铁哥们 / 铁姐们结拜彩蛋：同性高义气组合会结拜（主线仍是男女恋爱）。
- 自动存档，刷新不丢。

人物为二次元动漫立绘（非写实），共 44 张透明底 WebP 立绘：
年轻女性 18、年轻男性 18、成熟女性 4、成熟男性 4，位于
`client/src/assets/portraits/`。

## 目录结构

```text
sidebar/
├── client/
│   ├── index.html          # 入口页
│   ├── build.mjs           # 客户端打包（由 Space SDK 统一配置）
│   ├── tsconfig.json
│   └── src/
│       ├── App.tsx         # 主界面：三档形态、客户、配对、档案、经营
│       ├── scene.tsx       # 迷你店面场景（立牌走动、气泡、红线、店猫）
│       ├── portraits.ts    # 立绘分配（按性别/年龄池稳定分配、同店去重）
│       ├── types.ts        # 前后端共享类型
│       ├── api.ts          # 类型安全的服务端 action 客户端
│       ├── theme.css       # 主题与动画
│       ├── Widget.tsx      # 小组件形态
│       ├── widget-kit/     # 小组件 UI 套件
│       └── assets/portraits/  # 44 张动漫立绘（WebP）
├── server/
│   ├── tsconfig.json
│   └── src/
│       ├── actions.ts      # 服务端 actions（读档、聊天、介绍、推进、升级…）
│       ├── game.ts         # 游戏引擎（契合计算、每日目标、事件、回访…）
│       └── schema.ts       # 数据库 schema（单行 JSON 存档槽）
├── drizzle/                # 数据库迁移（仅结构，不含任何存档数据）
├── package.json
├── bun.lock / bunfig.toml
├── tsconfig.base.json
├── space.json              # Muse Space 元信息
└── icon.webp               # 图标
```

## 本地运行

这是一个 **Muse TypeScript Space**（React 前端 + 服务端 actions + SQLite 存档），
依赖 Muse 的 `@hatch/space-sdk`。`package.json` 里该依赖指向 Muse 环境内的
本地包（`file:/opt/hatch/.../space-sdk.tgz`），不在公共 npm 上，所以脱离 Muse
环境直接 `bun install` 会找不到这个包——这是预期行为，不是漏文件。

在 Muse 里运行：

1. 把本目录放回 Muse 的 `~/workspace/ts-spaces/` 下（目录名即 slug，
   如 `hun-lian-jie-shao-suo-ce-bian-lan-ban`），`space.json` 保持不变。
2. 通过 Muse 的 Space 构建/打开流程启动；首次打开会自动建档
   （迁移在 `drizzle/`，存档写入该 Space 自己的 `app.db`）。
3. 在 Muse 环境内也可以做类型检查：

   ```bash
   bun run typecheck   # client + server 两份 tsconfig
   bun run build       # build:server + build:client
   ```

想脱离 Muse 独立部署，需要自己替换两层：把 `@hatch/space-sdk` 的
`defineAction` / `createActionClient` 换成普通 HTTP 接口，并给
`server/src/actions.ts` 的存档读写接一个 SQLite（schema 见
`server/src/schema.ts`，游戏逻辑 `server/src/game.ts` 本身不依赖框架，
可直接复用）。

## 说明

- 本目录是源码快照：不含 `node_modules`、构建产物（`dist/` 等）、
  数据库与存档数据（`app.db*`）、以及任何密钥。
- 游戏状态为单行 JSON 存档（`game_saves` 表），与完整版存档完全独立。
