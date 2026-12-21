/*
 * 研习室 · CCAA 五科备考站 —— 题库与讲解内容编写规范
 * 供分科扩充题库时对照使用；tools/build-bank.mjs --dry 与 tests/validate-bank.mjs 会逐项机器校验。
 *
 * 现状（2026-12）：题库已扩充到 1518 题（五科各 5 套固定卷，共 25 套，卷间不重复）+ 37 章前端/研发模拟审核案例。
 * 新增题目不再直接手改 data/questions-*.js，而是写 data/src/src-<科目>-*.js（题目源）与
 * data/src/cases-<科目>.js（案例源），由 tools/build-bank.mjs 构建输出。
 */

# 内容编写规范（题库 + 讲解）

## 1. 文件

| 科目 | 代码 | 题目源文件（手写） | 构建输出（勿手改） | 案例源文件 | 讲解文件 | 章节前缀 |
| --- | --- | --- | --- | --- | --- | --- |
| 认证通用基础 `general` | GEN | `data/src/src-general-*.js` | `data/questions-general.js` | `data/src/cases-general.js` | `data/learn-general.js` | g |
| 信息技术服务管理体系基础 `itsms` | ITS | `data/src/src-itsms-*.js` | `data/questions-itsms.js` | `data/src/cases-itsms.js` | `data/learn-itsms.js` | i |
| 质量管理体系基础 `qms` | QMS | `data/src/src-qms-*.js` | `data/questions-qms.js` | `data/src/cases-qms.js` | `data/learn-qms.js` | q |
| 管理体系认证基础 `mgmt` | MGT | `data/src/src-mgmt-*.js` | `data/questions-mgmt.js` | `data/src/cases-mgmt.js` | `data/learn-mgmt.js` | m |
| 信息安全管理体系基础 `isms` | ISM | `data/src/src-isms-*.js` | `data/questions-isms.js` | `data/src/cases-isms.js` | `data/learn-isms.js` | s |

章节 ID、标题以 `data/subjects.js` 为准。所有文件都是可直接 `<script>` 引入的普通脚本（IIFE），不使用 `import/export`、`fetch` 或任何依赖；`data/src/*` 只在构建时由 Node 读取，不随页面加载。`data/src/base-bank.json` 是首版 319 道原创题的快照（构建时位于新题之前，请勿改动，保证旧 ID 与解析稳定）。

## 2. 源文件结构与构建

### 2.1 题目源（`data/src/src-<科目>-*.js`）

```js
(function () {
  var CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  CCAA.addBankSrc("qms", {
    // 单选 9 字段：章节, 知识点, 题干, 正确项, 干扰项1, 干扰项2, 干扰项3, 解析, 来源
    single: [["q1", "质量管理的定义", "题干……", "正确项", "干扰项一", "干扰项二", "干扰项三", "解析……（≥30 字）", "大纲 3.1……"]],
    // 多选 7 字段：章节, 知识点, 题干, "正确1|正确2", "错误1|错误2|错误3", 解析, 来源（正确 2–3 项、错误 2–3 项、合计 4 或 5 项）
    multi: [["q1", "过程方法", "题干……", "正确1|正确2", "错误1|错误2|错误3", "解析……", "大纲 3.1……"]],
    // 判断 6 字段：章节, 知识点, 陈述, "T"/"F", 解析, 来源
    judge: [["q1", "PDCA", "陈述……", "T", "解析……", "大纲 3.1……"]],
    // 问答 / 案例 / 综合 6 字段：章节, 知识点, 题干, 解析, 来源, [[要点文本, 分值], ...]
    essay: [["q1", "质量目标", "题干……", "解析……（≥100 字）", "大纲 3.1……", [["要点……", 2], ["要点……", 2], ["要点……", 2], ["要点……", 2], ["要点……", 2]]]],
    case: [],
    integrated: []
  });
})();
```
- 单选题干扰项与正确项由构建器按固定随机种子均衡分配正确项位置（全科 A/B/C/D 各占 20%–30%，且不出现连续 4 个同位置）；**不要**在源里指定正确项位置。
- 多选题正确项 / 干扰项顺序也由构建器按种子打乱；源里只按「正确在前、干扰在后」写。
- 编号（`QMS-S-001` 等）由构建器在 `base-bank.json` 各题型最大序号之后自动续编，不要在源里写 ID。
- 文件名 `src-<科目>-NN.js` 顺序加载；同一科目可拆多个文件。

