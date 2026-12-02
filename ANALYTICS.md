# JBTI 数据埋点交接 Brief

> 交接对象：后端工程师。目标：实现全链路行为埋点，支撑题库优化、留存与转化分析。
> 本文档自包含，不需要读完整代码库即可动工。有疑问先查本文档末尾「边界情况」。

---

## 1. 背景与现状

JBTI 是一个求职人格测试 H5（纯静态 `index.html`）+ Cloudflare Worker 代理（`worker.js`）。
已有基础设施，埋点体系直接复用：

| 组件 | 现状 |
|---|---|
| Worker | `small-limit-15c4`，已有 `/extract` `/roast` `/combo` `/duo` `/survey` `/chips` 端点 |
| D1 | 库 `jbti-survey`（binding `JBTI_DB`），已有 `pain_points` 调研表（见 `schema.sql`） |
| KV | 可选绑定 `JBTI_KV`（缓存 + 动态标签池） |
| 用户标识 | `sid`：前端 localStorage 持久随机串（键 `jbti_sid`），已用于 `/survey`，无 PII |
| 渠道参数 | 分享链接已带 `?src=xhs/wx/dy/sys/qr/duo`，进站时存入 `S.src` |

**分工**：后端负责 `/track` 端点、建表、报表 SQL；前端埋点代码也在本仓库 `index.html`（触发位置已在事件字典中标注到函数名）。

---

## 2. ID 体系与事件信封

| 字段 | 说明 |
|---|---|
| `sid` | 跨访问的匿名用户 ID（已有）。用于回访/留存 |
| `vid` | 每次页面加载随机生成（8 位随机串）。单次访问漏斗的主键 |
| `seq` | 会话内自增序号，从 1 开始。用于排序与丢包检测 |
| `t` | 距页面打开的毫秒数（`performance.now()` 取整）。**所有时长都用 t 差值计算，不使用客户端时钟** |
| `qv` | 题库版本号（前端常量 `QV`，当前 =1）。改题必须 +1，否则历史数据失效 |

上报信封（一个 HTTP 请求 = 一批事件）：

```json
{
  "sid": "s8f3k2j9x0",
  "vid": "v7d92hf1",
  "events": [
    { "seq": 1, "t": 12, "ev": "page_view", "p": { "src": "xhs", "ref": "xhslink.com", "dev": "m", "ret": 0, "duo": 0, "qv": 1 } },
    { "seq": 2, "t": 8300, "ev": "test_start", "p": {} }
  ]
}
```

---

## 3. 客户端采集规范（前端实现，后端需知晓约束）

- 事件先进内存队列，触发上报的三个条件：**队列 ≥10 条**、**距上次上报 ≥5 秒且队列非空**、**`pagehide`/`visibilitychange:hidden`**（此时必须用 `navigator.sendBeacon`，普通 fetch 在页面关闭时会被浏览器丢弃，退出类数据全靠它）。
- 上报失败不重试、不缓存（fire-and-forget），埋点绝不能影响主流程。
- `CONFIG.API_BASE` 为空（纯前端演示模式）时埋点整体静默关闭。
- 单事件 `p` 序列化后 ≤200 字符，超出由前端截断。

---

## 4. 事件字典（唯一权威定义）

事件名白名单共 24 个，`/track` 收到白名单以外的 `ev` 直接丢弃该条。

### 4.1 漏斗主链路

| ev | 触发位置（index.html 函数） | p 参数 | 回答的业务问题 |
|---|---|---|---|
| `page_view` | 脚本初始化 | `src`渠道 `ref`来源域名(仅host) `dev`:m/d `ret`:0/1回访 `duo`:0/1带合盘邀请 `qv`题库版本 | 流量、渠道、回访率 |
| `gallery_open` | `openGallery()` | — | 图鉴是助攻还是分流 |
| `test_start` | `startTest()` | — | 落地转化率；`t` 即落地页停留时长 |
| `q_view` | `renderQ()` | `q`题号0-14 `dir`:f前进/b后退 | 逐题曝光（流失曲线分母） |
| `q_answer` | `pick(i)` | `q` `opt`选项序号 `ms`本题耗时 `chg`:0/1是否改答案 | 每题耗时、区分度、回改率 |
| `q_back` | `prevQ()` | `from_q` | 哪道题引发回头改 |
| `quiz_done` | `nextQ()` 末题分支 | — | 完测率 |
| `dream_submit` | `submitDream()` | `mode`:chip/typed/empty `label`类目 | 理想工作输入质量 |
| `probe_view` | `renderProbe()` | `framing`:F1/F2/F3 | 追问屏曝光（框架A/B分母） |
| `probe_submit` | `submitProbe()` | `n`选中数 `custom`:0/1 `skip`:0/1 | 三种提问框架跳过率对比 |
| `result_view` | `showResult()` | `persona` `jb` `hidden`:0/1 | 最终到达率 |

