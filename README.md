# JBTI

求职人格娱乐测试：15 道情境题、证据式报告、潜历下一步、offer 对家调查与朋友验货。

## 本地预览

需要 Node.js 22.13+（内置 SQLite）。在项目目录运行：

```sh
node scripts/dev-server.mjs
```

打开 `http://127.0.0.1:8765`。可用 `JBTI_PORT=8766` 更换端口。
这个预览服务器将 API 指向本机，使用内存 SQLite，并使用本地报告兜底。
它不会调用线上数据库或付费 AI。重启服务器会清除邀请和埋点数据；浏览器内的旧邀请会因此失效。

## 文件结构

- `index.html`：既有纸面风格、人格/岗位库、答题与基础报告、QR 编码器。
- `questionnaire.js`：浏览器和 Worker 共用的题库；当前版本 4。第 4 版更新平分与隐藏人格规则，第 2、3 版报告沿用当时的判定和原题文案。
- `persona-cards.js`：18 张人格卡的台词、朋友评价和相邻人格。
- `report-core.js`：纯函数，负责证据提取、行动分流、AI 输出校验、对家关系判定。
- `experience.js` / `experience.css`：报告顺序、潜历入口、结果保存、分享与双向邀请。
- `worker.js`：DeepSeek 代理、调研、结构化报告、社交邀请和埋点接口。
- `schema.sql`：D1 表结构，追加创建，不删除现有调研记录。

普通静态托管需要一起上传 HTML、四个 JS 文件、CSS、封面插画 cover-chair.webp 和 18 张人格 WebP（含两张隐藏款插画）。
Worker 打包入口依赖 `questionnaire.js`、`report-core.js`，不要只复制 `worker.js` 单文件到在线编辑器。

## 上线接通项

1. 先在 D1 执行 `schema.sql`，再部署 Worker，最后发布前端。当前修改没有执行远程迁移或部署。
2. 在 Worker 环境配置 `DEEPSEEK_KEY`，D1 绑定继续使用 `JBTI_DB`；KV `JBTI_KV` 仍为可选。
3. `index.html` 的 `CONFIG.TOOL_LINKS` 填入潜历真实 HTTPS 功能链接：`radar`、`match`、`odyssey`、`resume`。
4. 设置 `CONFIG.SHARE_URL` 为公开测试地址。留空使用当前页面地址；本地地址无法让其他设备访问。
5. 默认 `HANDOFF_CONTEXT: false`。只有潜历实现并验证承接协议后才开启；开启后附带的 `jbti_context` 是 JSON：`{v:1,direction,preferences,action}`，仅携带方向与已选标签，不包含原始答题、自由回答或本地身份密钥。该参数可被用户修改，只能作为输入建议，不能作为身份或权限依据。
6. 潜历入口始终附加 `src=jbti`、`jbti_action=<route>`；点击不等于创建盯盘或完成任务，潜历需要显示确认状态。

配置为空时仍展示可执行的下一步，并明确提示入口未接通；不假装已为用户筛好岗位、创建任务或上传简历。

## API / 数据约定

- `POST /report`：`{qv, answers, dream, picked, custom}`。服务器验证版本与答案索引，重建证据与行动方向；AI 只生成 headline/insight。返回 `mode: ai | local`。缺少密钥、超时、无效 JSON、错误证据编号均返回本地证据报告。
- `POST /rival`：`{a,b}` 公共画像；本地计算关系，AI 只补充一句点评。
- `POST /social/create`：`{id,ownerKey,kind,profile,headline}`。ID 和密钥使用 128 位随机串，创建支持相同参数重试。
- `POST /social/read`：`{id}`，仅返回分享内容。
- `POST /social/respond`：`{id,actorKey,profile}` 、`{id,actorKey,vote,nick}`、`{id,actorKey,actual}` 或旧格式 `{id,actorKey,reaction}`。同浏览器重复提交更新同一条记录，每份邀请最多 100 位回应者。
- `POST /social/status`：`{id,ownerKey}`，仅发起者密钥可读取回音；不返回参与者密钥。
- `POST /track`：匿名事件批量写入。最多 50 条、总请求体最多 16 KiB；只接受事件及字段白名单。原始输入、邀请密钥、完整 referrer 不写入事件参数。

