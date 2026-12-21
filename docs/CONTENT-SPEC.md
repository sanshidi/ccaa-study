/*
 * 研习室 · CCAA 五科备考站 —— 题库与讲解内容编写规范
 * 供分科扩充题库时对照使用；tests/validate-bank.mjs 会逐项机器校验。
 */

# 内容编写规范（题库 + 讲解）

## 1. 文件

| 科目 | 代码 | 题库文件 | 讲解文件 | 章节前缀 |
| --- | --- | --- | --- | --- |
| 认证通用基础 `general` | GEN | `data/questions-general.js` | `data/learn-general.js` | g |
| 信息技术服务管理体系基础 `itsms` | ITS | `data/questions-itsms.js` | `data/learn-itsms.js` | i |
| 质量管理体系基础 `qms` | QMS | `data/questions-qms.js` | `data/learn-qms.js` | q |
| 管理体系认证基础 `mgmt` | MGT | `data/questions-mgmt.js` | `data/learn-mgmt.js` | m |
| 信息安全管理体系基础 `isms` | ISM | `data/questions-isms.js` | `data/learn-isms.js` | s |

章节 ID、标题以 `data/subjects.js` 为准。文件必须是可直接 `<script>` 引入的普通脚本（IIFE），不使用 `import/export`、`fetch` 或任何依赖。

## 2. 题库文件结构

```js
(function () {
  "use strict";
  var CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  CCAA.BANK = CCAA.BANK || {};
  CCAA.BANK["general"] = {
    subject: "general",
    paper: ["GEN-S-001", "…"],          // 完整卷的题号，按 单选→多选→判断→问答→案例→综合 顺序
    questions: [ /* 题对象，按 题型+编号 升序排列 */ ]
  };
})();
```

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
- 同一科目内题干不得重复；单选题正确答案在 A/B/C/D 上大致均衡（每个键占比 12%–38%）。
- 多选正确项数应覆盖 2 项、3 项（4 项选项时可出现 3 项）；判断 “正确/错误” 比例大致均衡（30%–70%）。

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

## 4. 完整卷与题量

每科基础 = 一份完整卷（题号写入 `paper`，按 单选→多选→判断→问答→案例→综合 排列，通常取各题型前 N 题），其余为额外练习题（不写入 `paper`，仅在专项练习中使用）。

| 科目 | 单选 S | 多选 M | 判断 J | 问答 E | 案例 C | 综合 I | 合计 | 其中整卷 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| general | 34 | 22 | 12 | 2 | 0 | 0 | 70 | S30 M20 J10 E2 = 62 |
| itsms | 34 | 12 | 12 | 2 | 4 | 0 | 64 | S30 M10 J10 E2 C4 = 56 |
| qms | 34 | 12 | 12 | 2 | 4 | 0 | 64 | S30 M10 J10 E2 C4 = 56 |
| mgmt | 35 | 18 | 0 | 3 | 0 | 1 | 57 | S30 M15 E2 I1 = 48 |
| isms | 34 | 12 | 12 | 2 | 4 | 0 | 64 | S30 M10 J10 E2 C4 = 56 |

整卷满分均为 100 分：各题型“题数 × 单题分值”之和必须等于 100。

章节覆盖：每章在题库中至少 3 题、在整卷中至少 2 题；主观题尽量覆盖不同章节。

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
node tests/validate-bank.mjs                 # 全部
node tests/validate-bank.mjs --subject qms   # 只校验指定科目
```
