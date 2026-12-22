#!/usr/bin/env node
/*
 * 研习室 · CCAA 五科备考站 —— 历史考点校准卷离线生成器（零依赖、确定性、可复现）
 *
 * 用法：
 *   node tools/build-calibration.mjs          重新生成 data/calibration.js
 *   node tools/build-calibration.mjs --check  只校验 data/calibration.js 是否与生成结果一致（不写盘）
 *
 * 生成内容（两科各一套历史考点校准卷）：
 *   1. 通用基础 2024-08 历史样本（原页题号 1–62）：逐题人工归类为「章节号 + 主题」，
 *      第 20/25/49 题缺选项仅展示，第 26–30/50/59/60 题整题缺失，第 61/62 题为问答；
 *      原卷按题号分段标注题型：1–30 单选、31–50 多选、51–60 判断、61–62 问答；
 *      缺失题仍按所在分段标注题型。可用客观题 49 条。
 *   2. IT 服务 2024-03 历史样本（主来源 65 题：1–40 单选、41–55 多选、56–65 判断，无主观题），
 *      同月另一版仅作交叉参考，不重复计。
 *   3. 新卷客观题章节数量：样本章节比例与原五套固定卷客观题平均比例各 50% 混合（本站教学选择，
 *      不是官方权重），乘以现行客观题总数后按最大余数法取整（余数相同按章节顺序）。
 *   4. 题型 × 章节矩阵：先按章节分配数比例用最大余数法分判断题、多选题，剩余为单选题，
 *      精确满足现行题型数（通用 30 单选 / 20 多选 / 10 判断；IT 30 单选 / 10 多选 / 10 判断）。
 *   5. 选题：同章同题型内，按「历史主题词命中」优先，再用固定种子哈希打散；
 *      用配额选择保证单选答案位置、多选正确项数/组合、判断正误比例均无可见规律；
 *      卷内不重复，全部复用本站原题库原题号（不改题干、选项、答案或解析），可能与其他固定卷重合。
 *   6. 主观题：按现行大纲 —— 通用 2 问答（优先 g7、g4）；IT 保留 2 问答 + 4 案例。
 *
 * 说明：本文件只包含人工归类的主题与章节、依据、规则与题号数组；不保存、不复制任何第三方题面或答案。
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_REL = "data/calibration.js";
const OUT = path.join(ROOT, OUT_REL);

/* ───────────────────────── 人工归类（来自 校准设计.md，逐题） ───────────────────────── */

const GEN_CLASSIFICATION = [
  "3工具箱层次 5认证类型 7审核发现 4选取抽样 5认证制度 1评定主体 3认证机构要求文件分类 3符合性标志文件分类 5机构管理体系 3标准转化",
  "4确定活动 4确定目的 8检验检测资质认定 2国家质量基础设施 7现场干扰 4功能法环节 4抽样目的 7审核抽样 7审核指南 5认证文件签署",
  "2计量 4选取 6认可体系 6认可机构要求 6复评监督 0 0 0 0 0",
  "1信任关系 1合格评定方案 1评定活动 7审核原则 1评定目的 3技术功能文件 8认证认可条例 4复核 2质量基础设施 7审核方案管理",
  "5认证机构原则 7不符合评审 8认证活动法定要求 4抽样控制 8证书与标志管理 4功能法应用 3CASCO 6检验人员能力 4评价技术 0",
  "4监督 4功能法共性 4证实 5人员认证辨析 7审核记录 7审核方案变更 5认证决定 7轮班审核 0 0",
  "7审核组组成 4确定活动举例"
];
const IT_CLASSIFICATION = [
  "2服务生命周期 3云服务配置项 2记录定义 3配置更新 1认证周期 3服务信息安全 3问题影响 5数据加密 4描述统计 6等级保护",
  "1联合实施指南 2管理体系术语 3发布定义 3事件升级 1二阶段审核组 2风险评估 5SSL 5通信保护 4RACI 6计算机系统保护条例",
  "1系列标准用途 2过程定义 2最高管理者 3配置管理库 5安全事件分级 3服务级别 3服务迁移 5安全通告 6关基采购协议 6介质出入境",
  "2标准适用性 2供方术语 3服务目录 2体系范围 5灾害事件 5信息内容事件 4投诉调查 4风险矩阵 6许可备案公示 6接入服务记录",
  "3服务目录 1初审人日 6网络安全审查 1审核时间 2相关方 3信息安全控制 1轮班审核 5信息破坏事件 5云服务可用性 5安全事态",
  "3服务变更 4服务价值 5云服务模式 3设计构建转换 2范围确定 1标准化组织 2目标 1认证依据 4ITIL维度 1应用指南",
  "6网络安全社会化服务 1范围指南 5云服务级别 3需求与容量 6等级保护制度"
];

/* 人工给定事实（不参与推断）：通用 2024-08 的缺失 / 缺选项 / 问答题号，两卷按题号分段的具体题型 */
const GEN_SPECIAL = {
  missing: [26, 27, 28, 29, 30, 50, 59, 60],
  missingOptions: [20, 25, 49],
  essay: [61, 62]
};
const GEN_TYPES = [
  { from: 1, to: 30, type: "single" },
  { from: 31, to: 50, type: "multi" },
  { from: 51, to: 60, type: "judge" },
  { from: 61, to: 62, type: "essay" }
];
const IT_TYPES = [
  { from: 1, to: 40, type: "single" },
  { from: 41, to: 55, type: "multi" },
  { from: 56, to: 65, type: "judge" }
];

/* ───────────────────────── 依据：明确区分 标准条款 / 标准 / 大纲 / 法规 ───────────────────────── */

const K = { CLAUSE: "clause", STANDARD: "standard", OUTLINE: "outline", LAW: "law" };
const G = "CCAA-TR-101-02:2025";
const I = "CCAA-TR-111-02:2025";

