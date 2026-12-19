# 随行条件 · 旅游攻略 Agent

面向多代同游的条件化攻略决策助手：输入城市、天数、同行人员、步行强度与设施需求，检索结构化攻略片段，调用 DeepSeek 流式生成带出处溯源的行程。

## 📂 目录说明
- `/src`：后端 Node.js 核心逻辑
  - `server.js`：Express 入口，SSE 接口与片段查询接口
  - `deepseek.js`：OpenAI SDK 兼容层，流式调用 DeepSeek
  - `retrieve.js`：城市硬过滤 + 同行人员/步行强度/设施加权打分，返回 Top 8
  - `prompt.js`：条件与片段组装 System/User Prompt
  - `normalize.js`：中英文条件枚举归一化（前端标签 ↔ 接口枚举）
  - `store.js` / `preprocess.js`：JSON 存取与长文本分块
- `/data`：结构化片段模拟数据库（MVP 阶段用 JSON）
- `/prototype`：高保真交互原型，由 Express 直接托管，与接口同源
- `/docs`：系统设计说明书、UML 图与答辩材料

## 🚀 快速运行
1. 复制 `.env.example` 为 `.env`，填入 `DEEPSEEK_API_KEY`
2. `npm install`
3. `npm start`
4. 打开 `http://localhost:3000/home.html`（原型页面已由服务端托管，不要用 `file://` 打开）

健康检查：`GET http://localhost:3000/api/health`

> 生成速度：`deepseek-flash` 默认开启思考模式，实测一条行程要先推理约 25 秒才出首字；`src/deepseek.js` 默认传 `reasoning_effort: "none"`，首字约 0.2–0.6 秒、整体 2–5 秒。需要恢复深度思考时设置环境变量 `DEEPSEEK_REASONING=low|medium|high`。

## 📚 真实旅游文本与出处标注

`seed/real-guides.json` 收录了 8 篇来自官网 / 本地宝的真实页面摘录（杭州、苏州、成都各若干），每篇保留：

- `source`：发布机构（如「苏州博物馆官网」「杭州西湖风景名胜区管委会官网」）
- `sourceUrl`：原文链接；`publishedAt`：发布日期
- 每个片段：`location`、`content`（原文摘录）、`sourceRef`（文章名 + 条款/章节 + 日期）、以及人工对照原文标注的 `walkingLevel` / `babyFacility` / `accessibility` / `suitableCrowd` / `rainyBackup`

导入（幂等，已导入的会跳过）：

```bash
npm run seed:real
```

导入后出处浮层会显示真实来源与「查看原文 ↗」，后台「片段预览」也会显示原文链接。后台「导入长攻略」弹层同步支持填写原文链接与发布日期。

## 🔌 前后端契约

### 提交条件（home → localStorage）
`localStorage["suiqian.query"]`：

```json
{
  "city": "杭州",
  "days": 2,
  "companions": ["elderly", "child", "adult"],
  "companionLabels": ["老人", "小孩", "成人"],
  "facilityNeeds": ["baby_room", "accessible"],
  "facilityLabels": ["母婴室", "无障碍"],
  "weather": ["rain"],
  "weatherLabels": ["雨天"],
  "walkingLevel": "低",
  "extraInput": "老人腿脚不便，希望每天两次休息",
  "createdAt": 1730000000000
}
```

带 `Label` 的字段只用于界面展示，真正参与检索的是英文枚举。字段映射：

| 表单标签 | 接口枚举 |
| --- | --- |
| 老人 / 小孩 / 成人 / 宠物 | `elderly` / `child` / `adult` / `pet` |
| 母婴室 / 无障碍 / 亲子餐厅 / 地铁直达 / 轮椅租借 | `baby_room` / `accessible` / `family_restaurant` / `metro` / `wheelchair` |
| 晴 / 阴 / 雨 | `sunny` / `cloudy` / `rain` |

后端 `normalize.js` 同时兼容中文与英文输入，直接 `curl` 传中文不会丢条件。

### POST `/api/query/stream`
请求体同上（可只传枚举字段）。响应为 `text/event-stream`，事件序列：

| 事件 | 内容 |
| --- | --- |
| `meta` | `{ model, retrievedChunks, chunkIds, query, chunkBrief }`，`chunkBrief[n-1]` 对应正文里的 `[片段N]` |
| `chunk` | `{ text }`，增量文本 |
| `done` | `{ status: "ok", retrievedChunks }` |
| `error` | `{ type: "no_result" \| "invalid_query" \| "agent_error", message }` |

### GET `/api/chunks/:chunkId`
返回单个片段全文（`content`/`location`/`walkingLevel`/`babyFacility`/`accessibility`/`sourceRef`/`source`/`sourceUrl`/`publishedAt`），供出处浮层使用。

## 🧩 前端渲染约定
- `result.html` 用 `fetch` + `ReadableStream` 手动解析 SSE（`EventSource` 不支持 POST）。
- 正文按行渲染：`【小节】` → 小节标题，`Day N · 标题` → Day 徽标，`- 上午 09:00 …` → 时段条目。
- `[片段N]` 会被替换成可点击标签，点击时用 `meta.chunkIds[N-1]` 请求 `/api/chunks/:chunkId` 并弹出原文。
- `generating.html` 只负责转场动画，真正的请求只由 `result.html` 发起，避免重复请求。

## 🧪 手工联调清单
1. 杭州 + 2 天 → 正常流式输出，正文出现可点的 `[片段N]`
2. 北京 → 命中 `no_result` 错误态，提示更换城市
3. 把步行强度从「低」改成「高」→ 侧栏引用顺序变化（打分生效）
4. 点「停止生成」→ 已输出内容保留，状态变为已停止
