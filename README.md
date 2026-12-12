# 试卷审校编辑台

编辑试卷题目，标注审校意见与修改痕迹，保存后可按版本对比审校过程。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 题目编辑 | `question` | 题目编辑 | 题目标题、题目正文、试卷编号 |
| 选项编排 | `option` | 选项编排 | 题目编号、选项编号、选项内容 |
| 答案设置 | `answer` | 答案设置 | 题目编号、正确答案、评分规则 |
| 审校意见 | `correction` | 审校意见 | 题目编号、意见类型、意见内容 |
| 知识点标注 | `knowledge` | 知识点标注 | 题目编号、知识点名称、认知层次 |
| 难度等级 | `difficulty` | 难度等级 | 题目编号、预估难度、区分度指标 |
| 试卷组合 | `paper` | 试卷组合 | 试卷编号、组卷方案、总分值 |
| 修改痕迹 | `trace` | 修改痕迹 | 题目编号、修改前文本、修改后文本 |
| 题目来源 | `origin` | 题目来源 | 题目编号、来源年份、原始出处 |
| 复核记录 | `review` | 复核记录 | 题目编号、复核结论、复核日期 |
| 题型分类 | `type` | 题型分类 | 分类名称、答题方式、计分规则 |
| 版面排布 | `layout` | 版面排布 | 试卷编号、题目顺序、页面对应 |
| 密封信息 | `seal` | 密封信息 | 试卷编号、密级标签、启用时间 |
| 印制登记 | `print` | 印制登记 | 试卷编号、印刷数量、领用单位 |
| 回收记录 | `recall` | 回收记录 | 试卷编号、回收数量、销毁日期 |
| 审校交接 | `handover` | 审校交接 | 试卷编号、交出审校员、接手审校员 |
| 统计报表 | `report` | 统计报表 | 试卷编号、审校通过率、平均难度 |
| 质量稽核 | `audit` | 质量稽核 | 试卷编号、稽核结论、稽核日期 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `exam-proof-desk:entries` 这一项，或调用 `resetModule(模块)`。

## 印制校样与考生校样印次

在「印制校样」（`/print-proofs`，印务窗口）登记试卷号、题号、正文、用途和内部备注。校样预览保留段落、强调（`em`/`strong`）和列表（`ol`/`ul`/`li`），按题准印或退回；刚登记的题（含待校）立即出现在原预览中，内部备注只在印务窗口核看。

考生校样有两个公开入口，且共用同一次准印决定与同一套清洗渲染（`src/proof/candidate.ts` + `src/proof/content.ts`）：

1. **考生预览**：独立公开页 `frontend/candidate.html`（构建后为 `candidate.html`），也可经路由 `/candidate?paper=<试卷号>` 打开；按当前记录实时渲染，另一窗口撤回准印后刷新即不再包含失效题，绝不借用旧预览。
2. **实际领件下载**：印务窗口的「下载考生校样」（文件名仍为 `proof-<试卷号>.html`），以及考生预览页的「领取考生校样」。下载内容只包含该卷用途为「考生」且状态为「准印」的题；题号（`第 N 题`）、白名单强调与列表顺序在预览和文件中逐字一致。

两个公开结果都由白名单重建元素生成，源稿上的 `class`/`style`/`id`/`data-*` 等装饰属性、注释、内部备注、状态、校样 id 等内部标记一律不进入预览 DOM 或下载文件。

每次签发都会在本地台账（`exam-proof-desk:proof-editions-v1`）登记一个**印次回执**（编号形如 `YC-YYYYMMDD-XXXX-NN`），保存当时交付题目的不可变快照、事件链，并可下载 `receipt-<印次>.json`。已交出的考生件保持原样：后续撤回或撤换不改写旧印次，凭印次编号可在「印次回执」台（页面内嵌于印制校样页，也可访问 `/receipts?edition=<印次号>`）查回原内容。

当某题签发后被另一窗口退回整题、而同题号替换稿尚未准印时，考务持同一回执试办会得到明确的「先等复核」结论（不能领件）；替换稿准印后可二选一办理：

- **撤换 + 勘误（更正）**：在原预览登记并准印同题号替换稿后，于回执台对原印次办理「出一张更正（勘误）」，生成只含替换题的勘误件（`erratum-<印次>.html`，新印次 `kind=勘误`、`basedOn=原印次`），旧题正文不会混入新件；
- **旧件只可查回 + 补领整份**：先把原印次转为「只可查回」，等替换稿重新准印确认后，「补领整份」生成包含当前全部准印考生题的新整份（`proof-reissue-<印次>.html`）。

回执试办结论状态码：`wait-review`（等待复核）、`ready-erratum`/`erratum-issued`（可领勘误）、`archive-wait`/`ready-reissue`/`reissue-issued`（归档等待或可补领）、`unchanged`（原印次仍有效，可按当前决定再出件）、`not-found`。跨窗口（同浏览器上下文的多个标签页/窗口）通过 `storage` 事件与同页自定义事件实时同步。

维护人员在 `frontend` 目录执行 `INTERNAL_DEBUG=1 npm run build`，然后执行 `npm run publish-proof -- EDITION-01` 生成一次印次交付。部署只使用 `proof-releases/EDITION-01/public`（其中 `candidate.html` 是考生预览公开入口）。同一印次的 `private` 保存构建调试资料和签发回执，应留在维护端。已签发印次目录不会被同名指令覆盖。维护人员可以执行 `npm run locate-proof -- proof-releases/EDITION-01 assets/<脚本名>.js <行号> <列号>`，按签发回执核对脚本和调试资料并定位源码。

考生校样收拢逻辑配有纯状态机单测：`cd frontend && npm test`（`src/proof/__tests__/proof-workflow.test.ts`，覆盖选择器一致性与回执试办全状态）。