### 2.2 案例源（`data/src/cases-<科目>.js`）

```js
(function () {
  var CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  CCAA.CASE_SRC["q1"] = {
    title: "案例标题（≥4 字，37 章各不相同）",
    scene: "前端 / 研发场景描述（≥20 字），如某软件公司迭代评审或发布前检查……",
    facts: ["客观事实 1", "客观事实 2"],        // 2–4 条，每条 ≥ 8 字
    evidence: ["可核验证据 1", "可核验证据 2"],  // 2–4 条（记录、日志、评审纪要、配置项等）
    judgment: ["审核判断 1", "审核判断 2"],      // 2–4 条（符合 / 不符合 / 需观察及依据）
    followup: ["追查建议 1", "追查建议 2"]       // 2–4 条（下一步抽样、访谈、跟踪验证）
  };
})();
```
每章一条，覆盖 `subjects.js` 全部 37 章；不要出现真实企业名、真实人名或个人信息，不写「真题 / 押题 / 保过 / 包过 / 原题」。

### 2.3 构建与输出结构

```bash
node tools/build-bank.mjs --dry                # 只校验全部源文件
node tools/build-bank.mjs --dry --subject qms  # 只校验一科
node tools/build-bank.mjs                      # 校验通过后写出 data/questions-*.js 与 data/cases.js
```

```js
(function () {
  "use strict";
  var CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  CCAA.BANK = CCAA.BANK || {};
  CCAA.BANK["general"] = {
    subject: "general",
    papers: [                            // 5 套固定卷，卷间题目不重复；每卷按 单选→多选→判断→问答→案例→综合、同题型按章节顺序
      { id: "general-p1", no: 1, title: "固定卷 1", questions: ["GEN-S-001", "…"] }
      /* … p2–p5 */
    ],
    paper: ["GEN-S-001", "…"],           // 兼容字段，恒等于 papers[0].questions
    questions: [ /* 全部题对象（固定卷题在前，额外练习题在后） */ ]
  };
})();
```
`data/cases.js` 输出 `CCAA.CASES = { "<章节ID>": { title, scene, facts, evidence, judgment, followup } }`。

## 3. 题目对象

### 3.1 客观题（single / multi / judge）

```js
{
  id: "GEN-S-001",            // 科目代码-题型字母-三位序号；S单选 M多选 J判断 E问答 C案例 I综合
  subject: "general",         // 与 bank.subject 一致
  chapter: "g1",              // 章节 ID，必须在 subjects.js 中属于本科
  point: "合格评定的对象",      // 知识点，2–24 字
  type: "single",             // single | multi | judge
  stem: "题干……",             // ≥ 12 字；不得出现“正确答案/答案见解析”等泄露表述
  options: [                  // single: 恰好 4 项 A–D；multi: 4 或 5 项 A–D/A–E；judge: 固定两项
    { "key": "A", "text": "……" }
  ],
  answer: ["B"],              // 正确选项 key 数组；single/judge 恰好 1 个；multi 为 2 个及以上且不能全选
  score: 1,                   // single 1；multi 2；judge 1
  explanation: "……",          // 手写解析 ≥ 30 字：说明为什么对、其余选项错在哪
  source: "大纲 3.1.1；GB/T 27000《合格评定 词汇和通用原则》"
}
```

- 判断题：`options` 固定 `[{key:"A",text:"正确"},{key:"B",text:"错误"}]`，`stem` 是一句可判定真假的陈述。
- 多选题至少 2 个正确选项，且不能所有选项都正确；至少 1 个错误选项。
- 选项文本互不相同且 ≥ 4 字；禁用“以上都对 / 以上都错 / 以上全是 / 以上均不是”类选项。
- 同一科目内题干不得重复（跨科目也不得重复）、题干 + 选项集合不得重复、**解析按归一化文本在本科目内不得重复**（禁止模板化复用）。
- 单选题正确答案在 A/B/C/D 上均衡（每个键占比 20%–30%），且按编号顺序不得连续 4 题同一位置。
- 多选正确项数覆盖 2 项与 3 项（至少两种）；同一答案组合占比 ≤ 35%；判断“正确/错误”比例 30%–70%。
- 选项禁用「以上都对 / 全都正确 / 全部错误」类表述；题干不得出现「正确答案 / 答案是 / 答案见 / 选 A」等泄露字样。
- `source` 每条须含「大纲」并指向对应大纲小节或标准名（≥ 8 字）。