### 4.2 结果页行为

| ev | 触发位置 | p 参数 | 回答的业务问题 |
|---|---|---|---|
| `sec_view` | `showResult()` 挂 IntersectionObserver（阈值0.4，每区块每 vid 只报一次） | `sec`:roast/sym/share/duo/stage/combo/toolkit/footer | 结果页各区块触达率；toolkit 触达率 = 潜历转化天花板 |
| `roast_done` | `runRoast()` 完成回调 | `mode`:ai/local | AI 在线率 |
| `combo_run` | `runCombo()` 校验通过后 | — | MBTI×星座参与率 |
| `duo_invite` | `copyDuoLink()` / `sameDeviceDuo()` | `mode`:link/device | 合盘发起率 |
| `duo_view` | `renderDuoSection()` | `score` `title` | 合盘完成量 |
| `share_open` | `openShare(k)` | `plat`:main/xhs/wx/dy/sys | 分享意愿 |
| `share_act` | `copyFor()`/`saveCard()`/`sysShare()` | `act`:copy/save/sys `plat` `ok`:0/1 | 渠道分布、动作成功率 |
| `tool_click` | `openTool(k)` | `tool`:jobs/ddl/ats | 潜历入口点击率 |
| `stage_pick` | 身份 chip 点击 | `stage` | 结果页问卷完成率 |
| `restart` | `restart()` | — | 复测意愿 |

### 4.3 系统事件

| ev | 触发位置 | p 参数 | 用途 |
|---|---|---|---|
| `vis` | `visibilitychange` | `s`:h/v | 修正停留时长（扣除后台时间） |
| `exit` | `pagehide`（随最后一批 sendBeacon） | `screen`当前屏id `q`当前题号(答题中才有) | **退出点定位**："做了几题就退出"从这里来 |
| `err` | `window.onerror` | `m`错误摘要≤80字 | 前端报错监控 |

---

## 5. `/track` API 契约

```
POST /track          Content-Type: application/json（sendBeacon 可能发 text/plain，需兼容）
请求体：见第2节信封
响应：{ "ok": true, "n": <实际写入条数> }    （sendBeacon 不读响应，保持 200 即可）
```

校验规则（不合规静默丢弃单条，不报错）：
- `events` 数组长度 ≤50，超出整包丢弃（防刷）
- `ev` 必须在白名单内；`sid` ≤24 字符；`vid` ≤16；`t` ∈ [0, 86400000]；`p` 序列化后 ≤200 字符
- 写入用 D1 `batch()` 一次提交，禁止逐条 await
- 地域富化：仅当批内含 `page_view` 时，从 `request.cf` 取 `country·region·city` 写入该行 `region` 列。**不存 IP，不存完整 UA**
- CORS 与现有端点一致（`Access-Control-Allow-Origin: *`）

---

## 6. 表结构（追加到 schema.sql 执行）

```sql
CREATE TABLE IF NOT EXISTS events (
  id  INTEGER PRIMARY KEY AUTOINCREMENT,
  ts  TEXT DEFAULT (datetime('now')),   -- 入库时间 UTC
  sid TEXT, vid TEXT, seq INTEGER,
  t   INTEGER,                          -- 距页面打开毫秒数
  ev  TEXT,                             -- 事件名（白名单24个）
  p   TEXT,                             -- 参数 JSON ≤200字符
  region TEXT                           -- 仅 page_view 行填写
);
CREATE INDEX IF NOT EXISTS idx_ev_vid  ON events(vid);
CREATE INDEX IF NOT EXISTS idx_ev_name ON events(ev, ts);
```

与调研表打通：`events.sid = pain_points.sid`（同一人），`page_view` 时间戳与 `pain_points.ts` 可对齐单次会话。

---

## 7. 指标口径与现成 SQL

均通过 `npx wrangler d1 execute jbti-survey --remote --command "..."` 执行。

**总漏斗（近7天）**
```sql
SELECT
 COUNT(DISTINCT CASE WHEN ev='page_view'   THEN vid END) pv,
 COUNT(DISTINCT CASE WHEN ev='test_start'  THEN vid END) started,
 COUNT(DISTINCT CASE WHEN ev='quiz_done'   THEN vid END) finished,
 COUNT(DISTINCT CASE WHEN ev='result_view' THEN vid END) result,
 COUNT(DISTINCT CASE WHEN ev='share_open'  THEN vid END) shared
FROM events WHERE ts > datetime('now','-7 day');
```