/** 逐主题依据（键为主题名，与人工归类逐字一致；兜底依据按章节给出） */
const GEN_BASIS = {
  /* 第 1 章 合格评定基本概念与术语 */
  "评定主体": [K.OUTLINE, G + " 大纲 3.1.1（合格评定的活动、对象、依据、性质）"],
  "信任关系": [K.OUTLINE, G + " 大纲 3.1.2（合格评定术语与定义）"],
  "合格评定方案": [K.OUTLINE, G + " 大纲 3.1.7 b) 认证制度与认证方案"],
  "评定活动": [K.OUTLINE, G + " 大纲 3.1.1（合格评定的活动、对象、依据、性质）"],
  "评定目的": [K.OUTLINE, G + " 大纲 3.1.1（合格评定在国民经济中的定位、作用）"],
  /* 第 2 章 NQI */
  "国家质量基础设施": [K.OUTLINE, G + " 大纲 3.1.3（国家质量基础设施 NQI）"],
  "计量": [K.OUTLINE, G + " 大纲 3.1.3 b) 计量的概念、分类及发展"],
  "质量基础设施": [K.OUTLINE, G + " 大纲 3.1.3 e) 我国的 NQI 体系"],
  /* 第 3 章 合格评定工具箱 */
  "工具箱层次": [K.OUTLINE, G + " 大纲 3.1.4 b) 工具箱标准的功能、分类"],
  "认证机构要求文件分类": [K.OUTLINE, G + " 大纲 3.1.4 c) 工具箱主要标准的结构及内容"],
  "符合性标志文件分类": [K.OUTLINE, G + " 大纲 3.1.4 c) 工具箱主要标准的结构及内容"],
  "标准转化": [K.OUTLINE, G + " 大纲 3.1.4 b) 工具箱标准的功能、分类"],
  "技术功能文件": [K.OUTLINE, G + " 大纲 3.1.4 c) 工具箱主要标准的结构及内容"],
  "CASCO": [K.STANDARD, "ISO/CASCO 合格评定工具箱（大纲 3.1.4；只列标准/组织名）"],
  /* 第 4 章 功能法与认证监督 */
  "选取抽样": [K.OUTLINE, G + " 大纲 3.1.5 a) 功能法「选取」环节"],
  "确定活动": [K.OUTLINE, G + " 大纲 3.1.5 a) 功能法「确定」环节"],
  "确定目的": [K.OUTLINE, G + " 大纲 3.1.5 a) 功能法「确定」环节"],
  "确定活动举例": [K.OUTLINE, G + " 大纲 3.1.5 a) 功能法「确定」环节"],
  "功能法环节": [K.OUTLINE, G + " 大纲 3.1.5 a) 功能法各环节的内涵与相互关系"],
  "抽样目的": [K.CLAUSE, "GB/T 19011-2021 附录 A.6（抽样）"],
  "审核抽样": [K.CLAUSE, "GB/T 19011-2021 附录 A.6（抽样）"],
  "抽样控制": [K.CLAUSE, "GB/T 19011-2021 附录 A.6（抽样）"],
  "选取": [K.OUTLINE, G + " 大纲 3.1.5 a) 功能法「选取」环节"],
  "复核": [K.OUTLINE, G + " 大纲 3.1.5 a) 功能法「复核」环节"],
  "功能法应用": [K.OUTLINE, G + " 大纲 3.1.5 c) 合格评定功能法在认证过程中的应用"],
  "功能法共性": [K.OUTLINE, G + " 大纲 3.1.5 a) 功能法各环节的内涵、特征、方法"],
  "评价技术": [K.OUTLINE, G + " 大纲 3.1.6（合格评定有关技术/方法）"],
  "监督": [K.OUTLINE, G + " 大纲 3.1.5 b) 认证监督的基本概念与方法"],
  "证实": [K.OUTLINE, G + " 大纲 3.1.5 a) 功能法「决定与证明」环节"],
  /* 第 5 章 认证类型、制度与认证机构 */
  "认证类型": [K.OUTLINE, G + " 大纲 3.1.7 a) 认证类型及基本特征"],
  "认证制度": [K.OUTLINE, G + " 大纲 3.1.7 b) 认证制度与认证方案"],
  "机构管理体系": [K.OUTLINE, G + " 大纲 3.1.7 d) 认证机构管理体系要求"],
  "认证文件签署": [K.OUTLINE, G + " 大纲 3.1.7 c) 认证机构的结构要求与通用要求"],
  "认证机构原则": [K.OUTLINE, G + " 大纲 3.1.7 c) 认证机构的认证原则与通用要求"],
  "人员认证辨析": [K.OUTLINE, G + " 大纲 3.1.7 a) 认证类型（含人员认证）"],
  "认证决定": [K.OUTLINE, G + " 大纲 3.1.7 d) 认证过程要求"],
  /* 第 6 章 检验检测与认可 */
  "认可体系": [K.OUTLINE, G + " 大纲 3.1.9（认可的概念、制度与程序）"],
  "认可机构要求": [K.OUTLINE, G + " 大纲 3.1.9 c)/f) 认可机构及相关定义"],
  "复评监督": [K.OUTLINE, G + " 大纲 3.1.9 e) 认可的程序及要求"],
  "检验人员能力": [K.OUTLINE, G + " 大纲 3.1.8 c) 检验机构、检测机构能力的通用要求"],
  /* 第 7 章 审核通用知识 */
  "审核发现": [K.CLAUSE, "GB/T 19011-2021 6.4.8（审核发现）"],
  "审核组组成": [K.CLAUSE, "GB/T 19011-2021 5.5.4（审核组的选择）"],
  "审核抽样": [K.CLAUSE, "GB/T 19011-2021 附录 A.6（抽样）"],
  "审核指南": [K.STANDARD, "GB/T 19011-2021《管理体系审核指南》（未附具体条款；大纲 3.2）"],
  "审核原则": [K.OUTLINE, G + " 大纲 3.2.1（审核的概念、术语、特征与原则）"],
  "审核方案管理": [K.OUTLINE, G + " 大纲 3.2.2（审核方案与审核计划）"],
  "审核方案变更": [K.OUTLINE, G + " 大纲 3.2.2（审核方案的实施、评审和改进）"],
  "不符合评审": [K.OUTLINE, G + " 大纲 3.2.4（审核活动实施与后续活动）"],
  "审核记录": [K.OUTLINE, G + " 大纲 3.2.4（审核报告的编制和分发）"],
  "现场干扰": [K.OUTLINE, G + " 大纲 3.2.4（审核活动实施阶段）"],
  "轮班审核": [K.OUTLINE, G + " 大纲 3.2.3（审核技术、审核方法与审核流程）"],
  /* 第 8 章 法律法规 */
  "检验检测资质认定": [K.LAW, "《检验检测机构资质认定管理办法》等（大纲 3.1.8 d)；法规以现行有效版本为准）"],
  "认证认可条例": [K.LAW, "《中华人民共和国认证认可条例》（大纲 3.3；法规以现行有效版本为准）"],
  "认证活动法定要求": [K.LAW, "《中华人民共和国认证认可条例》《认证机构管理办法》等（大纲 3.3；法规以现行有效版本为准）"],
  "证书与标志管理": [K.LAW, "《认证证书和认证标志管理办法》等（大纲 3.3；法规以现行有效版本为准）"]
};