### 3.2 主观题（essay / case / integrated）

```js
{
  id: "GEN-E-001",
  subject: "general",
  chapter: "g7",
  point: "审核发现与审核结论",
  type: "essay",              // essay 问答题 10 分 | case 案例题 5 分 | integrated 综合应用题 20 分
  stem: "……",                // 问答题可直接设问；案例/综合题含情境材料与设问
  score: 10,
  points: [                   // 参考要点：可逐项勾选自评，分值相加必须等于 score
    { "text": "……", "score": 2 }
  ],
  explanation: "……",          // 解题思路与评分说明：怎么审题、按什么结构作答、失分点
  source: "大纲 3.2.4；GB/T 19011《管理体系审核指南》"
}
```

- 主观题**没有** `options`、`answer`；客观题**没有** `points`。
- 要点条数：essay 4–5 条；case 3–5 条；integrated 4–6 条。每条要点 ≥ 12 字，分值为正整数，`sum(points.score) === score`。
- 案例题 5 分常用拆分：1+1+1+2、1+2+2、1+1+1+1+1；问答题 10 分常用 2+2+2+2+2 或 2+3+2+3；综合应用 20 分常用 4–6 条（如 4+4+4+4+4）。
- `explanation`：essay ≥ 100 字，case ≥ 100 字，integrated ≥ 150 字。
- `stem` 长度：essay ≥ 25 字，case ≥ 80 字（含情境），integrated ≥ 150 字（含情境）。
- 案例/综合题情境要原创（可写软件公司、云服务商、制造企业等虚构场景），不得使用真实企业名、真实人名或个人信息。

## 4. 固定卷与题量

每科 5 套固定卷（`CCAA.CONFIG.fixedPapersPerSubject = 5`），整卷题型、题数、分值严格按大纲蓝图；**同一科目 5 套卷之间题目不重复**。题库 = 5 套固定卷占用题 + 额外练习题（不进入任何固定卷，仅供专项练习 / 错题重练 / 常考题型抽取）。

| 科目 | 单选 S | 多选 M | 判断 J | 问答 E | 案例 C | 综合 I | 题库合计 | 每卷结构（5 套相同） |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| general | 164 | 108 | 52 | 12 | 0 | 0 | 336 | S30 M20 J10 E2 = 62 题 |
| itsms | 158 | 55 | 55 | 12 | 26 | 0 | 306 | S30 M10 J10 E2 C4 = 56 题 |
| qms | 158 | 55 | 55 | 12 | 26 | 0 | 306 | S30 M10 J10 E2 C4 = 56 题 |
| mgmt | 162 | 84 | 0 | 12 | 0 | 6 | 264 | S30 M15 E2 I1 = 48 题 |
| isms | 158 | 55 | 55 | 12 | 26 | 0 | 306 | S30 M10 J10 E2 C4 = 56 题 |
| **合计** | **800** | **357** | **217** | **60** | **78** | **6** | **1518** | **25 套固定卷** |

- 每卷满分 100 分：各题型“题数 × 单题分值”之和 = 100（单选 1、多选 2、判断 1、问答 10、案例 5、综合 20）。
- 章节覆盖：每章题库 ≥ 10 题，且**每套固定卷每章 ≥ 2 题**；每章总题量 = 五套卷内该章题数 + 额外练习题。
- 每个题型在题库中的题量 ≥ 5 × 蓝图题数（保证 5 套卷可分配且有余量）；构建器按章节轮流分配，尽可能让 5 套卷的章节分布均衡。
- 固定卷的卷号（`paperNo` / `paperId` / `paperTitle`）贯穿开考、续考（刷新 / 重开页面）、成绩、历史与备份；没有卷号的旧版记录与旧备份一律标为「旧版整卷」，仍可评分、自评与复盘。