**逐题存活曲线（找断崖题）**
```sql
SELECT json_extract(p,'$.q') q, COUNT(DISTINCT vid) viewers
FROM events WHERE ev='q_view' GROUP BY q ORDER BY CAST(q AS INT);
```

**每题健康度（耗时+回改，两项同时超标的题优先重写）**
```sql
SELECT json_extract(p,'$.q') q, COUNT(*) n,
 CAST(AVG(json_extract(p,'$.ms')) AS INT) avg_ms,
 ROUND(100.0*SUM(json_extract(p,'$.chg'))/COUNT(*),1) chg_pct
FROM events WHERE ev='q_answer' GROUP BY q ORDER BY CAST(q AS INT);
```
（注：SQLite 无内置中位数，日常看 avg 前先用 `ms < 60000` 过滤挂机样本；需要严格中位数时导出本地算。）

**结果页区块触达率**
```sql
SELECT json_extract(p,'$.sec') sec,
 ROUND(100.0*COUNT(DISTINCT vid)/(SELECT COUNT(DISTINCT vid) FROM events WHERE ev='result_view'),1) reach_pct
FROM events WHERE ev='sec_view' GROUP BY sec ORDER BY reach_pct DESC;
```

**分享渠道 → 回流矩阵**
```sql
SELECT json_extract(p,'$.plat') plat, COUNT(*) share_cnt,
 (SELECT COUNT(*) FROM events e2 WHERE e2.ev='page_view' AND json_extract(e2.p,'$.src')=json_extract(events.p,'$.plat')) inbound
FROM events WHERE ev='share_act' GROUP BY plat;
```

**合盘 K 因子**（>1 为自增长）：
`K = (page_view where p.duo=1 的 vid 数 × 这些 vid 的完测率) ÷ duo_invite 的去重 sid 数`

**留存**：`ret=1` 的 page_view 占比；严格口径用同一 `sid` 跨天出现。

**提问框架 A/B**
```sql
SELECT json_extract(p,'$.framing') f,
 ROUND(100.0*SUM(json_extract(p,'$.skip'))/COUNT(*),1) skip_pct, COUNT(*) n
FROM events WHERE ev='probe_submit' GROUP BY f;
```

---

## 8. 容量与演进

- 每会话约 35–50 条事件。D1 免费档写入 10 万行/天 ≈ **2000 会话/天**；付费档 ($5/mo) 5000 万行/月，足够撑到爆款量级。
- 日活 >5000 会话时迁移 Cloudflare Analytics Engine：Worker 里把 `batch insert` 换成 `env.AE.writeDataPoint()`，客户端协议不变。建议 `/track` 内部把「写入」抽成单独函数，为此留好切换点。
- 数据保留：events 表按月归档或 `DELETE WHERE ts < datetime('now','-90 day')`，避免免费档 5GB 存储上限。

## 9. 隐私红线

不采集：IP、完整 UA、完整 referrer URL（只留 host）、任何输入框内容明文（`dream`/`custom` 只进 `pain_points` 调研表，不进 events）、任何 PII。页面已有「匿名收集，仅用于改进推荐」声明，埋点范围不得超出。

## 10. 边界情况

1. **回看不重复计曝光**：`q_view` 带 `dir`，流失曲线只统计 `dir='f'` 的首次曝光。
2. **刷新 = 新 vid**：同一 sid 短时间多个 vid 属正常，漏斗以 vid 为主键。
3. **localStorage 被禁**（无痕模式）：sid 每次随机，留存指标会低估，`ret` 以 localStorage 写入成功为准。
4. **`restart()` 会整页刷新**：restart 事件必须在 `location.reload()` 之前入队并随 sendBeacon 发出。
5. **combo/duo 的 AI 请求失败**走本地模板，`roast_done.mode` 区分，不影响事件本身。
6. **题库改版**：改任何题干/选项前，`QV` 常量 +1，分析时按 `qv` 分段，禁止跨版本混算每题指标。

## 11. 验收清单

- [ ] 建表后 `/track` 上线（先于前端发布，空跑无害）
- [ ] 正常完测一次：events 里该 vid 有完整链路（page_view→test_start→15×q_view→…→result_view），seq 连续无跳号
- [ ] 答题中途直接关标签页：能查到 `exit` 事件且 `p.q` 正确
- [ ] 断网状态完测：主流程无报错、无弹窗（埋点静默失败）
- [ ] 带 `?duo=` 链接进站：page_view 的 `p.duo=1`
- [ ] 单批 51 条事件被整包拒绝；未知事件名单条丢弃
- [ ] sendBeacon 的 `text/plain` Content-Type 能被正确解析
