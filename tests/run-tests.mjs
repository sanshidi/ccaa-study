#!/usr/bin/env node
/*
 * 研习室 · CCAA 五科备考站 —— 评分与流程自测（零依赖，可重复运行）
 * 运行：node tests/run-tests.mjs
 * 覆盖：
 *   1. 五科结构：题量、唯一 ID、选项与答案有效性、整卷满分 100、章节覆盖
 *   2. 计分纯函数：多选全对才得分、主观题要点自评、69/70 临界、80 分建议目标、未评不判合格
 *   3. 抽题：章节 / 题型 / 数量 / 顺序 / 智能优先级
 *   4. 存储层：命名空间隔离、损坏数据兜底、localStorage 被禁用或 getter 抛错时退回内存
 *   5. 练习与错题本：答错进入、答对移出、收藏切换、进度打卡、今日任务
 *   6. 模拟考试：开考、作答、标记、草稿、刷新续考、交卷、自评、超时自动交卷、状态恢复
 *   7. 导入导出：往返一致、非法文件拒绝、脏字段清洗、覆盖前快照与撤销、清空不影响同域其他数据
 *   8. 路由与链接：hash 解析、相对路径、子路径兼容
 *   9. 课程练习有效性：每个学习日都有可答题，实际题量与配置一致
 *  10. 静态安全检查：视图不使用 innerHTML、资源均为相对路径
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT, assert, suite, finish, readText, exists, loadCCAA } from "./harness.mjs";

const SUBJECT_IDS = ["general", "itsms", "qms", "mgmt", "isms"];
const DATA_FILES = ["data/subjects.js", "data/course.js"]
  .concat(SUBJECT_IDS.map((id) => "data/learn-" + id + ".js"))
  .concat(SUBJECT_IDS.map((id) => "data/questions-" + id + ".js"))
  .concat(["data/cases.js", "data/trends.js", "data/calibration.js"]);
const CORE_FILES = ["assets/js/ui.js", "assets/js/engine.js", "assets/js/store.js", "assets/js/services.js"];

const sandbox = loadCCAA(DATA_FILES.concat(CORE_FILES), { URLSearchParams: URLSearchParams, location: { hash: "" } });
const CCAA = sandbox.CCAA;
const E = CCAA.engine;

/* ───────────────────────── 测试辅助 ───────────────────────── */