新版朋友评价邀请只公开昵称、人格和卡面台词。对家邀请的公共画像包含昵称、人格、娱乐分数、职业大类和四轴倾向；自由填写的理想职业若没有命中本地类目，公开展示“未归类”。原始答案及顾虑不会存入社交邀请表。
拥有邀请链接的人能看到分享内容，因此它不是私人访问链接。邀请 30 天后不可访问；浏览器报告也按题库版本与 30 天期限失效。
数据库清理可由运营在维护时删除过期 `social_entries` 和 `social_rooms`，以及超过保留期限的 `events`；本次没有创建定时任务。

原有 `/extract`、`/roast`、`/combo`、`/duo`、`/survey`、`/chips` 保留，支持前后端分批发布。
新前端遇到旧 Worker 时，个人报告会回退本地；对家调查可退回带公开画像的旧式链接，但这种备用链接不能向发起者回传结果，会明确提示朋友分享回去。

## 测试

```sh
node --test tests/core-worker.test.mjs
```

覆盖四路分流、证据引用、对称关系、未知方向、AI 异常兜底、真实 SQLite 建表/查询、邀请往返与权限、幂等回应、事件字段过滤和请求上限。

本地预览启动后，有 Playwright 和 Chrome 的环境可运行：

```sh
node tests/browser-smoke.cjs
```

Playwright 在外部目录时设置 `NODE_PATH`。`JBTI_BROWSER` 默认 `chrome`，`JBTI_TEST_URL` 默认本地 8765。
浏览器测试覆盖真实答题、未接通入口、PNG 分享、两个独立浏览器间调查、回音、结果恢复、无需重测、朋友验货及 320/390/1440 宽度。
图片保存在 `/private/tmp/jbti-*.png`（测试环境路径）。

## 内容与测量边界

题库 v2 替换三道题，原人格四轴仍由其他情境题计算；新题主要识别求职行为与下一步需要。分流不依赖人格刻板印象。
隐藏人格分数改为答案确定性取值，刷新不变；人格“占比”已从报告移除，避免把预设数当成统计。
对家指数是娱乐规则，并非真实竞争或录用概率；未归类/未定方向不显示虚构分数。
没有真实受试者校准数据，不把模拟测试称为心理测量验证。
实际 AI 文风仍需接通密钥后用代表性答案复核；自动检查保证结构与证据编号，不能保证每一句模型推断都准确。

现有 `ANALYTICS.md` 为 v1 交接方案；v2 在其事件协议上增加 `action_select`、`invite_open`、`invite_accept`、`proof_react`、`report_feedback`。
第 4 版完测看 `result_view` 中的 `qv=4`，排除 `restored=1` 的旧报告回看。

首轮 12 人测试可在公开首页地址后附上 `?src=pilot12`，只给首批参与者发这个入口。邀请语可以用「做个三分钟的求职人格小测试」。朋友从参与者生成的验货邀请进入。用 `invite_open`（`kind=proof`）确认邀请打开，用 `proof_react` 确认朋友投票，再按匿名访客和时间顺序核对 `test_start` 与新版完测。同一访客重复打开只计一次，排除邀请者自开。复制链接、保存图片和调起分享分别记录，单凭这些动作无法判断朋友是否收到。访谈时再问「你发给了谁，当时配了什么话？」或「看到结果时，你第一反应是什么？」。
潜历内的首次有效行动需要由潜历端回传，目前只记录入口点击，不宣称跨产品转化已经可测。

## 结果页的潜历岗位卡

第 5 题选了靠朋友转发、偶尔刷或先收藏，又填写了能匹配的求职方向时，自己的结果页会在分享按钮下面展示一份岗位。朋友打开的分享卡不附带求职目标。点岗位只访问潜历试测站的 `/jobs/{id}`。

清单来自潜历访客能打开的岗位列表与单岗详情。每日北京时间 07:23 安排重新核查，核查成功后更新 `opportunities.json` 并请求发布试测页面。需要手工复核时，可在 GitHub Actions 运行 **Refresh pilot job cards**。本机装有 Playwright 和 Chrome 时也可运行 `node scripts/refresh-opportunities.cjs`。只展示距上次核查不足 72 小时、尚未到达北京时间截止日的记录。

看见岗位卡用 `sec_view` 的 `sec=opportunity`，点进详情用 `tool_click` 的 `tool=opportunity`。