const IT_BASIS = {
  /* 第 1 章 ISO/IEC 20000 系列标准 */
  "认证周期": [K.STANDARD, "ISO/IEC 20000-6（审核和认证机构要求；未附具体条款）"],
  "联合实施指南": [K.OUTLINE, I + " 大纲 3.1 e) 3) ISO/IEC 20000-5（实施指南）"],
  "二阶段审核组": [K.OUTLINE, I + " 大纲 3.1 e) 4) ISO/IEC 20000-6（审核和认证机构要求）"],
  "系列标准用途": [K.OUTLINE, I + " 大纲 3.1（ISO/IEC 20000 系列标准）"],
  "初审人日": [K.OUTLINE, I + " 大纲 3.1（ISO/IEC 20000 系列标准与认证要求）"],
  "审核时间": [K.STANDARD, "ISO/IEC 20000-6（审核时间；未附具体条款）"],
  "轮班审核": [K.OUTLINE, I + " 大纲 3.1 e) 4) ISO/IEC 20000-6（审核和认证机构要求）"],
  "标准化组织": [K.OUTLINE, I + " 大纲 3.1（ISO/IEC 20000 系列标准来源与制定组织）"],
  "认证依据": [K.OUTLINE, I + " 大纲 3.1 b) ISO/IEC 20000-1:2018"],
  "应用指南": [K.OUTLINE, I + " 大纲 3.1 e) 1) ISO/IEC 20000-2（应用指南）"],
  "范围指南": [K.OUTLINE, I + " 大纲 3.1 e) 2) ISO/IEC 20000-3（范围定义和适用性指南）"],
  /* 第 2 章 ISO/IEC 20000-1 要求 */
  "服务生命周期": [K.OUTLINE, I + " 大纲 3.1 b) ISO/IEC 20000-1:2018（服务管理体系要求）"],
  "记录定义": [K.STANDARD, "ISO/IEC 20000-10:2018《概念和词汇》（未附具体条款）"],
  "管理体系术语": [K.OUTLINE, I + " 大纲 3.1 a) ISO/IEC 20000-10:2018（概念和词汇）"],
  "风险评估": [K.STANDARD, "ISO/IEC 20000-1:2018（应对风险和机遇的措施；未附具体条款）"],
  "过程定义": [K.STANDARD, "ISO/IEC 20000-1:2018（服务管理体系及其过程；未附具体条款）"],
  "最高管理者": [K.CLAUSE, "ISO/IEC 20000-1:2018 5.1（领导作用和承诺）"],
  "标准适用性": [K.OUTLINE, I + " 大纲 3.1 b) ISO/IEC 20000-1:2018 / 3.1 e) 2) 20000-3"],
  "供方术语": [K.OUTLINE, I + " 大纲 3.1 a) ISO/IEC 20000-10:2018（概念和词汇）"],
  "体系范围": [K.CLAUSE, "ISO/IEC 20000-1:2018 4.3（服务管理体系的范围）"],
  "范围确定": [K.CLAUSE, "ISO/IEC 20000-1:2018 4.3（服务管理体系的范围）"],
  "相关方": [K.STANDARD, "ISO/IEC 20000-1:2018（相关方的需求和期望；未附具体条款）"],
  "目标": [K.STANDARD, "ISO/IEC 20000-1:2018（服务管理目标；未附具体条款）"],
  /* 第 3 章 服务管理过程与运行控制 */
  "云服务配置项": [K.CLAUSE, "ISO/IEC 20000-1:2018 8.2.6（配置管理）"],
  "配置更新": [K.CLAUSE, "ISO/IEC 20000-1:2018 8.2.6（配置管理）"],
  "配置管理库": [K.CLAUSE, "ISO/IEC 20000-1:2018 8.2.6（配置管理）"],
  "服务信息安全": [K.CLAUSE, "ISO/IEC 20000-1:2018 8.7.3（信息安全）"],
  "信息安全控制": [K.CLAUSE, "ISO/IEC 20000-1:2018 8.7.3（信息安全）"],
  "问题影响": [K.CLAUSE, "ISO/IEC 20000-1:2018 8.6.3（问题管理）"],
  "发布定义": [K.STANDARD, "ISO/IEC 20000-1:2018（发布与部署；未附具体条款）"],
  "事件升级": [K.CLAUSE, "ISO/IEC 20000-1:2018 8.6.1（事件管理）"],
  "服务级别": [K.CLAUSE, "ISO/IEC 20000-1:2018 8.3.3（服务级别）"],
  "服务迁移": [K.STANDARD, "ISO/IEC 20000-1:2018（服务设计、构建和转换；未附具体条款）"],
  "设计构建转换": [K.STANDARD, "ISO/IEC 20000-1:2018（服务设计、构建和转换；未附具体条款）"],
  "服务目录": [K.CLAUSE, "ISO/IEC 20000-1:2018 8.2.4（服务目录）"],
  "服务变更": [K.CLAUSE, "ISO/IEC 20000-1:2018 8.5.1（变更管理）"],
  "需求与容量": [K.STANDARD, "ISO/IEC 20000-1:2018（需求与容量管理；未附具体条款）"],
  /* 第 4 章 领域通用知识 */
  "描述统计": [K.OUTLINE, I + " 大纲 3.2 a) 1) 常用统计技术方法"],
  "RACI": [K.OUTLINE, I + " 大纲 3.2 a) 相关管理知识和技术（职责与角色）"],
  "投诉调查": [K.OUTLINE, I + " 大纲 3.2 a) 3) 顾客满意的监视和测量、投诉处理、行为规范、争议解决"],
  "风险矩阵": [K.OUTLINE, I + " 大纲 3.2 a) 2) 风险管理方法"],
  "服务价值": [K.OUTLINE, I + " 大纲 3.2 a) 4) 过程和产品（包括服务）的特性 / 5) 持续改进"],
  "ITIL维度": [K.OUTLINE, I + " 大纲 3.1 f) 1) ISO/IEC TS 20000-11（ITIL 关系指南）"],
  /* 第 5 章 信息技术服务专业知识 */
  "数据加密": [K.OUTLINE, I + " 大纲 3.2 b) 信息技术服务领域专业知识"],
  "SSL": [K.OUTLINE, I + " 大纲 3.2 b) 信息技术服务领域专业知识"],
  "通信保护": [K.OUTLINE, I + " 大纲 3.2 b) 信息技术服务领域专业知识"],
  "安全事件分级": [K.STANDARD, "GB/T 20986《信息安全技术 网络安全事件分类分级指南》（大纲 3.1 c) 1)）"],
  "安全通告": [K.OUTLINE, I + " 大纲 3.2 b) 信息技术服务领域专业知识"],
  "灾害事件": [K.OUTLINE, I + " 大纲 3.2 b) 信息技术服务领域专业知识"],
  "信息内容事件": [K.OUTLINE, I + " 大纲 3.2 b) 信息技术服务领域专业知识"],
  "信息破坏事件": [K.OUTLINE, I + " 大纲 3.2 b) 信息技术服务领域专业知识"],
  "云服务可用性": [K.OUTLINE, I + " 大纲 3.2 b) 信息技术服务领域专业知识"],
  "安全事态": [K.OUTLINE, I + " 大纲 3.2 b) 信息技术服务领域专业知识"],
  "云服务模式": [K.OUTLINE, I + " 大纲 3.2 b) 信息技术服务领域专业知识"],
  "云服务级别": [K.OUTLINE, I + " 大纲 3.2 b) 信息技术服务领域专业知识"],
  /* 第 6 章 法律法规 */
  "等级保护": [K.LAW, "《信息安全等级保护管理办法》等（大纲 3.3 a) 5)；法规以现行有效版本为准）"],
  "等级保护制度": [K.LAW, "《信息安全等级保护管理办法》等（大纲 3.3 a) 5)；法规以现行有效版本为准）"],
  "计算机系统保护条例": [K.LAW, "《中华人民共和国计算机信息系统安全保护条例》等（大纲 3.3 a)；法规以现行有效版本为准）"],
  "关基采购协议": [K.LAW, "《关键信息基础设施安全保护条例》等（大纲 3.3 a)；法规以现行有效版本为准）"],
  "介质出入境": [K.LAW, "《中华人民共和国网络安全法》《数据安全法》等（大纲 3.3 a)；法规以现行有效版本为准）"],
  "许可备案公示": [K.LAW, "《互联网信息服务管理办法》等（大纲 3.3 a) 6)；法规以现行有效版本为准）"],
  "接入服务记录": [K.LAW, "《中华人民共和国网络安全法》等（大纲 3.3 a) 1)；法规以现行有效版本为准）"],
  "网络安全审查": [K.LAW, "《网络安全审查办法》等（大纲 3.3 a)；法规以现行有效版本为准）"],
  "网络安全社会化服务": [K.LAW, "《中华人民共和国网络安全法》等（大纲 3.3 a) 1)；法规以现行有效版本为准）"]
};

/* 主题关键词：只用于「优先贴合历史主题」的排序提示，不是考点定义 */
const GEN_KEYWORDS = {
  "工具箱层次": ["工具箱", "层次", "基础标准", "分类"],
  "认证类型": ["认证类型", "认证类型与业务", "产品认证", "服务认证", "管理体系认证", "人员认证", "体系认证", "认证对象"],
  "审核发现": ["审核发现", "发现", "审核结论", "审核证据"],
  "选取抽样": ["选取", "抽样"],
  "认证制度": ["认证制度", "认证方案", "强制性认证", "自愿性认证", "认证模式"],
  "评定主体": ["评定主体", "第一方", "第二方", "第三方", "主体"],
  "认证机构要求文件分类": ["认证机构", "文件", "27021", "适用标准", "管理体系", "分类"],
  "符合性标志文件分类": ["符合性标志", "标志", "27030", "供方声明", "第三方"],
  "机构管理体系": ["管理体系", "认证机构", "公正性", "机构"],
  "标准转化": ["转化", "采用国际标准", "标准", "版本"],
  "确定活动": ["确定", "检测", "检验", "检查"],
  "确定目的": ["确定", "目的", "证据", "信息"],
  "检验检测资质认定": ["资质认定", "检验检测", "CMA", "资质"],
  "国家质量基础设施": ["国家质量基础设施", "NQI", "基础设施"],
  "现场干扰": ["现场", "干扰", "拒绝", "分歧", "受审核方"],
  "功能法环节": ["功能法", "环节", "选取", "确定", "复核", "决定", "证明"],
  "抽样目的": ["抽样", "目的", "样本"],
  "审核抽样": ["抽样", "样本"],
  "审核指南": ["指南", "审核原则", "审核方案", "审核计划", "审核类型", "审核"],
  "认证文件签署": ["文件", "证书", "签发", "签署", "报告"],
  "计量": ["计量", "强制检定", "校准", "检定"],
  "选取": ["选取", "策划"],
  "认可体系": ["认可制度", "认可体系", "认可", "CNAS"],
  "认可机构要求": ["认可机构", "认可", "公正性", "27011"],
  "复评监督": ["认可", "监督", "复评", "持续监督"],
  "信任关系": ["信任", "信任机制", "符合性声明", "证明"],
  "合格评定方案": ["合格评定", "方案", "活动"],
  "评定活动": ["评定活动", "合格评定", "活动"],
  "审核原则": ["原则", "独立性", "诚实", "职业素养", "风险", "保密"],
  "评定目的": ["目的", "作用", "信任"],
  "技术功能文件": ["技术功能", "功能", "文件", "方法"],
  "认证认可条例": ["认证认可条例", "认证认可"],
  "复核": ["复核", "把关", "职责分离"],
  "质量基础设施": ["质量基础设施", "基础设施", "NQI"],
  "审核方案管理": ["审核方案", "方案"],
  "认证机构原则": ["公正性", "原则", "认证机构"],
  "不符合评审": ["不符合", "纠正", "评审", "定级"],
  "认证活动法定要求": ["未经批准", "法定", "擅自", "买卖", "转让", "批准", "执业"],
  "抽样控制": ["抽样", "样本", "控制", "风险"],
  "证书与标志管理": ["认证标志", "认证证书", "标志", "证书"],
  "功能法应用": ["功能法", "应用", "认证过程"],
  "CASCO": ["CASCO", "国际标准化组织", "来源组织", "合格评定工具箱"],
  "检验人员能力": ["检验", "人员", "能力", "资质认定", "检测"],
  "评价技术": ["评价", "技术", "检测", "检验", "方法", "能力验证"],
  "监督": ["监督", "监督审核", "再认证", "证书"],
  "功能法共性": ["功能法", "共性", "通用", "环节"],
  "证实": ["证明", "证实", "声明"],
  "人员认证辨析": ["人员认证", "人员", "注册"],
  "审核记录": ["记录", "报告", "信息"],
  "审核方案变更": ["审核方案", "变更", "修改"],
  "认证决定": ["认证决定", "决定", "发证", "批准"],
  "轮班审核": ["轮班", "班次", "多班", "ICT", "信息通信技术"],
  "审核组组成": ["审核组", "组长", "技术专家", "职责"],
  "确定活动举例": ["确定", "举例", "证据"]
};