## 5. 讲解文件结构

```js
(function () {
  "use strict";
  var CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  CCAA.LEARN = CCAA.LEARN || {};
  CCAA.LEARN["general"] = {
    subject: "general",
    chapters: [
      {
        id: "g1",
        title: "合格评定基本概念与术语",     // 与 subjects.js 完全一致
        syllabus: "3.1.1–3.1.2",
        objectives: ["……", "……"],           // 2–4 条学习目标
        definition: ["段落一", "段落二"],     // 1–3 段，定义与框架，合计 ≥ 180 字
        differences: [                       // 2–4 组易混概念对比
          { "title": "认证与认可", "text": "……（≥ 30 字）" }
        ],
        example: "软件研发例子……",             // ≥ 100 字，落到软件开发/测试/运维/交付场景
        pitfalls: ["……", "……"],              // 2–4 条易错点
        summary: "一句话回顾……"                // ≥ 20 字
      }
    ]
  };
})();
```

- `chapters` 必须按 `subjects.js` 的顺序覆盖本科全部章节，一章一条、不重不漏。
- 所有内容原创；引用标准/法规只写标准名、法规名与大纲小节，不编造条文号；事实存疑时写通用表述。

## 6. 质量红线

1. 原创：不摘抄任何真题、机构题库或受版权保护的题目；不出现“真题 / 押题 / 保过 / 必考原题”等表述。
2. 准确：答案与解析必须自洽，有疑问的题宁可不写；牢记“可能 / 必须 / 所有 / 只需”等绝对化措辞。
3. 解析：逐项说明依据，不能只写“选 B”。
4. 不泄露：题干不得暗示答案；选项之间不互相包含答案提示。
5. 不写个人信息、真实企业/人员名称；案例主体用“某软件公司”“某云服务商”等。
6. 标准名称以大纲写法为准：
   - 通用：GB/T 27000《合格评定 词汇和通用原则》、GB/T 27001 系列、GB/T 19011《管理体系审核指南》、GB/T 27021 系列等。
   - ITSMS：ISO/IEC 20000-10:2018、ISO/IEC 20000-1:2018、GB/T 20986《信息安全技术 网络安全事件分类分级指南》、GB/T 29264《信息技术 服务分类与代码》。
   - QMS：GB/T 19000《质量管理体系 基础术语》、GB/T 19001《质量管理体系 要求》、GB/T 19004、GB/T 19011、GB/T 24353《风险管理 指南》、GB/T 19580《卓越绩效评价准则》等。
   - 管基：高层结构（HLS）、GB/T 27021 系列、GB/T 19011、GB/T 19038、GB/T 19039 等；法规按大纲 3.4 列表。
   - ISMS：GB/T 29246《信息安全技术 信息安全管理体系 概述和词汇》、GB/T 22080《网络安全技术 信息安全管理体系 要求》、GB/T 22081《网络安全技术 信息安全控制》、GB/T 31722《网络安全技术 信息安全风险管理指导》、GB 17859《计算机信息系统安全保护等级划分准则》、GB/T 20986、GB/T 25067、GB/T 28450。

## 7. 校验

```bash
node tools/build-bank.mjs --dry                # 校验源文件 + 案例（不写文件）
node tools/build-bank.mjs --dry --subject qms  # 只校验一科源文件
node tools/build-bank.mjs                      # 校验通过后重新生成 data/questions-*.js 与 data/cases.js
node tests/validate-bank.mjs                   # 校验生成结果（五科 + 课程 + 37 章案例）
node tests/validate-bank.mjs --subject qms     # 只校验某一科
```

`validate-bank.mjs` 额外校验：总题量 ≥ 1500、25 套固定卷（每科 5 套）、每卷 100 分且题型题数符合蓝图、卷内按题型 → 章节排序、卷内不重复、**卷间不重复**、`bank.paper` 等于固定卷 1、每卷每章 ≥ 2 题、每章题库 ≥ 10 题、额外练习题数 = 题库总数 − 5 × 每卷题数、37 章案例字段（title ≥ 4 字、scene ≥ 20 字、facts / evidence / judgment / followup 各 2–4 条且每条 ≥ 8 字、无禁止词、标题唯一）。