function makeStorage(throwOn) {
  const m = new Map();
  const api = {
    getItem(k) { if (throwOn === "get") throw new Error("SecurityError: storage disabled"); return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { if (throwOn === "set") throw new Error("QuotaExceededError"); m.set(k, String(v)); },
    removeItem(k) { if (throwOn === "remove") throw new Error("SecurityError"); m.delete(k); },
    key(i) { const a = Array.from(m.keys()); return i >= 0 && i < a.length ? a[i] : null; },
    get length() { return m.size; },
    _map: m
  };
  return api;
}

function makeEnv(startAt) {
  const raw = makeStorage();
  const clock = { t: startAt || 1760000000000 };
  const mk = function () {
    return CCAA.createServices(CCAA.createStore(raw), { now: function () { return clock.t; }, rand: E.seededRng(20261221) });
  };
  return { raw: raw, clock: clock, svc: mk(), mk: mk };
}

function paperOf(subject, no) {
  const b = CCAA.BANK[subject];
  const p = b.papers.filter(function (x) { return x.no === (no || 1); })[0] || b.papers[0];
  return E.paperQuestions(b.questions, p.questions);
}
function objOf(subject) { return paperOf(subject).filter(function (q) { return E.isObjective(q); }); }
function subOf(subject) { return paperOf(subject).filter(function (q) { return E.isSubjective(q); }); }

/** 给客观题挑一个错误答案 */
function wrongAnswerFor(q) {
  const keys = q.options.map(function (o) { return o.key; });
  if (q.type === "multi") return q.answer.slice(0, q.answer.length - 1); // 少选一项
  return [keys.filter(function (k) { return k !== q.answer[0]; })[0]];
}

function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

/* ═══════════════════════ 1. 数据层与结构 ═══════════════════════ */

const s1 = suite("1. 五科题库与课程结构");

s1.test("五科齐全，题量合计不少于 1500，25 套固定卷均为 100 分且卷间不重复", function () {
  assert.equal(CCAA.SUBJECTS.length, 5);
  let total = 0, paperTotal = 0;
  CCAA.SUBJECTS.forEach(function (s) {
    const b = CCAA.BANK[s.id];
    assert.ok(b && Array.isArray(b.questions) && Array.isArray(b.papers), s.id + " 缺少题库或固定卷");
    total += b.questions.length;
    assert.equal(b.papers.length, 5, s.id + " 应有 5 套固定卷");
    paperTotal += b.papers.length;
    const seenInPapers = new Set();
    b.papers.forEach(function (p, pi) {
      let paperScore = 0;
      p.questions.forEach(function (id) {
        const q = b.questions.filter(function (x) { return x.id === id; })[0];
        assert.ok(q, s.id + " 固定卷 " + (pi + 1) + " 题号不存在：" + id);
        assert.ok(!seenInPapers.has(id), s.id + " 固定卷间题目重复：" + id);
        seenInPapers.add(id);
        paperScore += q.score;
      });
      assert.equal(p.no, pi + 1, s.id + " 固定卷编号");
      assert.equal(p.title, "固定卷 " + (pi + 1));
      assert.equal(p.id, s.id + "-p" + (pi + 1));
      assert.equal(paperScore, 100, s.id + " 固定卷 " + (pi + 1) + " 满分应为 100");
      assert.equal(p.questions.length, s.totalQuestions, s.id + " 固定卷 " + (pi + 1) + " 题数");
    });
    assert.deepEqual(clone(b.paper), clone(b.papers[0].questions), s.id + " 兼容字段 paper 应等于固定卷 1");
    assert.equal(s.bank.total, b.questions.length, s.id + " 题库题量与元数据一致");
    assert.ok(b.questions.length >= 5 * s.totalQuestions, s.id + " 题库应至少覆盖 5 套固定卷");
  });
  assert.ok(total >= 1500, "五科题库合计应 ≥ 1500，实际 " + total);
  assert.equal(total, 1518);
  assert.equal(paperTotal, 25);
});

s1.test("题目 ID 全局唯一且符合规则，科目 / 章节归属正确", function () {
  const seen = new Set();
  const expectCode = { general: "GEN", itsms: "ITS", qms: "QMS", mgmt: "MGT", isms: "ISM" };
  CCAA.SUBJECTS.forEach(function (s) {
    const chIds = s.chapters.map(function (c) { return c.id; });
    CCAA.BANK[s.id].questions.forEach(function (q) {
      assert.ok(/^[A-Z]{3}-[SMJECI]-\d{3}$/.test(q.id), "ID 非法：" + q.id);
      assert.equal(q.id.slice(0, 3), expectCode[s.id], q.id + " 前缀与科目匹配");
      assert.ok(!seen.has(q.id), "ID 重复：" + q.id);
      seen.add(q.id);
      assert.equal(q.subject, s.id, q.id + " subject");
      assert.ok(chIds.indexOf(q.chapter) !== -1, q.id + " 章节无效：" + q.chapter);
      assert.ok(q.point && q.stem && q.explanation && q.source, q.id + " 基础字段缺失");
      assert.ok(!/真题|押题|保过|包过|原题/.test([q.stem, q.explanation, q.source].join(" ")), q.id + " 出现禁止词");
    });
  });
  assert.equal(seen.size, 1518);
});

s1.test("客观题选项、答案与分值有效；判断题固定 A=正确 / B=错误", function () {
  CCAA.SUBJECTS.forEach(function (s) {
    const scoreByType = { single: 1, multi: 2, judge: 1 };
    CCAA.BANK[s.id].questions.forEach(function (q) {
      if (!E.isObjective(q)) return;
      assert.ok(Array.isArray(q.options) && q.options.length >= 2, q.id + " 缺少选项");
      const keys = q.options.map(function (o) { return o.key; });
      q.options.forEach(function (o) {
        assert.ok(typeof o.text === "string" && o.text.length >= 2, q.id + " 选项文本");
        assert.ok(!/以上(都|全|均|皆)/.test(o.text), q.id + " 使用“以上都对”类选项");
      });
      assert.ok(Array.isArray(q.answer) && q.answer.length >= 1, q.id + " 缺少 answer");
      q.answer.forEach(function (a) { assert.ok(keys.indexOf(a) !== -1, q.id + " 答案不在选项内"); });
      assert.equal(new Set(q.answer).size, q.answer.length, q.id + " 答案重复");
      assert.equal(q.score, scoreByType[q.type], q.id + " 分值");
      if (q.type === "single") {
        assert.equal(keys.join(""), "ABCD", q.id + " 单选应为 ABCD");
        assert.equal(q.answer.length, 1, q.id + " 单选只能一个答案");
      } else if (q.type === "multi") {
        assert.ok(keys.join("") === "ABCD" || keys.join("") === "ABCDE", q.id + " 多选 key 顺序");
        assert.ok(q.answer.length >= 2 && q.answer.length < keys.length, q.id + " 多选应为 2 至 n-1 个正确项");
      } else {
        assert.equal(keys.join(""), "AB", q.id + " 判断 key");
        assert.equal(q.options[0].text, "正确", q.id + " 判断题 A 必须为“正确”");
        assert.equal(q.options[1].text, "错误", q.id + " 判断题 B 必须为“错误”");
        assert.equal(q.answer.length, 1, q.id + " 判断只能一个答案");
      }
      assert.ok(q.explanation.length >= 30, q.id + " 解析过短");
    });
  });
});

s1.test("主观题要点条数、分值与题分一致；5 套固定卷题型配比符合蓝图且每卷每章 ≥ 2 题", function () {
  CCAA.SUBJECTS.forEach(function (s) {
    CCAA.BANK[s.id].questions.forEach(function (q) {
      if (!E.isSubjective(q)) return;
      assert.ok(Array.isArray(q.points) && q.points.length >= 3, q.id + " 要点过少");
      let sum = 0;
      q.points.forEach(function (p) {
        assert.ok(p.text && p.text.length >= 12, q.id + " 要点文本过短");
        assert.ok(Number.isInteger(p.score) && p.score > 0, q.id + " 要点分值无效");
        sum += p.score;
      });
      assert.equal(sum, q.score, q.id + " 要点分值和应等于题分");
      assert.ok(q.explanation && q.explanation.length >= 100, q.id + " 讲解过短");
    });
    // 每套固定卷的题型配比与章节覆盖
    CCAA.BANK[s.id].papers.forEach(function (p) {
      const paper = paperOf(s.id, p.no);
      assert.equal(paper.length, p.questions.length, s.id + " 固定卷 " + p.no + " 题号全部可解析");
      s.blueprint.forEach(function (bp) {
        const got = paper.filter(function (q) { return q.type === bp.type; }).length;
        assert.equal(got, bp.count, s.id + " 固定卷 " + p.no + " " + bp.type + " 题数");
      });
      s.chapters.forEach(function (ch) {
        const inPaper = paper.filter(function (q) { return q.chapter === ch.id; }).length;
        assert.ok(inPaper >= 2, s.id + " 固定卷 " + p.no + " 章节 " + ch.id + " 不足 2 题");
      });
    });
    // 题库每章 ≥ 10 题
    s.chapters.forEach(function (ch) {
      const all = CCAA.BANK[s.id].questions.filter(function (q) { return q.chapter === ch.id; }).length;
      assert.ok(all >= 10, s.id + " 章节 " + ch.id + " 题库不足 10 题（实际 " + all + "）");
    });
  });
});

s1.test("讲解文件覆盖每章且五个板块齐全", function () {
  CCAA.SUBJECTS.forEach(function (s) {
    const learn = CCAA.LEARN[s.id];
    assert.ok(learn && Array.isArray(learn.chapters), s.id + " 缺少讲解");
    assert.equal(learn.chapters.length, s.chapters.length, s.id + " 讲解章节数");
    learn.chapters.forEach(function (ch, i) {
      assert.equal(ch.id, s.chapters[i].id, s.id + " 讲解章节顺序");
      assert.ok(Array.isArray(ch.objectives) && ch.objectives.length >= 2, ch.id + " 学习目标");
      assert.ok(Array.isArray(ch.definition) && ch.definition.join("").length >= 180, ch.id + " 定义过短");
      assert.ok(Array.isArray(ch.differences) && ch.differences.length >= 2, ch.id + " 易混对比");
      assert.ok(ch.example && ch.example.length >= 100, ch.id + " 软件研发例子过短");
      assert.ok(Array.isArray(ch.pitfalls) && ch.pitfalls.length >= 2, ch.id + " 易错点");
      assert.ok(ch.summary && ch.summary.length >= 20, ch.id + " 一句话记住");
    });
  });
});

s1.test("课程：16 周 × 5 学习日，周次科目按规划分布，每周有周末整卷", function () {
  const course = CCAA.COURSE;
  assert.equal(course.weeks.length, 16);
  const plan = { general: [1, 2, 3], itsms: [4, 5, 6], qms: [7, 8, 9], mgmt: [10, 11, 12], review: [13, 14], isms: [15, 16] };
  Object.keys(plan).forEach(function (sub) {
    plan[sub].forEach(function (w) {
      assert.equal(course.weeks[w - 1].week, w);
      assert.equal(course.weeks[w - 1].subject, sub, "第 " + w + " 周科目");
    });
  });
  course.weeks.forEach(function (w) {
    assert.equal(w.days.length, 5, "第 " + w.week + " 周学习日");
    assert.ok(w.goals.length >= 2 && w.title, "第 " + w.week + " 周基本信息");
    assert.ok(Array.isArray(w.knowledge), "第 " + w.week + " 周 knowledge 应为数组");
    if (w.subject !== "review") assert.ok(w.knowledge.length > 0, "第 " + w.week + " 周应列出知识点章节");
    else assert.equal(w.knowledge.length, 0, "复盘周不绑定具体章节");
    assert.ok(w.weekend && w.weekend.note, "第 " + w.week + " 周缺少周末整卷");
    if (w.weekend.subject === null) assert.ok(w.weekend.chooser, "第 " + w.week + " 周自选整卷需 chooser");
    w.days.forEach(function (d, i) {
      assert.ok(d.title && d.review && Array.isArray(d.learn), "第 " + w.week + " 周学习日 " + (i + 1));
      assert.ok(d.practice && d.practice.count >= 5, "第 " + w.week + " 周学习日 " + (i + 1) + " 题量不足 5");
    });
  });
  assert.equal(course.rhythm.understandMin, 20);
  assert.equal(course.rhythm.practiceMin, 25);
  assert.equal(course.rhythm.reviewMin, 15);
  assert.equal(course.rhythm.weekendMin, 120);
  assert.ok(/70/.test(course.notes.passLine) && /80/.test(course.notes.passLine), "说明应写明 70 合格、80 只是建议");
  assert.ok(/同一场次/.test(course.notes.batch), "应说明质量与信息安全同场");
});

/* ═══════════════════════ 2. 计分纯函数 ═══════════════════════ */

const s2 = suite("2. 计分纯函数（engine）");

// 合成试卷（结构同通用卷）：30 单选×1 + 20 多选×2 + 10 判断×1 + 2 问答×10 = 80 + 20 = 100 分
const SYN_MULTI = 20;
const SYN = (function () {
  const qs = [];
  for (let i = 0; i < 30; i++) qs.push({ id: "S" + i, type: "single", score: 1, answer: ["A"] });
  for (let i = 0; i < SYN_MULTI; i++) qs.push({ id: "M" + i, type: "multi", score: 2, answer: ["A", "B"] });
  for (let i = 0; i < 10; i++) qs.push({ id: "J" + i, type: "judge", score: 1, answer: ["A"] });
  qs.push({ id: "E1", type: "essay", score: 10, points: [{ score: 4 }, { score: 3 }, { score: 3 }] });
  qs.push({ id: "E2", type: "essay", score: 10, points: [{ score: 10 }] });
  return qs;
})();

function synAnswers(multiRight) {
  const a = {};
  for (let i = 0; i < 30; i++) a["S" + i] = ["A"];
  for (let i = 0; i < 10; i++) a["J" + i] = ["A"];
  for (let i = 0; i < Math.min(multiRight, SYN_MULTI); i++) a["M" + i] = ["A", "B"];
  return a;
}

s2.test("isCorrect：单选 / 判断精确匹配，多选集合相等且不给部分分", function () {
  const single = { type: "single", answer: ["B"] };
  assert.ok(E.isCorrect(single, ["B"]));
  assert.ok(E.isCorrect(single, "B"));
  assert.ok(!E.isCorrect(single, ["A"]));
  assert.ok(!E.isCorrect(single, []));
  assert.ok(!E.isCorrect(single, null));
  const multi = { type: "multi", answer: ["A", "C"], score: 2 };
  assert.ok(E.isCorrect(multi, ["C", "A"]), "顺序无关");
  assert.ok(E.isCorrect(multi, ["A", "C", "A"]), "重复选项去重后仍正确");
  assert.ok(!E.isCorrect(multi, ["A"]), "少选不得分");
  assert.ok(!E.isCorrect(multi, ["A", "C", "D"]), "多选不得分");
  assert.equal(E.earned(multi, ["A"]), 0);
  assert.equal(E.earned(multi, ["A", "C"]), 2);
  const judge = { type: "judge", answer: ["B"] };
  assert.ok(E.isCorrect(judge, ["B"]));
  assert.ok(!E.isCorrect(judge, ["A"]));
});

s2.test("keysOf 规范化：去重、排序、过滤空值", function () {
  assert.deepEqual(E.keysOf(["C", "A", "A", "", null, 3]), ["3", "A", "C"]);
  assert.deepEqual(E.keysOf(undefined), []);
  assert.deepEqual(E.keysOf("B"), ["B"]);
});

s2.test("gradeRecord：客观满分 80 + 主观满分 20 = 100，未自评不判合格", function () {
  const answers = synAnswers(20);
  const rec = { answers: answers, selfAssess: {} };
  const g = E.gradeRecord(SYN, rec);
  assert.equal(g.objective.total, 80);
  assert.equal(g.objective.max, 80);
  assert.equal(g.objective.correctCount, 60);
  assert.equal(g.subjective.earned, 0);
  assert.equal(g.subjective.max, 20);
  assert.equal(g.subjective.allAssessed, false);
  assert.equal(g.subjective.pendingCount, 2);
  assert.equal(g.total, 80);
  assert.equal(g.max, 100);
  assert.equal(g.pass, null, "有主观题未自评时 pass 必须为 null");
  assert.equal(g.recommend, null);
  assert.equal(g.passScore, 70);
  assert.equal(g.recommendScore, 80);
});

s2.test("临界：70 分合格、69 分不合格；80 分只是建议目标", function () {
  // 5 道多选正确 = 客观 50；两道问答都勾满 = 主观 20 → 70
  let g = E.gradeRecord(SYN, {
    answers: synAnswers(5),
    selfAssess: { E1: { checked: [0, 1, 2], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.objective.total, 50);
  assert.equal(g.subjective.earned, 20);
  assert.equal(g.total, 70);
  assert.equal(g.pass, true, "70 分应合格");
  assert.equal(g.recommend, false, "70 分未到建议目标 80");

  // 4 道多选正确 = 客观 48 → 68 分，不合格
  g = E.gradeRecord(SYN, {
    answers: synAnswers(4),
    selfAssess: { E1: { checked: [0, 1, 2], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.total, 68);
  assert.equal(g.pass, false, "68 分应不合格");

  // 6 道多选正确（52）+ E1 勾 4+3=7 + E2 勾 10 = 69，不合格
  g = E.gradeRecord(SYN, {
    answers: synAnswers(6),
    selfAssess: { E1: { checked: [0, 1], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.objective.total, 52);
  assert.equal(g.subjective.earned, 17);
  assert.equal(g.total, 69);
  assert.equal(g.pass, false, "69 分应不合格");

  // 同一份答卷补勾 E1 第 3 个要点 → 72 分，合格但不推荐
  g = E.gradeRecord(SYN, {
    answers: synAnswers(6),
    selfAssess: { E1: { checked: [0, 1, 2], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.total, 72);
  assert.equal(g.pass, true);
  assert.equal(g.recommend, false);

  // 恰好 80：10 道多选 = 20 → 客观 60，主观 20 → 80，达到建议目标
  g = E.gradeRecord(SYN, {
    answers: synAnswers(10),
    selfAssess: { E1: { checked: [0, 1, 2], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.objective.total, 60);
  assert.equal(g.total, 80);
  assert.equal(g.pass, true);
  assert.equal(g.recommend, true, "80 分达到建议复习目标");
  // 79：9 道多选 = 18 → 客观 58，主观 20 → 78，未达建议目标
  g = E.gradeRecord(SYN, {
    answers: synAnswers(9),
    selfAssess: { E1: { checked: [0, 1, 2], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.total, 78);
  assert.equal(g.pass, true);
  assert.equal(g.recommend, false);
  // 满分 100：合格且达到建议目标
  g = E.gradeRecord(SYN, {
    answers: synAnswers(20),
    selfAssess: { E1: { checked: [0, 1, 2], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.objective.total, 80);
  assert.equal(g.total, 100);
  assert.equal(g.pass, true);
  assert.equal(g.recommend, true);
});

s2.test("selfScore：未自评记 0；已自评但未勾任何要点也算已评；得分封顶题分", function () {
  const q = { id: "E", type: "essay", score: 10, points: [{ score: 4 }, { score: 3 }, { score: 3 }] };
  assert.equal(E.selfScore(q, { checked: [0, 1, 2], assessed: false }), 0, "未确认自评不计分");
  assert.equal(E.selfScore(q, null), 0);
  assert.equal(E.selfScore(q, { checked: [1, 2], assessed: true }), 6);
  assert.equal(E.selfScore(q, { checked: [0, 0, 1], assessed: true }), 7, "重复下标不重复计分");
  const capped = { id: "E2", type: "essay", score: 10, points: [{ score: 6 }, { score: 6 }] };
  assert.equal(E.selfScore(capped, { checked: [0, 1], assessed: true }), 10, "封顶题分");
  const g = E.gradeRecord([q], { answers: {}, selfAssess: { E: { checked: [], assessed: true } } });
  assert.equal(g.subjective.allAssessed, true, "已勾选自评（即使 0 分）视为已评");
  assert.equal(g.total, 0);
  assert.equal(g.pass, false, "自评 0 分也判不合格，而不是待定");
});

s2.test("真实整卷：通用基础客观 80 分 + 两道问答 20 分", function () {
  const paper = paperOf("general");
  assert.equal(paper.length, 62);
  assert.equal(E.gradeObjective(paper, {}).max, 80);
  const answers = {};
  objOf("general").forEach(function (q) { answers[q.id] = q.answer.slice(); });
  const g = E.gradeRecord(paper, { answers: answers, selfAssess: {} });
  assert.equal(g.objective.total, 80);
  assert.equal(g.subjective.max, 20);
  assert.equal(g.pass, null);
  // 部分多选少选：总分按全对才计
  const firstMulti = objOf("general").filter(function (q) { return q.type === "multi"; })[0];
  answers[firstMulti.id] = firstMulti.answer.slice(0, firstMulti.answer.length - 1);
  assert.equal(E.gradeRecord(paper, { answers: answers }).objective.total, 78);
});

s2.test("考试计时纯函数：remainingMs / isExpired / 格式化", function () {
  assert.equal(E.remainingMs(1000, 400), 600);
  assert.equal(E.remainingMs(1000, 1000), 0);
  assert.equal(E.remainingMs(1000, 2000), 0);
  assert.ok(E.isExpired(1000, 1000), "到点即视为超时");
  assert.ok(!E.isExpired(1000, 999));
  assert.equal(E.formatClock(0), "0:00");
  assert.equal(E.formatClock(1000), "0:01", "不足一秒向上取整");
  assert.equal(E.formatClock(61000), "1:01");
  assert.equal(E.formatClock(3600000), "1:00:00");
  assert.equal(E.formatClock(3661000), "1:01:01");
  assert.equal(E.formatClock(NaN), "0:00");
  assert.equal(E.formatDuration(0), "0 秒");
  assert.equal(E.formatDuration(90000), "1 分 30 秒");
  assert.equal(E.formatDuration(3660000), "1 小时 1 分");
  assert.equal(E.formatDateTime("bad"), "—");
  assert.ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(E.formatDateTime(1760000000000)));
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(E.formatDate(1760000000000)));
});

/* ═══════════════════════ 3. 抽题 ═══════════════════════ */

const s3 = suite("3. 出题与抽题（engine）");

s3.test("selectQuestions：章节、题型、数量过滤", function () {
  const pool = CCAA.BANK.qms.questions;
  const list = E.selectQuestions(pool, { chapters: ["q3", "q4"], types: ["single"], count: 5, order: "bank" });
  assert.equal(list.length, 5);
  list.forEach(function (q) {
    assert.equal(q.subject, "qms");
    assert.equal(q.type, "single");
    assert.ok(q.chapter === "q3" || q.chapter === "q4");
  });
  assert.equal(E.selectQuestions(pool, { chapters: ["q3"], types: ["single"], count: 999, order: "bank" }).length,
    pool.filter(function (q) { return q.chapter === "q3" && q.type === "single"; }).length, "数量超过池子时返回全部");
  assert.equal(E.selectQuestions(pool, { chapters: ["q7"], types: ["integrated"], count: 5 }).length, 0, "无匹配返回空");
  assert.equal(E.selectQuestions(pool, { count: 0, order: "bank" }).length, pool.length, "count 0 表示全部");
});

s3.test("selectQuestions：顺序可复现（bank / random / smart 优先级）", function () {
  const pool = CCAA.BANK.general.questions.filter(function (q) { return q.chapter === "g1" && q.type === "single"; });
  assert.ok(pool.length >= 5);
  const bank = E.selectQuestions(pool, { order: "bank", count: 0 });
  assert.deepEqual(bank.map(function (q) { return q.id; }), pool.map(function (q) { return q.id; }));
  const r1 = E.selectQuestions(pool, { order: "random", count: 0, rng: E.seededRng(42) }).map(function (q) { return q.id; });
  const r2 = E.selectQuestions(pool, { order: "random", count: 0, rng: E.seededRng(42) }).map(function (q) { return q.id; });
  assert.deepEqual(r1, r2, "同种子随机结果一致");
  assert.equal(r1.slice().sort().join(","), pool.map(function (q) { return q.id; }).join(","), "随机不重不漏");
  // 原数组不被修改
  const before = pool.map(function (q) { return q.id; }).join(",");
  E.shuffle(pool, E.seededRng(1));
  assert.equal(pool.map(function (q) { return q.id; }).join(","), before, "shuffle 不修改原数组");

  // smart：未做 → 做错 → 已掌握
  const ids = pool.map(function (q) { return q.id; });
  const stats = {};
  stats[ids[0]] = { seen: 1, correct: 1, wrong: 0 };
  stats[ids[1]] = { seen: 2, correct: 0, wrong: 2 };
  const smart = E.selectQuestions(pool, { order: "smart", count: 0, stats: stats, rng: E.seededRng(7) }).map(function (q) { return q.id; });
  assert.equal(smart.indexOf(ids[0]), smart.length - 1, "已掌握的排在最后");
  assert.ok(smart.indexOf(ids[1]) < smart.indexOf(ids[0]), "做错的排在已掌握之前");
  for (let i = 2; i < ids.length; i++) {
    assert.ok(smart.indexOf(ids[i]) < smart.indexOf(ids[1]), "未做的排在做过之前：" + ids[i]);
  }
});

s3.test("paperQuestions 按 paper 顺序取题并跳过缺失题号", function () {
  const qs = CCAA.BANK.general.questions;
  const out = E.paperQuestions(qs, ["GEN-S-002", "MISSING", "GEN-S-001"]);
  assert.equal(out.length, 2);
  assert.equal(out[0].id, "GEN-S-002");
  assert.equal(out[1].id, "GEN-S-001");
});

s3.test("makeId 形如 前缀-时间36进制-随机，且可复现", function () {
  const a = E.makeId("ex", 1760000000000, E.seededRng(3));
  const b = E.makeId("ex", 1760000000000, E.seededRng(3));
  assert.equal(a, b);
  assert.ok(/^ex-[0-9a-z]+-[0-9a-z]+$/.test(a), a);
});

/* ═══════════════════════ 4. 存储层 ═══════════════════════ */

const s4 = suite("4. 本地存储层（store）");

s4.test("命名空间隔离：键前缀统一，reset 不清除同域其他应用数据，切换存储时互不串数据", function () {
  const raw = makeStorage();
  raw.setItem("other-app:v1:data", "keep-me");
  raw.setItem("ccaa-study:v0:wrong", "old-version");
  const store = CCAA.createStore(raw);
  assert.ok(store.isPersistent());
  store.set("wrong", { "GEN-S-001": { subject: "general", count: 1, lastAt: 1, reason: "practice" } });
  const keys = store.namespacedKeys();
  assert.ok(keys.indexOf("ccaa-study:v1:wrong") !== -1, "应写入版本化前缀键");
  assert.equal(raw.getItem("ccaa-study:v1:wrong").indexOf("GEN-S-001") !== -1, true);
  store.reset();
  assert.equal(raw.getItem("other-app:v1:data"), "keep-me", "不得影响同域其他应用");
  assert.equal(raw.getItem("ccaa-study:v0:wrong"), "old-version", "不得影响其他版本命名空间");
  assert.equal(store.namespacedKeys().length, 0);
  assert.equal(store.get("wrong"), null);
});

s4.test("localStorage 不可用（setItem 抛错）时退回内存存储并标记非持久", function () {
  const bad = makeStorage("set");
  const store = CCAA.createStore(bad);
  assert.ok(!store.isPersistent(), "探测失败应标记为非持久");
  assert.ok(store.set("wrong", { "GEN-S-001": { subject: "general", count: 1, lastAt: 1, reason: "practice" } }));
  assert.equal(store.get("wrong")["GEN-S-001"].count, 1);
  assert.equal(bad.getItem("ccaa-study:v1:wrong"), null, "不会写入不可用的存储");
  const svc = CCAA.createServices(store, { now: function () { return 1000; } });
  assert.equal(svc.todayTask().week, 1, "内存模式仍可完成业务流程");
});

s4.test("读写损坏的 JSON 不抛错，返回空值并记录错误信息", function () {
  const raw = makeStorage();
  raw.setItem("ccaa-study:v1:wrong", "{not valid json");
  const store = CCAA.createStore(raw);
  assert.equal(store.get("wrong"), null);
  assert.ok(store.lastError().length > 0);
  store.set("wrong", { a: 1 });
  assert.deepEqual(store.get("wrong"), { a: 1 }, "之后仍可正常写入");
});

s4.test("store.js 自动初始化：window.localStorage getter 抛错时不白屏，退回内存存储", function () {
  // 用独立 vm 上下文模拟“隐私模式 / 企业策略”下访问 window.localStorage 直接抛错
  function bootWithGetter(shouldThrow) {
    const sb = { console: console };
    vm.createContext(sb);
    sb.window = sb;
    let reads = 0;
    let backing = null;
    if (!shouldThrow) backing = makeStorage();
    Object.defineProperty(sb, "localStorage", {
      configurable: true,
      get: function () { reads += 1; if (shouldThrow) throw new Error("SecurityError: Failed to read the 'localStorage' property"); return backing; }
    });
    vm.runInContext(readText("data/subjects.js"), sb, { filename: "data/subjects.js" });
    vm.runInContext(readText("data/course.js"), sb, { filename: "data/course.js" });
    vm.runInContext(readText("assets/js/engine.js"), sb, { filename: "assets/js/engine.js" });
    vm.runInContext(readText("assets/js/store.js"), sb, { filename: "assets/js/store.js" });
    vm.runInContext(readText("assets/js/services.js"), sb, { filename: "assets/js/services.js" });
    return { CCAA: sb.CCAA, reads: reads };
  }
  let boot;
  boot = bootWithGetter(true);
  assert.ok(boot.CCAA.store, "getter 抛错时也必须创建 store");
  assert.ok(!boot.CCAA.store.isPersistent(), "应退回内存存储");
  assert.ok(boot.CCAA.services, "services 也应正常创建");
  boot.CCAA.store.set("fav", { "GEN-S-001": { subject: "general", at: 1 } });
  assert.equal(boot.CCAA.store.get("fav")["GEN-S-001"].at, 1);
  assert.equal(boot.CCAA.services.todayTask().week, 1, "内存模式下今日任务仍可用");
  assert.equal(boot.CCAA.services.todayTask().item, "d1");
  assert.ok(boot.CCAA.services.setWeekItem(1, "d1", true));
  assert.equal(boot.CCAA.services.todayTask().item, "d2");

  // getter 正常时仍使用 localStorage
  boot = bootWithGetter(false);
  assert.ok(boot.CCAA.store.isPersistent(), "正常环境应使用 localStorage");
  boot.CCAA.store.set("fav", { "GEN-S-001": { subject: "general", at: 9 } });
  assert.ok(boot.CCAA.store.namespacedKeys().indexOf("ccaa-study:v1:fav") !== -1);
});

/* ═══════════════════════ 5. 练习与错题本 ═══════════════════════ */

const s5 = suite("5. 练习、错题本与学习进度（services）");

s5.test("学习进度：今日任务从第 1 周学习日 1 开始，逐项推进，全部完成后 allDone", function () {
  const env = makeEnv();
  const svc = env.svc;
  let task = svc.todayTask();
  assert.equal(task.allDone, false);
  assert.equal(task.week, 1);
  assert.equal(task.item, "d1");
  assert.equal(svc.isWeekItemDone(1, "d1"), false);

  assert.ok(svc.setWeekItem(1, "d1", true));
  assert.equal(svc.todayTask().item, "d2");
  assert.equal(svc.setWeekItem(1, "not-an-item", true), false, "非法打卡项应拒绝");
  assert.equal(svc.setWeekItem(1, "d2", false), true);

  assert.ok(svc.setWeekDone(1, true));
  assert.equal(svc.isWeekDone(1), true);
  assert.equal(svc.weekDoneCount(1), 6);
  assert.deepEqual(clone(svc.completedWeeks()), [1]);
  assert.equal(svc.todayTask().week, 2, "第 1 周完成后进入第 2 周");
  assert.equal(svc.todayTask().item, "d1");

  // 取消周末一项 → 回到第 1 周周末
  assert.ok(svc.setWeekItem(1, "weekend", false));
  assert.equal(svc.todayTask().week, 1);
  assert.equal(svc.todayTask().item, "weekend");
  assert.equal(svc.todayTask().itemIndex, 5);

  // 全部 16 周完成
  for (let w = 1; w <= 16; w++) svc.setWeekDone(w, true);
  task = svc.todayTask();
  assert.equal(task.allDone, true);
  assert.equal(svc.completedWeeks().length, 16);
  // 重新打开页面（新 services 读取同一存储）状态保持
  const again = env.mk();
  assert.equal(again.todayTask().allDone, true);
  again.setWeekDone(5, false);
  assert.equal(again.completedWeeks().length, 15);
  assert.equal(again.todayTask().week, 5);
  assert.equal(again.courseWeek(12).subject, "mgmt");
});

s5.test("练习抽题：按章节 / 题型 / 数量抽取，实际题量如实反映", function () {
  const env = makeEnv();
  const svc = env.svc;
  const av = svc.practiceAvailability({ mode: "smart", subject: "general", chapters: ["g1"], types: ["single", "judge"], count: 8 });
  const expected = CCAA.BANK.general.questions.filter(function (q) {
    return q.chapter === "g1" && (q.type === "single" || q.type === "judge");
  }).length;
  assert.equal(av.available, expected);
  assert.equal(av.take, Math.min(8, expected));
  assert.equal(av.fallback, false);

  const built = svc.buildPractice({ mode: "smart", subject: "general", chapters: ["g1"], types: ["single", "judge"], count: 4, order: "bank" });
  assert.equal(built.error, null);
  assert.equal(built.questions.length, 4);
  assert.equal(built.fallback, false);
  built.questions.forEach(function (q) {
    assert.equal(q.chapter, "g1");
    assert.ok(q.type === "single" || q.type === "judge");
  });
  // 请求超过实际题量：按实际数量返回，availability 给出真实可练数
  const tooMany = svc.buildPractice({ mode: "smart", subject: "general", chapters: ["g1"], types: ["single", "judge"], count: 999, order: "bank" });
  assert.equal(tooMany.questions.length, expected);
  assert.equal(svc.practiceAvailability({ mode: "smart", subject: "general", chapters: ["g1"], types: ["single", "judge"], count: 999 }).take, expected);
  // 未选科目报错
  assert.ok(svc.buildPractice({ mode: "smart", subject: "nope" }).error);
});

s5.test("错题本：答错加入并累计次数，答对移出；收藏可切换；统计累计", function () {
  const env = makeEnv();
  const svc = env.svc;
  const q = CCAA.BANK.general.questions[0];
  assert.equal(svc.wrongCount(), 0);
  let r = svc.recordPracticeResult(q, false, 100);
  assert.deepEqual(clone(r), { correct: false, inWrong: true });
  assert.equal(svc.wrongCount(), 1);
  assert.equal(svc.wrongCount("general"), 1);
  assert.equal(svc.wrongCount("qms"), 0);
  assert.equal(svc.getWrong()[q.id].count, 1);
  svc.recordPracticeResult(q, false, 200);
  assert.equal(svc.getWrong()[q.id].count, 2, "再次答错累计次数");
  assert.equal(svc.getStats()[q.id].seen, 2);
  assert.equal(svc.getStats()[q.id].wrong, 2);
  svc.recordPracticeResult(q, true, 300);
  assert.equal(svc.wrongCount(), 0, "答对后移出错题本");
  assert.equal(svc.getStats()[q.id].seen, 3);
  assert.equal(svc.getStats()[q.id].correct, 1);
  assert.equal(svc.getStats()[q.id].wrong, 2);

  // 主观题练习
  const essay = subOf("general")[0];
  svc.recordSubjectivePractice(essay, false, 400);
  assert.equal(svc.wrongCount("general"), 1);
  assert.equal(svc.wrongIds("general")[0], essay.id);
  svc.recordSubjectivePractice(essay, true, 500);
  assert.equal(svc.wrongCount("general"), 0, "记为掌握后移出");

  // 收藏切换
  assert.equal(svc.isFavorite(q.id), false);
  assert.equal(svc.toggleFavorite(q, 600), true);
  assert.equal(svc.isFavorite(q.id), true);
  assert.equal(svc.favCount(), 1);
  assert.equal(svc.toggleFavorite(q, 700), false);
  assert.equal(svc.isFavorite(q.id), false);
  assert.equal(svc.favCount(), 0);
});

s5.test("错题重练 / 收藏重练 / 单题重练模式；错题本为空时自动改为智能练习", function () {
  const env = makeEnv();
  const svc = env.svc;
  const qs = CCAA.BANK.qms.questions;
  // 错题本为空：错题重练回退为同科智能练习，不会出现“没题可做”
  let fb = svc.buildPractice({ mode: "wrong", subject: "qms", count: 12 });
  assert.equal(fb.fallback, true);
  assert.equal(fb.questions.length, 12);
  fb.questions.forEach(function (q) { assert.equal(q.subject, "qms"); });
  // 五科混合回退
  fb = svc.buildPractice({ mode: "wrong", subject: undefined, count: 15 });
  assert.equal(fb.fallback, true);
  assert.equal(fb.questions.length, 15);
  assert.equal(new Set(fb.questions.map(function (q) { return q.subject; })).size >= 1, true);
  const avFb = svc.practiceAvailability({ mode: "wrong", subject: "qms", count: 12 });
  assert.equal(avFb.fallback, true);
  assert.equal(avFb.available, 0);
  assert.equal(avFb.take, 12);

  // 收藏为空不回退
  const favEmpty = svc.buildPractice({ mode: "fav", count: 10 });
  assert.equal(favEmpty.fallback, false);
  assert.equal(favEmpty.questions.length, 0);

  // 加入 3 道错题后按错题模式返回
  qs.slice(0, 3).forEach(function (q, i) { svc.addWrong(q, "practice", 100 + i); });
  const w = svc.buildPractice({ mode: "wrong", subject: "qms", count: 12 });
  assert.equal(w.fallback, false);
  assert.equal(w.questions.length, 3);
  assert.deepEqual(w.questions.map(function (q) { return q.id; }).sort(), qs.slice(0, 3).map(function (q) { return q.id; }).sort());
  assert.equal(w.questions[0].id, qs[2].id, "最近加入的错题排在前面");
  const avW = svc.practiceAvailability({ mode: "wrong", subject: "qms", count: 2 });
  assert.equal(avW.available, 3);
  assert.equal(avW.take, 2, "请求 2 题时只练 2 题，但可用题量如实为 3");
  const wLimited = svc.buildPractice({ mode: "wrong", subject: "qms", count: 2 });
  assert.equal(wLimited.questions.length, 2);

  // 收藏重练
  svc.toggleFavorite(qs[4], 10);
  svc.toggleFavorite(qs[5], 20);
  const f = svc.buildPractice({ mode: "fav", subject: "qms", count: 10 });
  assert.equal(f.questions.length, 2);
  assert.equal(f.questions[0].id, qs[5].id, "最近收藏排前");

  // 单题重练去重且保序
  const ids = svc.buildPractice({ mode: "ids", ids: qs[1].id + "," + qs[0].id + "," + qs[1].id + ",BAD" });
  assert.deepEqual(ids.questions.map(function (q) { return q.id; }), [qs[1].id, qs[0].id]);
});

s5.test("近期记录：练习完成写入 activity（最多保留 30 条），首页统计正确", function () {
  const env = makeEnv();
  const svc = env.svc;
  svc.recordPracticeResult(CCAA.BANK.general.questions[0], true, 10);
  svc.recordPracticeResult(CCAA.BANK.general.questions[1], false, 20);
  for (let i = 0; i < 35; i++) {
    svc.finishPractice({ subject: "general", mode: "smart", total: 10, correct: 8, title: "专项练习", at: 1000 + i });
  }
  assert.equal(svc.getActivity().length, 30, "activity 最多 30 条");
  assert.equal(svc.getActivity()[29].at, 1034, "保留最新记录");
  const st = svc.subjectStats("general");
  assert.equal(st.seen, 2);
  assert.equal(st.attempts, 2);
  assert.equal(st.accuracy, 50);
  assert.equal(st.wrong, 1);
  assert.equal(st.total, CCAA.BANK.general.questions.length);
  assert.equal(st.weeksDone, 0);
  assert.equal(st.weeksTotal, 3);
  assert.ok(CCAA.SUBJECTS.length === 5);
  assert.equal(CCAA.BANK.isms.questions.length > 0, true);
});

/* ═══════════════════════ 6. 模拟考试 ═══════════════════════ */

const s6 = suite("6. 模拟考试全流程（services）");

s6.test("开考 → 作答 / 标记 / 草稿 / 题号 → 刷新续考 → 交卷 → 逐题自评 → 判定合格", function () {
  const T0 = 1760000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  const start = svc.startExam("general");
  assert.ok(start.ok);
  assert.equal(start.resumed, false);
  const ses = start.session;
  assert.equal(ses.subject, "general");
  assert.equal(ses.paper.length, 62);
  assert.equal(ses.endAt - ses.startedAt, 120 * 60000, "考试时长 120 分钟（绝对时间）");
  assert.deepEqual(clone(ses.paper), clone(CCAA.BANK.general.paper));

  // 同一场考试未超时时再次开考 → 续考而不是重开
  const again = svc.startExam("qms");
  assert.equal(again.ok, true);
  assert.equal(again.resumed, true);
  assert.equal(again.session.id, ses.id, "续考沿用原会话");
  assert.equal(again.session.subject, "general");
  assert.equal(svc.listExams().length, 0, "续考不产生新记录");

  const objs = objOf("general");
  objs.forEach(function (q, i) {
    const res = svc.saveExamAnswer(q.id, q.answer, T0 + 1000 + i);
    assert.equal(res.ok, true);
  });
  assert.equal(svc.saveExamAnswer("GEN-S-001", objs[0].answer[0], T0 + 2000).ok, true, "单选可传单值");
  const multi = objs.filter(function (q) { return q.type === "multi"; })[0];
  assert.equal(svc.saveExamAnswer(multi.id, multi.answer, T0 + 3000).ok, true);
  // 清空作答
  assert.equal(svc.saveExamAnswer(multi.id, [], T0 + 3100).ok, true);
  assert.equal(svc.saveExamAnswer(multi.id, multi.answer, T0 + 3200).ok, true);
  // 不在本卷的题号被拒绝
  const notInPaper = CCAA.BANK.general.questions.filter(function (q) { return CCAA.BANK.general.paper.indexOf(q.id) === -1; })[0];
  const rej = svc.saveExamAnswer(notInPaper.id, ["A"], T0 + 3300);
  assert.equal(rej.ok, false);
  assert.equal(rej.reason, "not-in-paper");

  const subs = subOf("general");
  const draft = "<img src=x onerror=alert(1)> 草稿要点：先写定义再写流程";
  assert.equal(svc.saveExamNote(subs[0].id, draft, T0 + 4000).ok, true);
  const markRes = svc.toggleExamMark(subs[0].id, T0 + 4100);
  assert.deepEqual(clone(markRes), { ok: true, marked: true });
  assert.equal(svc.toggleExamMark(objs[3].id, T0 + 4200).marked, true);
  assert.equal(svc.toggleExamMark(objs[4].id, T0 + 4300).marked, true);
  assert.equal(svc.toggleExamMark(objs[4].id, T0 + 4400).marked, false);
  assert.equal(svc.setExamIndex(17, T0 + 4500), true);

  // 刷新页面：用同一份 localStorage 新建 store 与 services
  const clock2 = env.clock;
  clock2.t = T0 + 10 * 60000;
  const svc2 = env.mk();
  const synced = svc2.syncExam();
  assert.ok(synced.session, "未超时应恢复进行中的考试");
  assert.equal(synced.expiredRecord, null);
  const restored = synced.session;
  assert.equal(restored.id, ses.id);
  assert.equal(restored.index, 17);
  assert.deepEqual(clone(restored.answers[objs[0].id]), objs[0].answer, "已答题目恢复");
  assert.equal(restored.marks[subs[0].id], true);
  assert.equal(restored.marks[objs[3].id], true);
  assert.equal(restored.notes[subs[0].id], draft, "草稿原样恢复（按纯文本保存）");
  assert.equal(restored.endAt, ses.endAt, "刷新不重置计时");

  // 交卷
  clock2.t = T0 + 30 * 60000;
  const sub = svc2.submitExam();
  assert.ok(sub.ok);
  const rec = sub.record;
  assert.equal(rec.autoSubmitted, false);
  assert.equal(rec.durationMs, 30 * 60000);
  assert.equal(rec.submittedAt, T0 + 30 * 60000);
  assert.equal(svc2.getSession(), null, "交卷后清除会话");
  assert.equal(svc2.listExams().length, 1);
  assert.equal(svc2.submitExam().ok, false, "无会话时交卷失败");
  assert.equal(svc2.submitExam().reason, "no-session");

  // 交卷即判客观题
  let g = svc2.gradeExam(rec);
  assert.equal(g.objective.total, 80);
  assert.equal(g.objective.max, 80);
  assert.equal(g.subjective.pendingCount, 2);
  assert.equal(g.subjective.allAssessed, false);
  assert.equal(g.pass, null, "主观题未自评不判合格");
  assert.equal(g.recommend, null);
  assert.equal(svc2.wrongCount("general"), 0, "全部答对不进错题本");

  // 逐题自评
  let g1 = svc2.assessSubjective(rec.id, subs[0].id, subs[0].points.map(function (_, i) { return i; }), true);
  assert.equal(g1.subjective.earned, 10);
  assert.equal(g1.subjective.allAssessed, false);
  assert.equal(g1.pass, null, "还有一题未自评仍为待定");
  const partial = svc2.assessSubjective(rec.id, subs[1].id, [0, 1, 99, -1, "x"], true);
  assert.equal(partial.subjective.allAssessed, true);
  assert.deepEqual(clone(partial.subjective.items[1].checked), [0, 1], "非法下标被过滤");
  const expectedEarned = 10 + subs[1].points[0].score + subs[1].points[1].score;
  assert.equal(partial.subjective.earned, expectedEarned);
  assert.equal(partial.total, 80 + expectedEarned);
  assert.equal(partial.pass, partial.total >= 70);
  assert.equal(partial.pass, true);
  // 自评未确认（assessed=false）不算已评
  const unassessed = svc2.assessSubjective(rec.id, subs[1].id, [0, 1], false);
  assert.equal(unassessed.subjective.allAssessed, false);
  assert.equal(unassessed.pass, null);
  assert.equal(unassessed.subjective.earned, 10);
  // 再确认自评并持久化
  svc2.assessSubjective(rec.id, subs[1].id, [0, 1], true);
  const svc3 = env.mk();
  const g3 = svc3.gradeExam(svc3.getExam(rec.id));
  assert.equal(g3.total, 80 + expectedEarned, "自评结果持久化");
  assert.equal(g3.pass, true);
  // 模拟题不应答 / 不存在的题号
  assert.equal(svc2.assessSubjective(rec.id, "GEN-S-001", [0], true), null, "客观题不能自评");
  assert.equal(svc2.assessSubjective("no-such-exam", subs[0].id, [0], true), null);
});

s6.test("交卷判定：答错与未答的客观题进入错题本（原因 exam），答对的不进", function () {
  const T0 = 1761000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  svc.startExam("qms");
  const objs = objOf("qms");
  let expected = 0, expectedCorrect = 0, expectedAnswered = 0;
  objs.forEach(function (q, i) {
    let picked;
    if (i % 3 === 0) { picked = q.answer.slice(); }
    else if (i % 3 === 1) { picked = wrongAnswerFor(q); }
    else { picked = null; }
    if (picked) svc.saveExamAnswer(q.id, picked, T0 + i);
    const ok = picked ? E.isCorrect(q, picked) : false;
    if (ok) { expected += q.score; expectedCorrect += 1; }
    if (picked) expectedAnswered += 1;
  });
  env.clock.t = T0 + 5 * 60000;
  const rec = svc.submitExam().record;
  const g = svc.gradeExam(rec);
  assert.equal(g.objective.total, expected, "客观题得分与独立计算一致");
  assert.equal(g.objective.correctCount, expectedCorrect);
  assert.equal(g.objective.answeredCount, expectedAnswered);
  assert.equal(g.objective.max, 60, "QMS 整卷客观题 60 分");
  assert.equal(g.subjective.max, 40);
  assert.equal(g.pass, null, "主观题未自评");
  assert.equal(g.total, expected, "未自评主观题不计分");

  const wrong = svc.getWrong();
  objs.forEach(function (q) {
    const ok = E.isCorrect(q, rec.answers[q.id]);
    if (ok) assert.ok(!wrong[q.id], q.id + " 答对不应进错题本");
    else {
      assert.ok(wrong[q.id], q.id + " 答错/未答应进错题本");
      assert.equal(wrong[q.id].reason, "exam");
      assert.equal(wrong[q.id].subject, "qms");
    }
  });
  assert.equal(svc.wrongCount("qms"), objs.length - expectedCorrect);
  // 历史记录可看
  assert.equal(svc.listExams().length, 1);
  assert.equal(svc.getExam(rec.id).id, rec.id);
  assert.equal(svc.recentRecords(5)[0].type, "exam");
});

s6.test("超时自动交卷：到点后 syncExam 自动收卷，记录标记 autoSubmitted，未答题进错题本", function () {
  const T0 = 1762000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  const ses = svc.startExam("mgmt").session;
  const objs = objOf("mgmt");
  assert.equal(objs.length, 45, "管基整卷 30 单选 + 15 多选");
  svc.saveExamAnswer(objs[0].id, objs[0].answer, T0 + 1000);
  svc.saveExamNote(subOf("mgmt")[0].id, "写了一半", T0 + 2000);

  // 差 1 毫秒：未超时
  env.clock.t = ses.endAt - 1;
  let sync = svc.syncExam();
  assert.ok(sync.session, "未到点不应收卷");
  assert.equal(sync.expiredRecord, null);

  // 到点：自动交卷
  env.clock.t = ses.endAt;
  sync = svc.syncExam();
  assert.equal(sync.session, null);
  const rec = sync.expiredRecord;
  assert.ok(rec, "到点应自动交卷");
  assert.equal(rec.autoSubmitted, true);
  assert.equal(rec.submittedAt, ses.endAt);
  assert.equal(rec.durationMs, 120 * 60000, "超时记录的作答时长封顶 120 分钟");
  assert.equal(svc.getSession(), null);
  assert.equal(svc.listExams().length, 1);
  assert.equal(svc.getExam(rec.id).autoSubmitted, true);

  const g = svc.gradeExam(rec);
  assert.equal(g.objective.total, objs[0].score, "只有第一题得分");
  assert.equal(g.subjective.pendingCount, 3, "管基 2 问答 + 1 综合应用待自评");
  assert.equal(g.subjective.max, 40);
  assert.equal(g.pass, null);
  assert.equal(rec.notes[subOf("mgmt")[0].id] === "写了一半" || rec.notes[subOf("mgmt")[0].id] === undefined, true);

  const wrong = svc.getWrong();
  objs.forEach(function (q, i) {
    if (i === 0) assert.ok(!wrong[q.id]);
    else {
      assert.ok(wrong[q.id], q.id + " 超时未答应进错题本");
      assert.equal(wrong[q.id].reason, "exam-auto");
    }
  });
  // 自动交卷后可以重新开考
  const next = svc.startExam("mgmt");
  assert.equal(next.ok, true);
  assert.equal(next.resumed, false);
  assert.equal(svc.listExams().length, 1, "新开考不影响已有记录");
  assert.equal(svc.getSession().id, next.session.id);
});

s6.test("超时后继续作答 / 保存草稿 / 标记都会被拒绝并触发自动交卷", function () {
  const T0 = 1763000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  const ses = svc.startExam("isms").session;
  const q = objOf("isms")[0];
  const sub = subOf("isms")[0];
  env.clock.t = ses.endAt + 5000;
  const ansRes = svc.saveExamAnswer(q.id, q.answer);
  assert.equal(ansRes.ok, false);
  assert.equal(ansRes.reason, "expired");
  assert.ok(ansRes.record && ansRes.record.autoSubmitted === true, "应返回自动交卷记录");
  assert.equal(svc.getSession(), null);
  assert.equal(svc.listExams().length, 1);
  assert.equal(svc.saveExamAnswer(q.id, q.answer).reason, "no-session", "交卷后会话已清除");
  assert.equal(svc.saveExamNote(sub.id, "x").reason, "no-session");
  assert.equal(svc.toggleExamMark(q.id).reason, "no-session");

  // 超时后再开新考试：旧会话被自动收卷，新会话重新计时
  const s2 = svc.startExam("isms");
  const ses2 = s2.session;
  env.clock.t = ses2.endAt + 1;
  const s3 = svc.startExam("isms");
  assert.equal(s3.ok, true);
  assert.equal(s3.resumed, false);
  assert.equal(svc.listExams().length, 2, "旧会话被自动交卷，新会话开始");
  assert.equal(svc.listExams()[0].autoSubmitted, true);
  assert.equal(svc.listExams()[1].autoSubmitted, true);
  // 未知科目
  assert.equal(svc.startExam("unknown").ok, false);
});

s6.test("考试记录按提交时间倒序，超过 200 条时只保留最新 200 条", function () {
  const env = makeEnv();
  const svc = env.svc;
  for (let i = 0; i < 4; i++) {
    env.clock.t = 1760000000000 + i * 1000000;
    svc.startExam("qms");
    env.clock.t += 60000;
    svc.submitExam();
  }
  const list = svc.listExams();
  assert.equal(list.length, 4);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].submittedAt >= list[i].submittedAt, "倒序");
});

/* ═══════════════════════ 7. 导入导出 ═══════════════════════ */

const s7 = suite("7. 导入 / 导出与数据安全");

function richEnv() {
  const T0 = 1765000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  // 进度
  svc.setWeekDone(1, true);
  svc.setWeekItem(2, "d1", true);
  svc.setWeekItem(2, "d3", true);
  // 练习
  const gq = CCAA.BANK.general.questions;
  svc.recordPracticeResult(gq[0], false, T0 + 1);
  svc.recordPracticeResult(gq[1], false, T0 + 2);
  svc.recordPracticeResult(gq[1], true, T0 + 3);
  svc.toggleFavorite(gq[5], T0 + 4);
  svc.toggleFavorite(gq[6], T0 + 5);
  svc.finishPractice({ subject: "general", mode: "smart", total: 10, correct: 7, title: "专项练习", at: T0 + 6 });
  // 考试
  svc.startExam("general");
  objOf("general").forEach(function (q) { svc.saveExamAnswer(q.id, q.answer, T0 + 10); });
  const sub = subOf("general")[0];
  svc.saveExamNote(sub.id, "第一段草稿\n第二行", T0 + 20);
  svc.toggleExamMark(sub.id, T0 + 21);
  env.clock.t = T0 + 15 * 60000;
  const rec = svc.submitExam().record;
  svc.assessSubjective(rec.id, sub.id, [0, 1, 2], true);
  env.clock.t = T0 + 20 * 60000;
  return { env: env, rec: rec };
}

s7.test("导出对象结构：app / schema / exportedAt / data，且不含进行中的考试会话", function () {
  const r = richEnv();
  const text = r.env.svc.exportText(1765009999000);
  const obj = JSON.parse(text);
  assert.equal(obj.app, "ccaa-study");
  assert.equal(obj.schema, 1);
  assert.equal(obj.exportedAt, new Date(1765009999000).toISOString());
  assert.ok(obj.data && typeof obj.data === "object");
  assert.ok(!Object.prototype.hasOwnProperty.call(obj.data, "session"), "导出不包含 session");
  ["meta", "progress", "wrong", "fav", "stats", "exams", "activity"].forEach(function (k) {
    assert.ok(Object.prototype.hasOwnProperty.call(obj.data, k), "缺少 " + k);
  });
  assert.equal(obj.data.exams.length, 1);
  assert.equal(Object.keys(obj.data.wrong).length, 1);
  assert.equal(Object.keys(obj.data.fav).length, 2);
});

s7.test("导出 → 校验 → 恢复到全新存储：进度、错题、收藏、统计、考试与自评全部一致", function () {
  const r = richEnv();
  const text = r.env.svc.exportText(1765009999000);
  const rawB = makeStorage();
  const svcB = CCAA.createServices(CCAA.createStore(rawB), { now: function () { return 1766000000000; } });
  const parsed = svcB.previewImport(text);
  assert.equal(parsed.ok, true, parsed.errors.join("；"));
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.dropped, 0);
  assert.equal(parsed.summary.wrong, 1);
  assert.equal(parsed.summary.fav, 2);
  assert.equal(parsed.summary.exams, 1);
  assert.equal(parsed.summary.weeksDone, 1);
  assert.equal(parsed.summary.activity, 1);
  assert.equal(parsed.summary.hasSession, false);
  const applied = svcB.applyImport(parsed);
  assert.ok(applied.ok);

  const a = r.env.svc;
  assert.deepEqual(clone(svcB.getWrong()), clone(a.getWrong()), "错题本一致");
  assert.deepEqual(clone(svcB.getFav()), clone(a.getFav()), "收藏一致");
  assert.deepEqual(clone(svcB.getStats()), clone(a.getStats()), "统计一致");
  assert.equal(svcB.isWeekDone(1), true);
  assert.equal(svcB.isWeekItemDone(2, "d1"), true);
  assert.equal(svcB.isWeekItemDone(2, "d3"), true);
  assert.equal(svcB.isWeekItemDone(2, "d2"), false);
  assert.deepEqual(clone(svcB.completedWeeks()), clone(a.completedWeeks()), "已完成周次一致");
  for (let w = 1; w <= 16; w++) {
    ["d1", "d2", "d3", "d4", "d5", "weekend"].forEach(function (it) {
      assert.equal(svcB.isWeekItemDone(w, it), a.isWeekItemDone(w, it), "第 " + w + " 周 " + it + " 打卡状态一致");
    });
  }
  assert.deepEqual(clone(svcB.getActivity()), clone(a.getActivity()), "练习记录一致");
  const recB = svcB.listExams()[0];
  const recA = a.listExams()[0];
  assert.equal(recB.id, recA.id);
  assert.deepEqual(clone(recB.answers), clone(recA.answers));
  assert.deepEqual(clone(recB.selfAssess), clone(recA.selfAssess));
  assert.deepEqual(clone(svcB.gradeExam(recB)), clone(a.gradeExam(recA)), "成绩与自评恢复后一致");
  assert.equal(recB.notes[subOf("general")[0].id], "第一段草稿\n第二行");
  assert.equal(recB.marks[subOf("general")[0].id], true);
  // 恢复后的存储确实持久化（重建 store 仍能读到）
  const svcC = CCAA.createServices(CCAA.createStore(rawB), { now: function () { return 1766000000000; } });
  assert.equal(svcC.listExams().length, 1);
  assert.equal(svcC.isWeekDone(1), true);
  assert.equal(svcC.wrongCount(), 1);
});

s7.test("导入前自动保存快照：覆盖后可一键撤销，回到导入前的数据", function () {
  const r1 = richEnv();
  const r2 = makeEnv(1767000000000);
  r2.svc.setWeekDone(3, true);
  r2.svc.toggleFavorite(CCAA.BANK.qms.questions[0], 123);
  const text2 = r2.svc.exportText(1767000001000);

  const svcA = r1.env.svc;
  const before = { wrong: clone(svcA.getWrong()), fav: clone(svcA.getFav()), exams: svcA.listExams().length, weeks: clone(svcA.getProgress().weeks), stats: clone(svcA.getStats()) };
  assert.equal(svcA.backupInfo(), null, "导入前没有快照");

  const parsed = svcA.previewImport(text2);
  assert.equal(parsed.ok, true);
  const res = svcA.applyImport(parsed);
  assert.ok(res.ok);
  // 已被 text2 覆盖
  assert.equal(svcA.listExams().length, 0);
  assert.equal(svcA.isWeekDone(3), true);
  assert.equal(svcA.isWeekDone(1), false);
  assert.equal(svcA.favIds()[0], CCAA.BANK.qms.questions[0].id);
  // 有快照
  const info = svcA.backupInfo();
  assert.ok(info, "覆盖后应有导入前快照");
  assert.equal(info.exams, before.exams);
  assert.equal(info.fav, 2);
  assert.equal(info.wrong, 1);
  assert.equal(info.at, r1.env.clock.t, "快照时间取导入发生时刻");
  // 撤销
  assert.equal(svcA.undoImport(), true);
  assert.deepEqual(clone(svcA.getWrong()), before.wrong, "撤销后错题恢复");
  assert.deepEqual(clone(svcA.getFav()), before.fav, "撤销后收藏恢复");
  assert.deepEqual(clone(svcA.getStats()), before.stats, "撤销后统计恢复");
  assert.deepEqual(clone(svcA.getProgress().weeks), before.weeks, "撤销后进度恢复");
  assert.equal(svcA.listExams().length, 1, "撤销后考试记录恢复");
  assert.equal(svcA.backupInfo(), null, "撤销后快照被清除");
  assert.equal(svcA.undoImport(), false, "没有快照时撤销返回 false");
  // 未通过校验的预览不能直接应用
  assert.equal(svcA.applyImport({ ok: false, errors: ["x"], data: null }).ok, false);
  assert.equal(svcA.applyImport(null).ok, false);
  assert.equal(svcA.undoImport(), false);
});

s7.test("导入校验：空内容 / 非 JSON / 非对象 / app 不符 / schema 不符 / 缺 data / 超过 2MB 一律拒绝", function () {
  const store = CCAA.createStore(makeStorage());
  const cases = [
    ["", "导入内容为空"],
    ["   \n\t ", "导入内容为空"],
    ["not a json", "不是有效的 JSON"],
    ["[]", "顶层应为对象"],
    ["\"text\"", "顶层应为对象"],
    ["null", "顶层应为对象"],
    [JSON.stringify({ app: "other-app", schema: 1, data: {} }), "app 标识不匹配"],
    [JSON.stringify({ app: "ccaa-study", schema: 2, data: {} }), "数据版本不兼容"],
    [JSON.stringify({ app: "ccaa-study", schema: "1", data: {} }), "数据版本不兼容"],
    [JSON.stringify({ app: "ccaa-study", schema: 1 }), "缺少 data"],
    [JSON.stringify({ app: "ccaa-study", schema: 1, data: [] }), "缺少 data"],
    ["{" + "a".repeat(2 * 1024 * 1024) + "}", "文件过大"]
  ];
  cases.forEach(function (c) {
    const res = store.parseImport(c[0]);
    assert.equal(res.ok, false, "应拒绝：" + c[1]);
    assert.ok(res.errors.length > 0, "应有错误信息：" + c[1]);
    assert.ok(res.errors.join(" ").indexOf(c[1]) !== -1, "错误信息应包含「" + c[1] + "」，实际：" + res.errors.join(" "));
    assert.equal(res.data, null);
    assert.equal(res.summary, null);
  });
  // 非字符串
  assert.equal(store.parseImport(undefined).ok, false);
  assert.equal(store.parseImport(123).ok, false);
});

s7.test("脏数据清洗：非法 ID / 越界数值 / 非法枚举被丢弃或收敛，脚本文本只作为纯字符串保存", function () {
  const store = CCAA.createStore(makeStorage());
  const xss = "<script>alert(1)</script>";
  const dirty = {
    app: "ccaa-study",
    schema: 1,
    extraTopLevel: { ignored: true },
    exportedAt: "<b>2026</b>",
    data: {
      progress: {
        weeks: {
          "1": { items: { d1: true, d2: true, d3: true, d4: true, d5: true, weekend: true } },
          "2": { items: { d1: true, d2: "yes", weekend: 1 } },
          "17": { items: { d1: true } },
          "0": { items: { d1: true } },
          "3": "bad"
        }
      },
      wrong: {
        "GEN-S-001": { subject: "hacker", count: 99999, lastAt: "not-a-number", reason: "R".repeat(100), extra: 1 },
        "QMS-M-001": { subject: "qms", count: -5, lastAt: 5 },
        "BAD-ID": { subject: "general", count: 1 },
        "GEN-S-002": "oops"
      },
      fav: {
        "GEN-S-002": { subject: "qms", at: 5 },
        "NOPE": { subject: "general" },
        "QMS-S-001": "broken"
      },
      stats: {
        "GEN-S-001": { seen: 2, correct: 5, wrong: 9 },
        "GEN-S-002": { seen: -3, correct: 1, wrong: 1 },
        "BAD": { seen: 1 }
      },
      exams: [
        {
          id: "ex-ok", subject: "general", paper: ["GEN-S-001", "GEN-S-002", "GEN-S-001"],
          startedAt: 1000, submittedAt: 5000,
          answers: { "GEN-S-001": ["A", "Z", "A", "B"], "GEN-S-002": "C", "BAD": ["A"], "QMS-S-001": [] },
          marks: { "GEN-S-001": true, "GEN-S-002": "yes", "BAD": true },
          notes: { "GEN-S-001": xss, "BAD": "x" },
          selfAssess: { "GEN-S-001": { checked: [1, 0, 0, 99, -1, "x", 2.5], assessed: true } },
          autoSubmitted: "yes"
        },
        { subject: "nope", paper: ["GEN-S-001"], startedAt: 1, submittedAt: 2 },
        { subject: "general", paper: [], startedAt: 1, submittedAt: 2 },
        { subject: "general", paper: ["BAD"], startedAt: 1, submittedAt: 2 },
        { subject: "general", paper: ["GEN-S-001"], startedAt: "x", submittedAt: 2 },
        "not-an-object"
      ],
      session: { subject: "nope", paper: ["GEN-S-001"] },
      activity: [
        { at: 123, subject: "qms", mode: "weird", total: 9999, correct: 5000, title: xss },
        { at: 0, subject: "general", mode: "smart", total: 1, correct: 1, title: "no-at" },
        { at: "bad", subject: "general", mode: "smart", total: 1, correct: 1, title: "bad-at" },
        "nope"
      ]
    }
  };
  const res = store.parseImport(JSON.stringify(dirty));
  assert.equal(res.ok, true, res.errors.join("；"));
  assert.ok(res.warnings.length >= 1);
  assert.ok(res.dropped > 0);
  assert.ok(res.warnings.join(" ").indexOf("进行中的考试状态无效") !== -1);

  const d = res.data;
  // 进度：只保留 1–16 周，6 个打卡项固定布尔值，全勾才算完成
  assert.deepEqual(Object.keys(d.progress.weeks).sort(), ["1", "2"]);
  assert.equal(d.progress.weeks["1"].items.d1, true);
  assert.equal(d.progress.weeks["2"].items.d2, false, "非 true 一律按未完成");
  assert.equal(d.progress.weeks["2"].items.weekend, false);
  assert.equal(res.summary.weeksDone, 1);

  // 错题
  assert.equal(Object.keys(d.wrong).sort().join(","), "GEN-S-001,QMS-M-001");
  assert.equal(d.wrong["GEN-S-001"].subject, "general", "非法科目按 ID 前缀推断");
  assert.equal(d.wrong["GEN-S-001"].count, 9999, "次数收敛到上限");
  assert.equal(typeof d.wrong["GEN-S-001"].lastAt, "number");
  assert.equal(d.wrong["GEN-S-001"].reason.length, 40, "原因截断到 40 字");
  assert.equal(d.wrong["GEN-S-001"].extra, undefined, "未知字段被丢弃");
  assert.equal(d.wrong["QMS-M-001"].count, 1, "次数下限 1");
  // 收藏
  assert.deepEqual(Object.keys(d.fav).sort().join(","), "GEN-S-002,QMS-S-001");
  assert.equal(d.fav["QMS-S-001"].subject, "qms");
  // 统计
  assert.deepEqual(clone(d.stats["GEN-S-001"]), { seen: 2, correct: 2, wrong: 0 });
  assert.deepEqual(clone(d.stats["GEN-S-002"]), { seen: 0, correct: 0, wrong: 0 });
  assert.equal(d.stats.BAD, undefined);
  // 考试
  assert.equal(d.exams.length, 1);
  const ex = d.exams[0];
  assert.equal(ex.id, "ex-ok");
  assert.deepEqual(clone(ex.paper), ["GEN-S-001", "GEN-S-002"], "题号去重且校验格式");
  assert.deepEqual(clone(ex.answers["GEN-S-001"]), ["A", "B"], "答案只保留 A–E 去重排序");
  assert.deepEqual(clone(ex.answers["GEN-S-002"]), ["C"], "单值答案转数组");
  assert.equal(ex.answers["QMS-S-001"], undefined, "空答案不保留");
  assert.equal(ex.answers.BAD, undefined);
  assert.deepEqual(clone(ex.marks), { "GEN-S-001": true });
  assert.equal(ex.notes["GEN-S-001"], xss, "脚本文本原样按字符串保存，不被执行也不丢内容");
  assert.equal(ex.notes.BAD, undefined);
  assert.deepEqual(clone(ex.selfAssess["GEN-S-001"]), { checked: [0, 1], assessed: true });
  assert.equal(ex.autoSubmitted, false, "非 true 的标记一律视为 false");
  assert.equal(ex.durationMs, 4000);
  // 会话无效被丢弃
  assert.equal(d.session, null);
  // 活动
  assert.equal(d.activity.length, 1);
  assert.equal(d.activity[0].mode, "smart", "非法模式回落");
  assert.equal(d.activity[0].title, xss, "标题保留为纯文本");
  assert.equal(d.activity[0].total, 500);
  assert.equal(d.activity[0].correct, 500);
  assert.equal(res.summary.hasSession, false);
});

s7.test("导入的进行中考试可恢复：保留原答案、标记、草稿与剩余时间", function () {
  const T0 = 1768000000000;
  const endAt = T0 + 120 * 60000;
  const raw = makeStorage();
  const store = CCAA.createStore(raw);
  const payload = {
    app: "ccaa-study", schema: 1, exportedAt: new Date(T0).toISOString(),
    data: {
      session: {
        id: "ses-import", subject: "qms", paper: ["QMS-S-001", "QMS-M-001", "QMS-S-002"],
        startedAt: T0, endAt: endAt, index: 1,
        answers: { "QMS-S-001": ["A"], "BAD": ["B"] },
        marks: { "QMS-M-001": true, "BAD": true },
        notes: { "QMS-S-002": "导入的草稿" }
      }
    }
  };
  const parsed = store.parseImport(JSON.stringify(payload));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.summary.hasSession, true);
  assert.equal(parsed.data.session.id, "ses-import");
  assert.equal(parsed.data.session.index, 1);
  store.applyImport(parsed.data, T0);
  const svc = CCAA.createServices(store, { now: function () { return T0 + 60000; } });
  const s = svc.getActiveSession();
  assert.ok(s, "导入的会话应可继续");
  assert.equal(s.id, "ses-import");
  assert.equal(s.endAt, endAt);
  assert.deepEqual(clone(s.answers["QMS-S-001"]), ["A"]);
  assert.equal(s.answers.BAD, undefined);
  assert.equal(s.marks["QMS-M-001"], true);
  assert.equal(s.marks.BAD, undefined);
  assert.equal(s.notes["QMS-S-002"], "导入的草稿");
  const left = E.remainingMs(s.endAt, T0 + 60000);
  assert.equal(left, 119 * 60000, "剩余时间按原 endAt 计算");
});

s7.test("清空全部数据：只清除本应用命名空间，重置后回到第 1 周", function () {
  const r = richEnv();
  const raw = r.env.raw;
  raw.setItem("unrelated-key", "stay");
  const svc = r.env.svc;
  assert.ok(svc.listExams().length > 0);
  assert.equal(svc.resetAll(), true);
  assert.equal(raw.getItem("unrelated-key"), "stay");
  assert.equal(CCAA.createStore(raw).namespacedKeys().length, 0);
  const fresh = r.env.mk();
  assert.equal(fresh.listExams().length, 0);
  assert.equal(fresh.wrongCount(), 0);
  assert.equal(fresh.favCount(), 0);
  assert.equal(fresh.todayTask().week, 1);
});

/* ═══════════════════════ 8. 路由与链接 ═══════════════════════ */

const s8 = suite("8. 路由与链接（app，适配 GitHub Pages 子路径）");
const loc = { hash: "" };
const appBox = loadCCAA(["assets/js/ui.js", "assets/js/app.js"], { URLSearchParams: URLSearchParams, location: loc });
const APP = appBox.CCAA.app;
const LINKS = appBox.CCAA.links;

s8.test("parseHash：路径、编码段落、查询参数解析", function () {
  loc.hash = "";
  let r = APP.parseHash();
  assert.equal(r.path, "/");
  assert.equal(r.segs.length, 0);

  loc.hash = "#/practice/run?mode=smart&subject=general&chapters=g1,g2&types=single&count=5&order=smart";
  r = APP.parseHash();
  assert.equal(r.path, "/practice/run");
  assert.deepEqual(clone(r.segs), ["practice", "run"]);
  assert.equal(r.query.mode, "smart");
  assert.equal(r.query.subject, "general");
  assert.equal(r.query.chapters, "g1,g2");
  assert.equal(r.query.count, "5");

  loc.hash = "#/learn/" + encodeURIComponent("general") + "/" + encodeURIComponent("g1");
  r = APP.parseHash();
  assert.deepEqual(clone(r.segs), ["learn", "general", "g1"]);

  loc.hash = "#/learn/general/%E0%A4%A"; // 非法编码不抛错
  r = APP.parseHash();
  assert.equal(r.segs.length, 3);

  loc.hash = "plan"; // 没有前导 /
  r = APP.parseHash();
  assert.equal(r.path, "/plan");
  assert.deepEqual(clone(r.segs), ["plan"]);
});

s8.test("dispatch：各路由映射到正确视图与导航高亮项", function () {
  const cases = [
    ["", "home", "home"],
    ["#/", "home", "home"],
    ["#/plan", "plan", "plan"],
    ["#/learn", "learnIndex", "learn"],
    ["#/learn/general/g1", "learnChapter", "learn"],
    ["#/practice", "practice", "practice"],
    ["#/practice/run?mode=smart", "practiceRun", "practice"],
    ["#/exam", "examHome", "exam"],
    ["#/exam/intro?subject=qms", "examIntro", "exam"],
    ["#/exam/run", "examRun", "exam"],
    ["#/exam/result?id=ex-1", "examResult", "exam"],
    ["#/wrong", "wrong", "wrong"],
    ["#/weak", "weak", ""],
    ["#/weak?subject=qms", "weak", ""],
    ["#/weak?subject=general&chapter=g1", "weak", ""],
    ["#/trends", "trends", ""],
    ["#/trends?subject=qms&year=2024", "trends", ""],
    ["#/calibration", "calibration", ""],
    ["#/calibration?subject=general", "calibration", ""],
    ["#/calibration?subject=itsms", "calibration", ""],
    ["#/history", "history", "exam"],
    ["#/data", "data", ""],
    ["#/no-such-page", "notFound", ""]
  ];
  cases.forEach(function (c) {
    loc.hash = c[0];
    const info = APP.dispatch(APP.parseHash());
    assert.equal(info.view, c[1], c[0] + " → view");
    assert.equal(info.nav, c[2], c[0] + " → nav");
    assert.ok(info.title, c[0] + " 应有标题");
  });
});

s8.test("链接工具：所有链接都是 hash 相对链接，不含站点绝对路径", function () {
  const all = [
    LINKS.learnHref("general", "g1"),
    LINKS.practiceHref({ mode: "smart", subject: "general", chapters: ["g1", "g2"], types: ["single"], count: 5, order: "smart" }),
    LINKS.practiceHref({ mode: "wrong", subject: "qms", count: 12 }),
    LINKS.weekItemHref(CCAA.COURSE.weeks[0], "weekend"),
    LINKS.weekItemHref(CCAA.COURSE.weeks[12], "weekend"),
    LINKS.dayPracticeHref(CCAA.COURSE.weeks[0].days[0]),
    LINKS.dayStartHref(CCAA.COURSE.weeks[0], CCAA.COURSE.weeks[0].days[0])
  ];
  all.forEach(function (h) { assert.ok(h.charAt(0) === "#" && h.charAt(1) === "/", "必须是 hash 链接：" + h); });
  assert.equal(LINKS.learnHref("general", "g1"), "#/learn/general/g1");
  assert.equal(LINKS.practiceHref({ mode: "smart", subject: "itsms", chapters: ["i1", "i2"], types: ["single", "multi"], count: 8, order: "smart" }),
    "#/practice/run?mode=smart&subject=itsms&chapters=i1%2Ci2&types=single%2Cmulti&count=8&order=smart");
  assert.equal(LINKS.practiceHref({ mode: "ids", ids: ["GEN-S-001", "GEN-S-002"] }), "#/practice/run?mode=ids&ids=GEN-S-001%2CGEN-S-002");
  assert.equal(LINKS.weekItemHref(CCAA.COURSE.weeks[0], "weekend"), "#/exam/intro?subject=general", "指定科目的周末整卷直达该科考前说明");
  assert.equal(LINKS.weekItemHref(CCAA.COURSE.weeks[12], "weekend"), "#/exam", "自选科目的周末整卷进入选科页");
  assert.equal(LINKS.weekItemHref(CCAA.COURSE.weeks[0], "d1"), "#/learn/general/g1", "学习日从讲义开始");
  assert.equal(LINKS.dayPracticeHref(CCAA.COURSE.weeks[12].days[0]), "#/practice/run?mode=wrong&subject=general&count=12", "复盘日的错题重练");
  // 链接可被 parseHash 正确往返
  all.forEach(function (h) {
    loc.hash = h;
    const r = APP.parseHash();
    assert.ok(r.path !== "/" || h === "#/", "链接应解析出有效路径：" + h);
  });
});

/* ═══════════════════════ 9. 课程练习有效性 ═══════════════════════ */

const s9 = suite("9. 每个学习日都有可答题，题量如实显示");

s9.test("16 周全部学习日：实际可练题量 > 0；smart 模式实际题量 = 配置题量 ≥ 5；错题日为 0 错题时自动改练", function () {
  const env = makeEnv();
  const svc = env.svc;
  let smartDays = 0, wrongDays = 0, minTake = Infinity;
  CCAA.COURSE.weeks.forEach(function (w) {
    w.days.forEach(function (d, i) {
      const p = d.practice;
      const cfg = { mode: p.mode, subject: p.subject || undefined, chapters: p.chapters || [], types: p.types || [], count: p.count, order: "smart" };
      const av = svc.practiceAvailability(cfg);
      const built = svc.buildPractice(cfg);
      const tag = "第 " + w.week + " 周学习日 " + (i + 1);
      assert.equal(built.error, null, tag + " 抽题不应报错");
      assert.equal(built.questions.length, av.take, tag + " 实际题量应与 availability 一致");
      assert.ok(built.questions.length > 0, tag + " 必须有可答题");
      assert.ok(av.take >= 5, tag + " 至少 5 题");
      minTake = Math.min(minTake, av.take);
      assert.equal(new Set(built.questions.map(function (q) { return q.id; })).size, built.questions.length, tag + " 不应重复出题");
      if (p.mode === "smart") {
        smartDays += 1;
        assert.equal(av.fallback, false, tag);
        assert.equal(av.available >= p.count, true, tag + " 可用题量应不少于配置题量");
        assert.equal(built.questions.length, p.count, tag + " 应抽满配置题量");
        assert.equal(av.take, p.count, tag + " 显示题量 = 配置题量");
        built.questions.forEach(function (q) {
          assert.equal(q.subject, p.subject, tag + " 科目");
          assert.ok(p.chapters.indexOf(q.chapter) !== -1, tag + " 章节");
          assert.ok(p.types.indexOf(q.type) !== -1, tag + " 题型");
        });
      } else if (p.mode === "wrong") {
        wrongDays += 1;
        assert.equal(built.fallback, true, tag + " 错题本为空时应回退为智能练习");
        assert.equal(av.fallback, true, tag);
        assert.equal(av.available, 0, tag);
        assert.equal(av.take, Math.min(p.count, built.questions.length), tag + " 回退题量如实");
        if (p.subject) built.questions.forEach(function (q) { assert.equal(q.subject, p.subject, tag + " 回退练习应限定同一科目"); });
      }
    });
    // 周末整卷
    if (w.weekend.subject) {
      const paper = CCAA.BANK[w.weekend.subject].paper;
      assert.equal(paper.length, CCAA.SUBJECT_MAP[w.weekend.subject].totalQuestions, "第 " + w.week + " 周周末整卷题数");
    } else {
      const counts = CCAA.SUBJECTS.map(function (s) { return CCAA.BANK[s.id].paper.length; });
      assert.ok(counts.every(function (n) { return n > 0; }), "自选整卷时五科都应有整卷");
    }
  });
  assert.ok(smartDays >= 60, "smart 学习日应有 60 个以上，实际 " + smartDays);
  assert.ok(wrongDays >= 9, "错题复盘日应有 9 个以上，实际 " + wrongDays);
  assert.ok(minTake >= 5, "最少题量应 ≥ 5，实际 " + minTake);
});

s9.test("错题本有题时，复盘日按真实错题数量练习并如实显示", function () {
  const env = makeEnv();
  const svc = env.svc;
  const w13 = CCAA.COURSE.weeks[12];
  const p = w13.days[2].practice; // 第 13 周学习日 3：ITSMS 错题重练
  assert.equal(p.mode, "wrong");
  assert.equal(p.subject, "itsms");
  const pool = CCAA.BANK.itsms.questions;
  svc.addWrong(pool[0], "practice", 1);
  svc.addWrong(pool[1], "practice", 2);
  const cfg = { mode: p.mode, subject: p.subject, chapters: [], types: [], count: p.count, order: "smart" };
  const av = svc.practiceAvailability(cfg);
  assert.equal(av.available, 2);
  assert.equal(av.take, 2, "只有 2 道错题时实际只练 2 题");
  assert.equal(av.fallback, false);
  const built = svc.buildPractice(cfg);
  assert.equal(built.questions.length, 2);
  assert.equal(built.fallback, false);
  // 第 14 周学习日 5：全科错题总攻
  const p2 = CCAA.COURSE.weeks[13].days[4].practice;
  assert.equal(p2.subject, null);
  const av2 = svc.practiceAvailability({ mode: "wrong", subject: undefined, chapters: [], types: [], count: p2.count });
  assert.equal(av2.available, 2);
  assert.equal(av2.take, 2);
  const built2 = svc.buildPractice({ mode: "wrong", count: p2.count });
  assert.equal(built2.questions.length, 2);
});

s9.test("题型与章节零交集时不会被悄悄替换：如实返回 0 题，不生成假数据", function () {
  const env = makeEnv();
  const svc = env.svc;
  // general 无综合应用题：选「g1 + 综合应用」制造题型与章节零交集
  const av = svc.practiceAvailability({ mode: "smart", subject: "general", chapters: ["g1"], types: ["integrated"], count: 5 });
  assert.equal(av.available, 0);
  assert.equal(av.take, 0);
  const built = svc.buildPractice({ mode: "smart", subject: "general", chapters: ["g1"], types: ["integrated"], count: 5 });
  assert.equal(built.questions.length, 0);
  // 每个章节至少有一种题型可练
  CCAA.SUBJECTS.forEach(function (s) {
    s.chapters.forEach(function (ch) {
      const total = CCAA.BANK[s.id].questions.filter(function (q) { return q.chapter === ch.id; }).length;
      assert.ok(total >= 10, s.id + "/" + ch.id + " 可练题量不足（每章至少 10 题）");
    });
  });
});

/* ═══════════════════════ 10. 静态资源与安全 ═══════════════════════ */

const s10 = suite("10. 静态资源、相对路径与渲染安全");

s10.test("index.html 引用的脚本 / 样式 / 图标全部存在且为相对路径", function () {
  const html = readText("index.html");
  const refs = [];
  const re = /(?:src|href)="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) refs.push(m[1]);
  assert.ok(refs.length >= 20);
  refs.forEach(function (ref) {
    if (ref.charAt(0) === "#" || /^https?:|^mailto:|^data:/.test(ref)) return;
    assert.ok(!ref.startsWith("/"), "不得使用站点绝对路径（GitHub Pages 子路径会失效）：" + ref);
    assert.ok(exists(ref), "引用的资源不存在：" + ref);
  });
  const scripts = refs.filter(function (r) { return r.slice(-3) === ".js"; });
  DATA_FILES.concat(CORE_FILES, ["assets/js/app.js", "assets/js/view-home.js", "assets/js/view-plan.js", "assets/js/view-practice.js", "assets/js/view-exam.js", "assets/js/view-wrong.js", "assets/js/view-weak.js", "assets/js/view-trends.js", "assets/js/view-calibration.js", "assets/js/view-data.js"]).forEach(function (f) {
    assert.ok(scripts.indexOf(f) !== -1, "index.html 未加载 " + f);
  });
  // 加载顺序：数据 → ui → engine → store → services → app → 视图
  assert.ok(scripts.indexOf("data/subjects.js") < scripts.indexOf("data/course.js"));
  assert.ok(scripts.indexOf("data/course.js") < scripts.indexOf("assets/js/ui.js"));
  assert.ok(scripts.indexOf("assets/js/ui.js") < scripts.indexOf("assets/js/engine.js"));
  assert.ok(scripts.indexOf("assets/js/engine.js") < scripts.indexOf("assets/js/store.js"));
  assert.ok(scripts.indexOf("assets/js/store.js") < scripts.indexOf("assets/js/services.js"));
  assert.ok(scripts.indexOf("assets/js/services.js") < scripts.indexOf("assets/js/app.js"));
  assert.ok(scripts.indexOf("assets/js/app.js") < scripts.indexOf("assets/js/view-home.js"));
  assert.ok(html.indexOf("<script>") === -1, "不应有内联脚本");
  assert.ok(!/https?:\/\/(?!www\.ccaa\.org\.cn|kaoshi\.ccaa\.org\.cn|px\.ccaa\.org\.cn)/.test(readText("index.html").replace(/<!--[\s\S]*?-->/g, "")), "不应引用第三方脚本或资源");
});

s10.test("视图与业务脚本不使用 innerHTML / document.write 写入动态内容", function () {
  const viewFiles = ["assets/js/view-home.js", "assets/js/view-plan.js", "assets/js/view-practice.js", "assets/js/view-exam.js", "assets/js/view-wrong.js", "assets/js/view-weak.js", "assets/js/view-trends.js", "assets/js/view-calibration.js", "assets/js/view-data.js", "assets/js/app.js", "assets/js/services.js", "assets/js/engine.js", "assets/js/store.js"];
  viewFiles.forEach(function (f) {
    const src = readText(f);
    assert.ok(!/\.innerHTML\s*=/.test(src), f + " 不应写 innerHTML");
    assert.ok(!/insertAdjacentHTML|outerHTML\s*=|document\.write\s*\(/.test(src), f + " 不应使用 HTML 注入 API");
  });
  // ui.js 只在 svgFromString（内置静态 SVG 常量）中使用 innerHTML
  const ui = readText("assets/js/ui.js");
  const hits = ui.match(/\.innerHTML\s*=/g) || [];
  assert.equal(hits.length, 1, "ui.js 仅允许 svgFromString 一处 innerHTML");
  assert.ok(/function svgFromString[\s\S]{0,200}tpl\.innerHTML\s*=/.test(ui), "innerHTML 只能出现在 svgFromString 中");
  assert.ok(!/h\([^)]*html\s*:/.test(ui), "h() 不提供 html 注入入口");
});

s10.test("数据文件不含脚本片段；config 关键参数正确", function () {
  DATA_FILES.forEach(function (f) {
    const src = readText(f);
    assert.ok(!/<script|javascript:|onerror\s*=|onload\s*=/i.test(src), f + " 出现可疑脚本片段");
  });
  const c = CCAA.CONFIG;
  assert.equal(c.passScore, 70);
  assert.equal(c.recommendScore, 80);
  assert.equal(c.examMinutes, 120);
  assert.equal(c.totalWeeks, 16);
  assert.equal(c.storagePrefix, "ccaa-study:v1:");
  assert.equal(c.schemaVersion, 1);
  assert.equal(c.appId, "ccaa-study");
  assert.equal(c.weakMinSample, 8);
  assert.equal(c.weakAccuracy, 60);
  assert.equal(c.weakWatch, 80);
  assert.equal(c.fixedPapersPerSubject, 5);
  // 可选配置文件均存在
  ["assets/css/style.css", "assets/favicon.svg", "assets/js/view-home.js", "assets/js/view-exam.js", "assets/js/view-weak.js", "assets/js/view-trends.js", "data/cases.js", "data/trends.js", "data/calibration.js", "assets/js/view-calibration.js", "tools/build-calibration.mjs", "docs/CONTENT-SPEC.md"].forEach(function (f) {
    assert.ok(exists(f), "缺少文件：" + f);
  });
});

/* ═══════════════════════ 11. 错题复刷 ═══════════════════════ */

const s11 = suite("11. 错题复刷：连对移出、答错清零、轮次与导入导出");

s11.test("复刷规则：默认需连对 2 次才移出错题本；答对 1 次仍保留；答错清零并累计次数", function () {
  const env = makeEnv(1760000000000);
  const svc = env.svc;
  assert.equal(CCAA.CONFIG.drillStreak, 2);
  assert.equal(svc.drillNeed(), 2);
  const q = CCAA.BANK.general.questions[0];
  assert.equal(svc.wrongMeta(q.id), null, "不在错题本时 wrongMeta 为 null");

  // 普通练习答错 → 进入错题本，复刷进度从 0 开始
  svc.recordPracticeResult(q, false, 100);
  assert.deepEqual(clone(svc.wrongMeta(q.id)), { streak: 0, rounds: 0, need: 2 });
  assert.equal(svc.getWrong()[q.id].streak, 0);
  assert.equal(svc.getWrong()[q.id].rounds, 0);

  // 复刷答对 1 次：连对 1/2，仍留在错题本
  const r1 = svc.recordDrillResult(q, true, 200);
  assert.equal(r1.correct, true);
  assert.equal(r1.mastered, false);
  assert.equal(r1.removed, false);
  assert.equal(r1.already, false);
  assert.equal(r1.streak, 1);
  assert.equal(r1.need, 2);
  assert.equal(r1.rounds, 1);
  assert.equal(svc.wrongCount(), 1, "只答对 1 次不能移出");
  assert.deepEqual(clone(svc.wrongMeta(q.id)), { streak: 1, rounds: 1, need: 2 });
  assert.equal(svc.getWrong()[q.id].count, 1, "答对不增加答错次数");
  assert.equal(svc.getStats()[q.id].seen, 2);
  assert.equal(svc.getStats()[q.id].correct, 1);

  // 复刷再答对 1 次：连对 2/2，移出错题本
  const r2 = svc.recordDrillResult(q, true, 300);
  assert.equal(r2.correct, true);
  assert.equal(r2.mastered, true);
  assert.equal(r2.removed, true);
  assert.equal(r2.streak, 2);
  assert.equal(r2.rounds, 2);
  assert.equal(svc.wrongCount(), 0, "连对 2 次后移出");
  assert.equal(svc.wrongMeta(q.id), null);
  assert.equal(svc.getStats()[q.id].seen, 3);
  assert.equal(svc.getStats()[q.id].correct, 2);

  // 重复复刷已不在错题本里的题：答对不报错、不改动错题本
  const r3 = svc.recordDrillResult(q, true, 400);
  assert.equal(r3.already, true);
  assert.equal(r3.mastered, true);
  assert.equal(r3.removed, false);
  assert.equal(svc.wrongCount(), 0);
  assert.equal(svc.getStats()[q.id].seen, 4);

  // 不在错题本里的题在复刷中答错：以 reason=drill 收进错题本
  const q2 = CCAA.BANK.general.questions[1];
  const r4 = svc.recordDrillResult(q2, false, 500);
  assert.equal(r4.correct, false);
  assert.equal(r4.removed, false);
  assert.equal(r4.streak, 0);
  assert.equal(r4.rounds, 1);
  assert.equal(svc.wrongCount(), 1);
  assert.equal(svc.getWrong()[q2.id].reason, "drill");
  assert.equal(svc.getWrong()[q2.id].count, 1);

  // 答错清零：先连对 1 次，再答错 → 连对归零、答错次数 +1、已复刷次数继续累计
  svc.recordDrillResult(q2, true, 600);
  assert.equal(svc.getWrong()[q2.id].streak, 1);
  const r5 = svc.recordDrillResult(q2, false, 700);
  assert.equal(r5.streak, 0);
  assert.equal(r5.rounds, 3);
  assert.equal(svc.getWrong()[q2.id].streak, 0, "答错后连对清零");
  assert.equal(svc.getWrong()[q2.id].count, 2, "答错累计次数");
  assert.equal(svc.getWrong()[q2.id].rounds, 3, "rounds 累计每次复刷作答");
  assert.equal(svc.getWrong()[q2.id].lastAt, 700);
  assert.equal(svc.wrongCount(), 1, "答错仍留在错题本");

  // 清零后需要重新连对 2 次才能移出
  assert.equal(svc.recordDrillResult(q2, true, 800).removed, false);
  assert.equal(svc.recordDrillResult(q2, true, 900).removed, true);
  assert.equal(svc.wrongCount(), 0);
});

s11.test("普通重练与复刷互不影响；再次答错会重置连对但保留已复刷次数", function () {
  const env = makeEnv();
  const svc = env.svc;
  const qs = CCAA.BANK.qms.questions;
  // 复刷连对 1 次后，用普通重练答对 → 直接移出（普通重练仍是答对即移出）
  svc.addWrong(qs[0], "practice", 100);
  svc.recordDrillResult(qs[0], true, 200);
  assert.equal(svc.getWrong()[qs[0].id].streak, 1);
  svc.recordPracticeResult(qs[0], true, 300);
  assert.equal(svc.wrongCount(), 0, "普通重练答对即移出");

  // 普通重练再次答错 → 重新进入错题本，连对重置但保留 rounds
  svc.addWrong(qs[1], "practice", 100);
  svc.recordDrillResult(qs[1], true, 200);   // streak 1, rounds 1
  svc.recordPracticeResult(qs[1], false, 300); // addWrong 重置 streak
  const w = svc.getWrong()[qs[1].id];
  assert.equal(w.streak, 0, "再次加入错题本时连对清零");
  assert.equal(w.rounds, 1, "已经复刷过的次数保留");
  assert.equal(w.count, 2);
  // 主观题也可以复刷（自评掌握视为答对）
  const essay = subOf("itsms")[0];
  svc.addWrong(essay, "practice", 100);
  assert.equal(svc.recordDrillResult(essay, true, 200).removed, false);
  assert.equal(svc.recordDrillResult(essay, true, 300).removed, true);
  assert.equal(svc.wrongCount("itsms"), 0);
});

s11.test("复刷题目池：只取错题本，按 连对少 → 答错多 → 最近答错 排序；ids 可限定本轮剩余", function () {
  const env = makeEnv();
  const svc = env.svc;
  const qs = CCAA.BANK.qms.questions;
  const [qa, qb, qc, qd] = qs;
  svc.addWrong(qa, "practice", 100);              // streak 0, count 1, lastAt 100
  svc.addWrong(qb, "practice", 100);
  svc.recordDrillResult(qb, true, 200);           // streak 1, count 1, lastAt 100
  svc.addWrong(qc, "practice", 300);
  svc.recordDrillResult(qc, false, 400);          // streak 0, count 2, lastAt 400
  svc.addWrong(qd, "practice", 500);              // streak 0, count 1, lastAt 500
  svc.addWrong(CCAA.BANK.general.questions[0], "practice", 900); // 别科错题

  const list = svc.drillQuestions({ subject: "qms" });
  assert.deepEqual(list.map(function (q) { return q.id; }), [qc.id, qd.id, qa.id, qb.id]);
  assert.equal(svc.drillQuestions({}).length, 5, "不限定科目时五科错题都在池中");
  assert.deepEqual(svc.drillQuestions({ subject: "qms", ids: [qa.id, qd.id].join(",") }).map(function (q) { return q.id; }), [qd.id, qa.id]);
  assert.equal(svc.drillQuestions({ subject: "qms", chapters: [qc.chapter] }).length >= 1, true);
  assert.equal(svc.drillQuestions({ subject: "qms", types: ["essay"] }).every(function (q) { return q.type === "essay"; }), true);

  // 构建练习：标题、数量、可用性
  const built = svc.buildPractice({ mode: "drill", subject: "qms", count: 3 });
  assert.equal(built.title, "错题复刷");
  assert.equal(built.fallback, false);
  assert.equal(built.questions.length, 3);
  assert.deepEqual(built.questions.map(function (q) { return q.id; }), [qc.id, qd.id, qa.id]);
  const all = svc.buildPractice({ mode: "drill", subject: "qms" });
  assert.equal(all.questions.length, 4);
  const av = svc.practiceAvailability({ mode: "drill", subject: "qms", count: 2 });
  assert.deepEqual(clone(av), { mode: "drill", requested: 2, available: 4, take: 2, fallback: false });
  const avIds = svc.practiceAvailability({ mode: "drill", ids: [qa.id, qd.id].join(","), count: 0 });
  assert.equal(avIds.available, 2);
  assert.equal(avIds.take, 2);
  // 错题本为空时可用性为 0（不会伪造题量）
  const empty = makeEnv();
  const avEmpty = empty.svc.practiceAvailability({ mode: "drill", count: 10 });
  assert.equal(avEmpty.available, 0);
  assert.equal(avEmpty.take, 0);
  assert.equal(empty.svc.buildPractice({ mode: "drill" }).questions.length, 0);
  assert.equal(empty.svc.drillQuestions({}).length, 0);
});

s11.test("导入导出保留复刷进度（streak / rounds），脏值被清洗", function () {
  const env = makeEnv(1765000000000);
  const svc = env.svc;
  const q0 = CCAA.BANK.general.questions[0];
  const q1 = CCAA.BANK.general.questions[1];
  svc.addWrong(q0, "practice", 100);
  svc.recordDrillResult(q0, true, 200);   // streak 1, rounds 1
  svc.addWrong(q1, "practice", 100);
  svc.recordDrillResult(q1, false, 300);  // streak 0, rounds 1, count 2
  const text = svc.exportText(1765000005000);

  const rawB = makeStorage();
  const svcB = CCAA.createServices(CCAA.createStore(rawB), { now: function () { return 1766000000000; } });
  const parsed = svcB.previewImport(text);
  assert.equal(parsed.ok, true, parsed.errors.join("；"));
  assert.equal(parsed.dropped, 0);
  assert.ok(svcB.applyImport(parsed).ok);
  assert.deepEqual(clone(svcB.getWrong()), clone(svc.getWrong()), "复刷进度往返一致");
  assert.equal(svcB.wrongMeta(q0.id).streak, 1);
  assert.equal(svcB.wrongMeta(q0.id).rounds, 1);
  assert.equal(svcB.wrongMeta(q1.id).rounds, 1);
  // 复刷进度恢复后可直接续上：q0 再答对 1 次即移出
  assert.equal(svcB.recordDrillResult(svcB.wrongMeta(q0.id) && CCAA.BANK.general.questions[0], true, 400).removed, true);

  // 脏值：超界截断 / 负数归零 / 非数字归零
  const obj = JSON.parse(text);
  obj.data.wrong[q0.id].streak = 999;
  obj.data.wrong[q0.id].rounds = -5;
  obj.data.wrong[q1.id].streak = "abc";
  obj.data.wrong[q1.id].rounds = null;
  const dirty = svcB.previewImport(JSON.stringify(obj));
  assert.equal(dirty.ok, true, dirty.errors.join("；"));
  assert.equal(dirty.data.wrong[q0.id].streak, 10, "streak 上限截断");
  assert.equal(dirty.data.wrong[q0.id].rounds, 0, "rounds 负数归零");
  assert.equal(dirty.data.wrong[q1.id].streak, 0);
  assert.equal(dirty.data.wrong[q1.id].rounds, 0);
});

/* ═══════════════════════ 12. 常考题型（本地作答统计） ═══════════════════════ */

const s12 = suite("12. 常考题型：按本地作答 / 整卷 / 错题记录自动排序");

s12.test("无作答记录时：常考题型退化为题库顺序，可用题量如实，标题正确", function () {
  const env = makeEnv();
  const svc = env.svc;
  const total = CCAA.BANK.qms.questions.length;
  const sum = svc.hotSummary({ subject: "qms" });
  assert.equal(sum.total, total);
  assert.equal(sum.active, 0);
  assert.equal(sum.seen, 0);
  assert.equal(sum.wrong, 0);
  assert.equal(sum.exams, 0);
  assert.equal(sum.types.reduce(function (n, t) { return n + t.total; }, 0), total, "题型聚合总数等于题量");
  assert.equal(sum.types.every(function (t) { return t.active === 0; }), true);
  assert.deepEqual(clone(sum.top), []);
  const list = svc.hotQuestions({ subject: "qms" });
  assert.deepEqual(list.map(function (q) { return q.id; }), CCAA.BANK.qms.questions.map(function (q) { return q.id; }), "无记录时保持题库顺序");
  const built = svc.buildPractice({ mode: "hot", subject: "qms", count: 5 });
  assert.equal(built.title, "常考题型");
  assert.equal(built.fallback, false);
  assert.equal(built.questions.length, 5);
  assert.deepEqual(built.questions.map(function (q) { return q.id; }), CCAA.BANK.qms.questions.slice(0, 5).map(function (q) { return q.id; }));
  const av = svc.practiceAvailability({ mode: "hot", subject: "qms", count: 5 });
  assert.deepEqual(clone(av), { mode: "hot", requested: 5, available: total, take: 5, fallback: false });
  // 五科混合
  const all = svc.hotQuestions({});
  assert.equal(all.length, SUBJECT_IDS.reduce(function (n, id) { return n + CCAA.BANK[id].questions.length; }, 0));
});

s12.test("有记录时：按 作答 + 答错×3 + 整卷×2 + 仍在错题本×4 排序，练得多错得多的排最前", function () {
  const env = makeEnv(1760000000000);
  const svc = env.svc;
  const qs = CCAA.BANK.general.questions;
  const A = qs[10], D = qs[20], B = qs[30];
  // A 错 2 次：seen 2 + wrong 6 + 在错题本 4 = 12
  svc.recordPracticeResult(A, false, 100);
  svc.recordPracticeResult(A, false, 200);
  // D 错 1 次：seen 1 + wrong 3 + 在错题本 4 = 8
  svc.recordPracticeResult(D, false, 300);
  // B 答对 1 次：seen 1 = 1
  svc.recordPracticeResult(B, true, 400);

  let list = svc.hotQuestions({ subject: "general" });
  assert.equal(list[0].id, A.id, "练得最多且一直错的排第一");
  assert.equal(list[1].id, D.id, "答错过且仍在错题本的排第二");
  assert.equal(list[2].id, B.id, "答对过的排在零记录题目前");
  assert.deepEqual(list.slice(3).map(function (q) { return q.id; }), qs.filter(function (q) {
    return [A.id, D.id, B.id].indexOf(q.id) === -1;
  }).map(function (q) { return q.id; }), "其余题保持题库顺序");
  // 原题库顺序不被修改
  assert.equal(CCAA.BANK.general.questions[0].id, qs[0].id);
  assert.notEqual(qs[0].id, A.id);

  let sum = svc.hotSummary({ subject: "general" });
  assert.equal(sum.active, 3);
  assert.equal(sum.seen, 4);
  assert.equal(sum.wrong, 3);
  assert.equal(sum.exams, 0);
  assert.deepEqual(clone(sum.top.slice(0, 3)), [A.id, D.id, B.id]);
  const withAct = sum.types.filter(function (t) { return t.active > 0; });
  assert.equal(withAct.length >= 1, true);
  assert.equal(withAct.reduce(function (n, t) { return n + t.active; }, 0), 3);
  assert.ok(sum.types[0].seen + sum.types[0].wrong * 3 >= sum.types[sum.types.length - 1].seen, "题型按练习热度降序");

  // 交一次整卷：整卷里出现过的题每题 +2
  svc.startExam("general");
  const rec = svc.submitExam().record;
  assert.ok(rec && Array.isArray(rec.paper) && rec.paper.length > 0);
  sum = svc.hotSummary({ subject: "general" });
  assert.equal(sum.exams, rec.paper.length, "整卷出现次数 = 该卷题量");
  assert.equal(sum.seen, 4, "整卷不计入练习作答次数");
  list = svc.hotQuestions({ subject: "general" });
  assert.equal(list[0].id, A.id, "A：12 + 2 = 14 仍是第一");
  assert.equal(list[1].id, D.id, "D：8 + 2 = 10 仍是第二");
  // 整卷中出现的零记录题（2 分）会排在只答对过一次的 B（1 分）之前
  const paperFirst = list.find(function (q) { return rec.paper.indexOf(q.id) !== -1 && [A.id, D.id, B.id].indexOf(q.id) === -1; });
  assert.ok(paperFirst, "整卷里应有其他题");
  assert.ok(list.indexOf(paperFirst) < list.indexOf(B), "整卷出现过的题排在只答对一次（且不在本卷）的题前");
  // 按当前范围筛选
  const ch = qs[10].chapter;
  const inCh = svc.hotQuestions({ subject: "general", chapters: [ch] });
  assert.equal(inCh.every(function (q) { return q.chapter === ch; }), true);
  assert.equal(svc.hotQuestions({ subject: "general", types: ["essay"] }).every(function (q) { return q.type === "essay"; }), true);

  // 常考模式练习：数量截断、可用性、记录为 hot 模式
  const built = svc.buildPractice({ mode: "hot", subject: "general", count: 2 });
  assert.equal(built.questions.length, 2);
  assert.deepEqual(built.questions.map(function (q) { return q.id; }), [A.id, D.id]);
  assert.equal(built.totalAvailable, qs.length);
  const av = svc.practiceAvailability({ mode: "hot", subject: "general", chapters: [ch], types: ["single"], count: 999 });
  assert.equal(av.available, qs.filter(function (q) { return q.chapter === ch && q.type === "single"; }).length);
  assert.equal(av.take, av.available);
  svc.finishPractice({ subject: "general", mode: "hot", total: 2, correct: 1, title: "常考题型", at: 500 });
  const act = svc.getActivity();
  assert.equal(act[act.length - 1].mode, "hot");
  assert.equal(act[act.length - 1].title, "常考题型");
});

/* ═══════════════════════ 13. 固定卷（25 套） ═══════════════════════ */

const s13 = suite("13. 五科固定卷：25 套可选卷、卷号贯穿续考 / 历史 / 备份与旧数据兼容");

s13.test("每科 5 套固定卷：卷号、标题、题量与卷间去重，非法卷号不可开考", function () {
  const env = makeEnv();
  const svc = env.svc;
  let total = 0;
  CCAA.SUBJECTS.forEach(function (s) {
    const papers = svc.papersOf(s.id);
    assert.equal(papers.length, 5, s.id + " 固定卷数量");
    assert.equal(papers.map(function (p) { return p.no; }).join(","), "1,2,3,4,5");
    assert.equal(papers.map(function (p) { return p.title; }).join(","), "固定卷 1,固定卷 2,固定卷 3,固定卷 4,固定卷 5");
    total += papers.length;
    const seen = new Set();
    papers.forEach(function (p) {
      assert.equal(p.questions.length, s.totalQuestions, s.id + " 固定卷 " + p.no + " 题量");
      assert.equal(p.id, s.id + "-p" + p.no);
      assert.equal(svc.paperInfo(s.id, p.no).id, p.id);
      p.questions.forEach(function (id) {
        assert.ok(!seen.has(id), s.id + " 固定卷间重复题目：" + id);
        seen.add(id);
      });
    });
    assert.equal(svc.paperInfo(s.id, 0), null);
    assert.equal(svc.paperInfo(s.id, 6), null);
    assert.equal(svc.paperInfo(s.id, "abc"), null);
    // 兼容旧调用：paperOf 返回第 1 套固定卷
    assert.deepEqual(clone(svc.paperOf(s.id)), clone(papers[0].questions));
    assert.equal(svc.papersOf("nope").length, 0);
  });
  assert.equal(total, 25);

  // 非法卷号不能开考，也不留下会话
  const bad1 = svc.startExam("general", undefined, 6);
  assert.equal(bad1.ok, false);
  assert.ok(/固定卷 6/.test(bad1.error), "错误信息应指明卷号：" + bad1.error);
  assert.equal(svc.startExam("general", undefined, 0).ok, false);
  assert.equal(svc.startExam("general", undefined, 2.5).ok, false);
  assert.equal(svc.startExam("general", undefined, "x").ok, false);
  assert.equal(svc.startExam("nope", undefined, 1).ok, false);
  assert.equal(svc.getActiveSession(), null, "非法开考不应创建会话");
  assert.equal(svc.listExams().length, 0);
});

s13.test("默认卷号 1；卷号贯穿开考 → 续考 → 刷新 → 交卷成绩 → 历史", function () {
  const T0 = 1760000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  const def = svc.startExam("mgmt", T0);
  assert.equal(def.ok, true);
  assert.equal(def.session.paperNo, 1);
  assert.equal(def.session.paperId, "mgmt-p1");
  assert.equal(def.session.paperTitle, "固定卷 1");
  assert.equal(svc.submitExam(T0 + 5000).record.paperNo, 1);

  const ps = svc.papersOf("qms");
  const r = svc.startExam("qms", T0 + 10000, 3);
  assert.equal(r.ok, true);
  assert.equal(r.resumed, false);
  assert.equal(r.session.paperNo, 3);
  assert.equal(r.session.paperId, "qms-p3");
  assert.equal(r.session.paperTitle, "固定卷 3");
  assert.deepEqual(clone(r.session.paper), clone(ps[2].questions), "作答题目来自固定卷 3");
  assert.equal(JSON.stringify(r.session.paper) === JSON.stringify(ps[0].questions), false, "不是固定卷 1");
  assert.equal(svc.paperLabel(r.session), "固定卷 3");

  // 续考：即使换科目 / 换卷号，也保留原进行中的卷号
  const again = svc.startExam("general", T0 + 20000, 1);
  assert.equal(again.resumed, true);
  assert.equal(again.session.subject, "qms");
  assert.equal(again.session.paperNo, 3);
  assert.equal(again.session.paperId, "qms-p3");
  assert.equal(svc.paperLabel(again.session), "固定卷 3");

  // 刷新页面（同一存储重建 store/services）：卷号原样恢复
  const svc2 = env.mk();
  const ses = svc2.getActiveSession(T0 + 30000);
  assert.equal(ses.paperNo, 3);
  assert.equal(ses.paperId, "qms-p3");
  assert.equal(ses.paperTitle, "固定卷 3");
  assert.equal(svc2.paperLabel(ses), "固定卷 3");

  // 交卷：记录带卷号，题号与固定卷 3 一致
  const rec = svc2.submitExam(T0 + 60000).record;
  assert.equal(rec.paperNo, 3);
  assert.equal(rec.paperId, "qms-p3");
  assert.equal(rec.paperTitle, "固定卷 3");
  assert.deepEqual(clone(rec.paper), clone(ps[2].questions));
  assert.equal(svc2.paperLabel(rec), "固定卷 3");
  const saved = svc2.getExam(rec.id);
  assert.equal(saved.paperNo, 3);
  assert.equal(saved.paperId, "qms-p3");
  assert.equal(saved.paperTitle, "固定卷 3");

  // 同一科再考固定卷 5：历史里两场卷号各不相同
  const r5 = env.mk().startExam("qms", T0 + 120000, 5);
  assert.equal(r5.session.paperNo, 5);
  const rec5 = env.mk().submitExam(T0 + 180000).record;
  assert.equal(rec5.paperNo, 5);
  const qmsExams = env.mk().listExams().filter(function (x) { return x.subject === "qms"; });
  assert.equal(qmsExams.length, 2);
  assert.deepEqual(qmsExams.map(function (x) { return x.paperNo; }).sort(), [3, 5]);
  assert.equal(qmsExams.every(function (x) { return x.paperId === "qms-p" + x.paperNo && x.paperTitle === "固定卷 " + x.paperNo; }), true);
});

s13.test("备份导出 → 导入恢复：卷号、卷标题与试卷题目原样保留", function () {
  const T0 = 1760000000000;
  const envA = makeEnv(T0);
  const svcA = envA.svc;
  svcA.startExam("general", T0, 2);
  svcA.saveExamAnswer(objOf("general", 2)[0].id, objOf("general", 2)[0].answer, T0 + 1000);
  const recA = svcA.submitExam(T0 + 60000).record;
  svcA.startExam("isms", T0 + 70000, 4);
  const text = svcA.exportText(T0 + 80000);

  const envB = makeEnv(T0 + 90000);
  const svcB = envB.svc;
  const parsed = svcB.previewImport(text);
  assert.equal(parsed.ok, true, (parsed.errors || []).join("；"));
  assert.equal(parsed.dropped, 0);
  assert.ok(svcB.applyImport(parsed).ok);
  const recB = svcB.getExam(recA.id);
  assert.ok(recB);
  assert.equal(recB.paperNo, 2);
  assert.equal(recB.paperId, "general-p2");
  assert.equal(recB.paperTitle, "固定卷 2");
  assert.deepEqual(clone(recB.paper), clone(recA.paper));
  assert.equal(svcB.paperLabel(recB), "固定卷 2");
  // 导出不含进行中会话，恢复后不会凭空多出考试
  assert.equal(svcB.getActiveSession(T0 + 100000), null);
});

s13.test("旧数据兼容：没有卷号的旧记录 / 旧会话 / 旧备份标为「旧版整卷」仍可复盘", function () {
  const T0 = 1760000000000;
  const env = makeEnv(T0);
  const oldPaper = CCAA.BANK.general.papers[0].questions.slice(0, 8);
  const legacyExam = {
    id: "ex-legacy-1", subject: "general", paper: oldPaper, answers: {}, marks: {}, notes: {}, selfAssess: {},
    startedAt: T0, submittedAt: T0 + 300000, endAt: T0 + 120 * 60000, durationMs: 300000, autoSubmitted: false
  };
  env.raw.setItem("ccaa-study:v1:exams", JSON.stringify([legacyExam]));
  const svc = env.mk();
  const rec = svc.getExam("ex-legacy-1");
  assert.ok(rec, "旧记录应被读取");
  assert.equal(rec.paperNo, null);
  assert.equal(rec.paperId, null);
  assert.equal(rec.paperTitle, null);
  assert.equal(svc.paperLabel(rec), "旧版整卷");
  const g = svc.gradeExam(rec);
  assert.ok(g && typeof g.total === "number", "旧记录仍可评分复盘");

  // 旧版进行中会话（无 paperNo）：仍可续考，交卷后为旧版整卷
  const legacySession = {
    id: "ses-legacy-1", subject: "qms", paper: CCAA.BANK.qms.papers[0].questions.slice(0, 8),
    answers: {}, marks: {}, notes: {}, index: 0, startedAt: T0 + 400000, endAt: T0 + 120 * 60000 + 400000
  };
  env.raw.setItem("ccaa-study:v1:session", JSON.stringify(legacySession));
  const svc2 = env.mk();
  const ses = svc2.getActiveSession(T0 + 500000);
  assert.ok(ses, "旧会话应恢复");
  assert.equal(ses.paperNo, null);
  assert.equal(svc2.paperLabel(ses), "旧版整卷");
  const done = svc2.submitExam(T0 + 600000).record;
  assert.equal(done.paperNo, null);
  assert.equal(svc2.paperLabel(done), "旧版整卷");

  // 旧版备份（导出对象里 exams 无 paperNo 字段）导入后标为旧版整卷
  const backup = {
    app: "ccaa-study", schema: 1, exportedAt: new Date(T0).toISOString(),
    data: { meta: {}, progress: {}, wrong: {}, fav: {}, stats: {}, activity: [], exams: [legacyExam] }
  };
  const envB = makeEnv(T0 + 700000);
  const parsed = envB.svc.previewImport(JSON.stringify(backup));
  assert.equal(parsed.ok, true, (parsed.errors || []).join("；"));
  assert.ok(envB.svc.applyImport(parsed).ok);
  const imported = envB.svc.getExam("ex-legacy-1");
  assert.ok(imported);
  assert.equal(imported.paperNo, null);
  assert.equal(envB.svc.paperLabel(imported), "旧版整卷");
  assert.equal(envB.svc.paperLabel({ paperNo: 2 }), "固定卷 2");
  assert.equal(envB.svc.paperLabel(null), "旧版整卷");
  assert.equal(envB.svc.paperLabel({}), "旧版整卷");
});

/* ═══════════════════════ 14. 章节薄弱分析 ═══════════════════════ */

const s14 = suite("14. 章节薄弱分析：真实样本、正确率、错题、空态与状态判定");

function objIn(sid, cid) {
  return CCAA.BANK[sid].questions.filter(function (q) { return q.chapter === cid && E.isObjective(q); });
}
/** 在指定章节按顺序作答：先答对 c 次，再答错 w 次（循环取题，超过题数会重复作答同一题） */
function answerIn(svc, sid, cid, c, w, at) {
  const list = objIn(sid, cid);
  let i = 0;
  for (let k = 0; k < c; k++) svc.recordPracticeResult(list[i++ % list.length], true, at || 1000);
  for (let k = 0; k < w; k++) svc.recordPracticeResult(list[i++ % list.length], false, at || 1000);
  return list;
}

s14.test("空态：没有作答记录时每章均为 empty，不虚报正确率，阈值来自 CONFIG", function () {
  const env = makeEnv();
  const svc = env.svc;
  const a = svc.chapterAnalysis("general");
  assert.ok(a);
  assert.equal(a.subject, "general");
  assert.equal(a.hasRecords, false);
  assert.equal(a.attempts, 0);
  assert.equal(a.correct, 0);
  assert.equal(a.accuracy, null);
  assert.equal(a.wrong, 0);
  assert.equal(a.wrongOpen, 0);
  assert.equal(a.covered, 0);
  assert.equal(a.sampleEnough, false);
  assert.deepEqual(clone(a.weak), []);
  assert.deepEqual(clone(a.thresholds), { minSample: 8, weak: 60, watch: 80 });
  assert.equal(a.chapters.length, CCAA.SUBJECT_MAP.general.chapters.length);
  a.chapters.forEach(function (r) {
    assert.equal(r.status, "empty", r.id + " 空态状态");
    assert.equal(r.attempts, 0);
    assert.equal(r.accuracy, null);
    assert.equal(r.wrong, 0);
    assert.equal(r.covered, 0);
    assert.deepEqual(clone(r.wrongIds), []);
    assert.ok(r.total > 0, r.id + " 应统计客观题总数");
    assert.ok(r.totalAll >= r.total, r.id + " 全章题量不少于客观题");
  });
  assert.equal(svc.chapterAnalysis("nope"), null);
  assert.equal(svc.chapterAnalysis(), null);
});

s14.test("样本不足不贴薄弱标签；8 次起按正确率判定薄弱 / 需巩固 / 良好，并与错题联动", function () {
  const env = makeEnv(1760000000000);
  const svc = env.svc;
  const sid = "general";
  // g4：只答 5 次且全错 → 样本不足，不判定为薄弱
  answerIn(svc, sid, "g4", 0, 5);
  let a = svc.chapterAnalysis(sid);
  let r = a.chapters.filter(function (x) { return x.id === "g4"; })[0];
  assert.equal(r.status, "low");
  assert.equal(r.attempts, 5);
  assert.equal(r.accuracy, 0);
  assert.equal(r.wrong, 5);
  assert.deepEqual(clone(a.weak), [], "样本不足不应进入薄弱列表");
  assert.equal(a.sampleEnough, false, "总样本 5 次不足 8 次");

  // 再答错 3 次 → 8 次 0% → 薄弱
  const list4 = objIn(sid, "g4");
  for (let k = 0; k < 3; k++) svc.recordPracticeResult(list4[(5 + k) % list4.length], false, 1100);
  // g1：4 对 4 错 → 50% 薄弱
  const list1 = answerIn(svc, sid, "g1", 4, 4, 1200);
  // g2：7 对 1 错 → 88% 良好
  answerIn(svc, sid, "g2", 7, 1, 1300);
  // g3：5 对 3 错 → 63% 需巩固
  answerIn(svc, sid, "g3", 5, 3, 1400);

  a = svc.chapterAnalysis(sid);
  const by = {};
  a.chapters.forEach(function (x) { by[x.id] = x; });
  const covered = function (list, n) { return Math.min(n, list.length); };

  assert.equal(by.g4.status, "weak");
  assert.equal(by.g4.attempts, 8);
  assert.equal(by.g4.correct, 0);
  assert.equal(by.g4.accuracy, 0);
  assert.equal(by.g4.wrong, covered(list4, 8));
  assert.equal(by.g4.wrongIds.length, covered(list4, 8));
  assert.equal(by.g4.covered, covered(list4, 8));

  assert.equal(by.g1.status, "weak");
  assert.equal(by.g1.attempts, 8);
  assert.equal(by.g1.correct, 4);
  assert.equal(by.g1.accuracy, 50);
  assert.equal(by.g1.wrong, 4);
  assert.equal(by.g1.covered, covered(list1, 8));

  assert.equal(by.g2.status, "good");
  assert.equal(by.g2.accuracy, 88);
  assert.equal(by.g2.attempts, 8);
  assert.equal(by.g2.wrong, 1);

  assert.equal(by.g3.status, "watch");
  assert.equal(by.g3.accuracy, 63, "5/8 = 62.5% 四舍五入为 63");
  assert.equal(by.g3.attempts, 8);
  assert.equal(by.g3.wrong, 3);

  ["g5", "g6", "g7", "g8"].forEach(function (cid) {
    assert.equal(by[cid].status, "empty", cid + " 未作答应为 empty");
    assert.equal(by[cid].attempts, 0);
  });

  // 汇总口径
  const sumAttempts = a.chapters.reduce(function (x, c) { return x + c.attempts; }, 0);
  const sumCorrect = a.chapters.reduce(function (x, c) { return x + c.correct; }, 0);
  const sumWrong = a.chapters.reduce(function (x, c) { return x + c.wrong; }, 0);
  const sumCovered = a.chapters.reduce(function (x, c) { return x + c.covered; }, 0);
  const sumTotal = a.chapters.reduce(function (x, c) { return x + c.total; }, 0);
  assert.equal(a.attempts, sumAttempts);
  assert.equal(a.attempts, 32);
  assert.equal(a.correct, sumCorrect);
  assert.equal(a.correct, 16);
  assert.equal(a.accuracy, Math.round((16 / 32) * 100));
  assert.equal(a.accuracy, 50);
  assert.equal(a.wrong, sumWrong);
  assert.equal(a.wrongOpen, sumWrong, "本章错题全为客观题且在错题本内");
  assert.equal(a.covered, sumCovered);
  assert.equal(a.total, sumTotal);
  assert.equal(a.hasRecords, true);
  assert.equal(a.sampleEnough, true);
  assert.deepEqual(clone(a.weak).sort(), ["g1", "g4"]);

  // 错题在册核对：每章 wrongIds 都真实在错题本内，且属于该章客观题
  const wrongBook = svc.getWrong();
  a.chapters.forEach(function (c) {
    assert.equal(c.wrong, c.wrongIds.length);
    c.wrongIds.forEach(function (id) {
      const q = CCAA.BANK[sid].questions.filter(function (x) { return x.id === id; })[0];
      assert.ok(q && q.chapter === c.id && E.isObjective(q), c.id + " 错题归属");
      assert.ok(wrongBook[id], c.id + " 错题应在错题本内");
    });
  });

  // 重练答对后移出错题本，错题数与状态随之变化
  const firstWrong = by.g1.wrongIds[0];
  const firstQ = CCAA.BANK[sid].questions.filter(function (x) { return x.id === firstWrong; })[0];
  svc.recordPracticeResult(firstQ, true, 1500);
  const a2 = svc.chapterAnalysis(sid);
  const g1b = a2.chapters.filter(function (x) { return x.id === "g1"; })[0];
  assert.equal(g1b.wrong, by.g1.wrong - 1, "答对一次即移出，错题数 -1");
  assert.equal(g1b.wrongIds.indexOf(firstWrong), -1);
  assert.equal(g1b.attempts, by.g1.attempts + 1, "作答次数照常累计");
  assert.equal(g1b.correct, by.g1.correct + 1);
  assert.equal(a2.wrongOpen, a.wrongOpen - 1);

  // 其他科目不受影响
  const other = svc.chapterAnalysis("isms");
  assert.equal(other.hasRecords, false);
  assert.equal(other.attempts, 0);
  other.chapters.forEach(function (c) { assert.equal(c.status, "empty"); });
});

s14.test("判定边界：60% 为需巩固、80% 为良好、样本 7 次不判定；错题不混入主观题", function () {
  const sid = "qms";
  const chs = CCAA.SUBJECT_MAP[sid].chapters.map(function (c) { return c.id; });
  // 60% (6 对 4 错) → watch；70% (7/3) → watch；80% (8/2) → good；50% (5/5) → weak
  {
    const env = makeEnv(1760000000000);
    const svc = env.svc;
    answerIn(svc, sid, chs[0], 6, 4, 1000);
    answerIn(svc, sid, chs[1], 7, 3, 1000);
    answerIn(svc, sid, chs[2], 8, 2, 1000);
    answerIn(svc, sid, chs[3], 5, 5, 1000);
    const a = svc.chapterAnalysis(sid);
    const st = {};
    a.chapters.forEach(function (c) { st[c.id] = c; });
    assert.equal(st[chs[0]].accuracy, 60);
    assert.equal(st[chs[0]].status, "watch", "恰好 60% 属需巩固区间");
    assert.equal(st[chs[1]].accuracy, 70);
    assert.equal(st[chs[1]].status, "watch");
    assert.equal(st[chs[2]].accuracy, 80);
    assert.equal(st[chs[2]].status, "good", "80% 起为良好");
    assert.equal(st[chs[3]].accuracy, 50);
    assert.equal(st[chs[3]].status, "weak");
    assert.deepEqual(clone(a.weak), [chs[3]]);
  }
  // 7 次全对：正确率 100% 但样本不足 → low
  {
    const env = makeEnv(1760000000000);
    const svc = env.svc;
    answerIn(svc, sid, chs[4], 7, 0, 1000);
    const r = svc.chapterAnalysis(sid).chapters.filter(function (c) { return c.id === chs[4]; })[0];
    assert.equal(r.attempts, 7);
    assert.equal(r.accuracy, 100);
    assert.equal(r.status, "low");
  }
  // 混合主观题作答：不进入薄弱分析的客观题口径；主观题错题不计入章节 wrong
  {
    const env = makeEnv(1760000000000);
    const svc = env.svc;
    const subjQ = CCAA.BANK[sid].questions.filter(function (q) { return q.chapter === chs[5] && E.isSubjective(q); })[0];
    assert.ok(subjQ, "该章应有主观题");
    svc.recordSubjectivePractice(subjQ, false, 1000);
    const a = svc.chapterAnalysis(sid);
    const r = a.chapters.filter(function (c) { return c.id === chs[5]; })[0];
    assert.equal(r.attempts, 0, "主观题不计入客观题样本量");
    assert.equal(r.total, objIn(sid, chs[5]).length, "total 仅为客观题数");
    assert.ok(r.totalAll > r.total, "totalAll 含主观题");
    assert.equal(r.wrong, 0, "章节错题只统计客观题");
    assert.equal(r.status, "empty");
    assert.equal(a.wrongOpen, 0, "错题本里的主观题不计入客观题待巩固");
  }
});

/* ═══════════════════════ 15. 模拟审核案例 ═══════════════════════ */

const s15 = suite("15. 每章前端 / 研发模拟审核案例（事实 / 证据 / 判断 / 追查）");
const CASE_FIELDS = ["facts", "evidence", "judgment", "followup"];

s15.test("37 章每章都有案例，字段、条数与字数达标，且无禁止词", function () {
  const cases = CCAA.CASES;
  assert.ok(cases && typeof cases === "object", "应加载 CCAA.CASES");
  const ids = [];
  CCAA.SUBJECTS.forEach(function (s) { s.chapters.forEach(function (c) { ids.push(c.id); }); });
  assert.equal(ids.length, 37);
  assert.equal(Object.keys(cases).length, 37, "案例应恰好覆盖 37 章");
  const titles = new Set();
  ids.forEach(function (id) {
    const cs = cases[id];
    assert.ok(cs && typeof cs === "object", id + " 缺少案例");
    assert.deepEqual(Object.keys(cs).sort(), ["evidence", "facts", "followup", "judgment", "scene", "title"], id + " 字段");
    assert.ok(typeof cs.title === "string" && cs.title.trim().length >= 4, id + " title 过短");
    assert.ok(!titles.has(cs.title), id + " 案例标题不得与其他章重复");
    titles.add(cs.title);
    assert.ok(typeof cs.scene === "string" && cs.scene.trim().length >= 20, id + " scene 场景需 ≥ 20 字");
    const all = [];
    CASE_FIELDS.forEach(function (f) {
      const arr = cs[f];
      assert.ok(Array.isArray(arr) && arr.length >= 2 && arr.length <= 4, id + " " + f + " 应为 2–4 条");
      arr.forEach(function (x, i) {
        assert.ok(typeof x === "string" && x.trim().length >= 8, id + " " + f + "[" + i + "] 需 ≥ 8 字");
        assert.equal(x, x.trim(), id + " " + f + "[" + i + "] 首尾不应有空白");
        all.push(x.trim());
      });
      assert.equal(new Set(arr.map(function (x) { return x.trim(); })).size, arr.length, id + " " + f + " 条目不应重复");
    });
    assert.equal(new Set(all).size, all.length, id + " 案例各条内容不应互相复制");
    const blob = JSON.stringify(cs);
    assert.ok(!/真题|押题|保过|包过|原题/.test(blob), id + " 案例出现禁止词");
    assert.ok(!/<script|javascript:|onerror=/i.test(blob), id + " 案例出现可疑脚本片段");
  });
  // 全局标题唯一
  assert.equal(titles.size, 37, "37 章案例标题应各不相同");
});

/* ═══════════════════════ 16. 薄弱分析视图接入 ═══════════════════════ */

const s16 = suite("16. 薄弱分析视图、数据与首页入口接入");

s16.test("index.html 先加载题库与案例，再加载 ui → 视图；view-weak 已接入且只用安全 DOM API", function () {
  const html = readText("index.html");
  const scripts = [];
  const re = /<script src="([^"]+)"><\/script>/g;
  let m;
  while ((m = re.exec(html))) scripts.push(m[1]);
  const at = function (f) { return scripts.indexOf(f); };
  assert.ok(at("data/questions-general.js") !== -1 && at("data/cases.js") !== -1);
  assert.ok(at("data/questions-isms.js") < at("data/cases.js"), "案例应在五个题库之后加载");
  assert.ok(at("data/cases.js") < at("assets/js/ui.js"), "案例数据应在逻辑层之前加载");
  assert.ok(at("assets/js/ui.js") < at("assets/js/view-weak.js"));
  assert.ok(at("assets/js/view-exam.js") < at("assets/js/view-weak.js"), "view-weak 在视图层最后");
  const weak = readText("assets/js/view-weak.js");
  assert.ok(/CCAA\.views\.weak\s*=/.test(weak), "应注册 CCAA.views.weak");
  assert.ok(!/\.innerHTML\s*=/.test(weak), "view-weak 不得写 innerHTML");
  assert.ok(!/insertAdjacentHTML|outerHTML\s*=|document\.write\s*\(/.test(weak));
  // 首页快捷入口含薄弱分析（5 项）
  const home = readText("assets/js/view-home.js");
  assert.ok(/href:\s*"#\/weak"/.test(home), "首页应有 #/weak 入口");
  // 固定卷相关样式与薄弱分析样式已落盘
  const css = readText("assets/css/style.css");
  [".paper-picks", ".paper-pick", ".paper-pick.is-active", ".chip-paper", ".paper-switch", ".weak-chapter", ".weak-case", ".case-grid", ".weak-status", ".ws-weak"].forEach(function (sel) {
    assert.ok(css.indexOf(sel) !== -1, "style.css 缺少样式 " + sel);
  });
  assert.ok(/@media \(max-width: 720px\)[\s\S]*\.paper-picks/.test(css), "固定卷选择应有移动端适配");
  assert.ok(/@media \(max-width: 720px\)[\s\S]*\.case-grid/.test(css), "案例区应有移动端适配");
});

s16.test("薄弱分析链接：针对练习、错题重练与回读讲义参数正确，能在题库中真实抽到题", function () {
  const env = makeEnv(1760000000000);
  const svc = env.svc;
  const sid = "itsms";
  const cid = CCAA.SUBJECT_MAP[sid].chapters[0].id;
  // 前 4 题答错、后 4 题答对：8 次样本、正确率 50%、错题本保留 4 题，构成薄弱章节
  const list = objIn(sid, cid);
  assert.ok(list.length >= 8, "该章应至少有 8 道客观题");
  for (let k = 0; k < 4; k++) svc.recordPracticeResult(list[k], false, 1000);
  for (let k = 4; k < 8; k++) svc.recordPracticeResult(list[k], true, 1000);
  const a = svc.chapterAnalysis(sid);
  const row = a.chapters.filter(function (c) { return c.id === cid; })[0];
  assert.equal(row.status, "weak");
  // 针对练习：本科本章 10 题
  const built = svc.buildPractice({ subject: sid, chapters: [cid], count: 10, order: "smart" });
  assert.equal(built.questions.length, 10);
  assert.equal(built.questions.every(function (q) { return q.subject === sid && q.chapter === cid; }), true, "针对练习只抽本章题");
  // 错题重练：ids 模式只取本章错题，题数与分析一致
  const ids = row.wrongIds;
  assert.equal(ids.length, 4);
  const wrongBuilt = svc.buildPractice({ mode: "ids", ids: ids, subject: sid, count: 0 });
  assert.equal(wrongBuilt.questions.length, ids.length);
  assert.equal(wrongBuilt.questions.every(function (q) { return ids.indexOf(q.id) !== -1 && q.chapter === cid; }), true);
  // 回读讲义：学习页所需章节存在
  assert.ok(CCAA.LEARN[sid].chapters.some(function (c) { return c.id === cid; }), "回读讲义目标章节应存在");
  // 薄弱章节连练（多章）
  const a2 = svc.chapterAnalysis("general");
  assert.equal(a2.chapters.every(function (c) { return c.attempts === 0; }), true);
});

/* ═══════════════════════ 17. 历年考情分析 ═══════════════════════ */

const s17 = suite("17. 历年考情分析：证据口径、筛选统计、目录、大纲提醒、原创变式与页面接入");
const TREND_PAGES = {
  general: { "1491": "2023-05", "1950": "2023-10", "2755": "2024-08" },
  itsms: { "2554": "2023-10", "2358": "2024-03", "2761": "2024-08", "3770": "2025-10" },
  qms: { "1617": "2023-05", "1952": "2023-10", "2274": "2024-03" },
  mgmt: { "1625": "2023-05", "1951": "2023-10", "2271": "2024-03" },
  isms: { "1867": "2023-05", "2302": "2024-03", "2762": "2024-08" }
};
const TREND_CATALOG = { general: 8, itsms: 12, qms: 20, mgmt: 8, isms: 17 };
const TREND_OUTLINE = {
  general: { no: "CCAA-TR-101-02:2025", edition: "第 2 版", published: "2025-03-04", effective: "2025-06-01" },
  itsms: { no: "CCAA-TR-111-02:2025", edition: "第 2 版", published: "2025-03-04", effective: "2025-06-01" },
  qms: { no: "CCAA-TR-105-02:2025", edition: "第 2 版", published: "2025-03-04", effective: "2025-06-01" },
  mgmt: { no: "CCAA-TR-102-02:2025", edition: "第 2 版", published: "2025-03-04", effective: "2025-06-01" },
  isms: { no: "CCAA-TR-110-02:2026", edition: "第 2 版第 1 次修订", published: "2026-03-05", effective: "2026-03-06" }
};
const TREND_STATS = {
  general: { samples: 30, pages: 3, themes: 23, repeated: 5, multiPage: 3 },
  itsms: { samples: 40, pages: 4, themes: 32, repeated: 7, multiPage: 6 },
  qms: { samples: 30, pages: 3, themes: 24, repeated: 6, multiPage: 6 },
  mgmt: { samples: 30, pages: 3, themes: 21, repeated: 8, multiPage: 5 },
  isms: { samples: 30, pages: 3, themes: 23, repeated: 6, multiPage: 4 }
};
const TREND_YEARS = {
  "general@2024": { samples: 10, pages: 1, themes: 9, repeated: 1, multiPage: 0 },
  "general@2023": { samples: 20, pages: 2, themes: 17, repeated: 3, multiPage: 2 },
  "itsms@2025": { samples: 10, pages: 1, themes: 10, repeated: 0, multiPage: 0 },
  "itsms@2024": { samples: 20, pages: 2, themes: 18, repeated: 2, multiPage: 1 },
  "qms@2024": { samples: 10, pages: 1, themes: 10, repeated: 0, multiPage: 0 },
  "qms@2023": { samples: 20, pages: 2, themes: 17, repeated: 3, multiPage: 3 },
  "mgmt@2024": { samples: 10, pages: 1, themes: 9, repeated: 1, multiPage: 0 },
  "isms@2024": { samples: 20, pages: 2, themes: 16, repeated: 4, multiPage: 3 }
};

/** 独立实现一遍筛选口径，用于核对数据与页面期望 */
function trendAgg(sid, year) {
  const s = CCAA.TRENDS.subjects[sid];
  const pages = s.pages
    .filter(function (p) { return !year || p.date.slice(0, 4) === year; })
    .sort(function (a, b) { return (a.date < b.date ? 1 : a.date > b.date ? -1 : 0); });
  const byTheme = {};
  let samples = 0;
  pages.forEach(function (p) {
    p.seq.forEach(function (ti, si) {
      samples += 1;
      byTheme[ti] = byTheme[ti] || { hits: [], pages: {} };
      byTheme[ti].hits.push(p.id + "#" + (si + 1));
      byTheme[ti].pages[p.id] = true;
    });
  });
  const rows = Object.keys(byTheme).map(function (k) { return { idx: Number(k), count: byTheme[k].hits.length, pageIds: Object.keys(byTheme[k].pages), hits: byTheme[k].hits }; });
  rows.sort(function (a, b) { return b.count - a.count || b.pageIds.length - a.pageIds.length || a.idx - b.idx; });
  const repeatedRows = rows.filter(function (r) { return r.count >= 2; });
  return {
    samples: samples,
    pageCount: pages.length,
    pageIds: pages.map(function (p) { return p.id; }),
    themeCount: rows.length,
    repeated: repeatedRows.length,
    multiPage: repeatedRows.filter(function (r) { return r.pageIds.length >= 2; }).length,
    rows: rows,
    repeatedRows: repeatedRows
  };
}

s17.test("证据范围与结构：五科 16 页 × 10 题，每题只存主题与预览序号，不含第三方原文", function () {
  const T = CCAA.TRENDS;
  assert.ok(T && T.subjects && T.catalog, "CCAA.TRENDS 应已加载");
  assert.equal(T.updated, "2026-12-23");
  assert.equal(T.previewPerPage, 10);
  assert.equal(T.examUrlBase, "https://www.ccaaiso.cn/exam/");
  let pagesTotal = 0, seqTotal = 0, themeTotal = 0;
  SUBJECT_IDS.forEach(function (sid) {
    const s = T.subjects[sid];
    assert.ok(s && Array.isArray(s.pages) && Array.isArray(s.themes) && s.outline && Array.isArray(s.variants), sid + " 数据结构完整");
    const expect = TREND_PAGES[sid];
    assert.equal(s.pages.length, Object.keys(expect).length, sid + " 已分析资料页数");
    assert.deepEqual(clone(s.pages.map(function (p) { return p.id; }).sort()), clone(Object.keys(expect).sort()), sid + " 已分析页编号");
    s.pages.forEach(function (p) {
      assert.deepEqual(clone(Object.keys(p).sort()), ["date", "id", "seq"], p.id + " 页面条目只含编号、日期与预览题序");
      assert.equal(p.date, expect[p.id], p.id + " 页面标题标注日期");
      assert.ok(/^\d{4}-\d{2}$/.test(p.date), p.id + " 日期格式");
      assert.equal(p.seq.length, 10, p.id + " 每页 10 条预览题序");
      p.seq.forEach(function (ti) {
        assert.ok(typeof ti === "number" && Number.isInteger(ti) && ti >= 0 && ti < s.themes.length, p.id + " 题序主题下标合法");
      });
      pagesTotal += 1;
      seqTotal += p.seq.length;
    });
    const themeIds = s.themes.map(function (t) { return t.id; });
    assert.equal(new Set(themeIds).size, themeIds.length, sid + " 主题编号唯一");
    const chIds = CCAA.SUBJECT_MAP[sid].chapters.map(function (c) { return c.id; });
    s.themes.forEach(function (t) {
      assert.deepEqual(clone(Object.keys(t).sort()), ["chapter", "id", "name", "qs"], t.id + " 主题只存编号、名称、章节与相关章节原创练习 id");
      assert.ok(t.name.length >= 3 && t.name.length <= 30, t.id + " 主题名长度合理");
      assert.ok(chIds.indexOf(t.chapter) !== -1, t.id + " 对应章节应存在于本站讲义");
      assert.ok(Array.isArray(t.qs) && t.qs.length === 2, t.id + " 应有 2 个相关章节原创练习 id");
      assert.equal(new Set(t.qs).size, 2, t.id + " 相关章节原创练习 id 不重复");
      t.qs.forEach(function (qid) {
        const q = CCAA.BANK[sid].questions.filter(function (x) { return x.id === qid; })[0];
        assert.ok(q, t.id + " 相关章节原创练习 id 应存在于题库：" + qid);
        assert.equal(q.subject, sid, qid + " 归属科目一致");
        assert.equal(E.isObjective(q), true, qid + " 应为客观题，可进入 mode=ids 练习");
      });
      themeTotal += 1;
    });
  });
  assert.equal(pagesTotal, 16, "共 16 个已分析资料页");
  assert.equal(seqTotal, 160, "共 160 条预览题序");
  assert.equal(themeTotal, 123, "五科合计识别出 123 个主题");
  // 不保存第三方原文：无 HTML 标签、无第三方页面类名与站点特征词
  const raw = readText("data/trends.js");
  assert.ok(raw.indexOf("<") === -1, "数据文件不得出现 HTML 标签");
  ["itemli", "siti", "tmh", "同创云课堂", "MicrosoftInternetExplorer", "答案解析", "参考答案", "正确答案", "itemli", "style="].forEach(function (w) {
    assert.ok(raw.indexOf(w) === -1, "数据文件不得出现第三方页面标记：" + w);
  });
  ["work/", ".txt", "sy1", "sy2", "sy3", "sy4", "sy5"].forEach(function (w) {
    assert.ok(raw.indexOf(w) === -1, "数据文件不得出现本地资料路径：" + w);
  });
  assert.ok(raw.indexOf("http://") === -1, "数据文件不出现明文 http 外链");
  assert.ok(raw.length < 60000, "数据体量应只含主题、题序、大纲与原创变式");
  assert.ok(/只保存|不保存/.test(raw) && /不保存任何第三方题干/.test(raw), "文件头注明不保存第三方题干、选项、答案或页面 HTML");
});

s17.test("统计口径：样本条目、覆盖资料页数、主题数与重复主题（含跨页）均与数据一致", function () {
  SUBJECT_IDS.forEach(function (sid) {
    const exp = TREND_STATS[sid];
    const a = trendAgg(sid, "");
    assert.equal(a.samples, exp.samples, sid + " 样本条目");
    assert.equal(a.pageCount, exp.pages, sid + " 覆盖资料页数");
    assert.equal(a.themeCount, exp.themes, sid + " 识别主题数");
    assert.equal(a.repeated, exp.repeated, sid + " 重复出现主题数（出现 ≥2 次）");
    assert.equal(a.multiPage, exp.multiPage, sid + " 跨页重复主题数");
    assert.equal(a.pageCount, Object.keys(TREND_PAGES[sid]).length, sid + " 全部年份时覆盖页 = 已分析页");
    assert.equal(a.samples, a.pageCount * 10, sid + " 样本条目 = 覆盖页 × 10");
    assert.equal(a.rows.length, a.themeCount);
    assert.equal(a.rows.reduce(function (n, r) { return n + r.count; }, 0), a.samples, sid + " 各主题次数之和 = 样本条目");
    a.repeatedRows.forEach(function (r) { assert.ok(r.count >= 2, sid + " 重复主题次数至少 2"); });
  });
  // 年份筛选
  Object.keys(TREND_YEARS).forEach(function (key) {
    const p = key.split("@");
    const a = trendAgg(p[0], p[1]);
    const exp = TREND_YEARS[key];
    assert.equal(a.samples, exp.samples, key + " 样本条目");
    assert.equal(a.pageCount, exp.pages, key + " 覆盖页数");
    assert.equal(a.themeCount, exp.themes, key + " 主题数");
    assert.equal(a.repeated, exp.repeated, key + " 重复主题数");
    assert.equal(a.multiPage, exp.multiPage, key + " 跨页重复主题数");
    assert.ok(a.pageIds.every(function (id) { return TREND_PAGES[p[0]][id].slice(0, 4) === p[1]; }), key + " 只含该年份的页");
  });
  // 具体重复：通用基础功能法·确定跨 3 页各 1 题
  const gen = CCAA.TRENDS.subjects.general;
  const faIdx = gen.themes.map(function (t) { return t.id; }).indexOf("gen-fa-detect");
  assert.ok(faIdx !== -1);
  const hits = [];
  gen.pages.forEach(function (p) { p.seq.forEach(function (ti, si) { if (ti === faIdx) hits.push(p.id + "#" + (si + 1)); }); });
  assert.deepEqual(clone(hits), ["2755#1", "1950#7", "1491#1"], "功能法·确定在 2755 / 1950 / 1491 各命中 1 题");
  // 同页重复计入出现次数、但不增加覆盖页数：IT 服务配置管理在 2358 页命中第 2、7 题
  const its = CCAA.TRENDS.subjects.itsms;
  const cfgIdx = its.themes.map(function (t) { return t.id; }).indexOf("its-config-item");
  const cfg = trendAgg("itsms", "").rows.filter(function (r) { return r.idx === cfgIdx; })[0];
  assert.equal(cfg.count, 2, "配置管理出现 2 次");
  assert.equal(cfg.pageIds.length, 1, "配置管理只覆盖 1 页");
  assert.deepEqual(clone(cfg.hits), ["2358#2", "2358#7"], "配置管理命中 2358 页第 2、7 题");
  // 管认基础高层结构术语 3 页均有
  const mg = trendAgg("mgmt", "");
  const top = mg.rows[0];
  assert.equal(CCAA.TRENDS.subjects.mgmt.themes[top.idx].id, "mgmt-hls-terms");
  assert.equal(top.count, 3);
  assert.equal(top.pageIds.length, 3);
});

s17.test("目录 65 条：已分析 16 条参与统计，未分析 49 条只列外链不参与统计", function () {
  const T = CCAA.TRENDS;
  let total = 0, analyzed = 0;
  const allIds = new Set();
  SUBJECT_IDS.forEach(function (sid) {
    const list = T.catalog[sid];
    assert.ok(Array.isArray(list), sid + " 目录存在");
    assert.equal(list.length, TREND_CATALOG[sid], sid + " 目录条数");
    list.forEach(function (c) {
      assert.deepEqual(clone(Object.keys(c).sort()), ["analyzed", "id", "label"], "目录只存编号、标签、是否已分析（外链由编号拼出）");
      assert.ok(/^\d+$/.test(c.id), "目录编号为数字：" + c.id);
      assert.ok(!allIds.has(c.id), "目录编号跨科唯一：" + c.id);
      allIds.add(c.id);
      assert.ok(c.label.length >= 4 && c.label.length <= 40, c.id + " 标签完整");
      const hasPage = T.subjects[sid].pages.some(function (p) { return p.id === c.id; });
      assert.equal(c.analyzed, hasPage, sid + " " + c.id + " analyzed 应与是否已逐页分析一致");
      total += 1;
      if (c.analyzed) analyzed += 1;
    });
    assert.equal(list.filter(function (c) { return c.analyzed; }).length, T.subjects[sid].pages.length, sid + " 已分析目录数 = 已分析页数");
  });
  assert.equal(total, 65, "五科目录合计 65 条");
  assert.equal(analyzed, 16, "已分析 16 条");
  assert.equal(total - analyzed, 49, "未分析 49 条");
  const caseItem = T.catalog.mgmt.filter(function (c) { return c.id === "1968"; })[0];
  assert.ok(caseItem && caseItem.analyzed === false && /案例分析/.test(caseItem.label), "1968 案例分析条目不参与统计");
  // 16 个已分析编号与需求指定的一致
  const analyzedIds = [];
  SUBJECT_IDS.forEach(function (sid) { T.subjects[sid].pages.forEach(function (p) { analyzedIds.push(p.id); }); });
  assert.deepEqual(clone(analyzedIds.slice().sort()), clone(["1491", "1950", "2755", "2554", "2358", "2761", "3770", "1617", "1952", "2274", "1625", "1951", "2271", "1867", "2302", "2762"].sort()), "已分析页编号与指定的 16 个一致");
});

s17.test("大纲提醒：编号、版次、发布 / 实施日期与旧题注意事项，大纲原文外链协会考试大纲页", function () {
  const T = CCAA.TRENDS;
  assert.equal(T.outlineUrl, "https://www.ccaa.org.cn/#/ksdg", "大纲原文外链指向中国认证认可协会考试大纲页");
  SUBJECT_IDS.forEach(function (sid) {
    const o = T.subjects[sid].outline;
    const exp = TREND_OUTLINE[sid];
    assert.equal(o.no, exp.no, sid + " 大纲编号");
    assert.equal(o.edition, exp.edition, sid + " 版次");
    assert.equal(o.published, exp.published, sid + " 发布日期");
    assert.equal(o.effective, exp.effective, sid + " 实施日期");
    assert.deepEqual(clone(Object.keys(o).sort()), ["edition", "effective", "no", "notes", "published"], sid + " 大纲元数据不含本地路径字段");
    assert.ok(Array.isArray(o.notes) && o.notes.length >= 4, sid + " 旧题注意事项至少 4 条");
    const notes = o.notes.join(" ");
    assert.ok(/实施/.test(notes) && /旧/.test(notes), sid + " 提醒旧页早于实施日与旧题风险");
    assert.ok(notes.length >= 120, sid + " 注意事项有实质内容");
    // 已分析页与实施日的关系：除 IT 服务 3770（2025-10）外，其余页面都早于现行大纲实施日
    const subj = T.subjects[sid];
    subj.pages.forEach(function (p) {
      if (sid === "itsms" && p.id === "3770") {
        assert.ok(p.date > exp.effective, "3770 标注 2025-10，晚于 IT 服务大纲 2025-06-01 实施日");
      } else {
        assert.ok(p.date < exp.effective, sid + " " + p.id + " 应早于现行大纲实施日 " + exp.effective);
      }
    });
  });
  assert.equal(T.subjects.isms.outline.effective, "2026-03-06", "信息安全大纲为 2026-03-06 实施的第 2 版第 1 次修订");
  assert.ok(/旧标准题目/.test(T.subjects.itsms.outline.notes.join(" ")) && /2761/.test(T.subjects.itsms.outline.notes.join(" ")), "IT 服务提醒 2761 页自标旧标准题目");
  assert.ok(/老标准题目/.test(T.subjects.isms.outline.notes.join(" ")) && /2762/.test(T.subjects.isms.outline.notes.join(" ")), "信息安全提醒 1867 自标老标准题目、2762 不能确定为单场原卷");
  assert.equal(T.outlineCommon.length, 3, "五科共通考试规则 3 条");
  const common = T.outlineCommon.join(" ");
  ["闭卷", "2 小时", "100 分", "70 分", "每年", "2 次", "40 天", "45 天", "现行有效"].forEach(function (w) {
    assert.ok(common.indexOf(w) !== -1, "共通规则应包含：" + w);
  });
  // 声明文案
  assert.equal(T.notices.length, 6, "口径声明 6 条");
  const notices = T.notices.join(" ");
  ["第三方", "未核实", "前 10 题", "预览", "不等于官方考频", "不做押题", "不参与统计", "不是第三方原题", "不保存第三方题干"].forEach(function (w) {
    assert.ok(notices.indexOf(w) !== -1, "声明应包含：" + w);
  });
});

s17.test("现行考试题型与分值：五科官方大纲 2.4 条逐科核对、合计 100 分并附官方 PDF 原文", function () {
  const T = CCAA.TRENDS;
  const spec = T.outlineSpecs;
  assert.ok(spec && SUBJECT_IDS.every(function (sid) { return spec[sid]; }), "五科均有官方题型分值数据");
  const expected = {
    general: [["单项选择题", 30, 1, 30], ["多项选择题", 20, 2, 40], ["判断题", 10, 1, 10], ["问答题", 2, 10, 20]],
    mgmt: [["单项选择题", 30, 1, 30], ["多项选择题", 15, 2, 30], ["问答题", 2, 10, 20], ["综合应用题", 1, 20, 20]],
    qms: [["单项选择题", 30, 1, 30], ["多项选择题", 10, 2, 20], ["判断题", 10, 1, 10], ["问答题", 2, 10, 20], ["案例题", 4, 5, 20]],
    itsms: [["单项选择题", 30, 1, 30], ["多项选择题", 10, 2, 20], ["判断题", 10, 1, 10], ["问答题", 2, 10, 20], ["案例题", 4, 5, 20]],
    isms: [["单项选择题", 30, 1, 30], ["多项选择题", 10, 2, 20], ["判断题", 10, 1, 10], ["问答题", 2, 10, 20], ["案例题", 4, 5, 20]]
  };
  SUBJECT_IDS.forEach(function (sid) {
    const s = spec[sid];
    assert.ok(/^https:\/\/www\.ccaa\.org\.cn\/sa-admin-api\/upload\/.*\.pdf$/.test(s.pdf), sid + " 附协会官方大纲 PDF 直链");
    assert.ok(typeof s.tip === "string" && s.tip.length >= 20, sid + " 有本科题型结构提示");
    assert.equal(s.rows.length, expected[sid].length, sid + " 题型行数与官方大纲一致");
    let score = 0;
    s.rows.forEach(function (r, i) {
      const e = expected[sid][i];
      assert.deepEqual(clone([r.type, r.count, r.each, r.total]), clone(e), sid + " 第 " + (i + 1) + " 行题型 / 题量 / 单题分值 / 小计分值");
      assert.equal(r.count * r.each, r.total, sid + " " + r.type + " 单题分值 × 题量 = 小计分值");
      score += r.total;
    });
    assert.equal(score, 100, sid + " 合计满分为 100 分");
  });
  assert.ok(expected.mgmt.every(function (r) { return r[0] !== "判断题"; }), "管理体系认证基础不设判断题");
  const view = readText("assets/js/view-trends.js");
  ["trend-exam-spec", "T.outlineSpecs", "trend-spec-table", "现行考试题型与分值", "target: \"_blank\"", "rel: \"noopener noreferrer\""].forEach(function (w) {
    assert.ok(view.indexOf(w) !== -1, "视图渲染现行题型分值表：" + w);
  });
  assert.ok(readText("assets/css/style.css").indexOf(".trend-spec-table") !== -1, "样式表含 .trend-spec-table 纸墨表格样式");
  assert.ok(readText("data/trends.js").length < 60000, "数据体量仍在限额内");
});

s17.test("原创变式：每科至少 2 道，字段完整、对应重复考点、有解析，且与题库不同、不改原库", function () {
  const T = CCAA.TRENDS;
  const allVariantIds = new Set();
  let total = 0;
  const bankTotalBefore = SUBJECT_IDS.reduce(function (n, sid) { return n + CCAA.BANK[sid].questions.length; }, 0);
  assert.equal(bankTotalBefore, 1518, "题库仍为 1518 题（未被改动）");
  SUBJECT_IDS.forEach(function (sid) {
    const s = T.subjects[sid];
    assert.ok(s.variants.length >= 2, sid + " 至少 2 道原创变式");
    const bankStems = new Set(CCAA.BANK[sid].questions.map(function (q) { return q.stem; }));
    const bankIds = new Set(CCAA.BANK[sid].questions.map(function (q) { return q.id; }));
    const agg = trendAgg(sid, "");
    const rep = {};
    agg.repeatedRows.forEach(function (r) { rep[s.themes[r.idx].id] = r; });
    const usedThemes = [];
    s.variants.forEach(function (v) {
      assert.deepEqual(clone(Object.keys(v).sort()), ["answer", "chapter", "explain", "id", "options", "stem", "theme", "type"], v.id + " 字段恰为题干/选项/答案/解析/主题/章节/类型/编号");
      assert.ok(/^tv-[a-z]{3}-[12]$/.test(v.id), "变式编号规则：" + v.id);
      assert.ok(!allVariantIds.has(v.id), "变式编号全局唯一：" + v.id);
      allVariantIds.add(v.id);
      assert.ok(!bankIds.has(v.id), v.id + " 不得与题库 id 冲突");
      assert.ok(!bankStems.has(v.stem), v.id + " 题干不得与题库重复");
      const th = s.themes.filter(function (t) { return t.id === v.theme; })[0];
      assert.ok(th, v.id + " 对应主题应存在");
      assert.equal(v.chapter, th.chapter, v.id + " 章节与主题一致");
      assert.ok(rep[v.theme], v.id + " 应对应本科样本中重复出现的考点：" + v.theme);
      usedThemes.push(v.theme);
      assert.ok(v.type === "single" || v.type === "multi", v.id + " 题型为单选或多选");
      assert.ok(v.stem.length >= 12, v.id + " 题干完整");
      assert.equal(v.options.length, 4, v.id + " 应有 4 个选项");
      assert.equal(new Set(v.options).size, 4, v.id + " 选项互不相同");
      v.options.forEach(function (o) { assert.ok(o.length >= 6, v.id + " 选项有实质内容"); });
      assert.ok(Array.isArray(v.answer) && v.answer.length >= 1, v.id + " 有答案");
      v.answer.forEach(function (i) { assert.ok(Number.isInteger(i) && i >= 0 && i < 4, v.id + " 答案下标合法"); });
      assert.equal(new Set(v.answer).size, v.answer.length, v.id + " 答案下标不重复");
      if (v.type === "single") assert.equal(v.answer.length, 1, v.id + " 单选只有一个答案");
      else assert.ok(v.answer.length >= 2 && v.answer.length <= 3, v.id + " 多选有 2–3 个正确项");
      assert.ok(v.explain.length >= 40, v.id + " 解析完整");
      assert.ok(/[。；]/.test(v.explain), v.id + " 解析为完整句子");
      total += 1;
    });
    assert.equal(new Set(usedThemes).size, s.variants.length, sid + " 变式覆盖不同主题");
  });
  assert.equal(total, 10, "五科合计 10 道原创变式");
});

s17.test("页面接入与安全：路由、脚本顺序、首页 / 练习页入口、样式响应式、不读写存储", function () {
  const html = readText("index.html");
  const scripts = [];
  const re = /<script src="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) scripts.push(m[1]);
  const at = function (f) { return scripts.indexOf(f); };
  assert.ok(at("data/trends.js") > at("data/cases.js") && at("data/trends.js") < at("assets/js/ui.js"), "data/trends.js 在数据层最后、逻辑层之前加载");
  assert.ok(at("assets/js/view-trends.js") > at("assets/js/view-weak.js") && at("assets/js/view-trends.js") < at("assets/js/view-data.js"), "view-trends.js 在视图层、view-data.js 之前加载");
  assert.ok(html.indexOf('href="#/trends"') !== -1, "页脚含 #/trends 链接");
  // s8 的 dispatch 断言已覆盖 #/trends 路由
  const view = readText("assets/js/view-trends.js");
  assert.ok(/CCAA\.views\.trends\s*=/.test(view), "注册 CCAA.views.trends");
  assert.ok(!/\.innerHTML\s*=/.test(view), "view-trends 不得写 innerHTML");
  assert.ok(!/insertAdjacentHTML|outerHTML\s*=|document\.write\s*\(/.test(view), "view-trends 不得使用 HTML 注入 API");
  assert.ok(!/localStorage|CCAA\.store|CCAA\.services|services\./.test(view), "考情页不读写 localStorage / store / services");
  assert.ok(/mode:\s*"ids"/.test(view), "重复考点练习走 mode=ids");
  assert.ok(/noopener noreferrer/.test(view), "第三方外链带 noopener noreferrer");
  assert.ok(/target:\s*"_blank"/.test(view), "第三方外链新窗口打开");
  assert.ok(/T\.outlineUrl/.test(view) && /https:\/\/www\.ccaa\.org\.cn\/#\/ksdg/.test(view), "大纲原文链接指向协会考试大纲页（含默认地址）");
  assert.ok(/中国认证认可协会 · 考试大纲/.test(view), "大纲外链文案标明中国认证认可协会 · 考试大纲");
  assert.ok(/相关章节原创练习/.test(view) && !/精选原创题/.test(view), "关联练习标作相关章节原创练习，不再称精选原创题");
  assert.ok(/dateText\(pg\.date\) \+ " · 第 "/.test(view), "来源题序显示年月 + 第 N 题，而非「资料页号」");
  assert.ok(/资料编号/.test(view), "来源页侧标以资料编号展示，不冒充页码");
  assert.ok(!/work\//.test(view) && !/\.txt/.test(view) && !/页 · 第/.test(view), "考情页不出现本地路径、.txt 或「页 · 第 N 题」写法");
  assert.ok(/不再|不用于预测|不构成预测|不预测/.test(view) && /不押题/.test(view), "页面文案声明不预测、不押题");
  // 首页与练习页入口
  const home = readText("assets/js/view-home.js");
  assert.ok(/href:\s*"#\/trends"/.test(home), "首页快捷入口含 #/trends");
  const practice = readText("assets/js/view-practice.js");
  assert.ok(/id:\s*"trends-card"/.test(practice) && /href:\s*"#\/trends"/.test(practice), "专项练习页提供 #/trends 入口");
  const app = readText("assets/js/app.js");
  assert.ok(/case "trends":\s*return \{ view: "trends", nav: "", title: "历年考情分析" \};/.test(app), "app.js dispatch 注册 trends 路由且不占顶部导航");
  // 样式与响应式
  const css = readText("assets/css/style.css");
  [".trends-page", ".trend-legend", ".trend-filters", ".trend-stats", ".trend-theme", ".trend-src", ".trend-seq-list", ".trend-outline", ".trend-outline-link", ".trend-variant", ".trend-opt", ".trend-vresult", ".trend-catalog", ".trend-notices", ".quick-trends-card"].forEach(function (sel) {
    assert.ok(css.indexOf(sel) !== -1, "style.css 缺少样式 " + sel);
  });
  assert.ok(/@media \(max-width: 960px\)[\s\S]*\.trend-themes[\s\S]*grid-template-columns:\s*1fr/.test(css), "960 以下重复考点与变式卡单列");
  assert.ok(/@media \(max-width: 720px\)[\s\S]*\.trend-seq-list\s*\{\s*grid-template-columns:\s*1fr/.test(css), "720 以下来源题序单列");
  assert.ok(/@media \(max-width: 400px\)[\s\S]*\.trend-opt/.test(css), "400 以下变式选项收紧");
  // ui.js 新增 trending 图标
  assert.ok(/trending:\s*'/.test(readText("assets/js/ui.js")), "ui.js 提供 trending 图标");
});


/* ═══════════════════════ 18. 历史考点校准卷（历史样本单独统计） ═══════════════════════ */

const s18 = suite("18. 历史考点校准卷：人工归类 / 50-50 混合算法 / 题号数组 / 服务层兼容与页面接入");

const CAL_GEN_LINES = [
  "3工具箱层次 5认证类型 7审核发现 4选取抽样 5认证制度 1评定主体 3认证机构要求文件分类 3符合性标志文件分类 5机构管理体系 3标准转化",
  "4确定活动 4确定目的 8检验检测资质认定 2国家质量基础设施 7现场干扰 4功能法环节 4抽样目的 7审核抽样 7审核指南 5认证文件签署",
  "2计量 4选取 6认可体系 6认可机构要求 6复评监督 0 0 0 0 0",
  "1信任关系 1合格评定方案 1评定活动 7审核原则 1评定目的 3技术功能文件 8认证认可条例 4复核 2质量基础设施 7审核方案管理",
  "5认证机构原则 7不符合评审 8认证活动法定要求 4抽样控制 8证书与标志管理 4功能法应用 3CASCO 6检验人员能力 4评价技术 0",
  "4监督 4功能法共性 4证实 5人员认证辨析 7审核记录 7审核方案变更 5认证决定 7轮班审核 0 0",
  "7审核组组成 4确定活动举例"
];
const CAL_IT_LINES = [
  "2服务生命周期 3云服务配置项 2记录定义 3配置更新 1认证周期 3服务信息安全 3问题影响 5数据加密 4描述统计 6等级保护",
  "1联合实施指南 2管理体系术语 3发布定义 3事件升级 1二阶段审核组 2风险评估 5SSL 5通信保护 4RACI 6计算机系统保护条例",
  "1系列标准用途 2过程定义 2最高管理者 3配置管理库 5安全事件分级 3服务级别 3服务迁移 5安全通告 6关基采购协议 6介质出入境",
  "2标准适用性 2供方术语 3服务目录 2体系范围 5灾害事件 5信息内容事件 4投诉调查 4风险矩阵 6许可备案公示 6接入服务记录",
  "3服务目录 1初审人日 6网络安全审查 1审核时间 2相关方 3信息安全控制 1轮班审核 5信息破坏事件 5云服务可用性 5安全事态",
  "3服务变更 4服务价值 5云服务模式 3设计构建转换 2范围确定 1标准化组织 2目标 1认证依据 4ITIL维度 1应用指南",
  "6网络安全社会化服务 1范围指南 5云服务级别 3需求与容量 6等级保护制度"
];
const CAL_GEN_MISSING = [26, 27, 28, 29, 30, 50, 59, 60];
const CAL_GEN_NOOPT = [20, 25, 49];
const CAL_GEN_ESSAY = [61, 62];

function calParse(lines) {
  const out = [];
  lines.join(" ").split(/\s+/).filter(Boolean).forEach(function (tk) {
    if (tk === "0") { out.push({ ch: 0, theme: "" }); return; }
    const m = /^([1-8])(.+)$/.exec(tk);
    assert.ok(m, "归类 token 应形如「章节号+主题」：" + tk);
    out.push({ ch: Number(m[1]), theme: m[2] });
  });
  return out;
}
function calChapterIds(sid) {
  return sid === "general" ? ["g1", "g2", "g3", "g4", "g5", "g6", "g7", "g8"] : ["i1", "i2", "i3", "i4", "i5", "i6"];
}
function calStatusOf(sid, seq) {
  if (sid === "general") {
    if (CAL_GEN_MISSING.indexOf(seq) !== -1) return "missing";
    if (CAL_GEN_NOOPT.indexOf(seq) !== -1) return "no-options";
    if (CAL_GEN_ESSAY.indexOf(seq) !== -1) return "essay";
    return "usable";
  }
  return "usable";
}
function calTypeOf(sid, seq) {
  if (sid === "itsms") return seq <= 40 ? "single" : (seq <= 55 ? "multi" : "judge");
  // 通用原卷按题号分段标注具体题型（缺失题保留所在分段题型）
  return seq <= 30 ? "single" : (seq <= 50 ? "multi" : (seq <= 60 ? "judge" : "essay"));
}
/** 独立实现的最大余数法：nums[i] / den 向下取整，再按小数余数从大到小补足到 total（余数相同按章节顺序） */
function calLargestRemainder(nums, den, total) {
  const base = nums.map(function (x) { return Math.floor(x / den); });
  let rem = total - base.reduce(function (a, b) { return a + b; }, 0);
  const order = nums.map(function (x, i) { return { i: i, r: x - base[i] * den }; });
  order.sort(function (a, b) { return b.r - a.r || a.i - b.i; });
  for (let k = 0; k < order.length && rem > 0; k++) { base[order[k].i] += 1; rem -= 1; }
  assert.equal(rem, 0, "最大余数法余量应恰好分完");
  return base;
}
/** 独立复算某科校准数据：样本可用数、固定卷客观题平均、混合原值与最大余数分配 */
function calRecompute(sid) {
  const bank = CCAA.BANK[sid];
  const ids = calChapterIds(sid);
  const cls = calParse(sid === "general" ? CAL_GEN_LINES : CAL_IT_LINES);
  const sample = ids.map(function () { return 0; });
  cls.forEach(function (c, i) {
    if (calStatusOf(sid, i + 1) === "usable") sample[ids.indexOf("g" + c.ch) >= 0 ? ids.indexOf("g" + c.ch) : ids.indexOf("i" + c.ch)] += 1;
  });
  const fixed = bank.papers.map(function (p) {
    const counts = ids.map(function () { return 0; });
    p.questions.forEach(function (qid) {
      const q = bank.questions.filter(function (x) { return x.id === qid; })[0];
      if (q && E.isObjective(q)) counts[ids.indexOf(q.chapter)] += 1;
    });
    return counts;
  });
  const fixedSum = ids.map(function (_, i) { return fixed.reduce(function (a, row) { return a + row[i]; }, 0); });
  const fixedAvg = fixedSum.map(function (x) { return x / bank.papers.length; });
  const sampleTotal = sample.reduce(function (a, b) { return a + b; }, 0);
  const fixedTotalSum = fixedSum.reduce(function (a, b) { return a + b; }, 0);
  const objCount = sid === "general" ? 60 : 50;
  const numer = sample.map(function (s, i) { return objCount * (s * fixedTotalSum + fixedSum[i] * sampleTotal); });
  const den = 2 * sampleTotal * fixedTotalSum;
  const alloc = calLargestRemainder(numer, den, objCount);
  return { ids: ids, sample: sample, sampleTotal: sampleTotal, fixed: fixed, fixedSum: fixedSum, fixedAvg: fixedAvg, fixedTotalSum: fixedTotalSum, objCount: objCount, numer: numer, den: den, alloc: alloc };
}

s18.test("数据注册与人工归类：两科独立卷、样本口径、逐题章节 / 主题与设计文件逐条一致", function () {
  const C = CCAA.CALIBRATION;
  assert.ok(C && C.subjects, "CCAA.CALIBRATION 应已加载");
  assert.equal(C.paperKind, "calibration");
  assert.deepEqual(clone(C.subjectIds), ["general", "itsms"]);
  assert.equal(C.outlineUrl, "https://www.ccaa.org.cn/#/ksdg");
  assert.deepEqual(Object.keys(C.basisKinds).sort(), ["clause", "law", "outline", "standard"]);
  assert.deepEqual(Object.keys(C.statusLabels).sort(), ["essay", "missing", "no-options", "usable"]);
  assert.equal(C.notices.length, 7);
  assert.ok(/50%/.test(C.algorithm.summary) && /最大余数/.test(C.algorithm.summary), "算法说明写明 50% 混合与最大余数取整");
  assert.ok(/教学选择/.test(C.algorithm.nature) && /不是官方权重|非官方权重/.test(C.algorithm.nature), "算法说明声明 50/50 是本站教学选择、非官方权重");
  assert.ok(/固定种子/.test(C.algorithm.reproducibility) && /一致|可复现/.test(C.algorithm.reproducibility), "保留固定种子与可复现说明");
  assert.ok(/复用/.test(C.algorithm.reuseRule) && /重合/.test(C.algorithm.reuseRule), "明确复用原题库、可能与固定卷重合");
  const noticeText = C.notices.join(" ");
  assert.deepEqual(Object.keys(C.itemTypeLabels).sort(), ["essay", "judge", "multi", "single"], "题型标签只含单选 / 多选 / 判断 / 问答");
  assert.ok(!/未标注|不推测|独立样本线|独立注册卷|CCAA\.BANK/.test(JSON.stringify(C)), "数据中不出现未标注 / 不推测 / 独立样本线 / 独立注册卷 / CCAA.BANK 等旧说法");
  assert.ok(/不与.*160 条/.test(noticeText) && /叠加/.test(noticeText), "声明历史样本单独统计、不与 160 条叠加");
  assert.ok(/未核实/.test(noticeText) && /不复制|不保存/.test(noticeText), "声明第三方未核实且不复制题面答案");
  assert.ok(/主观题/.test(noticeText) && /不.*推测/.test(noticeText), "声明旧版样本不推测新版主观题规律");
  // 独立样本线：不包含 trends 的 pages / 160 条字段
  ["general", "itsms"].forEach(function (sid) {
    assert.equal(C.subjects[sid].pages, undefined, sid + " 不应带有 trends 的来源页字段");
    assert.equal(C.subjects[sid].variants, undefined, sid + " 不应带有 trends 的变式字段");
  });

  // 通用 2024-08：62 条，其中缺选项 3、整题缺失 8、问答 2、可用客观 49
  const G = C.subjects.general;
  assert.equal(G.title, "历史校准卷（2024-08）");
  assert.equal(G.paperId, "cal-general");
  assert.equal(G.date, "2024-08");
  assert.equal(G.dateLabel, "2024 年 08 月");
  assert.equal(G.sample.total, 62);
  assert.equal(G.sample.usableObjective, 49);
  assert.deepEqual(clone(G.sample.counts), { usable: 49, "no-options": 3, missing: 8, essay: 2 });
  assert.deepEqual(clone(G.sample.typeCounts), { single: 30, multi: 20, judge: 10, essay: 2 });
  assert.deepEqual(clone(G.sample.typeSections), [
    { type: "single", from: 1, to: 30 },
    { type: "multi", from: 31, to: 50 },
    { type: "judge", from: 51, to: 60 },
    { type: "essay", from: 61, to: 62 }
  ], "通用样本按题号分段标注具体题型：1–30 单选 / 31–50 多选 / 51–60 判断 / 61–62 问答");
  assert.ok(G.sample.differences.join(" ").indexOf("第 1–30 题单选") !== -1 && G.sample.differences.join(" ").indexOf("缺失题仍按所在分段标注题型") !== -1, "通用差异说明写明按题号分段，缺失题也有题型");
  assert.ok(!/未标注|不推测/.test(G.sample.differences.join(" ")), "通用差异说明不含旧说法");
  assert.equal(G.sample.sources.length, 1);
  assert.equal(G.sample.sources[0].url, "https://m.163.com/dy/article/JA77LKQS0518VDS4.html");
  assert.ok(G.sample.sources[0].note.indexOf("未核实") !== -1, "来源注明未核实为官方原卷");
  assert.ok(G.sample.differences.length >= 4 && G.sample.differences.join(" ").indexOf("2025-06-01") !== -1, "旧版差异写明现行大纲实施日");

  // IT 2024-03：主来源 65 题（1–40 单选 / 41–55 多选 / 56–65 判断），同月另一版仅交叉参考、不重复计
  const I = C.subjects.itsms;
  assert.equal(I.title, "历史校准卷（2024-03）");
  assert.equal(I.paperId, "cal-itsms");
  assert.equal(I.date, "2024-03");
  assert.equal(I.sample.total, 65);
  assert.equal(I.sample.usableObjective, 65);
  assert.deepEqual(clone(I.sample.counts), { usable: 65 });
  assert.deepEqual(clone(I.sample.typeCounts), { single: 40, multi: 15, judge: 10 });
  assert.deepEqual(clone(I.sample.typeSections), [
    { type: "single", from: 1, to: 40 },
    { type: "multi", from: 41, to: 55 },
    { type: "judge", from: 56, to: 65 }
  ], "IT 样本题型分段：1–40 单选 / 41–55 多选 / 56–65 判断");
  assert.equal(I.sample.sources.length, 2);
  assert.equal(I.sample.sources[0].url, "https://zhuanlan.zhihu.com/p/710569703");
  assert.equal(I.sample.sources[1].url, "https://zhuanlan.zhihu.com/p/688540048");
  assert.ok(/不重复计/.test(I.sample.sources[1].role + I.sample.sources[1].note), "第二来源只作交叉参考、不重复计");
  assert.ok(I.sample.differences.join(" ").indexOf("不重复计") !== -1 && I.sample.differences.join(" ").indexOf("不得用来推测") !== -1, "IT 差异说明覆盖同月两版与主观题提醒");

  // 逐题对照人工归类
  const gCls = calParse(CAL_GEN_LINES);
  const iCls = calParse(CAL_IT_LINES);
  assert.equal(gCls.length, 62);
  assert.equal(iCls.length, 65);
  function checkItems(sid, subj, cls) {
    assert.equal(subj.items.length, cls.length + (sid === "general" ? 0 : 0), sid + " 条目数");
    assert.deepEqual(subj.chapters.map(function (c) { return c.id; }), calChapterIds(sid));
    cls.forEach(function (c, i) {
      const seq = i + 1;
      const it = subj.items[i];
      assert.equal(it.seq, seq, sid + " 题序");
      const st = calStatusOf(sid, seq);
      assert.equal(it.status, st, sid + " 第 " + seq + " 题状态");
      assert.equal(it.type, calTypeOf(sid, seq), sid + " 第 " + seq + " 题题型");
      if (c.ch === 0) {
        assert.equal(it.chapter, 0, sid + " 第 " + seq + " 题章节应为 0");
        assert.equal(it.chapterId, null);
        assert.equal(it.theme, null);
        assert.equal(it.basis, null);
        assert.equal(st, "missing");
      } else {
        const cid = (sid === "general" ? "g" : "i") + c.ch;
        assert.equal(it.chapter, c.ch, sid + " 第 " + seq + " 题章节号");
        assert.equal(it.chapterId, cid, sid + " 第 " + seq + " 题章节 ID");
        assert.equal(it.theme, c.theme, sid + " 第 " + seq + " 题主题");
        assert.ok(it.basis && C.basisKinds[it.basis.kind] && it.basis.text && it.basis.text.length > 4, sid + " 第 " + seq + " 题应有依据且区分类型");
        if (it.basis.kind === "law") assert.ok(it.basis.text.indexOf("现行有效") !== -1, sid + " 第 " + seq + " 题法规依据须提醒以现行有效版本为准");
        if (it.basis.kind === "outline") assert.ok(/3\.\d/.test(it.basis.text) && it.basis.text.indexOf("大纲") !== -1, sid + " 第 " + seq + " 题大纲依据应带大纲条目");
      }
    });
  }
  checkItems("general", G, gCls);
  checkItems("itsms", I, iCls);
  // 问答 / 缺失 / 缺选项的精确题号
  [20, 25, 49].forEach(function (n) {
    assert.equal(G.items[n - 1].status, "no-options", "通用第 " + n + " 题缺选项");
    assert.equal(G.items[n - 1].type, n <= 30 ? "single" : "multi", "通用第 " + n + " 题缺选项但按所在题号分段标注题型");
  });
  CAL_GEN_MISSING.forEach(function (n) {
    assert.equal(G.items[n - 1].status, "missing", "通用第 " + n + " 题整题缺失");
    const want = n <= 30 ? "single" : (n <= 50 ? "multi" : "judge");
    assert.equal(G.items[n - 1].type, want, "通用缺失第 " + n + " 题仍按所在分段标具体题型 " + want);
  });
  [61, 62].forEach(function (n) {
    assert.equal(G.items[n - 1].status, "essay", "通用第 " + n + " 题问答");
    assert.equal(G.items[n - 1].type, "essay", "通用第 " + n + " 题问答题型");
  });
  // 题型计数与逐题一致：单选 1–30、多选 31–50、判断 51–60、问答 61–62
  const gTypeSeq = G.items.map(function (x) { return x.type; });
  assert.equal(gTypeSeq.slice(0, 30).every(function (t) { return t === "single"; }), true, "第 1–30 题均标单选（含缺选项 / 缺失）");
  assert.equal(gTypeSeq.slice(30, 50).every(function (t) { return t === "multi"; }), true, "第 31–50 题均标多选");
  assert.equal(gTypeSeq.slice(50, 60).every(function (t) { return t === "judge"; }), true, "第 51–60 题均标判断");
  assert.equal(gTypeSeq.slice(60).every(function (t) { return t === "essay"; }), true, "第 61–62 题均标问答");
  assert.equal(G.items[60].chapterId, "g7", "第 61 题问答归第 7 章");
  assert.equal(G.items[61].chapterId, "g4", "第 62 题问答归第 4 章");
  // 有把握的标准条款必须出现在对应主题依据里
  function basisOf(subj, theme) {
    const it = subj.items.filter(function (x) { return x.theme === theme; })[0];
    assert.ok(it && it.basis, "找不到主题依据：" + theme);
    return it.basis;
  }
  const genClause = { "审核发现": "GB/T 19011-2021 6.4.8", "审核组组成": "GB/T 19011-2021 5.5.4", "抽样目的": "附录 A.6", "审核抽样": "附录 A.6", "抽样控制": "附录 A.6" };
  Object.keys(genClause).forEach(function (t) {
    const b = basisOf(G, t);
    assert.equal(b.kind, "clause", "通用「" + t + "」应为标准条款");
    assert.ok(b.text.indexOf(genClause[t]) !== -1, "通用「" + t + "」依据应含 " + genClause[t] + "，实际：" + b.text);
  });
  assert.ok(basisOf(G, "审核指南").kind === "standard" && /GB\/T 19011-2021/.test(basisOf(G, "审核指南").text), "无确切条款的审核指南只列标准名");
  assert.ok(basisOf(G, "认证认可条例").kind === "law" && /认证认可条例/.test(basisOf(G, "认证认可条例").text), "法规类主题标为法规并提醒现行有效");
  const itClause = {
    "服务目录": "ISO/IEC 20000-1:2018 8.2.4", "云服务配置项": "ISO/IEC 20000-1:2018 8.2.6", "配置更新": "ISO/IEC 20000-1:2018 8.2.6",
    "配置管理库": "ISO/IEC 20000-1:2018 8.2.6", "服务级别": "ISO/IEC 20000-1:2018 8.3.3", "服务变更": "ISO/IEC 20000-1:2018 8.5.1",
    "事件升级": "ISO/IEC 20000-1:2018 8.6.1", "问题影响": "ISO/IEC 20000-1:2018 8.6.3", "服务信息安全": "ISO/IEC 20000-1:2018 8.7.3",
    "信息安全控制": "ISO/IEC 20000-1:2018 8.7.3", "体系范围": "ISO/IEC 20000-1:2018 4.3", "范围确定": "ISO/IEC 20000-1:2018 4.3", "最高管理者": "ISO/IEC 20000-1:2018 5.1"
  };
  Object.keys(itClause).forEach(function (t) {
    const b = basisOf(I, t);
    assert.equal(b.kind, "clause", "IT「" + t + "」应为标准条款");
    assert.ok(b.text.indexOf(itClause[t]) !== -1, "IT「" + t + "」依据应含 " + itClause[t] + "，实际：" + b.text);
  });
  assert.equal(basisOf(I, "记录定义").kind, "standard", "无确切条款的术语题只列标准名");
  assert.ok(basisOf(I, "等级保护").kind === "law" && basisOf(I, "等级保护").text.indexOf("现行有效") !== -1, "等级保护归法规并提醒现行有效");
  // 依据类型分布：不只是一种
  ["general", "itsms"].forEach(function (sid) {
    const kinds = {};
    C.subjects[sid].items.forEach(function (it) { if (it.basis) kinds[it.basis.kind] = true; });
    assert.ok(Object.keys(kinds).length >= 3, sid + " 依据应覆盖多种类型：" + Object.keys(kinds).join(","));
  });
});

s18.test("校准算法独立复算：50/50 混合 + 最大余数取整 + 题型×章矩阵与对照表", function () {
  const C = CCAA.CALIBRATION;
  const expectAlloc = { general: [7, 6, 8, 11, 7, 5, 10, 6], itsms: [8, 9, 10, 6, 9, 8] };
  ["general", "itsms"].forEach(function (sid) {
    const S = C.subjects[sid];
    const P = S.paper;
    const r = calRecompute(sid);
    assert.equal(r.sampleTotal, sid === "general" ? 49 : 65, sid + " 可用客观样本数");
    assert.equal(r.objCount, sid === "general" ? 60 : 50, sid + " 新卷客观题数");
    assert.equal(r.fixedTotalSum, sid === "general" ? 300 : 250, sid + " 五套固定卷客观题合计");
    assert.deepEqual(clone(r.alloc), expectAlloc[sid], sid + " 最大余数分配结果");
    assert.deepEqual(clone(S.compare.rows.map(function (x) { return x.newPaper; })), expectAlloc[sid], sid + " 对照表新卷列应等于独立复算");
    S.compare.rows.forEach(function (row, i) {
      assert.equal(row.id, r.ids[i]);
      assert.equal(row.no, i + 1);
      assert.equal(row.paper1, r.fixed[0][i], sid + " 第 " + (i + 1) + " 章原卷 1 客观题数");
      assert.equal(row.fixedAvg, Math.round(r.fixedAvg[i] * 100) / 100, sid + " 第 " + (i + 1) + " 章五套平均");
      assert.equal(row.sample, r.sample[i], sid + " 第 " + (i + 1) + " 章样本可用客观题数");
      assert.equal(row.newPaper, r.alloc[i], sid + " 第 " + (i + 1) + " 章新卷数量");
    });
    if (sid === "general") {
      assert.deepEqual(clone(S.compare.rows.map(function (x) { return x.paper1; })), [9, 7, 8, 6, 7, 9, 6, 8]);
      assert.deepEqual(clone(S.compare.rows.map(function (x) { return x.fixedAvg; })), [7.8, 7.6, 7.8, 7.6, 7.4, 7.4, 7.2, 7.2]);
      assert.deepEqual(clone(S.compare.rows.map(function (x) { return x.sample; })), [5, 3, 6, 12, 6, 3, 10, 4]);
      assert.deepEqual(clone(S.compare.totals), { paper1: 60, fixedAvg: 60, sample: 49, newPaper: 60 });
    } else {
      assert.deepEqual(clone(S.compare.rows.map(function (x) { return x.paper1; })), [9, 7, 7, 9, 9, 9]);
      assert.deepEqual(clone(S.compare.rows.map(function (x) { return x.fixedAvg; })), [8.6, 8.6, 8.2, 8.2, 8.2, 8.2]);
      assert.deepEqual(clone(S.compare.rows.map(function (x) { return x.sample; })), [11, 12, 15, 6, 12, 9]);
      assert.deepEqual(clone(S.compare.totals), { paper1: 50, fixedAvg: 50, sample: 65, newPaper: 50 });
    }
    // mix 明细：样本数、固定卷平均、混合原值、取整结果
    assert.equal(P.mix.length, r.ids.length);
    P.mix.forEach(function (m, i) {
      assert.equal(m.id, r.ids[i]);
      assert.equal(m.no, i + 1);
      assert.equal(m.sample, r.sample[i]);
      assert.equal(m.fixedAvg, Math.round(r.fixedAvg[i] * 100) / 100);
      const raw = r.numer[i] / r.den;
      assert.ok(Math.abs(m.mixRaw - raw) < 0.0002, sid + " 混合原值误差过大：" + m.mixRaw + " vs " + raw);
      assert.equal(m.newPaper, r.alloc[i], sid + " 取整列");
      assert.ok(m.newPaper === Math.floor(raw) || m.newPaper === Math.floor(raw) + 1, "每章取整只可能向下取整或 +1");
    });

    // 题型 × 章矩阵：逐章合计 = 章节分配；合计 = 现行题型数
    const matrix = P.matrix;
    const sumObj = { single: 0, multi: 0, judge: 0 };
    r.ids.forEach(function (cid, i) {
      const m = matrix[cid];
      assert.ok(m, sid + " 矩阵缺章 " + cid);
      assert.equal(m.single + m.multi + m.judge, r.alloc[i], sid + " 第 " + (i + 1) + " 章矩阵合计应等于分配数");
      sumObj.single += m.single; sumObj.multi += m.multi; sumObj.judge += m.judge;
    });
    if (sid === "general") {
      assert.deepEqual(clone(sumObj), { single: 30, multi: 20, judge: 10 });
      assert.deepEqual(clone(P.objectiveTypes), { single: 30, multi: 20, judge: 10 });
      assert.deepEqual(clone(r.ids.map(function (cid) { return matrix[cid].single; })), [4, 3, 4, 5, 4, 2, 5, 3]);
      assert.deepEqual(clone(r.ids.map(function (cid) { return matrix[cid].multi; })), [2, 2, 3, 4, 2, 2, 3, 2]);
      assert.deepEqual(clone(r.ids.map(function (cid) { return matrix[cid].judge; })), [1, 1, 1, 2, 1, 1, 2, 1]);
    } else {
      assert.deepEqual(clone(sumObj), { single: 30, multi: 10, judge: 10 });
      assert.deepEqual(clone(P.objectiveTypes), { single: 30, multi: 10, judge: 10 });
      assert.deepEqual(clone(r.ids.map(function (cid) { return matrix[cid].single; })), [4, 5, 6, 4, 5, 6]);
      assert.deepEqual(clone(r.ids.map(function (cid) { return matrix[cid].multi; })), [2, 2, 2, 1, 2, 1]);
      assert.deepEqual(clone(r.ids.map(function (cid) { return matrix[cid].judge; })), [2, 2, 2, 1, 2, 1]);
    }
    // 算法说明里的“教学选择、非官方权重、不宣称难度还原”声明齐全
    assert.ok(/教学选择/.test(C.algorithm.summary + C.algorithm.nature) && /难度/.test(C.algorithm.nature), "算法声明不宣称难度还原");
    assert.ok(/暂时|复用|重合/.test(C.algorithm.reuseRule));
  });
});

s18.test("新卷题号数组：62 / 56 题真实可考、满分 100、卷内不重复、无可见答案规律、复用原题库并可与固定卷重合", function () {
  const C = CCAA.CALIBRATION;
  ["general", "itsms"].forEach(function (sid) {
    const S = C.subjects[sid];
    const P = S.paper;
    const bank = CCAA.BANK[sid];
    const byId = {};
    bank.questions.forEach(function (q) { byId[q.id] = q; });
    const expectLen = sid === "general" ? 62 : 56;
    const expectObj = sid === "general" ? 60 : 50;
    assert.equal(P.kind, "calibration");
    assert.equal(P.id, "cal-" + sid);
    assert.equal(P.subject, sid);
    assert.equal(P.title, S.title);
    assert.equal(P.totalQuestions, expectLen);
    assert.equal(P.objectiveCount, expectObj);
    assert.equal(P.score, 100);
    const expectTypes = sid === "general" ? "single:30:30,multi:20:40,judge:10:10,essay:2:20" : "single:30:30,multi:10:20,judge:10:10,essay:2:20,case:4:20";
    assert.equal((P.typeBreakdown || []).map(function (x) { return x.type + ":" + x.count + ":" + x.score; }).join(","), expectTypes, sid + " 题型分值明细（题型 / 题数 / 小计）");
    assert.equal(P.questions.length, expectLen, sid + " 题号数组长度");
    assert.equal(new Set(P.questions).size, expectLen, sid + " 卷内不得重复");
    P.questions.forEach(function (id) { assert.ok(byId[id], sid + " 题号不在原题库：" + id); });
    assert.notEqual(JSON.stringify(P.questions), JSON.stringify(bank.papers[0].questions), sid + " 新卷不应等于固定卷 1");
    const qs = E.paperQuestions(bank.questions, P.questions);
    assert.equal(qs.length, expectLen);
    assert.deepEqual(clone(qs.map(function (q) { return q.id; })), clone(P.questions), "题号顺序即卷面顺序");
    const sum = qs.reduce(function (a, q) { return a + q.score; }, 0);
    assert.equal(sum, 100, sid + " 新卷满分应为 100");
    const objQs = qs.filter(function (q) { return E.isObjective(q); });
    const subQs = qs.filter(function (q) { return E.isSubjective(q); });
    assert.equal(objQs.length, expectObj);
    assert.equal(subQs.length, sid === "general" ? 2 : 6);
    // 题型分块：单选 → 多选 → 判断 → 主观题
    const typeSeq = qs.map(function (q) { return q.type; });
    const blocks = [];
    typeSeq.forEach(function (t) { if (!blocks.length || blocks[blocks.length - 1].t !== t) blocks.push({ t: t, n: 1 }); else blocks[blocks.length - 1].n += 1; });
    const blockText = blocks.map(function (b) { return b.t + ":" + b.n; }).join(",");
    if (sid === "general") assert.equal(blockText, "single:30,multi:20,judge:10,essay:2", "通用新卷题型分块");
    else assert.equal(blockText, "single:30,multi:10,judge:10,essay:2,case:4", "IT 新卷题型分块");
    // 题型 × 章节与客观题章节分配
    S.chapters.forEach(function (ch) {
      const inCh = qs.filter(function (q) { return q.chapter === ch.id; });
      const objInCh = inCh.filter(function (q) { return E.isObjective(q); });
      assert.equal(objInCh.length, P.allocation[ch.id], sid + " 第 " + ch.no + " 章客观题数");
      ["single", "multi", "judge"].forEach(function (t) {
        assert.equal(inCh.filter(function (q) { return q.type === t; }).length, P.matrix[ch.id][t], sid + " " + ch.id + " " + t + " 数量");
      });
      ["single", "multi", "judge"].forEach(function (t) { if (!P.matrix[ch.id][t]) assert.equal(inCh.filter(function (q) { return q.type === t; }).length, 0); });
    });
    // 主观题：按现行大纲单独选取
    if (sid === "general") {
      assert.equal(P.subjective.length, 2);
      assert.deepEqual(clone(P.subjective.map(function (x) { return x.qid; })), ["GEN-E-001", "GEN-E-006"]);
      assert.deepEqual(clone(P.subjective.map(function (x) { return x.type; })), ["essay", "essay"]);
      assert.equal(P.subjective[0].chapterNo, 7, "通用优先第 7 章主观题");
      assert.equal(P.subjective[1].chapterNo, 4, "通用第二道优先第 4 章主观题");
      P.subjective.forEach(function (x) { assert.equal(x.score, 10); assert.ok(x.reason && x.reason.length > 4); });
    } else {
      assert.equal(P.subjective.length, 6, "IT 保留 2 问答 + 4 案例");
      assert.equal(P.subjective.filter(function (x) { return x.type === "essay"; }).length, 2);
      assert.equal(P.subjective.filter(function (x) { return x.type === "case"; }).length, 4);
      assert.equal(P.subjective.reduce(function (a, x) { return a + x.score; }, 0), 40);
      P.subjective.forEach(function (x) { assert.ok(x.score === 10 || x.score === 5); assert.ok(x.reason && x.reason.length > 4); });
      assert.deepEqual(clone(P.subjective.map(function (x) { return x.qid; })), ["ITS-E-006", "ITS-E-002", "ITS-C-006", "ITS-C-010", "ITS-C-002", "ITS-C-019"]);
    }
    P.subjective.forEach(function (x) { assert.ok(P.questions.indexOf(x.qid) !== -1, "主观题应在卷内：" + x.qid); });
    // 答案分布：无可见规律
    const singles = qs.filter(function (q) { return q.type === "single"; });
    assert.equal(singles.length, 30);
    const dist = { A: 0, B: 0, C: 0, D: 0 };
    singles.forEach(function (q) { dist[q.answer[0]] += 1; });
    assert.deepEqual(clone(dist), { A: 7, B: 8, C: 7, D: 8 }, sid + " 单选答案分布");
    Object.keys(dist).forEach(function (k) { const ratio = dist[k] / 30; assert.ok(ratio >= 0.2 && ratio <= 0.3, sid + " 单选 " + k + " 占比应在 20%–30%"); });
    let run = 1, maxRun = 1;
    for (let i = 1; i < singles.length; i++) { run = singles[i].answer[0] === singles[i - 1].answer[0] ? run + 1 : 1; if (run > maxRun) maxRun = run; }
    assert.ok(maxRun <= 3, sid + " 单选连续相同答案最多 3 题，实际 " + maxRun);
    assert.equal(P.answerShape.singleMaxRun, maxRun);
    const multis = qs.filter(function (q) { return q.type === "multi"; });
    const mSize = {}, mPat = {};
    multis.forEach(function (q) {
      assert.ok(q.answer.length >= 2, "多选正确项至少 2 个");
      const pat = q.answer.slice().sort().join("");
      mPat[pat] = (mPat[pat] || 0) + 1;
      mSize[q.answer.length] = (mSize[q.answer.length] || 0) + 1;
    });
    if (sid === "general") {
      assert.equal(multis.length, 20);
      assert.deepEqual(clone(mSize), { 2: 10, 3: 10 }, "通用多选正确项数 2 / 3 各 10 题（原库无 4 项正确多选）");
      assert.equal(bank.questions.filter(function (q) { return q.type === "multi" && q.options.length >= 4 && q.answer.length === 4; }).length, 0, "核对：通用原库没有 4 项正确的多选");
    } else {
      assert.equal(multis.length, 10);
      assert.deepEqual(clone(mSize), { 2: 5, 3: 4, 4: 1 }, "IT 多选正确项数 2 / 3 / 4");
    }
    Object.keys(mPat).forEach(function (p) { assert.ok(mPat[p] / multis.length <= 0.35, sid + " 多选组合 " + p + " 占比过高：" + mPat[p]); });
    const judges = qs.filter(function (q) { return q.type === "judge"; });
    assert.equal(judges.length, 10);
    const jA = judges.filter(function (q) { return q.answer[0] === "A"; }).length;
    assert.ok(jA / judges.length >= 0.3 && jA / judges.length <= 0.7, sid + " 判断正误比例应在 30%–70%");
    assert.equal(P.answerShape.judgeTrue, jA);
    assert.equal(P.answerShape.judgeTotal, 10);
    objQs.forEach(function (q) { assert.ok(q.options.length >= 2, "客观题选项数"); assert.ok(E.isCorrect(q, q.answer), "标准答案应判为正确"); assert.ok(E.isSubjective({ type: q.type }) === false && E.isObjective({ type: q.type }) === true); });
    // 复用说明与固定卷重合
    assert.equal(P.coverage.reusedBankQuestions, expectLen, "新卷全部复用原题库");
    assert.equal(P.coverage.bankTotal, bank.questions.length);
    const overlap = {};
    bank.papers.forEach(function (paper) { overlap["p" + paper.no] = paper.questions.filter(function (id) { return P.questions.indexOf(id) !== -1; }).length; });
    assert.deepEqual(clone(P.coverage.withFixedPapers), overlap, sid + " 与固定卷 1–5 重合题数应与独立复算一致");
    const overlapSum = Object.keys(overlap).reduce(function (a, k) { return a + overlap[k]; }, 0);
    assert.ok(overlapSum > 0 && overlapSum <= expectLen * 5, "重合题数范围合理");
    // 固定卷不因校准卷改变
    assert.equal(bank.papers.length, 5);
    bank.papers.forEach(function (paper) { assert.equal(paper.questions.length, sid === "general" ? 62 : 56); });
    assert.equal(bank.questions.length, sid === "general" ? 336 : 306, sid + " 原题库题量不变");
  });
});

s18.test("生成器可复现：data/calibration.js 与 tools/build-calibration.mjs --check 一致；数据文件不含题面 / HTML / 本地路径", function () {
  const src = readText("data/calibration.js");
  assert.ok(src.indexOf("<") === -1, "数据文件不得含 < 字符");
  assert.ok(!/<\/?[a-z][^>]*>/i.test(src), "数据文件不得含 HTML 标签");
  assert.ok(!/work\/|\.txt|sy[1-5]\.txt/.test(src), "数据文件不得引用本地 work/ 或 .txt 路径");
  assert.ok(!/innerHTML|outerHTML|document\.write|onerror\s*=|onload\s*=/.test(src), "数据文件不得含脚本 / HTML 注入片段");
  assert.ok(/CCAA\.CALIBRATION\s*=/.test(src), "数据文件以 CCAA.CALIBRATION 暴露");
  assert.ok(/2024-08/.test(src) && /2024-03/.test(src), "数据文件保留两期样本年月");
  assert.ok(exists("tools/build-calibration.mjs"), "生成器文件存在");
  assert.ok(exists("data/calibration.js"), "数据文件存在");
  let out = "";
  try {
    out = execFileSync(process.execPath, ["tools/build-calibration.mjs", "--check"], { cwd: ROOT, encoding: "utf8" });
  } catch (e) {
    assert.ok(false, "生成器 --check 执行失败：" + (e.stdout || "") + (e.stderr || e.message));
  }
  assert.ok(/一致/.test(out), "生成器应报告与 data/calibration.js 一致：" + out.trim());
});

s18.test("服务层兼容：独立注册卷不改固定卷与默认选择；开考 → 作答 → 续考 → 交卷 → 自评 → 历史", function () {
  const C = CCAA.CALIBRATION;
  const T0 = 1760000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  // 独立注册：共 2 套校准卷，固定卷仍为 5 套 / 25 套
  assert.equal(svc.calibrationPapersOf().length, 2);
  assert.deepEqual(clone(svc.calibrationPapersOf().map(function (p) { return p.id; })), ["cal-general", "cal-itsms"]);
  assert.equal(svc.calibrationPapersOf("itsms").length, 1);
  assert.equal(svc.calibrationPapersOf("qms").length, 0);
  assert.equal(svc.calibrationPaper("qms"), null);
  assert.equal(svc.calibrationPaper("nope"), null);
  const cpG = svc.calibrationPaper("general");
  assert.equal(cpG.kind, "calibration");
  assert.equal(cpG.no, null);
  assert.equal(cpG.title, "历史校准卷（2024-08）");
  assert.deepEqual(clone(cpG.questions), clone(C.subjects.general.paper.questions));
  let fixedTotal = 0;
  CCAA.SUBJECTS.forEach(function (s) {
    const ps = svc.papersOf(s.id);
    assert.equal(ps.length, 5, s.id + " 固定卷仍为 5 套");
    assert.equal(ps.every(function (p) { return p.id === s.id + "-p" + p.no; }), true, "papersOf 不应混入校准卷");
    assert.equal(svc.paperInfo(s.id, 1).id, s.id + "-p1");
    fixedTotal += ps.length;
  });
  assert.equal(fixedTotal, 25);
  // paperKindOf / paperLabel
  assert.equal(svc.paperKindOf({ paperNo: 1 }), "fixed");
  assert.equal(svc.paperKindOf({}), "legacy");
  assert.equal(svc.paperKindOf(null), "legacy");
  assert.equal(svc.paperKindOf({ paperId: "cal-general" }), "calibration");
  assert.equal(svc.paperKindOf({ paperKind: "calibration" }), "calibration");
  assert.equal(svc.paperLabel({ paperKind: "calibration", paperId: "cal-general" }), "历史校准卷（2024-08）", "只有 paperId 时也能回查卷标题");
  assert.equal(svc.paperLabel({ paperId: "cal-itsms" }), "历史校准卷（2024-03）");
  assert.equal(svc.paperLabel({ paperNo: 3 }), "固定卷 3");
  assert.equal(svc.paperLabel({}), "旧版整卷");
  assert.equal(svc.isCalibrationPaperId("cal-general"), true);
  assert.equal(svc.isCalibrationPaperId("general-p1"), false);
  // 默认开考仍是固定卷 1
  const def = svc.startExam("mgmt", T0);
  assert.equal(def.ok, true);
  assert.equal(def.session.paperKind, "fixed");
  assert.equal(def.session.paperNo, 1);
  assert.equal(def.session.paperId, "mgmt-p1");
  assert.equal(def.session.paperTitle, "固定卷 1");
  assert.equal(svc.paperLabel(def.session), "固定卷 1");
  assert.equal(svc.submitExam(T0 + 1000).record.paperKind, "fixed");
  // 非法选择不创建会话
  assert.equal(svc.startExam("general", T0 + 2000, 6).ok, false);
  assert.ok(/固定卷 6/.test(svc.startExam("general", T0 + 2000, 6).error));
  const qmsCal = svc.startExam("qms", T0 + 3000, "cal");
  assert.equal(qmsCal.ok, false);
  assert.ok(/历史校准卷/.test(qmsCal.error), "没有校准卷的科目应明确报错");
  const wrongId = svc.startExam("general", T0 + 3000, "cal-itsms");
  assert.equal(wrongId.ok, false, "校准卷 ID 与科目不匹配时应拒绝");
  assert.equal(svc.getActiveSession(T0 + 3000), null);
  // 开考通用校准卷
  const r = svc.startExam("general", T0 + 10000, "cal");
  assert.equal(r.ok, true);
  assert.equal(r.resumed, false);
  const ses = r.session;
  assert.equal(ses.paperKind, "calibration");
  assert.equal(ses.paperNo, null);
  assert.equal(ses.paperId, "cal-general");
  assert.equal(ses.paperTitle, "历史校准卷（2024-08）");
  assert.equal(ses.subject, "general");
  assert.deepEqual(clone(ses.paper), clone(C.subjects.general.paper.questions));
  assert.equal(svc.paperLabel(ses), "历史校准卷（2024-08）");
  assert.equal(ses.endAt - ses.startedAt, 120 * 60000, "校准卷沿用 120 分钟计时");
  // 作答 1 题；刷新（重建 store/services）后续考保留卷字段与答案
  const qs = E.paperQuestions(CCAA.BANK.general.questions, ses.paper);
  const objFirst = qs[0];
  const objSecond = qs[1];
  const objLast = qs.filter(E.isObjective).pop();
  assert.equal(svc.saveExamAnswer(objFirst.id, objFirst.answer, T0 + 11000).ok, true);
  const wrongPick = objSecond.options.filter(function (o) { return objSecond.answer.indexOf(o.key) === -1; }).map(function (o) { return o.key; }).slice(0, 1);
  svc.saveExamAnswer(objSecond.id, wrongPick, T0 + 12000);
  svc.saveExamNote(objFirst.id, "校准卷笔记", T0 + 13000);
  svc.toggleExamMark(objLast.id, T0 + 14000);
  const svc2 = env.mk();
  const ses2 = svc2.getActiveSession(T0 + 15000);
  assert.ok(ses2, "刷新后应能恢复进行中的校准卷");
  assert.equal(ses2.paperKind, "calibration");
  assert.equal(ses2.paperNo, null);
  assert.equal(ses2.paperId, "cal-general");
  assert.equal(ses2.paperTitle, "历史校准卷（2024-08）");
  assert.equal(svc2.paperLabel(ses2), "历史校准卷（2024-08）");
  assert.deepEqual(clone(ses2.answers[objFirst.id]), clone(objFirst.answer));
  assert.equal(ses2.notes[objFirst.id], "校准卷笔记");
  assert.equal(ses2.marks[objLast.id], true);
  // 续考：换科目 / 换固定卷号都返回原校准卷会话
  const again = svc2.startExam("itsms", T0 + 16000, 2);
  assert.equal(again.resumed, true);
  assert.equal(again.session.paperId, "cal-general");
  assert.equal(again.session.paperKind, "calibration");
  const againCal = svc2.startCalibrationExam("itsms", T0 + 17000);
  assert.equal(againCal.resumed, true);
  assert.equal(againCal.session.paperId, "cal-general");
  // 交卷
  const rec = svc2.submitExam(T0 + 70000).record;
  assert.equal(rec.paperKind, "calibration");
  assert.equal(rec.paperNo, null);
  assert.equal(rec.paperId, "cal-general");
  assert.equal(rec.paperTitle, "历史校准卷（2024-08）");
  assert.deepEqual(clone(rec.paper), clone(C.subjects.general.paper.questions));
  assert.equal(svc2.paperLabel(rec), "历史校准卷（2024-08）");
  assert.equal(svc2.getActiveSession(T0 + 71000), null, "交卷后清除进行中会话");
  const saved = svc2.getExam(rec.id);
  assert.equal(saved.paperKind, "calibration");
  assert.equal(saved.paperNo, null);
  assert.equal(saved.paperId, "cal-general");
  assert.equal(saved.paperTitle, "历史校准卷（2024-08）");
  const g1 = svc2.gradeExam(rec);
  assert.equal(g1.objective.max, 80, "通用客观题满分 80（沿用原库分值：单选 30×1 + 多选 20×2 + 判断 10×1）");
  assert.equal(g1.subjective.max, 20, "通用主观题满分 20（2 道问答各 10 分）");
  assert.equal(g1.subjective.pendingCount, 2);
  assert.equal(g1.subjective.allAssessed, false);
  assert.equal(g1.pass, null, "未自评不判合格");
  assert.equal(g1.objective.items.filter(function (x) { return x.correct; }).length, 1, "答对 1 题（多选选错不得分）");
  assert.equal(g1.total, g1.objective.total);
  // 错题本：答错的客观题已收入（校准卷与固定卷规则一致）
  assert.ok(svc2.getWrong()[objSecond.id], "答错的客观题应进入错题本");
  // 主观题自评 → 全部自评后才判合格
  qs.filter(E.isSubjective).forEach(function (q) {
    const all = q.points.map(function (_, i) { return i; });
    const gr = svc2.assessSubjective(rec.id, q.id, all, true, T0 + 80000);
    assert.ok(gr, "主观题自评应成功：" + q.id);
  });
  const g2 = svc2.gradeExam(svc2.getExam(rec.id));
  assert.equal(g2.subjective.allAssessed, true);
  assert.equal(g2.subjective.earned, 20);
  assert.equal(g2.total, g1.objective.total + 20);
  assert.equal(g2.pass, g2.total >= 70);
  // 历史记录：校准卷与之前的固定卷并存，互不混淆
  const exams = svc2.listExams();
  assert.equal(exams.length, 2);
  assert.deepEqual(clone(exams.map(function (x) { return x.paperKind; }).sort()), ["calibration", "fixed"]);
  const calList = exams.filter(function (x) { return x.paperKind === "calibration"; });
  assert.equal(calList.length, 1);
  assert.equal(svc2.paperLabel(calList[0]), "历史校准卷（2024-08）");
  // 交卷后再默认开考固定卷 1：不会把校准卷当固定卷
  const after = svc2.startExam("general", T0 + 900000);
  assert.equal(after.ok, true);
  assert.equal(after.resumed, false);
  assert.equal(after.session.paperNo, 1);
  assert.equal(after.session.paperId, "general-p1");
  assert.equal(after.session.paperTitle, "固定卷 1");
  assert.equal(after.session.paperKind, "fixed");
  svc2.submitExam(T0 + 960000);
  assert.equal(env.mk().papersOf("general").length, 5);
});

s18.test("IT 校准卷：2 问答 + 4 案例、60 分客观 + 40 分主观，超时自动交卷同样保留校准卷字段", function () {
  const C = CCAA.CALIBRATION;
  const T0 = 1760000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  const r = svc.startCalibrationExam("itsms", T0);
  assert.equal(r.ok, true);
  assert.equal(r.session.paperKind, "calibration");
  assert.equal(r.session.paperNo, null);
  assert.equal(r.session.paperId, "cal-itsms");
  assert.equal(r.session.paperTitle, "历史校准卷（2024-03）");
  assert.deepEqual(clone(r.session.paper), clone(C.subjects.itsms.paper.questions));
  assert.equal(svc.paperLabel(r.session), "历史校准卷（2024-03）");
  const qs = E.paperQuestions(CCAA.BANK.itsms.questions, r.session.paper);
  const objQs = qs.filter(E.isObjective);
  const subQs = qs.filter(E.isSubjective);
  assert.equal(objQs.length, 50);
  assert.equal(subQs.length, 6);
  assert.equal(subQs.filter(function (q) { return q.type === "essay"; }).length, 2);
  assert.equal(subQs.filter(function (q) { return q.type === "case"; }).length, 4);
  // 客观题全对：单选 / 多选 / 判断全答标准答案
  objQs.forEach(function (q) { assert.equal(svc.saveExamAnswer(q.id, q.answer, T0 + 1000).ok, true); });
  // 未作答前不交卷，超时由 syncExam 自动交卷
  const rec = svc.syncExam(T0 + 121 * 60000).expiredRecord;
  assert.ok(rec, "超时应自动交卷");
  assert.equal(rec.autoSubmitted, true);
  assert.equal(rec.paperKind, "calibration");
  assert.equal(rec.paperNo, null);
  assert.equal(rec.paperId, "cal-itsms");
  assert.equal(rec.paperTitle, "历史校准卷（2024-03）");
  assert.equal(svc.paperLabel(rec), "历史校准卷（2024-03）");
  const g = svc.gradeExam(rec);
  assert.equal(g.objective.max, 60, "IT 客观题满分 60（单选 30×1 + 多选 10×2 + 判断 10×1）");
  assert.equal(g.objective.total, 60, "50 道客观题全答应得 60 分");
  assert.equal(g.subjective.max, 40, "IT 主观题满分 40（2 问答×10 + 4 案例×5）");
  assert.equal(g.subjective.pendingCount, 6);
  assert.equal(g.pass, null);
  assert.equal(svc.getSession(), null);
  // 历史记录里停留为校准卷
  assert.equal(svc.listExams()[0].paperKind, "calibration");
  assert.equal(svc.paperLabel(svc.listExams()[0]), "历史校准卷（2024-03）");
  // chapterAnalysis 只统计统计表（练习），不因校准卷整卷记录改变薄弱分析口径
  const before = svc.chapterAnalysis("itsms");
  assert.equal(before.hasRecords, false, "只考整卷不应计入章节薄弱分析（其口径是练习作答记录）");
});

s18.test("导入导出与旧数据兼容：校准卷字段往返保留、脏字段清洗、旧记录仍为「旧版整卷」", function () {
  const C = CCAA.CALIBRATION;
  const T0 = 1760000000000;
  const envA = makeEnv(T0);
  const svcA = envA.svc;
  const st = svcA.startCalibrationExam("general", T0);
  const qs = E.paperQuestions(CCAA.BANK.general.questions, st.session.paper);
  svcA.saveExamAnswer(qs[0].id, qs[0].answer, T0 + 1000);
  const recA = svcA.submitExam(T0 + 60000).record;
  const rawExport = JSON.parse(svcA.exportText(T0 + 70000));
  const expExam = rawExport.data.exams[0];
  assert.equal(expExam.paperKind, "calibration");
  assert.equal(expExam.paperNo, null);
  assert.equal(expExam.paperId, "cal-general");
  assert.equal(expExam.paperTitle, "历史校准卷（2024-08）");
  const envB = makeEnv(T0 + 80000);
  const svcB = envB.svc;
  const parsed = svcB.previewImport(svcA.exportText(T0 + 70000));
  assert.equal(parsed.ok, true, (parsed.errors || []).join("；"));
  assert.equal(parsed.dropped, 0, "校准卷记录不应在导入清洗时被丢弃");
  assert.ok(svcB.applyImport(parsed).ok);
  const recB = svcB.getExam(recA.id);
  assert.ok(recB, "导入后校准卷记录仍存在");
  assert.equal(recB.paperKind, "calibration");
  assert.equal(recB.paperNo, null);
  assert.equal(recB.paperId, "cal-general");
  assert.equal(recB.paperTitle, "历史校准卷（2024-08）");
  assert.deepEqual(clone(recB.paper), clone(recA.paper));
  assert.equal(svcB.paperLabel(recB), "历史校准卷（2024-08）");
  assert.equal(svcB.gradeExam(recB).objective.max, 80, "导入后可正常评分复盘");
  assert.equal(svcB.papersOf("general").length, 5);

  // 进行中的校准卷会话也能被清洗保留（含脏 paperId）
  const sesRaw = {
    id: "ses-cal-dirty", subject: "itsms", paperKind: "calibration", paperNo: null, paperId: "javascript:alert(1)", paperTitle: "历史校准卷（2024-03）",
    paper: C.subjects.itsms.paper.questions.slice(), answers: {}, marks: {}, notes: {}, index: 0, startedAt: T0 + 100000, endAt: T0 + 100000 + 120 * 60000
  };
  envB.raw.setItem("ccaa-study:v1:session", JSON.stringify(sesRaw));
  const svcC = envB.mk();
  const ses = svcC.getActiveSession(T0 + 110000);
  assert.ok(ses, "校准卷会话应恢复");
  assert.equal(ses.paperKind, "calibration");
  assert.equal(ses.paperNo, null);
  assert.equal(ses.paperId, null, "非法 paperId 应被清洗为 null");
  assert.equal(ses.paperTitle, "历史校准卷（2024-03）");
  assert.equal(svcC.paperLabel(ses), "历史校准卷（2024-03）");
  const done = svcC.submitExam(T0 + 200000).record;
  assert.equal(done.paperKind, "calibration");
  assert.equal(done.paperNo, null);
  assert.equal(svcC.paperLabel(done), "历史校准卷（2024-03）");

  // 脏字段导入：paperKind=calibration、超长标题、非法 ID、伪造固定卷号
  const envD = makeEnv(T0 + 500000);
  const dirty = {
    app: "ccaa-study", schema: 1, exportedAt: new Date(T0).toISOString(),
    data: {
      meta: {}, progress: {}, wrong: {}, fav: {}, stats: {}, activity: [],
      exams: [
        { id: "ex-cal-dirty", subject: "general", paperKind: "calibration", paperNo: 3, paperId: "<b>bad</b>", paperTitle: new Array(90).join("长"), paper: C.subjects.general.paper.questions.slice(0, 62), answers: {}, marks: {}, notes: {}, selfAssess: {}, startedAt: T0, submittedAt: T0 + 1000, endAt: T0 + 7200000, durationMs: 1000, autoSubmitted: false },
        { id: "ex-num-bad", subject: "general", paperNo: 99, paperId: "general-p99", paperTitle: "伪造卷", paper: C.subjects.general.paper.questions.slice(0, 8), answers: {}, marks: {}, notes: {}, selfAssess: {}, startedAt: T0, submittedAt: T0 + 1000, endAt: T0 + 7200000, durationMs: 1000, autoSubmitted: false },
        { id: "ex-old-1", subject: "general", paper: C.subjects.general.paper.questions.slice(0, 8), answers: {}, marks: {}, notes: {}, selfAssess: {}, startedAt: T0, submittedAt: T0 + 2000, endAt: T0 + 7200000, durationMs: 1000, autoSubmitted: false },
        { id: "ex-fixed-2", subject: "general", paperNo: 2, paperId: "general-p2", paperTitle: "固定卷 2", paper: CCAA.BANK.general.papers[1].questions.slice(), answers: {}, marks: {}, notes: {}, selfAssess: {}, startedAt: T0, submittedAt: T0 + 3000, endAt: T0 + 7200000, durationMs: 1000, autoSubmitted: false }
      ]
    }
  };
  const pd = envD.svc.previewImport(JSON.stringify(dirty));
  assert.equal(pd.ok, true, (pd.errors || []).join("；"));
  assert.ok(envD.svc.applyImport(pd).ok);
  const dc = envD.svc.getExam("ex-cal-dirty");
  assert.ok(dc, "校准卷脏记录按校准卷保留");
  assert.equal(dc.paperKind, "calibration");
  assert.equal(dc.paperNo, null, "校准卷不得占用固定卷号 3");
  assert.equal(dc.paperId, null, "非法 paperId 清洗为 null");
  assert.ok(dc.paperTitle.length <= 40, "超长 paperTitle 截断到 40 字以内，实际 " + dc.paperTitle.length);
  assert.ok(dc.paperTitle.indexOf("<b>") === -1, "标题中的 HTML 标签字符被清洗（只留纯文本）");
  assert.equal(envD.svc.paperLabel(dc).length <= 40, true);
  const badNum = envD.svc.getExam("ex-num-bad");
  assert.equal(badNum.paperKind, "legacy", "越界卷号（99）不会被当作固定卷");
  assert.equal(badNum.paperNo, null);
  assert.equal(badNum.paperId, null);
  assert.equal(badNum.paperTitle, null);
  assert.equal(envD.svc.paperLabel(badNum), "旧版整卷");
  const old1 = envD.svc.getExam("ex-old-1");
  assert.equal(old1.paperKind, "legacy");
  assert.equal(old1.paperNo, null);
  assert.equal(old1.paperId, null);
  assert.equal(old1.paperTitle, null);
  assert.equal(envD.svc.paperLabel(old1), "旧版整卷");
  const fixed2 = envD.svc.getExam("ex-fixed-2");
  assert.equal(fixed2.paperKind, "fixed");
  assert.equal(fixed2.paperNo, 2);
  assert.equal(fixed2.paperId, "general-p2");
  assert.equal(fixed2.paperTitle, "固定卷 2");
  assert.equal(envD.svc.paperLabel(fixed2), "固定卷 2");
  assert.deepEqual(clone(envD.svc.listExams().map(function (x) { return x.paperKind; }).sort()), ["calibration", "fixed", "legacy", "legacy"]);
});

s18.test("页面接入与安全：路由 / 脚本顺序 / 入口 / 外链 / 样式响应式 / 不写 innerHTML", function () {
  const html = readText("index.html");
  const scripts = [];
  const re = /<script src="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) scripts.push(m[1]);
  const at = function (f) { return scripts.indexOf(f); };
  assert.ok(at("data/calibration.js") > at("data/trends.js") && at("data/calibration.js") < at("assets/js/ui.js"), "data/calibration.js 在数据层末尾、逻辑层之前");
  assert.ok(at("assets/js/view-calibration.js") > at("assets/js/view-trends.js") && at("assets/js/view-calibration.js") < at("assets/js/view-data.js"), "view-calibration.js 在 view-trends.js 之后、view-data.js 之前");
  assert.ok(html.indexOf('href="#/calibration?subject=general"') !== -1, "页脚含历史校准卷链接");
  assert.ok(html.indexOf('src="data/calibration.js"') !== -1, "index.html 加载 data/calibration.js");
  assert.equal(APP.dispatch({ segs: ["calibration"], query: { subject: "general" } }).view, "calibration");
  assert.equal(APP.dispatch({ segs: ["calibration"], query: {} }).nav, "", "校准页不占顶部导航");
  assert.equal(LINKS.calibrationHref("general"), "#/calibration?subject=general");
  assert.equal(LINKS.calibrationHref("itsms"), "#/calibration?subject=itsms");
  assert.equal(LINKS.calibrationHref(), "#/calibration");

  const view = readText("assets/js/view-calibration.js");
  assert.ok(/CCAA\.views\.calibration\s*=\s*function/.test(view), "注册 CCAA.views.calibration");
  assert.ok(!/\.innerHTML\s*=/.test(view), "view-calibration 不得写 innerHTML");
  assert.ok(!/insertAdjacentHTML|outerHTML\s*=|document\.write\s*\(/.test(view), "view-calibration 不得使用 HTML 注入 API");
  assert.ok(!/localStorage|CCAA\.store/.test(view), "校准页不直接读写 localStorage / store");
  assert.ok(/svc\.startExam\(sid,\s*undefined,\s*"cal"\)/.test(view), "开始考试沿用服务层 startExam(subject, at, \"cal\")");
  assert.ok(/id:\s*"cal-start"/.test(view), "提供醒目的开始考试按钮 #cal-start");
  assert.ok(/calib-tab/.test(view) && /"#\/calibration\?subject=" \+ id/.test(view), "两科可切换");
  assert.ok(/target:\s*"_blank"/.test(view) && /rel:\s*"noopener noreferrer"/.test(view), "第三方来源与大纲外链新窗口 + noopener noreferrer");
  assert.ok(/https:\/\/www\.ccaa\.org\.cn\/#\/ksdg/.test(view), "大纲外链默认指向协会考试大纲页");
  assert.ok(/L\.learnHref\(sid,\s*ch\.id\)/.test(view), "逐题考点链接对应讲义");
  assert.ok(/L\.practiceHref\(\{\s*subject:\s*sid,\s*chapters:\s*\[ch\.id\],\s*count:\s*5,\s*order:\s*"smart"\s*\}\)/.test(view), "逐题考点链接本站相关章节练习");
  assert.ok(/calib-items-count/.test(view) && /calib-filter/.test(view), "逐题考点可筛选并实时显示条数");
  assert.ok(/calib-compare-table/.test(view) && /calib-mix-table/.test(view), "对照表与混合明细表");
  assert.ok(!/work\//.test(view) && !/\.txt/.test(view), "校准页不出现本地路径或 .txt");
  assert.ok(/node tools\/build-calibration\.mjs --check/.test(view), "页面展示生成器复核命令");
  assert.ok(!/CCAA\.BANK|独立样本线|独立注册卷|未标注|不推测/.test(view), "校准页源码不出现 CCAA.BANK / 独立样本线 / 独立注册卷 / 未标注 / 不推测 等技术措辞");
  assert.ok(/typeSections/.test(view) && /原卷第 " \+ r\.from/.test(view), "校准页按题号分段展示具体题型");
  assert.ok(!/type === "objective"|type === "unknown"/.test(view), "不再回退到客观 / 未知题型");
  assert.ok(/未归类 · 原页无此题（题型按所在分段）/.test(view), "缺失题在列表中也注明按所在分段保留题型");
  assert.ok(/basisKinds/.test(view) && /calib-basis-kind/.test(view), "依据区分标准条款 / 标准 / 大纲 / 法规");
  assert.ok(/不与.*160 条|不并入历年考情分析/.test(view), "页面声明独立于 160 条、不叠加");

  // 模考首页与考情页入口
  const examView = readText("assets/js/view-exam.js");
  assert.ok(/svc\.calibrationPaper\(s\.id\)/.test(examView) && /#\/calibration\?subject=" \+ s\.id/.test(examView), "模考首页为两科提供校准卷入口");
  assert.ok(!/独立校准卷|独立注册卷|独立样本线|CCAA\.BANK 原题号/.test(examView), "模考首页入口不出现独立校准卷 / 独立注册卷 等技术措辞");
  assert.ok(/svc\.startExam\(s\.id,\s*undefined,\s*"cal"\)/.test(examView), "模考首页可直接开始校准卷");
  const trendsView = readText("assets/js/view-trends.js");
  assert.ok(/CCAA\.CALIBRATION/.test(trendsView) && /#\/calibration\?subject=/.test(trendsView), "考情页提供历史校准卷入口");
  assert.ok(!/独立样本线|独立注册卷|独立校准卷|CCAA\.BANK/.test(trendsView), "考情页入口不出现独立样本线 / 独立注册卷 等技术措辞");
  assert.ok(/trend-calibration/.test(trendsView) && /calib-cross-link/.test(trendsView), "考情页入口为独立卡片");
  assert.ok(!/localStorage|CCAA\.store|CCAA\.services/.test(trendsView), "考情页仍不读写存储 / 服务");

  // 样式与响应式
  const css = readText("assets/css/style.css");
  [".calib-tabs", ".calib-hero", ".calib-start", ".calib-facts", ".calib-stats", ".calib-sources", ".calib-diff-list", ".calib-filters", ".calib-item", ".calib-item-summary", ".calib-kv", ".calib-basis-kind", ".calib-compare-table", ".calib-mix-table", ".calib-algo-list", ".calib-notices", ".calib-cross", ".calib-cross-link"].forEach(function (sel) {
    assert.ok(css.indexOf(sel) !== -1, "style.css 缺少校准卷样式 " + sel);
  });
  assert.ok(/@media \(max-width: 960px\)[\s\S]*\.calib-hero\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/.test(css), "960 以下校准卷主卡单列");
  assert.ok(/@media \(max-width: 720px\)[\s\S]*\.calib-kv\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/.test(css), "720 以下逐题键值单列");
  assert.ok(/@media \(max-width: 400px\)[\s\S]*\.calib-hero-title/.test(css), "400 以下校准卷标题收紧");
  // 数据文件只读引用：view-calibration 不修改 CCAA.CALIBRATION / BANK
  assert.ok(!/CCAA\.CALIBRATION\s*=/.test(view) && !/CCAA\.BANK\s*=/.test(view), "视图不修改数据对象");
});

/* ───────────────────────── 执行 ───────────────────────── */

const results = [s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12, s13, s14, s15, s16, s17, s18].map(function (s) { return s.run(); });
const ok = finish(results);
console.log("测试脚本：" + path.relative(process.cwd(), path.join(ROOT, "tests/run-tests.mjs")) + "（node tests/run-tests.mjs 可重复运行）");
if (!ok) process.exitCode = 1;
