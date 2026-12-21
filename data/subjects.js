/*
 * 研习室 · CCAA 五科备考站 —— 科目与蓝图数据层
 * 纯数据，无依赖；浏览器挂到 window.CCAA，Node 测试通过 globalThis 读取。
 * 大纲依据（仅引用小节号与标准名，不复制大纲原文）：
 *   通用   CCAA-TR-101-02:2025（7438）  30/20/10/2/0/0  分值 1/2/1/10/5/20
 *   ITSMS  CCAA-TR-111-02:2025（7428）  30/10/10/2/4/0
 *   QMS    CCAA-TR-105-02:2025（7434）  30/10/10/2/4/0
 *   管基   CCAA-TR-102-02:2025（7437）  30/15/0/2/0/1
 *   ISMS   CCAA-TR-110-02:2026（0ec17823-65e1-4081-a7e0-1fbc3b74354b） 30/10/10/2/4/0
 * 题数顺序：单选 / 多选 / 判断 / 问答 / 案例 / 综合应用
 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});

  CCAA.CONFIG = {
    appId: "ccaa-study",
    storagePrefix: "ccaa-study:v1:",
    schemaVersion: 1,
    passScore: 70,
    recommendScore: 80,
    examMinutes: 120,
    drillStreak: 2,
    weakMinSample: 8,
    weakAccuracy: 60,
    weakWatch: 80,
    fixedPapersPerSubject: 5,
    totalWeeks: 16,
    studyDaysPerWeek: 5,
    maxImportBytes: 2 * 1024 * 1024
  };

  CCAA.TYPES = {
    single: { label: "单项选择题", short: "单选", objective: true },
    multi: { label: "多项选择题", short: "多选", objective: true },
    judge: { label: "判断题", short: "判断", objective: true },
    essay: { label: "问答题", short: "问答", objective: false },
    case: { label: "案例题", short: "案例", objective: false },
    integrated: { label: "综合应用题", short: "综合", objective: false }
  };
  CCAA.TYPE_ORDER = ["single", "multi", "judge", "essay", "case", "integrated"];
  CCAA.OBJECTIVE_TYPES = ["single", "multi", "judge"];

  function bp(single, multi, judge, essay, c, integrated) {
    // 参数顺序：单选、多选、判断、问答、案例、综合应用；每项 [题数, 单题分值]
    return [
      { type: "single", count: single, score: 1 },
      { type: "multi", count: multi, score: 2 },
      { type: "judge", count: judge, score: 1 },
      { type: "essay", count: essay, score: 10 },
      { type: "case", count: c, score: 5 },
      { type: "integrated", count: integrated, score: 20 }
    ].filter(function (x) { return x.count > 0; });
  }

  /*
   * 题库规模约定（每科 = 5 套固定卷 + 额外练习题；练习可从全库抽取）：
   *   general 336 = 5×62 固定卷 310 + 额外 26  (S164 M108 J52 E12)
   *   itsms   306 = 5×56 固定卷 280 + 额外 26  (S158 M55 J55 E12 C26)
   *   qms     306 = 5×56 固定卷 280 + 额外 26  (S158 M55 J55 E12 C26)
   *   mgmt    264 = 5×48 固定卷 240 + 额外 24  (S162 M84 E12 I6)
   *   isms    306 = 5×56 固定卷 280 + 额外 26  (S158 M55 J55 E12 C26)
   * 合计 1518 题（≥ 1500）。固定卷数组写在各自题库的 papers 里（papers[0] 兼容旧字段 paper）。
   */
  CCAA.SUBJECTS = [
    {
      id: "general",
      code: "GEN",
      short: "通用基础",
      name: "认证通用基础",
      fullName: "认证通用基础",
      tagline: "合格评定 · 审核通用 · 法规",
      blurb: "合格评定的概念、NQI、功能法与认证制度，加上审核通用知识和法规，是五科共同的地基。",
      outlineNo: "CCAA-TR-101-02:2025",
      outlineId: "7438",
      weeks: [1, 2, 3],
      batch: 1,
      accent: "#4755df",
      bank: { total: 336, single: 164, multi: 108, judge: 52, essay: 12, case: 0, integrated: 0 },
      blueprint: bp(30, 20, 10, 2, 0, 0),
      chapters: [
        { id: "g1", title: "合格评定基本概念与术语", syllabus: "3.1.1–3.1.2" },
        { id: "g2", title: "国家质量基础设施（NQI）", syllabus: "3.1.3" },
        { id: "g3", title: "合格评定工具箱", syllabus: "3.1.4" },
        { id: "g4", title: "合格评定功能法与认证监督", syllabus: "3.1.5–3.1.6" },
        { id: "g5", title: "认证类型、制度与认证机构", syllabus: "3.1.7" },
        { id: "g6", title: "检验检测与认可", syllabus: "3.1.8–3.1.9" },
        { id: "g7", title: "审核通用知识与审核流程", syllabus: "3.2" },
        { id: "g8", title: "合格评定相关法律法规", syllabus: "3.3" }
      ]
    },
    {
      id: "itsms",
      code: "ITS",
      short: "IT 服务",
      name: "信息技术服务管理体系基础",
      fullName: "信息技术服务管理体系基础",
      tagline: "ISO/IEC 20000 · IT 服务 · 合规",
      blurb: "围绕 ISO/IEC 20000 系列标准，理解服务管理体系的建立、运行、审核，以及 IT 服务的专业底座。",
      outlineNo: "CCAA-TR-111-02:2025",
      outlineId: "7428",
      weeks: [4, 5, 6],
      batch: 1,
      accent: "#0c8f7d",
      bank: { total: 306, single: 158, multi: 55, judge: 55, essay: 12, case: 26, integrated: 0 },
      blueprint: bp(30, 10, 10, 2, 4, 0),
      chapters: [
        { id: "i1", title: "ISO/IEC 20000 系列标准族与相关标准", syllabus: "3.1" },
        { id: "i2", title: "ISO/IEC 20000-1 服务管理体系要求", syllabus: "3.1 b" },
        { id: "i3", title: "服务管理过程与运行控制", syllabus: "3.1 b（第 8 章）" },
        { id: "i4", title: "服务管理领域通用知识", syllabus: "3.2 a、c" },
        { id: "i5", title: "信息技术服务专业知识", syllabus: "3.2 b" },
        { id: "i6", title: "信息技术服务相关法律法规", syllabus: "3.3" }
      ]
    },
    {
      id: "qms",
      code: "QMS",
      short: "质量基础",
      name: "质量管理体系基础",
      fullName: "质量管理体系基础",
      tagline: "GB/T 19000 族 · 工具 · 法规",
      blurb: "从质量管理原则和 GB/T 19001 逐章要求，到统计工具、风险管理与相关法规，重理解也重应用。",
      outlineNo: "CCAA-TR-105-02:2025",
      outlineId: "7434",
      weeks: [7, 8, 9],
      batch: 1,
      accent: "#d9821b",
      bank: { total: 306, single: 158, multi: 55, judge: 55, essay: 12, case: 26, integrated: 0 },
      blueprint: bp(30, 10, 10, 2, 4, 0),
      chapters: [
        { id: "q1", title: "质量管理基本概念、原则与标准族", syllabus: "3.1 a–c、f、g" },
        { id: "q2", title: "过程方法、PDCA 与基于风险的思维", syllabus: "3.1 d" },
        { id: "q3", title: "GB/T 19001 第 4–7 章要求", syllabus: "3.1 e" },
        { id: "q4", title: "GB/T 19001 第 8–10 章要求", syllabus: "3.1 e" },
        { id: "q5", title: "质量管理方法与工具", syllabus: "3.2 a" },
        { id: "q6", title: "风险管理与质量自我评价", syllabus: "3.2 b、c" },
        { id: "q7", title: "质量管理相关法律法规与认证规则", syllabus: "3.3" }
      ]
    },
    {
      id: "mgmt",
      code: "MGT",
      short: "管认基础",
      name: "管理体系认证基础",
      fullName: "管理体系认证基础",
      tagline: "管理学 · 认证技术 · 综合应用",
      blurb: "管理学基础、管理体系理念与高层结构、认证机构与认证过程、专项认证技术，以及方法与工具、法规。",
      outlineNo: "CCAA-TR-102-02:2025",
      outlineId: "7437",
      weeks: [10, 11, 12],
      batch: 1,
      accent: "#7c5cd6",
      bank: { total: 264, single: 162, multi: 84, judge: 0, essay: 12, case: 0, integrated: 6 },
      blueprint: bp(30, 15, 0, 2, 0, 1),
      chapters: [
        { id: "m1", title: "管理学基础", syllabus: "3.1.1" },
        { id: "m2", title: "管理体系概论与核心理念", syllabus: "3.1.2" },
        { id: "m3", title: "管理体系标准高层结构", syllabus: "3.1.3" },
        { id: "m4", title: "认证机构管理基础与认可互认", syllabus: "3.1.4" },
        { id: "m5", title: "认证能力与认证过程", syllabus: "3.1.5" },
        { id: "m6", title: "管理体系专项认证技术", syllabus: "3.1.6" },
        { id: "m7", title: "审核通用知识在审核中的应用", syllabus: "3.2" },
        { id: "m8", title: "质量管理方法与工具", syllabus: "3.3" },
        { id: "m9", title: "法律法规及规范性文件", syllabus: "3.4" }
      ]
    },
    {
      id: "isms",
      code: "ISM",
      short: "信息安全",
      name: "信息安全管理体系基础",
      fullName: "信息安全管理体系基础",
      tagline: "27000 族 · 控制 · 风险管理",
      blurb: "以 GB/T 29246、GB/T 22080、GB/T 22081、GB/T 31722 为主线，打牢信息安全专业知识与合规基础。",
      outlineNo: "CCAA-TR-110-02:2026",
      outlineId: "0ec17823-65e1-4081-a7e0-1fbc3b74354b",
      weeks: [15, 16],
      batch: 2,
      accent: "#2b7fd4",
      bank: { total: 306, single: 158, multi: 55, judge: 55, essay: 12, case: 26, integrated: 0 },
      blueprint: bp(30, 10, 10, 2, 4, 0),
      chapters: [
        { id: "s1", title: "ISO/IEC 27000 系列与概述和词汇", syllabus: "3.1 a、h、i" },
        { id: "s2", title: "GB/T 22080 信息安全管理体系要求", syllabus: "3.1 b" },
        { id: "s3", title: "GB/T 22081 信息安全控制", syllabus: "3.1 c" },
        { id: "s4", title: "GB/T 31722 信息安全风险管理", syllabus: "3.1 d" },
        { id: "s5", title: "信息安全领域专业知识", syllabus: "3.2" },
        { id: "s6", title: "信息安全相关标准与认证规范", syllabus: "3.1 e–g" },
        { id: "s7", title: "信息安全相关法律法规", syllabus: "3.3" }
      ]
    }
  ];

  CCAA.SUBJECT_MAP = {};
  CCAA.CHAPTER_MAP = {};
  CCAA.SUBJECTS.forEach(function (s) {
    CCAA.SUBJECT_MAP[s.id] = s;
    s.totalQuestions = s.blueprint.reduce(function (a, b) { return a + b.count; }, 0);
    s.totalScore = s.blueprint.reduce(function (a, b) { return a + b.count * b.score; }, 0);
    s.chapters.forEach(function (c) {
      CCAA.CHAPTER_MAP[c.id] = { id: c.id, title: c.title, syllabus: c.syllabus, subject: s.id };
    });
  });
})();