const IT_KEYWORDS = {
  "服务生命周期": ["生命周期", "服务管理体系", "建立", "保持"],
  "云服务配置项": ["配置", "云服务", "配置项"],
  "记录定义": ["记录", "文件化信息", "日志"],
  "配置更新": ["配置", "更新", "变更"],
  "认证周期": ["认证", "周期", "监督", "再认证"],
  "服务信息安全": ["信息安全", "信息安全控制", "安全"],
  "问题影响": ["问题", "已知错误", "影响"],
  "数据加密": ["加密", "HTTPS", "TLS", "密码", "SSL"],
  "描述统计": ["排列图", "直方图", "控制图", "散点图", "统计", "检查表", "分层", "因果图"],
  "等级保护": ["等级保护", "等级测评", "等保"],
  "联合实施指南": ["联合", "实施指南", "实施", "20000-5", "应用指南"],
  "管理体系术语": ["术语", "概念", "词汇", "定义"],
  "发布定义": ["发布", "部署"],
  "事件升级": ["事件", "升级", "重大事件"],
  "二阶段审核组": ["二阶段", "审核组", "审核", "认证机构"],
  "风险评估": ["风险"],
  "SSL": ["SSL", "TLS", "HTTPS", "加密"],
  "通信保护": ["TCP", "UDP", "通信", "网络", "协议", "DNS", "路由"],
  "RACI": ["RACI", "职责", "角色", "权限"],
  "计算机系统保护条例": ["计算机", "系统保护", "安全保护", "条例"],
  "系列标准用途": ["系列", "用途", "20000-", "标准"],
  "过程定义": ["过程", "流程"],
  "最高管理者": ["最高管理者", "领导作用", "方针"],
  "配置管理库": ["配置", "配置管理", "配置基线", "CMDB"],
  "安全事件分级": ["事件", "分级", "安全事件", "事件分级"],
  "服务级别": ["服务级别", "SLA", "级别协议"],
  "服务迁移": ["迁移", "转换", "设计", "构建"],
  "安全通告": ["通告", "安全", "消息", "事件"],
  "关基采购协议": ["关键信息基础设施", "关基", "采购", "协议", "供方"],
  "介质出入境": ["出境", "介质", "跨境", "进出口"],
  "标准适用性": ["适用", "适用性", "范围"],
  "供方术语": ["供方", "外包", "外部提供"],
  "服务目录": ["服务目录"],
  "体系范围": ["范围"],
  "灾害事件": ["灾害", "灾难", "灾备", "连续性", "备份", "RAID"],
  "信息内容事件": ["内容", "泄露", "信息", "违法"],
  "投诉调查": ["投诉", "满意", "争议"],
  "风险矩阵": ["风险", "矩阵"],
  "许可备案公示": ["许可", "备案", "公示", "经营"],
  "接入服务记录": ["接入", "记录", "留存", "日志"],
  "初审人日": ["人日", "初审", "审核时间", "审核"],
  "网络安全审查": ["网络安全审查", "审查", "关键信息基础设施"],
  "审核时间": ["审核时间", "人日", "认证", "审核"],
  "相关方": ["相关方", "需求和期望"],
  "信息安全控制": ["信息安全", "控制", "安全"],
  "轮班审核": ["轮班", "班次", "多班"],
  "信息破坏事件": ["破坏", "备份", "RAID", "数据"],
  "云服务可用性": ["可用", "可用性", "云", "SaaS", "IaaS"],
  "安全事态": ["安全", "事态", "事件"],
  "服务变更": ["变更"],
  "服务价值": ["服务价值", "价值", "服务", "特性"],
  "云服务模式": ["SaaS", "IaaS", "PaaS", "云服务模式", "云计算", "部署模式"],
  "设计构建转换": ["设计", "构建", "转换"],
  "范围确定": ["范围", "确定"],
  "标准化组织": ["标准化组织", "ISO", "IEC", "组织", "制定"],
  "目标": ["目标"],
  "认证依据": ["认证依据", "审核和认证机构要求", "20000-6", "认证"],
  "ITIL维度": ["ITIL", "四维度", "维度", "价值链"],
  "应用指南": ["应用指南", "20000-2", "指南", "适用范围"],
  "网络安全社会化服务": ["社会化", "网络安全服务", "服务", "检测评估"],
  "范围指南": ["范围", "20000-3", "适用性", "指南"],
  "云服务级别": ["云", "服务级别", "级别", "SLA"],
  "需求与容量": ["容量", "需求"],
  "等级保护制度": ["等级保护", "等级测评", "等保", "备案"]
};

/* 主观题：按现行大纲选（通用优先 g7、g4；IT 2 问答 + 4 案例），并尽量贴合历史主题 */
const SUBJECTIVE_PICK = {
  general: [
    { qid: "GEN-E-001", reason: "问答题 · 第 7 章优先：审核流程与审核发现，贴合历史主题「审核发现 / 审核原则」" },
    { qid: "GEN-E-006", reason: "问答题 · 第 4 章优先：功能法环节与认证监督，贴合历史主题「功能法环节 / 监督」" }
  ],
  itsms: [
    { qid: "ITS-E-006", reason: "问答题 · 贴合历史主题「服务变更 / 配置更新」" },
    { qid: "ITS-E-002", reason: "问答题 · 贴合历史主题「事件升级 / 问题影响」" },
    { qid: "ITS-C-006", reason: "案例题 · 贴合历史主题「服务目录 / 安全事件分级」" },
    { qid: "ITS-C-010", reason: "案例题 · 贴合历史主题「体系范围 / 供方术语」" },
    { qid: "ITS-C-002", reason: "案例题 · 贴合历史主题「服务变更 / 云服务配置项 / 事件升级」" },
    { qid: "ITS-C-019", reason: "案例题 · 贴合历史主题「投诉调查」" }
  ]
};

/* 答案分布目标（避免可见规律；与 validate-bank 对题库的约束同口径并略收紧） */
const SINGLE_LETTER_TARGET = { A: 7, B: 8, C: 7, D: 8 }; // 30 题
const JUDGE_TARGET = { A: 5, B: 5 }; // 10 题
const MULTI_SIZE_TARGET = {
  general: { 2: 10, 3: 10 }, // 20 题（通用题库多选正确项只有 2 项与 3 项两种，无 4 项题）
  itsms: { 2: 5, 3: 4, 4: 1 } // 10 题（IT 题库含 4 项正确项题目）
};
const MULTI_PATTERN_CAP = { general: 6, itsms: 3 };

/* ───────────────────────── 数据读取与小工具 ───────────────────────── */

function loadCCAA(files) {
  const sandbox = { console: console };
  vm.createContext(sandbox);
  sandbox.window = sandbox;
  for (const rel of files) {
    const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
    vm.runInContext(code, sandbox, { filename: rel });
  }
  return sandbox.CCAA;
}
const CCAA = loadCCAA(["data/subjects.js", "data/questions-general.js", "data/questions-itsms.js"]);

function fnv(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function parseClassification(lines) {
  const out = [];
  for (const line of lines) {
    for (const token of line.trim().split(/\s+/)) {
      if (token === "0") { out.push({ ch: 0, theme: "" }); continue; }
      const m = /^([0-9])(.+)$/.exec(token);
      if (!m) throw new Error("无法解析人工归类：" + token);
      out.push({ ch: Number(m[1]), theme: m[2] });
    }
  }
  return out;
}

function isObjective(q) { return q && (q.type === "single" || q.type === "multi" || q.type === "judge"); }

/** 最大余数法：按整数分子/分母分配 total 个名额，余数相同按原顺序 */
function largestRemainder(numerators, denominator, total, tieOrder) {
  const n = numerators.length;
  const base = numerators.map(function (x) { return Math.floor(x / denominator); });
  let rem = total - base.reduce(function (a, b) { return a + b; }, 0);
  const order = numerators.map(function (x, i) { return { i: i, r: x % denominator }; });
  order.sort(function (a, b) {
    if (b.r !== a.r) return b.r - a.r;
    const ta = tieOrder ? tieOrder[a.i] : a.i;
    const tb = tieOrder ? tieOrder[b.i] : b.i;
    return ta - tb;
  });
  if (rem < 0) throw new Error("最大余数法基数超过总数");
  for (let k = 0; k < rem; k++) base[order[k].i] += 1;
  return base;
}

/* ───────────────────────── 章节分配与选题算法 ───────────────────────── */

function buildSubject(sid, cfg) {
  const subject = CCAA.SUBJECT_MAP[sid];
  const bank = CCAA.BANK[sid];
  const qmap = new Map(bank.questions.map(function (q) { return [q.id, q]; }));
  const chapters = subject.chapters.map(function (c, i) { return { id: c.id, no: i + 1, title: c.title }; });
  const chapterById = new Map(chapters.map(function (c) { return [c.id, c]; }));

  /* 1) 逐题条目 */
  const classified = cfg.classified;
  if (classified.length !== cfg.sampleTotal) throw new Error(sid + " 人工归类条目数不符：" + classified.length);
  if (!Array.isArray(cfg.typeRanges) || !cfg.typeRanges.length) throw new Error(sid + " 缺少题型分段配置");
  const items = classified.map(function (c, i) {
    const seq = i + 1;
    // 具体题型一律由原卷题号分段决定（单选 / 多选 / 判断 / 问答）；缺失题也保留所在分段题型
    const range = cfg.typeRanges.filter(function (r) { return seq >= r.from && seq <= r.to; })[0];
    if (!range) throw new Error(sid + " 题序 " + seq + " 不在任何题型分段内");
    const type = range.type;
    let status = "usable";
    if (cfg.kind === "general") {
      if (cfg.missing.indexOf(seq) !== -1) status = "missing";
      else if (cfg.missingOptions.indexOf(seq) !== -1) status = "no-options";
      else if (cfg.essay.indexOf(seq) !== -1) status = "essay";
    }
    if (type === "essay" && status !== "essay") throw new Error(sid + " 第 " + seq + " 题位于问答分段但状态异常");
    let chapterId = null;
    let chapterTitle = "";
    if (c.ch > 0) {
      const ch = chapters.filter(function (x) { return x.no === c.ch; })[0];
      if (!ch) throw new Error(sid + " 第 " + seq + " 题章节号非法：" + c.ch);
      chapterId = ch.id;
      chapterTitle = ch.title;
    }
    let basis = null;
    if (c.ch > 0) {
      const b = cfg.basis[c.theme];
      if (!b) throw new Error(sid + " 主题缺少依据：" + c.theme);
      basis = { kind: b[0], text: b[1] };
    }
    return {
      seq: seq,
      type: type,
      status: status,
      chapter: c.ch,
      chapterId: chapterId,
      theme: c.theme || null,
      basis: basis
    };
  });

  /* 2) 样本 / 原卷1 / 五套平均 / 新卷分配 */
  const objCount = cfg.objectiveCount;
  const sampleUsable = chapters.map(function (ch) {
    return items.filter(function (it) { return it.status === "usable" && it.chapterId === ch.id; }).length;
  });
  const sampleUsableTotal = sampleUsable.reduce(function (a, b) { return a + b; }, 0);
  if (sampleUsableTotal !== cfg.expectUsable) throw new Error(sid + " 可用客观题数不符：" + sampleUsableTotal);

  const paper1 = bank.papers.filter(function (p) { return p.no === 1; })[0];
  const fixedByPaper = bank.papers.map(function (p) {
    return chapters.map(function (ch) {
      return p.questions.map(function (id) { return qmap.get(id); }).filter(function (q) { return isObjective(q) && q.chapter === ch.id; }).length;
    });
  });
  const fixedSum = chapters.map(function (ch, i) { return fixedByPaper.reduce(function (s, arr) { return s + arr[i]; }, 0); });
  const fixedTotalSum = fixedSum.reduce(function (a, b) { return a + b; }, 0); // 每卷客观题数 × 5
  const fixedAvg = fixedSum.map(function (x) { return x / bank.papers.length; });
  const paper1Obj = chapters.map(function (ch) {
    return paper1.questions.map(function (id) { return qmap.get(id); }).filter(function (q) { return isObjective(q) && q.chapter === ch.id; }).length;
  });
  const paper1Total = paper1Obj.reduce(function (a, b) { return a + b; }, 0);

  // 混合：raw_i = objCount × (0.5 × sample_i / S + 0.5 × (fixedSum_i / 5) / (fixedTotalSum / 5))
  //       = objCount × (sample_i × fixedTotalSum + fixedSum_i × S) / (2 × S × fixedTotalSum)
  const mixDen = 2 * sampleUsableTotal * fixedTotalSum;
  const mixNum = chapters.map(function (ch, i) { return objCount * (sampleUsable[i] * fixedTotalSum + fixedSum[i] * sampleUsableTotal); });
  const newAlloc = largestRemainder(mixNum, mixDen, objCount, null);
  const mixRow = chapters.map(function (ch, i) {
    return {
      id: ch.id,
      no: ch.no,
      sample: sampleUsable[i],
      fixedAvg: Math.round(fixedAvg[i] * 100) / 100,
      mixRaw: Math.round((mixNum[i] / mixDen) * 10000) / 10000,
      newPaper: newAlloc[i]
    };
  });

  /* 3) 题型 × 章节矩阵：先判断题（judge），再多选题（multi），剩余单选 */
  const bp = {};
  subject.blueprint.forEach(function (b) { bp[b.type] = b.count; });
  const objTypes = ["judge", "multi"];
  const matrix = chapters.map(function () { return {}; });
  const remaining = newAlloc.slice();
  objTypes.forEach(function (t) {
    const total = bp[t];
    const numer = newAlloc.map(function (a) { return total * a; });
    const out = largestRemainder(numer, objCount, total, null);
    out.forEach(function (v, i) {
      const cap = bank.questions.filter(function (q) { return q.type === t && q.chapter === chapters[i].id; }).length;
      if (v > cap || v > remaining[i]) throw new Error(sid + " 题型分配超出容量：" + t + " " + chapters[i].id);
      matrix[i][t] = v;
      remaining[i] -= v;
    });
  });
  chapters.forEach(function (ch, i) {
    matrix[i].single = remaining[i];
    const cap = bank.questions.filter(function (q) { return q.type === "single" && q.chapter === ch.id; }).length;
    if (matrix[i].single > cap) throw new Error(sid + " 单选分配超出容量：" + ch.id);
    matrix[i].chapter = ch.id;
  });

  /* 4) 相关性评分 + 配额选题 */
  const themeWeight = {};
  chapters.forEach(function (ch) {
    const m = new Map();
    items.forEach(function (it) {
      if (it.chapterId !== ch.id || !it.theme) return;
      const w = it.status === "usable" ? 3 : (it.status === "essay" ? 2 : (it.status === "no-options" ? 2 : 1));
      m.set(it.theme, (m.get(it.theme) || 0) + w);
    });
    themeWeight[ch.id] = m;
  });
  function relevance(q) {
    const weights = themeWeight[q.chapter];
    if (!weights) return 0;
    const point = q.point || "";
    const stem = q.stem || "";
    let score = 0;
    weights.forEach(function (w, theme) {
      const kws = cfg.keywords[theme] || [];
      let hitP = false, hitS = false;
      for (const kw of kws) {
        if (point.indexOf(kw) !== -1) hitP = true;
        else if (stem.indexOf(kw) !== -1) hitS = true;
        if (hitP && hitS) break;
      }
      if (hitP) score += 2 * w;
      else if (hitS) score += w;
    });
    return score;
  }
  function candidates(type) {
    return chapters.map(function (ch) {
      const list = bank.questions.filter(function (q) { return q.type === type && q.chapter === ch.id; })
        .map(function (q) { return { q: q, rel: relevance(q), h: fnv(sid + "|" + q.id + "|" + cfg.seed) }; });
      list.sort(function (a, b) { return b.rel - a.rel || a.h - b.h; });
      return list;
    });
  }

  /** 带配额与可行性检查的确定性选择：cells = [{chapterId, k, cands}] */
  function selectByQuota(cells, quota, keyFn, capFn, onPick) {
    const need = Object.assign({}, quota);
    const picked = [];
    const pickedIds = new Set();
    const cellCounts = cells.map(function (c) {
      const m = {};
      c.cands.forEach(function (x) { const k = keyFn(x.q); m[k] = (m[k] || 0) + 1; });
      return m;
    });
    const suffix = new Array(cells.length + 1);
    suffix[cells.length] = {};
    for (let i = cells.length - 1; i >= 0; i--) {
      const m = Object.assign({}, suffix[i + 1]);
      Object.keys(cellCounts[i]).forEach(function (k) { m[k] = (m[k] || 0) + cellCounts[i][k]; });
      suffix[i] = m;
    }
    const state = {};
    cells.forEach(function (cell, ci) {
      const cur = Object.assign({}, cellCounts[ci]);
      let left = cell.k;
      while (left > 0) {
        let done = false;
        for (const cand of cell.cands) {
          if (pickedIds.has(cand.q.id)) continue;
          const key = keyFn(cand.q);
          if ((need[key] || 0) <= 0) continue;
          if (capFn && !capFn(cand.q, state)) continue;
          need[key] -= 1;
          cur[key] -= 1;
          let ok = true;
          for (const kk of Object.keys(need)) {
            if (need[kk] > 0) {
              const avail = (cur[kk] || 0) + (suffix[ci + 1][kk] || 0);
              if (need[kk] > avail) { ok = false; break; }
            }
          }
          if (ok) {
            if (onPick) onPick(cand.q, state);
            picked.push(cand.q);
            pickedIds.add(cand.q.id);
            left -= 1;
            done = true;
            break;
          }
          need[key] += 1;
          cur[key] += 1;
        }
        if (!done) {
          throw new Error(sid + " 配额选题失败：cell=" + cell.chapterId + " 剩余配额 " + JSON.stringify(need));
        }
      }
    });
    return picked;
  }

  function cellList(type) {
    const candsByChapter = candidates(type);
    return chapters.map(function (ch, i) { return { chapterId: ch.id, k: matrix[i][type], cands: candsByChapter[i] }; });
  }

  // 单选：按章节配额 + 答案字母配额
  const singlesCells = cellList("single").filter(function (c) { return c.k > 0; });
  const singlesPicked = selectByQuota(singlesCells, SINGLE_LETTER_TARGET, function (q) { return q.answer[0]; });
  // 多选：按章节配额 + 正确项数配额 + 组合上限
  const multiCells = cellList("multi").filter(function (c) { return c.k > 0; });
  const multiPatterns = {};
  const multiPicked = selectByQuota(multiCells, MULTI_SIZE_TARGET[sid], function (q) { return String(q.answer.length); },
    function (q, st) {
      const pat = q.answer.slice().sort().join("");
      return (st.pat || {})[pat] === undefined || st.pat[pat] < MULTI_PATTERN_CAP[sid];
    },
    function (q, st) {
      const pat = q.answer.slice().sort().join("");
      st.pat = st.pat || {};
      st.pat[pat] = (st.pat[pat] || 0) + 1;
      multiPatterns[pat] = (multiPatterns[pat] || 0) + 1;
    });
  // 判断：按章节配额 + 正误配额
  const judgeCells = cellList("judge").filter(function (c) { return c.k > 0; });
  const judgesPicked = selectByQuota(judgeCells, JUDGE_TARGET, function (q) { return q.answer[0]; });

  /* 5) 排卷：保持章节顺序，同章内按“避免连续相同答案”排序（单选 / 判断） */
  function groupByChapter(picked, type) {
    return chapters.map(function (ch) {
      const list = picked.filter(function (q) { return q.type === type && q.chapter === ch.id; });
      list.sort(function (a, b) { return fnv("ord|" + a.id) - fnv("ord|" + b.id); });
      return list;
    }).filter(function (l) { return l.length > 0; });
  }
  function arrangeNoRun(picked, type) {
    const groups = groupByChapter(picked, type);
    const out = [];
    let prev = null;
    groups.forEach(function (group) {
      const rest = group.slice();
      while (rest.length) {
        let bestIdx = 0, bestScore = -1e9;
        for (let i = 0; i < rest.length; i++) {
          const letter = rest[i].answer[0];
          const sameCount = rest.filter(function (x) { return x.answer[0] === letter; }).length;
          const jitter = (fnv("pick|" + rest[i].id) % 1000) / 1000;
          const score = (letter === prev ? -100 : 0) + sameCount * 10 + jitter;
          if (score > bestScore) { bestScore = score; bestIdx = i; }
        }
        const it = rest.splice(bestIdx, 1)[0];
        out.push(it);
        prev = it.answer[0];
      }
    });
    return out;
  }
  const singlesOrdered = arrangeNoRun(singlesPicked, "single");
  const judgesOrdered = arrangeNoRun(judgesPicked, "judge");
  let multiOrdered = [];
  groupByChapter(multiPicked, "multi").forEach(function (g) {
    g.sort(function (a, b) { return fnv("m|" + a.id) - fnv("m|" + b.id); });
    multiOrdered = multiOrdered.concat(g);
  });

  /* 6) 主观题 */
  const subjective = cfg.subjective.map(function (s) {
    const q = qmap.get(s.qid);
    if (!q) throw new Error(sid + " 主观题不存在：" + s.qid);
    if (!(q.type === "essay" || q.type === "case")) throw new Error(sid + " 主观题类型异常：" + s.qid);
    return { qid: s.qid, type: q.type, chapter: q.chapter, chapterNo: (chapterById.get(q.chapter) || {}).no || 0, score: q.score, reason: s.reason };
  });

  const paperQuestions = singlesOrdered.concat(multiOrdered, judgesOrdered, subjective.map(function (s) { return qmap.get(s.qid); })).map(function (q) { return q.id; });

  /* 7) 校验（生成器自带，不通过直接报错） */
  const paperObjs = paperQuestions.map(function (id) { return qmap.get(id); });
  if (new Set(paperQuestions).size !== paperQuestions.length) throw new Error(sid + " 新卷题号重复");
  const score = paperObjs.reduce(function (a, q) { return a + q.score; }, 0);
  if (score !== 100) throw new Error(sid + " 新卷总分不是 100：" + score);
  if (paperQuestions.length !== cfg.paperLength) throw new Error(sid + " 新卷题目数不符：" + paperQuestions.length);
  const typeCount = {};
  paperObjs.forEach(function (q) { typeCount[q.type] = (typeCount[q.type] || 0) + 1; });
  Object.keys(bp).forEach(function (t) { if (typeCount[t] !== bp[t]) throw new Error(sid + " 题型数量不符：" + t + " " + typeCount[t] + " != " + bp[t]); });
  const typeBreakdown = (CCAA.TYPE_ORDER || ["single", "multi", "judge", "essay", "case", "integrated"]).map(function (t) {
    const list = paperObjs.filter(function (q) { return q.type === t; });
    if (!list.length) return null;
    const sum = list.reduce(function (a, q) { return a + q.score; }, 0);
    return { type: t, count: list.length, score: sum, unit: sum / list.length };
  }).filter(Boolean);
  chapters.forEach(function (ch, i) {
    const n = paperObjs.filter(function (q) { return isObjective(q) && q.chapter === ch.id; }).length;
    if (n !== newAlloc[i]) throw new Error(sid + " 新卷章节数量不符：" + ch.id);
    const m = matrix[i];
    const check = paperObjs.filter(function (q) { return q.chapter === ch.id; });
    ["single", "multi", "judge"].forEach(function (t) {
      if (check.filter(function (q) { return q.type === t; }).length !== m[t]) throw new Error(sid + " 新卷题型×章节不符：" + ch.id + " " + t);
    });
  });
  // 答案规律检查
  const sList = paperObjs.filter(function (q) { return q.type === "single"; });
  if (sList.length !== 30) throw new Error(sid + " 单选数不是 30");
  const sDist = { A: 0, B: 0, C: 0, D: 0 };
  sList.forEach(function (q) { sDist[q.answer[0]] += 1; });
  let maxRun = 1, run = 1;
  for (let i = 1; i < sList.length; i++) {
    run = sList[i].answer[0] === sList[i - 1].answer[0] ? run + 1 : 1;
    if (run > maxRun) maxRun = run;
  }
  if (maxRun > 3) throw new Error(sid + " 单选最多连续相同答案 " + maxRun);
  Object.keys(sDist).forEach(function (k) { if (sDist[k] / sList.length < 0.2 || sDist[k] / sList.length > 0.3) throw new Error(sid + " 单选答案分布失衡：" + JSON.stringify(sDist)); });
  const mList = paperObjs.filter(function (q) { return q.type === "multi"; });
  const mPat = {}, mSize = {};
  mList.forEach(function (q) {
    const pat = q.answer.slice().sort().join("");
    mPat[pat] = (mPat[pat] || 0) + 1;
    mSize[q.answer.length] = (mSize[q.answer.length] || 0) + 1;
  });
  if (Object.keys(mSize).length < 2) throw new Error(sid + " 多选正确项数缺少变化");
  Object.keys(mPat).forEach(function (p) { if (mPat[p] / mList.length > 0.35) throw new Error(sid + " 多选组合占比过高：" + p + " " + mPat[p]); });
  const jList = paperObjs.filter(function (q) { return q.type === "judge"; });
  const jA = jList.filter(function (q) { return q.answer[0] === "A"; }).length;
  if (jA / jList.length < 0.3 || jA / jList.length > 0.7) throw new Error(sid + " 判断正误比例失衡：" + jA + "/" + jList.length);

  /* 8) 对照表与复用说明 */
  const compare = {
    rows: chapters.map(function (ch, i) {
      return { id: ch.id, no: ch.no, title: ch.title, paper1: paper1Obj[i], fixedAvg: Math.round(fixedAvg[i] * 100) / 100, sample: sampleUsable[i], newPaper: newAlloc[i] };
    }),
    totals: {
      paper1: paper1Total,
      fixedAvg: Math.round((fixedTotalSum / bank.papers.length) * 100) / 100,
      sample: sampleUsableTotal,
      newPaper: newAlloc.reduce(function (a, b) { return a + b; }, 0)
    }
  };
  const overlap = {};
  bank.papers.forEach(function (p) {
    overlap["p" + p.no] = p.questions.filter(function (id) { return paperQuestions.indexOf(id) !== -1; }).length;
  });

  /* 9) 汇总分布 */
  const statusCount = {};
  items.forEach(function (it) { statusCount[it.status] = (statusCount[it.status] || 0) + 1; });
  const itemTypeCount = {};
  items.forEach(function (it) { itemTypeCount[it.type] = (itemTypeCount[it.type] || 0) + 1; });

  return {
    subject: sid,
    name: subject.name,
    short: cfg.short,
    title: cfg.title,
    date: cfg.date,
    dateLabel: cfg.dateLabel,
    paperId: cfg.paperId,
    sample: {
      label: cfg.sampleLabel,
      sources: cfg.sources,
      total: items.length,
      usableObjective: sampleUsableTotal,
      counts: statusCount,
      typeCounts: itemTypeCount,
      typeSections: cfg.typeRanges.map(function (r) { return { type: r.type, from: r.from, to: r.to }; }),
      differences: cfg.differences
    },
    chapters: chapters,
    items: items,
    compare: compare,
    paper: {
      id: cfg.paperId,
      subject: sid,
      kind: "calibration",
      title: cfg.title,
      totalQuestions: paperQuestions.length,
      score: 100,
      objectiveCount: objCount,
      objectiveTypes: { single: bp.single, multi: bp.multi, judge: bp.judge },
      typeBreakdown: typeBreakdown,
      subjective: subjective,
      allocation: chapters.reduce(function (m, ch, i) { m[ch.id] = newAlloc[i]; return m; }, {}),
      matrix: matrix.reduce(function (m, row) { m[row.chapter] = { single: row.single, multi: row.multi, judge: row.judge }; return m; }, {}),
      mix: mixRow,
      seed: cfg.seed,
      questions: paperQuestions,
      coverage: {
        reusedBankQuestions: paperQuestions.length,
        bankTotal: bank.questions.length,
        withFixedPapers: overlap
      },
      answerShape: {
        single: sDist,
        singleMaxRun: maxRun,
        multiSizes: mSize,
        multiPatterns: mPat,
        judgeTrue: jA,
        judgeTotal: jList.length
      }
    }
  };
}

/* ───────────────────────── 两科配置 ───────────────────────── */

const SUBJECT_CFG = {
  general: {
    kind: "general",
    typeRanges: GEN_TYPES,
    classified: parseClassification(GEN_CLASSIFICATION),
    sampleTotal: 62,
    objectiveCount: 60,
    paperLength: 62,
    expectUsable: 49,
    missing: GEN_SPECIAL.missing,
    missingOptions: GEN_SPECIAL.missingOptions,
    essay: GEN_SPECIAL.essay,
    basis: GEN_BASIS,
    keywords: GEN_KEYWORDS,
    seed: 202408,
    title: "历史校准卷（2024-08）",
    short: "通用基础",
    date: "2024-08",
    dateLabel: "2024 年 08 月",
    paperId: "cal-general",
    sampleLabel: "通用基础 2024-08 历史样本（原页题号 1–62）",
    sources: [
      { role: "主要来源", label: "网易号转载页 · 2024-08", url: "https://m.163.com/dy/article/JA77LKQS0518VDS4.html", note: "第三方公开转载页，未核实为官方原卷" }
    ],
    subjective: SUBJECTIVE_PICK.general,
    differences: [
      "来源为 2024 年 08 月第三方公开转载页（原页题号 1–62），早于现行大纲 CCAA-TR-101-02:2025（2025-03-04 发布、2025-06-01 实施）。",
      "第 20、25、49 题原页缺选项：只保留题序、章节与主题，仅展示、不参与任何组卷权重；第 26–30、50、59、60 题整题缺失，不计入样本；第 61、62 题为问答，单独展示、不进入客观题权重。",
      "原卷按题号分段标注题型：第 1–30 题单选、31–50 题多选、51–60 题判断、61–62 题问答（其中缺失题仍按所在分段标注题型）；可用客观题共 49 条。",
      "历史题面、选项与答案一律不复制进站内，只记录人工归类的主题、章节与依据；旧版样本不用于推断现行命题规律。",
      "旧版资料涉及的标准与法规以现行有效版本为准；本页历史样本单独统计，不并入历年考情分析的 160 条统计，也不与之相加。"
    ]
  },
  itsms: {
    kind: "itsms",
    typeRanges: IT_TYPES,
    classified: parseClassification(IT_CLASSIFICATION),
    sampleTotal: 65,
    objectiveCount: 50,
    paperLength: 56,
    expectUsable: 65,
    basis: IT_BASIS,
    keywords: IT_KEYWORDS,
    seed: 202403,
    title: "历史校准卷（2024-03）",
    short: "IT 服务",
    date: "2024-03",
    dateLabel: "2024 年 03 月",
    paperId: "cal-itsms",
    sampleLabel: "IT 服务 2024-03 历史样本（主来源 65 题）",
    sources: [
      { role: "主要来源", label: "知乎专栏 · 2024-03（题序以本页为准）", url: "https://zhuanlan.zhihu.com/p/710569703", note: "第三方公开专栏页，未核实为官方原卷" },
      { role: "交叉参考", label: "知乎专栏 · 2024-03（同月另一版，不重复计）", url: "https://zhuanlan.zhihu.com/p/688540048", note: "两版题序有异，仅作交叉参考，不重复计入样本" }
    ],
    subjective: SUBJECTIVE_PICK.itsms,
    differences: [
      "主来源为 2024 年 03 月第三方公开专栏页（共 65 题）；同月另一版仅作交叉参考，两版题序有异，不重复计。样本早于现行大纲 CCAA-TR-111-02:2025（2025-03-04 发布、2025-06-01 实施）。",
      "旧版样本 65 题全部为客观题：前 40 单选、41–55 多选、56–65 判断，无主观题；现行 IT 服务卷为 30 单选 + 10 多选 + 10 判断 + 2 问答 + 4 案例（满分 100）。",
      "旧版样本不得用来推测新版主观题（问答 / 案例）的规律；新卷主观题完全按现行大纲与题型设置单独选取。",
      "样本各章数量（65 条）口径与现行卷客观题（50 条）不同，只能折算为章节比例后参与 50/50 混合，不能把 65 题按旧题型数量直接套到现行卷面。",
      "历史题面、选项与答案一律不复制进站内；第三方页面未核实为官方原卷，涉及的标准与法规以现行有效版本为准；本页历史样本单独统计，不并入历年考情分析的 160 条统计，也不叠加。"
    ]
  }
};

/* ───────────────────────── 组装数据文件 ───────────────────────── */

function buildData() {
  const subjects = {};
  ["general", "itsms"].forEach(function (sid) { subjects[sid] = buildSubject(sid, SUBJECT_CFG[sid]); });
  return {
    updated: "2026-12-22",
    paperKind: "calibration",
    outlineUrl: "https://www.ccaa.org.cn/#/ksdg",
    subjectIds: ["general", "itsms"],
    subjects: subjects,
    basisKinds: {
      clause: "标准条款",
      standard: "标准（只列标准名）",
      outline: "大纲",
      law: "法规（现行有效版本为准）"
    },
    statusLabels: {
      usable: "可用客观题",
      "no-options": "缺选项 · 仅展示",
      missing: "整题缺失",
      essay: "问答 · 独立展示"
    },
    itemTypeLabels: {
      single: "单选",
      multi: "多选",
      judge: "判断",
      essay: "问答"
    },
    algorithm: {
      mix: { sample: 0.5, fixedAverage: 0.5 },
      summary: "各章客观题数 = 新卷客观题总数 ×（历史样本各章可用题占比 × 50% + 原五套固定卷各章客观题平均占比 × 50%），再按最大余数法取整（余数相同按章节顺序）。",
      nature: "50/50 混合是本站的教学选择：单一期第三方资料样本不是官方权重，也不宣称还原难度或预测命题。",
      typeRule: "题型数量精确沿用现行大纲：通用 30 单选 / 20 多选 / 10 判断 / 2 问答；IT 服务 30 单选 / 10 多选 / 10 判断 / 2 问答 / 4 案例。章节分配数先在章间按比例分判断题、多选题，剩余为单选题。",
      selectionRule: "同章同题型内优先贴合历史主题，再按固定种子打散；单选答案位置、多选正确项数与组合、判断正误比例均设配额，避免出现可见的答案规律。",
      subjectiveRule: "主观题按现行大纲单独选取：通用 2 问答优先第 7 章与第 4 章；IT 服务保留 2 问答 + 4 案例。旧版 IT 样本无主观题，不据此推断新版主观题规律。",
      reuseRule: "新卷全部复用本站原题库的既有题目，不改题干、选项、答案、解析、章节或分值；可能与固定卷或练习中的题目重合，属于预期复用；不改变 25 套固定卷、题库与默认卷号。",
      reproducibility: "离线固定种子生成，可重复校验数据文件与生成结果是否一致；重算不会改变两套卷的题号数组。",
      table: "对照表口径：原卷 1 = 第 1 套固定卷的客观题数；五套固定卷平均 = 5 套固定卷各章客观题数的平均值；历史样本可用客观题 = 归类为可用客观题的条数；新校准卷 = 新卷各章客观题数。"
    },
    notices: [
      "本页历史样本单独统计：通用 2024-08 与 IT 服务 2024-03 两个历史样本分别单独使用，不与历年考情分析的 160 条公开预览样本合并、叠加或互相折算。",
      "历史样本来自第三方公开网页，未核实其是否为官方原卷或真题；本站只记录人工归类的「题序 → 主题 / 章节 / 依据」，不保存、不复制任何第三方题面、选项或答案。",
      "章节分配采用历史样本比例与原五套固定卷客观题平均比例各 50% 混合，这是本站的教学选择；单期第三方资料的章节占比不是官方权重，也不代表现行考试的真实比例或难度。",
      "历史资料早于现行大纲：通用 2024-08、IT 服务 2024-03 均早于对应现行大纲 2025-06-01 实施日；IT 服务旧版样本 65 题全部为客观题，不得据此推测新版主观题（问答 / 案例）规律。",
      "新卷全部使用本站原题库既有题目（不改题干、选项、答案或解析），可能与其他固定卷、练习重合；它不是官方试卷，也不构成押题或预测。",
      "「原卷 1 / 五套平均 / 历史样本 / 新卷」对照表只描述题目数量分布，不代表难度、考点权重或官方命题规律；法规与标准以现行有效版本为准。",
      "新卷的计分、计时、续考、主观题自评、历史记录、错题本和备份规则与固定卷一致；记录会明确标注为「历史校准卷」，不会与固定卷号混淆，也不会改变固定卷数量、默认卷号或旧记录。"
    ]
  };
}

function renderFile(data) {
  const json = JSON.stringify(data, null, 2);
  if (json.indexOf("<") !== -1) throw new Error("生成数据中出现 < 字符，请检查是否误带入 HTML/题干");
  const header = [
    "/*",
    " * 研习室 · CCAA 五科备考站 —— 历史考点校准卷数据（历史样本单独统计）",
    " * 自动生成：node tools/build-calibration.mjs（零依赖、离线、确定性；--check 只校验不写盘）",
    " * 请勿手工修改本文件；如需调整人工归类、依据或算法，请改生成器后重新生成。",
    " *",
    " * 内容边界：",
    " *   1) 只保存人工归类的「题序 → 题型 / 章节 / 主题 / 依据」、大纲与差异说明、组卷规则与原题库题号数组；",
    " *   2) 不保存、不复制任何第三方题面、选项或答案，也不包含第三方页面 HTML；",
    " *   3) 独立于 data/trends.js 的 160 条公开预览分析，任何统计都不合并、不叠加；",
    " *   4) 新卷全部复用本站原题库既有题目（不改题干、选项、答案、解析或分值），可能与其他固定卷重合；",
    " *      不修改题库、25 套固定卷、默认卷号、学习进度、错题本或旧考试记录。",
    " */",
    "(function () {",
    "  \"use strict\";",
    "  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});",
    "  CCAA.CALIBRATION = " + json + ";",
    "})();",
    ""
  ].join("\n");
  return header;
}

/* ───────────────────────── 入口 ───────────────────────── */

const data = buildData();
const text = renderFile(data);
const isCheck = process.argv.indexOf("--check") !== -1;
if (isCheck) {
  const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
  if (cur === text) {
    console.log("✓ data/calibration.js 与生成结果一致（通用 62 题 / 60 客观；IT 56 题 / 50 客观）");
  } else {
    console.error("✗ data/calibration.js 与 tools/build-calibration.mjs 生成结果不一致，请重新运行生成器");
    process.exitCode = 1;
  }
} else {
  fs.writeFileSync(OUT, text, "utf8");
  console.log("已生成 data/calibration.js（" + Buffer.byteLength(text, "utf8") + " 字节）");
  ["general", "itsms"].forEach(function (sid) {
    const s = data.subjects[sid];
    console.log("  " + sid + " 样本 " + s.sample.total + " 条（可用客观 " + s.sample.usableObjective + "）→ 新卷 " + s.paper.totalQuestions + " 题，章节分配 " + Object.keys(s.paper.allocation).map(function (k) { return k + ":" + s.paper.allocation[k]; }).join(" "));
    console.log("    与固定卷 1–5 重合题数：" + Object.keys(s.paper.coverage.withFixedPapers).map(function (k) { return k + "=" + s.paper.coverage.withFixedPapers[k]; }).join(" ") + "；单选答案 " + JSON.stringify(s.paper.answerShape.single) + "，最大连号 " + s.paper.answerShape.singleMaxRun);
  });
}
